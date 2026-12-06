// Open Food Facts product lookup. No screen imports this file (see docs/food-sources.md).
// The camera scan half (scanBarcode, over @capacitor-mlkit/barcode-scanning) was removed in 1.5.1: it was
// never wired to a screen, and the plugin's native libraries made Google Play warn about missing native
// debug symbols. Bringing a scanner back means re-adding a plugin and a CAMERA entry in the privacy texts.

// Open Food Facts — free, no key. Returns the localized product name.
export async function lookupBarcode(code, lang = 'he') {
  const url = `https://world.openfoodfacts.org/api/v0/product/${encodeURIComponent(code)}.json`;
  const res = await fetch(url);
  if (!res.ok) throw new Error('Lookup failed');
  const data = await res.json();
  if (data.status !== 1) return null;
  const p = data.product || {};
  const name =
    (lang === 'he' && p.product_name_he) ||
    p.product_name ||
    p.generic_name ||
    p.brands ||
    null;
  return name ? name.trim() : null;
}
