import { useEffect, useState } from 'react';
import { STRINGS } from '../lib/i18n.js';

// Update banner (13 Dec 2026, phone LOW fixes): when a new deploy goes
// live while the app is already open, the old bundle hashes are gone,
// so things like PDF download can fail until the page reloads. This
// watches the app-shell service worker and shows a small non-blocking
// banner with a Reload button when a newer version is waiting.
// Standalone on purpose: it reads the language from localStorage
// directly, so src/App.jsx (10,000+ lines) needs no change at all.
function t(key) {
  const lang =
    (typeof localStorage !== 'undefined' &&
      localStorage.getItem('confirmseat_language')) ||
    'EN';
  return STRINGS[lang.toLowerCase()]?.[key] ?? STRINGS.en[key] ?? key;
}

export default function UpdateBanner() {
  const [available, setAvailable] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
      return undefined;
    }
    let alive = true;
    let regRef = null;

    const watchWorker = (worker) => {
      if (!worker) return;
      worker.addEventListener('statechange', () => {
        // A new worker finished installing while an old one still
        // controls the page: a newer deploy is live.
        if (
          worker.state === 'installed' &&
          navigator.serviceWorker.controller &&
          alive
        ) {
          setAvailable(true);
        }
      });
    };

    navigator.serviceWorker
      .getRegistration()
      .then((reg) => {
        if (!reg || !alive) return;
        regRef = reg;
        // Already waiting from an earlier check: show at once.
        if (reg.waiting && navigator.serviceWorker.controller) {
          setAvailable(true);
        }
        reg.addEventListener('updatefound', () => watchWorker(reg.installing));
        // Check now; the worker also checks on every navigation.
        reg.update().catch(() => {});
      })
      .catch(() => {});

    const check = () => {
      if (regRef) regRef.update().catch(() => {});
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') check();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', check);
    // Installed app left open all day: re-check every 30 minutes so a
    // new deploy reaches it without delete + re-download.
    const timer = setInterval(check, 30 * 60 * 1000);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', check);
      clearInterval(timer);
    };
  }, []);

  // Auto-update: once a new version is ready, reload by itself after a
  // short pause — unless the user is mid-typing in a form (booking
  // details must never be lost), in which case the banner stays and
  // they reload when ready. Guarded so it can never reload-loop.
  useEffect(() => {
    if (!available || dismissed) return undefined;
    const typing = () => {
      const el = document.activeElement;
      return (
        el &&
        (el.tagName === 'INPUT' ||
          el.tagName === 'TEXTAREA' ||
          el.tagName === 'SELECT' ||
          el.isContentEditable)
      );
    };
    const timer = setTimeout(() => {
      if (typing() || document.visibilityState !== 'visible') return;
      const last = Number(sessionStorage.getItem('cs_auto_reload_at') || 0);
      if (Date.now() - last < 60000) return;
      sessionStorage.setItem('cs_auto_reload_at', String(Date.now()));
      window.location.reload();
    }, 4000);
    return () => clearTimeout(timer);
  }, [available, dismissed]);

  if (!available || dismissed) return null;

  return (
    <div
      role="status"
      className="fixed left-3 right-3 bottom-20 z-50 mx-auto max-w-md rounded-2xl bg-[#0F172A] text-white shadow-2xl px-4 py-3 flex items-center gap-3"
    >
      <i className="fa-solid fa-rotate text-[#F59E0B] text-lg shrink-0"></i>
      <p className="flex-1 text-sm font-semibold leading-snug">
        {t('update.title')}
      </p>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="shrink-0 bg-[#F59E0B] hover:bg-[#D97706] text-[#0F172A] text-sm font-extrabold px-4 py-2 rounded-xl"
      >
        {t('update.reload')}
      </button>
      <button
        type="button"
        aria-label={t('update.dismiss')}
        onClick={() => setDismissed(true)}
        className="shrink-0 text-slate-300 hover:text-white text-lg leading-none px-1"
      >
        <i className="fa-solid fa-xmark"></i>
      </button>
    </div>
  );
}
