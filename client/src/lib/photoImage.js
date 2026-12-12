// A photo from the camera or the gallery → a small JPEG as plain base64, ready for POST /nutrition/photo.
// A phone photo is 3-12 MB; the server accepts about 700 KB and the model needs no more than ~1024 px.
import { fitSize, MAX_SIDE } from './photoScan.mjs';

const MAX_BASE64 = 900_000; // characters; under the server's 700 KB of image and its 1 MB body limit

function viaImageElement(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('IMAGE_UNREADABLE')); };
    img.src = url;
  });
}

// createImageBitmap applies the camera's rotation; the <img> fallback does it on its own in current browsers.
function loadImage(file) {
  if (typeof createImageBitmap === 'function') {
    return createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => viaImageElement(file));
  }
  return viaImageElement(file);
}

const toBlob = (canvas, quality) => new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));

function toBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
    reader.onerror = () => reject(new Error('IMAGE_UNREADABLE'));
    reader.readAsDataURL(blob);
  });
}

// → { image, mediaType, previewUrl }. The caller revokes previewUrl (URL.revokeObjectURL) when done.
// Throws Error('IMAGE_UNREADABLE') when the file is not a picture the browser can open.
export async function prepareImage(file) {
  const src = await loadImage(file);
  const srcW = src.naturalWidth || src.width;
  const srcH = src.naturalHeight || src.height;
  // Each try is smaller or rougher than the last; a normal photo fits on the first.
  for (const { side, quality } of [{ side: MAX_SIDE, quality: 0.8 }, { side: MAX_SIDE, quality: 0.6 }, { side: 800, quality: 0.6 }, { side: 640, quality: 0.5 }]) {
    const { width, height } = fitSize(srcW, srcH, side);
    if (!width) break;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; // a transparent PNG would turn black as a JPEG
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(src, 0, 0, width, height);
    const blob = await toBlob(canvas, quality);
    if (!blob) continue;
    const image = await toBase64(blob);
    if (image.length && image.length <= MAX_BASE64) {
      if (typeof src.close === 'function') src.close();
      return { image, mediaType: 'image/jpeg', previewUrl: URL.createObjectURL(blob) };
    }
  }
  throw new Error('IMAGE_UNREADABLE');
}
