// "Bring a friend": share the invite link to any app on the phone, or copy it.
import { useState } from 'react';
import { useLang } from '../context/LanguageContext';
import { useBackHandler } from '../lib/useBackStack';
import { inviteLink } from '../lib/invite.mjs';
import { adsSupported as onAndroid } from '../lib/ads';

// Some WebViews refuse the clipboard API; the old way (select the text, "copy") still works there.
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch { /* try the old way */ }
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.cssText = 'position:fixed;opacity:0';
  document.body.appendChild(area);
  area.select();
  let done = false;
  try { done = document.execCommand('copy'); } catch { /* not available */ }
  area.remove();
  return done;
}

export default function InviteSheet({ code, onClose }) {
  const { tr } = useLang();
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  useBackHandler(true, () => { onClose(); });
  const link = inviteLink(code);

  async function copy() {
    const done = await copyText(link);
    setCopied(done);
    setFailed(!done); // the link is on screen and can be selected by hand
  }

  async function share() {
    const content = { text: tr('removeAds.shareText'), url: link };
    try {
      if (onAndroid()) {
        const { Share } = await import('@capacitor/share');
        await Share.share({ ...content, dialogTitle: tr('removeAds.share') });
      } else if (navigator.share) {
        await navigator.share(content);
      } else {
        await copy();
      }
    } catch { /* the share window was closed */ }
  }

  return (
    <>
      <div className="st2-overlay" onClick={onClose} />
      <div className="st2-sheet" role="dialog" aria-modal="true" aria-labelledby="invite-title">
        <div className="st2-sheet-handle" aria-hidden="true" />
        <div className="st2-sheet-title" id="invite-title">{tr('removeAds.inviteTitle')}</div>
        <div className="st2-sheet-sub">{tr('removeAds.inviteText')}</div>
        <div className="ra-code">
          <span>{tr('removeAds.yourCode')}</span>
          <strong className="allow-select" dir="ltr">{code}</strong>
        </div>
        <div className="ra-link allow-select" dir="ltr">{link}</div>
        <button type="button" className="st2-sheet-confirm-btn st2-sheet-confirm-btn--accent" onClick={share}>
          {tr('removeAds.share')}
        </button>
        <button type="button" className="st2-sheet-cancel-btn" onClick={copy}>
          {copied ? tr('removeAds.copied') : tr('removeAds.copy')}
        </button>
        {failed && <p className="ra-note" role="status">{tr('removeAds.copyFailed')}</p>}
      </div>
    </>
  );
}
