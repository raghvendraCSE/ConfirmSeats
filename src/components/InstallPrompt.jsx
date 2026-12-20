import { useEffect, useState } from 'react';

// Install-as-app prompt (20 Dec 2026): ConfirmSeats is a PWA, so Chrome
// (Android + Windows/Mac) can install it like a real app and every new
// deploy then updates the installed app automatically — no delete and
// re-download. Chrome fires `beforeinstallprompt` only when the site
// is installable and not already installed; we hold that event and show
// our own small button instead of relying on the browser menu.
// iOS cannot install from Chrome at all — iPhone/iPad users must use
// Safari → Share → Add to Home Screen, so on iOS the button opens
// those steps instead. Standalone like UpdateBanner: reads the saved
// language directly, App.jsx needs no change.
const DISMISS_KEY = 'confirmseat_install_dismissed_at';
const DISMISS_DAYS = 14;

const TEXT = {
  en: {
    install: 'Install app',
    iosTitle: 'Add ConfirmSeats to your Home Screen',
    iosSteps:
      'Open this site in Safari, tap the Share button, then tap "Add to Home Screen". The app then opens full-screen and updates itself automatically.',
    close: 'Close',
    dismiss: 'Dismiss install prompt',
  },
  hi: {
    install: 'ऐप इंस्टॉल करें',
    iosTitle: 'ConfirmSeats को होम स्क्रीन पर जोड़ें',
    iosSteps:
      'इस साइट को Safari में खोलें, Share बटन दबाएँ, फिर "Add to Home Screen" दबाएँ। ऐप फिर पूरी स्क्रीन पर खुलेगा और अपने आप अपडेट होता रहेगा।',
    close: 'बंद करें',
    dismiss: 'इंस्टॉल संदेश बंद करें',
  },
};

function lang() {
  const saved =
    (typeof localStorage !== 'undefined' &&
      localStorage.getItem('confirmseat_language')) ||
    'EN';
  return saved.toLowerCase() === 'hi' ? 'hi' : 'en';
}

function isStandalone() {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.navigator.standalone === true
  );
}

function isIos() {
  const ua = window.navigator.userAgent || '';
  return (
    /iPhone|iPad|iPod/i.test(ua) ||
    // iPadOS 13+ reports as Macintosh but has touch points.
    (/Macintosh/i.test(ua) && window.navigator.maxTouchPoints > 1)
  );
}

export default function InstallPrompt() {
  const [promptEvent, setPromptEvent] = useState(null);
  const [showIosHelp, setShowIosHelp] = useState(false);
  const [hidden, setHidden] = useState(true);
  const t = TEXT[lang()];

  useEffect(() => {
    if (typeof window === 'undefined' || isStandalone()) return undefined;
    const dismissedAt = Number(localStorage.getItem(DISMISS_KEY) || 0);
    if (dismissedAt && Date.now() - dismissedAt < DISMISS_DAYS * 86400000) {
      return undefined;
    }
    if (isIos()) {
      setHidden(false);
      return undefined;
    }
    const onPrompt = (event) => {
      event.preventDefault();
      setPromptEvent(event);
      setHidden(false);
    };
    const onInstalled = () => {
      setPromptEvent(null);
      setHidden(true);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (hidden) return null;

  const dismiss = () => {
    localStorage.setItem(DISMISS_KEY, String(Date.now()));
    setHidden(true);
    setShowIosHelp(false);
  };

  const onInstallClick = async () => {
    if (isIos() || !promptEvent) {
      setShowIosHelp(true);
      return;
    }
    promptEvent.prompt();
    const choice = await promptEvent.userChoice.catch(() => null);
    setPromptEvent(null);
    if (choice?.outcome === 'accepted') setHidden(true);
    else dismiss();
  };

  return (
    <>
      <div className="fixed left-3 bottom-20 z-40 flex items-center gap-1 rounded-full bg-[#0B1F3F] text-white shadow-2xl pl-4 pr-1.5 py-1.5">
        <button
          type="button"
          onClick={onInstallClick}
          className="flex items-center gap-2 text-sm font-extrabold"
        >
          <i className="fa-solid fa-download text-[#C9A227]"></i>
          {t.install}
        </button>
        <button
          type="button"
          aria-label={t.dismiss}
          onClick={dismiss}
          className="text-slate-300 hover:text-white text-base leading-none px-1.5"
        >
          <i className="fa-solid fa-xmark"></i>
        </button>
      </div>
      {showIosHelp && (
        <div
          role="dialog"
          aria-label={t.iosTitle}
          className="fixed inset-x-3 bottom-36 z-50 mx-auto max-w-md rounded-2xl bg-white text-[#0F172A] shadow-2xl px-4 py-4"
        >
          <p className="text-base font-extrabold">{t.iosTitle}</p>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
            {t.iosSteps}
          </p>
          <button
            type="button"
            onClick={() => setShowIosHelp(false)}
            className="mt-3 bg-[#0B1F3F] text-white text-sm font-extrabold px-4 py-2 rounded-xl"
          >
            {t.close}
          </button>
        </div>
      )}
    </>
  );
}
