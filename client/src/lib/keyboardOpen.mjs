// Is the on-screen keyboard open? The Android WebView shrinks when it opens, which carried the fixed bottom
// bar up on top of the keyboard. There is no web event for the keyboard itself, so it is read from two facts:
// a typing field has the focus, and the visible height is clearly smaller than the tallest seen at this width.
// The focus alone is not enough: the Back button closes the keyboard and leaves the field focused.

// More than a browser's address bar, less than any phone keyboard.
export const KEYBOARD_MIN_SHRINK = 150;

// <input> types that are tapped or picked, not typed into. Anything else (including an unknown type) is text.
const NOT_TYPED = new Set([
  'button', 'checkbox', 'color', 'date', 'datetime-local', 'file', 'hidden', 'image',
  'month', 'radio', 'range', 'reset', 'submit', 'time', 'week',
]);

export function isTextEntry(el) {
  if (!el || el.disabled || el.readOnly) return false;
  if (el.isContentEditable) return true;
  const tag = String(el.tagName || '').toUpperCase();
  if (tag === 'TEXTAREA') return true;
  return tag === 'INPUT' && !NOT_TYPED.has(String(el.type || 'text').toLowerCase());
}

// `prev` is the last result (null at the start). `full` is the height without a keyboard.
export function nextKeyboardState(prev, { width, height, textFocused }) {
  // A new width is another screen shape (rotation, a desktop window): measure from here again.
  const full = prev && prev.width === width ? Math.max(prev.full, height) : height;
  return { width, full, open: textFocused && full - height >= KEYBOARD_MIN_SHRINK };
}
