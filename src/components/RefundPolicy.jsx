// ConfirmSeats — Refund & Cancellation Policy page (Phase 4, Dec 2026).
//
// Standalone view content. The core rules below reuse the EXACT wording
// already published in src/components/LegalDocs.jsx (Terms of Service,
// "Cancellation and refunds" + related sections) so the two pages cannot
// drift apart. Open policy points (e.g. processing fee per booking vs per
// seat) was clarified as ₹10 per seat on 21 Dec 2026 — this page shows only the
// published rules, never internal draft notes.
//
// Props: onBack? — optional back button handler (parent decides where it goes).

const CORE_CANCELLATION_TEXT =
  "If you cancel more than 2 hours before the scheduled departure from your boarding stop, your ₹20 seat booking charge is refunded minus a ₹10 per seat processing fee. If you cancel within 2 hours of departure, or do not show up, the seat booking charge is non-refundable. If the operator cancels the trip or the vehicle breaks down, your seat booking charge is refunded 100% by ConfirmSeats — this also applies to a booking still pending verification (PENDING_VERIFICATION) where your payment has already been received. Refunds go to your original payment method within 7 working days; bank processing time may vary.";

export default function RefundPolicy({ onBack, L = (s) => s }) {
  return (
    <div className="space-y-6 text-sm text-slate-700">
      <div>
        <h1 className="text-2xl font-extrabold text-brand-navy">
          {L("Refund & Cancellation Policy")}
        </h1>
        <p className="text-slate-500 mt-1">
          {L("Last updated 21 December 2026. This page states the same rules as the “Cancellation and refunds” section of the Terms of Service.")}
        </p>
      </div>

      <section className="space-y-2">
        <h2 className="text-base font-extrabold text-slate-900">
          {L("1. Cancelling your booking")}
        </h2>
        <p>{L(CORE_CANCELLATION_TEXT)}</p>
        <p>
          {L("You can cancel from My Bookings. The seats are released immediately so other passengers can book them. The 2-hour window is counted from the scheduled departure at")} <em>{L("your")}</em> {L("boarding stop, not from the trip's first departure.")}
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-extrabold text-slate-900">
          {L("2. How the refund reaches you")}
        </h2>
        <ul className="list-disc pl-5 space-y-1.5">
          <li>
            <strong>{L("Operator fare at boarding:")}</strong> {L("the operator full fare is paid at boarding, so it is not part of the online refund. Only the ₹20 per passenger seat booking charge is refunded under this policy.")}
          </li>
          <li>
            <strong>{L("UPI to ConfirmSeats (manual):")}</strong> {L("ConfirmSeats returns your seat booking charge via UPI within 7 working days. The app records the refund amount on the cancelled booking.")}
          </li>
          <li>
            <strong>{L("Online payment through a payment gateway partner:")}</strong> {L("the refund goes to your original payment method within 7 working days; bank processing time may vary.")}
          </li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-extrabold text-slate-900">
          {L("3. Operator cancels, or the vehicle breaks down")}
        </h2>
        <p>
          {L("If the operator cancels the trip or the vehicle breaks down, your ₹20 seat booking charge is refunded 100% by ConfirmSeats. This also applies to a booking still pending verification (PENDING_VERIFICATION) where your payment has already been received. You will be notified in the app.")}
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-extrabold text-slate-900">
          {L("4. Rescheduling")}
        </h2>
        <p>
          {L("Rescheduling cancels your old booking under the rules in section 1 — so where a refund applies, ₹10 per seat is deducted as the processing fee — and books the same route on another trip as a new booking. The new booking carries its own separate ₹20 per passenger seat booking charge, paid online. The operator full fare for the new trip is paid at boarding.")}
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-extrabold text-slate-900">
          {L("5. Failed payments")}
        </h2>
        <p>
          {L("If money is deducted from your account but your booking is not confirmed, the deducted amount will be refunded to your original payment method within 7 working days. If it does not arrive in that time, contact us through Help & Support or at support@confirmseats.in with your booking ID and payment reference.")}
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-extrabold text-slate-900">
          {L("6. No-show")}
        </h2>
        <p>
          {L("If you do not board, the ₹20 seat booking charge is forfeited. Repeated no-shows may lead to suspension of your account.")}
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-extrabold text-slate-900">
          {L("7. Need help with a refund?")}
        </h2>
        <p>
          {L("Raise a support ticket from Help & Support, or email support@confirmseats.in, with your booking ID (for example, CS-123456). Mention the payment mode and the date you cancelled — support can see the recorded refund amount on the booking. For any complaint or grievance about a refund, the same Help & Support and email route applies.")}
        </p>
      </section>

      {onBack && (
        <button
          type="button"
          onClick={onBack}
          className="rounded-xl border border-slate-300 text-slate-700 font-extrabold px-4 py-2.5 text-sm"
        >
          {L("Back")}
        </button>
      )}
    </div>
  );
}
