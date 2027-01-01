import React from 'react';

const LEGAL_LINKS = [
  { label: 'Terms of Use', doc: 'terms-use' },
  { label: 'Terms of Service', doc: 'terms-service' },
  { label: 'Privacy Policy', doc: 'privacy' },
  { label: 'Disclaimer', doc: 'disclaimer' },
];

export default function AppFooter({ onNavigate, onLegal, L = (s) => s }) {
  return (
    <footer className="bg-[#0F172A] text-slate-300 text-xs">
      <div className="w-full px-5 sm:px-10 lg:px-16 py-4 flex flex-col items-center gap-3 md:flex-row md:items-center md:justify-between">
        <div className="text-center md:text-left">
          <div className="font-extrabold text-white text-base">
            <span className="cs-brand-pill"><span className="cs-brand-confirm">Confirm</span><span className="text-[#008CFF]">Seats</span></span>
          </div>
          <div className="text-[11px] text-slate-400">{L('Your Journey. Your Seat. Confirmed.')}</div>
          <div className="text-[11px] text-slate-400 mt-1">{L('Purvanchal Expressway • 11 cities • Verified operators')}</div>
        </div>
        <div className="text-center md:text-right">
          <div className="flex gap-3.5 justify-center md:justify-end flex-wrap">
            <a href="/login" className="font-semibold hover:text-sky-400">Login</a>
            <a href="/help" className="font-semibold hover:text-sky-400">Help &amp; Support</a>
            <a href="/how-to-book-seat" className="font-semibold hover:text-sky-400">How to Book a Seat</a>
            <button onClick={() => onNavigate('POLICIES')} className="font-semibold hover:text-sky-400">{L('Safety Policy')}</button>
            {LEGAL_LINKS.map((link) => (
              <button key={link.doc} onClick={() => onLegal && onLegal(link.doc)} className="font-semibold hover:text-sky-400">{L(link.label)}</button>
            ))}
          </div>
          <a href="mailto:support@confirmseats.in" className="block mt-1.5 font-bold text-sky-400 hover:underline">support@confirmseats.in</a>
          <div className="mt-1 text-[11px] text-slate-400">
            © {new Date().getFullYear()} {L('ConfirmSeats • Uttar Pradesh, India')}{' '}
            <button onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} className="font-bold text-sky-400 hover:underline">{L('Back to top')} ↑</button>
          </div>
        </div>
      </div>
    </footer>
  );
}
