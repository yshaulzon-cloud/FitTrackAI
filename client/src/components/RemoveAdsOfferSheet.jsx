import { useLang } from '../context/LanguageContext';
import AppIcon from './AppIcon';
import { useBackHandler } from '../lib/useBackStack';

// The once-in-10-days "Remove the ads?" window (when it appears: lib/removeAdsOffer.mjs). The main
// button leads to Settings → Remove ads; "Not now", the back button and a tap outside just close it.
export default function RemoveAdsOfferSheet({ onOpen, onClose }) {
  const { tr } = useLang();
  useBackHandler(true, () => { onClose(); });

  return (
    <>
      <div className="st2-overlay" onClick={onClose} />
      <div className="st2-sheet" role="dialog" aria-modal="true" aria-labelledby="remove-ads-offer-title">
        <div className="st2-sheet-handle" aria-hidden="true" />
        <div className="st2-sheet-icon st2-sheet-icon--accent" aria-hidden="true">
          <AppIcon name="shield" size={34} />
        </div>
        <div className="st2-sheet-title" id="remove-ads-offer-title">{tr('removeAds.offerTitle')}</div>
        <div className="st2-sheet-sub">{tr('removeAds.offerText')}</div>
        <button type="button" className="st2-sheet-confirm-btn st2-sheet-confirm-btn--accent" onClick={onOpen}>
          {tr('removeAds.offerButton')}
        </button>
        <button type="button" className="st2-sheet-cancel-btn" onClick={onClose}>{tr('removeAds.offerLater')}</button>
      </div>
    </>
  );
}
