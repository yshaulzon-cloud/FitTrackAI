// Jump to the top of a screen at once (no smooth scrolling). Used when the user moves to
// another screen, so a new screen never opens at the scroll position of the previous one.
//
// With an element: that element scrolls itself (the live workout overlay does).
// Without one: the page scrolls (the tabs and Settings screens live in the document).
export function scrollToTop(el) {
  try {
    if (el) { el.scrollTop = 0; return; }
    if (typeof window === 'undefined') return;
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    const root = document.scrollingElement;
    if (root && root.scrollTop !== 0) root.scrollTop = 0;
  } catch { /* nothing to scroll (tests, old WebView) */ }
}
