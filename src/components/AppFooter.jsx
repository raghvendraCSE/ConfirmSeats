import React from 'react';

const ROUTE_LINKS = [
  { label: 'Lucknow to Ghazipur', href: '/lucknow-to-ghazipur-bus-booking' },
  { label: 'Ghazipur to Lucknow', href: '/ghazipur-to-lucknow-bus-booking' },
  { label: 'Lucknow to Ayodhya', href: '/lucknow-to-ayodhya-bus-booking' },
  { label: 'Lucknow to Varanasi', href: '/lucknow-to-varanasi-bus-booking' },
  { label: 'Lucknow to Gorakhpur', href: '/lucknow-to-gorakhpur-bus-booking' },
  { label: 'Lucknow to Azamgarh', href: '/lucknow-to-azamgarh-bus-booking' },
  { label: 'Azamgarh to Lucknow', href: '/azamgarh-to-lucknow-bus-booking' },
  { label: 'Lucknow to Mau', href: '/lucknow-to-mau-bus-booking' },
  { label: 'Lucknow to Ballia', href: '/lucknow-to-ballia-bus-booking' },
  { label: 'Ghazipur to Ayodhya', href: '/ghazipur-to-ayodhya-bus-booking' },
  { label: 'Ghazipur to Varanasi', href: '/ghazipur-to-varanasi-bus-booking' },
  { label: 'All routes', href: '/purvanchal-expressway-bus-booking' },
];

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
          <div className="text-[11px] text-slate-400 mt-1">{L('Purvanchal Expressway • 8 cities • Verified operators')}</div>
        </div>
        <nav aria-label={L('Popular routes')} className="hidden lg:flex flex-wrap justify-center gap-x-3 gap-y-1 max-w-md text-slate-400">
          {ROUTE_LINKS.map((link) => (
            <a key={link.href} href={link.href} className="font-semibold hover:text-sky-400">{L(link.label)}</a>
          ))}
        </nav>
        <div className="text-center md:text-right">
          <div className="flex gap-3.5 justify-center md:justify-end flex-wrap">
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
