import { useEffect, useState } from 'react';
import { useLang } from '../context/LanguageContext';
import { useBackHandler } from '../lib/useBackStack';
import { chooseLegal, isLegalLang } from '../lib/legalChoice.mjs';
import { LEGAL_BUNDLED, loadLegalTranslation } from '../lib/legalDocs';

/* ===========================================================
   Privacy Policy + Terms of Service.
   Both are intentionally short, honest, and specific to Areto.
   They are not a substitute for review by an Israeli attorney
   before public launch — but they correctly describe what the
   app actually does today.

   The texts live in src/legal/<lang>.json (he and en are the owner's
   own; the ten other languages are translated DRAFTS until the owner
   marks one "approved", docs/legal-i18n.md). lib/legalChoice.mjs
   decides what is shown: until a translation is approved the modal
   opens with the English text (the binding one) and a short notice in
   the user's language, and a button shows the translated draft.
   =========================================================== */

export default function LegalModal({ doc, onClose }) {
  const { lang, tr } = useLang();
  // Phone / browser back closes the document.
  useBackHandler(true, () => { onClose(); });

  // Audit P17: by default we show only the TL;DR summary — that's the only
  // thing 99% of users will read. The full document is collapsed behind a
  // "read the full document" link, so the screen feels like a one-screen
  // commitment instead of a 12-section scroll wall.
  const [showFull, setShowFull] = useState(false);

  // The translated draft of the user's language (null for he / en / a language with no file, or while it loads)
  const [translation, setTranslation] = useState(null);
  const [showDraft, setShowDraft] = useState(false);
  useEffect(() => {
    let alive = true;
    setTranslation(null);
    setShowDraft(false);
    if (isLegalLang(lang)) loadLegalTranslation(lang).then((t) => { if (alive) setTranslation(t); });
    return () => { alive = false; };
  }, [lang]);

  // Pick content: Hebrew / English as the owner wrote them; for the ten other languages the English text with a notice
  // until the translation is approved (docs/legal-i18n.md)
  const known = doc === 'privacy' || doc === 'terms';
  const choice = known ? chooseLegal({ doc, lang, translation, showDraft, he: LEGAL_BUNDLED.he, en: LEGAL_BUNDLED.en }) : null;

  // Close on ESC + lock body scroll while open
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [onClose]);

  if (!choice) return null;
  const { data, dir: docDir, notice, toggle, toggleLabel, tldrLabel } = choice;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={data.title}
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(10, 14, 26, 0.78)',
        backdropFilter: 'blur(4px)',
        zIndex: 10000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
        animation: 'fadeIn 0.18s ease',
      }}
    >
      <div
        className="legal-modal-content"
        onClick={(e) => e.stopPropagation()}
        style={{
          background: 'var(--surface)',
          border: '1px solid var(--border)',
          borderRadius: 'var(--r-xl)',
          width: '100%',
          maxWidth: 720,
          maxHeight: 'calc(100vh - 48px)',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: 'var(--shadow-3)',
          overflow: 'hidden',
        }}
      >
        {/* Header */}
        <div style={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          padding: '24px 28px',
          borderBottom: '1px solid var(--border-subtle)',
          gap: 16,
        }}>
          <div dir={docDir}>
            <h2 style={{
              fontFamily: 'var(--font-display)',
              fontSize: 24,
              fontWeight: 700,
              letterSpacing: '-0.02em',
              margin: 0,
              color: 'var(--text-1)',
            }}>{data.title}</h2>
            <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 4 }}>{data.updated}</div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tr('t.close')}
            style={{
              background: 'transparent',
              border: '1px solid var(--border)',
              borderRadius: 'var(--r-md)',
              color: 'var(--text-2)',
              width: 36,
              height: 36,
              fontSize: 18,
              cursor: 'pointer',
              flexShrink: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >×</button>
        </div>

        {/* Body */}
        <div style={{
          padding: '20px 28px 28px',
          overflowY: 'auto',
          color: 'var(--text-2)',
          lineHeight: 1.65,
          fontSize: 15,
        }}>
          {/* A translation that is not approved yet: a short note in the user's language that the English text is the
              binding one (or that this is a draft), and the button that switches between them (docs/legal-i18n.md). */}
          {notice && (
            <div role="note" style={{
              padding: '12px 14px',
              marginBottom: 16,
              borderRadius: 10,
              background: 'rgba(245, 158, 11, 0.10)',
              border: '1px solid rgba(245, 158, 11, 0.32)',
              color: 'var(--text-1)',
              fontSize: 13,
              lineHeight: 1.5,
            }}>
              <div>{notice}</div>
              {toggle && toggleLabel && (
                <button
                  type="button"
                  onClick={() => { setShowDraft(toggle === 'showDraft'); }}
                  style={{
                    marginTop: 8,
                    background: 'transparent',
                    border: 'none',
                    padding: 0,
                    color: 'var(--accent)',
                    cursor: 'pointer',
                    fontFamily: 'inherit',
                    fontSize: 13,
                    fontWeight: 700,
                    textDecoration: 'underline',
                  }}
                >{toggleLabel}</button>
              )}
            </div>
          )}
          {/* The document itself keeps its own direction: the English text stays left-to-right inside an Arabic app */}
          <div dir={docDir}>
          {data.tldr && data.tldr.length > 0 && (
            <aside style={{
              padding: '16px 18px',
              marginBottom: 22,
              borderRadius: 12,
              background: 'rgba(45, 212, 191, 0.08)',
              border: '1px solid rgba(45, 212, 191, 0.22)',
            }}>
              <div style={{
                fontFamily: 'var(--font-display)',
                fontSize: 11,
                fontWeight: 700,
                // spaced capitals suit "TL;DR"; a translated label (Arabic, Hindi, Bengali...) must not be letter-spaced
                letterSpacing: tldrLabel ? 0 : '0.14em',
                textTransform: tldrLabel ? 'none' : 'uppercase',
                color: 'var(--accent)',
                marginBottom: 10,
              }}>{tldrLabel || 'TL;DR'}</div>
              <ul style={{
                listStyle: 'none',
                margin: 0,
                padding: 0,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}>
                {data.tldr.map((item, i) => (
                  <li key={i} style={{
                    paddingInlineStart: 22,
                    position: 'relative',
                    color: 'var(--text-1)',
                    fontSize: 14,
                    lineHeight: 1.5,
                  }}>
                    <span style={{
                      position: 'absolute',
                      insetInlineStart: 0,
                      top: 1,
                      color: 'var(--accent)',
                      fontWeight: 700,
                    }}>•</span>
                    {item}
                  </li>
                ))}
              </ul>
            </aside>
          )}
          {/* Toggle: full document collapsed by default (audit P17). */}
          {!showFull ? (
            <button
              type="button"
              onClick={() => setShowFull(true)}
              style={{
                background: 'transparent',
                border: '1px dashed var(--border)',
                color: 'var(--accent)',
                padding: '14px 16px',
                borderRadius: 'var(--r-md)',
                width: '100%',
                cursor: 'pointer',
                fontFamily: 'inherit',
                fontSize: 14,
                fontWeight: 600,
                textAlign: 'center',
              }}
            >
              {tr('legalModal.readTheFullDocumentSections', { length: data.sections.length })}
            </button>
          ) : (
            data.sections.map((s, i) => (
              <section key={i} style={{ marginBottom: 24 }}>
                <h3 style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: 16,
                  fontWeight: 700,
                  color: 'var(--text-1)',
                  margin: '0 0 8px',
                  letterSpacing: '-0.01em',
                }}>{s.h}</h3>
                {s.p && s.p.map((para, j) => (
                  <p key={j} style={{ margin: '0 0 8px' }}>{para}</p>
                ))}
                {s.list && (
                  <ul style={{
                    paddingInlineStart: 0,
                    paddingInlineEnd: 22,
                    margin: '6px 0 0',
                  }}>
                    {s.list.map((item, j) => (
                      <li key={j} style={{ marginBottom: 6 }}>{item}</li>
                    ))}
                  </ul>
                )}
              </section>
            ))
          )}
          </div>
        </div>

        {/* Audit P17: sticky full-width button. Previously a narrow
            bottom-RIGHT "הבנתי" — on RTL the thumb reaches bottom-right and
            the small target dropped agree-rate. A full-width sticky bar
            with safe-area padding hits both ergonomics and visibility. */}
        <div style={{
          padding: '14px 20px calc(env(safe-area-inset-bottom, 0px) + 14px)',
          borderTop: '1px solid var(--border-subtle)',
          background: 'var(--surface)',
        }}>
          <button
            type="button"
            onClick={onClose}
            className="btn btn-primary"
            style={{
              width: '100%',
              padding: '14px 22px',
              fontSize: 15,
              fontWeight: 700,
              minHeight: 52,
            }}
          >
            {tr('legalModal.iReadAndAgree')}
          </button>
        </div>
      </div>
    </div>
  );
}
