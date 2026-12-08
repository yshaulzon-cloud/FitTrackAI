import { useEffect } from 'react';
import { isTextEntry, nextKeyboardState } from './keyboardOpen.mjs';

// Puts `kb-open` on <html> while the on-screen keyboard is up; index.css hides the bottom bar then.
export function useKeyboardClass() {
  useEffect(() => {
    const root = document.documentElement;
    const viewport = window.visualViewport;
    let state = null;
    let timer = null;
    const update = () => {
      state = nextKeyboardState(state, {
        width: window.innerWidth,
        height: Math.round(viewport ? viewport.height * viewport.scale : window.innerHeight),
        textFocused: isTextEntry(document.activeElement),
      });
      root.classList.toggle('kb-open', state.open);
    };
    // Moving from one field to the next passes through "nothing focused": look once it has settled.
    const later = () => { clearTimeout(timer); timer = setTimeout(update, 0); };

    update();
    window.addEventListener('resize', update);
    viewport?.addEventListener('resize', update);
    document.addEventListener('focusin', later);
    document.addEventListener('focusout', later);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', update);
      viewport?.removeEventListener('resize', update);
      document.removeEventListener('focusin', later);
      document.removeEventListener('focusout', later);
      root.classList.remove('kb-open');
    };
  }, []);
}
