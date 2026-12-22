import React from "react";

// Legal documents for ConfirmSeats — shown in the Policies view and linked
// from the MakeMyTrip-style consent line on the sign-up / log-in screen.
// English source text, matching the Expressway Regulations page. Last
// updated 21 December 2026.

export const LEGAL_TABS = [
  { id: "regulations", label: "Regulations" },
  { id: "terms-use", label: "Terms of Use" },
  { id: "terms-service", label: "Terms of Service" },
  { id: "privacy", label: "Privacy Policy" },
  { id: "disclaimer", label: "Disclaimer" },
  // Phase 4 (Dec 2026): the tab renders <RefundPolicy /> in App.jsx, not a
  // LegalDocContent doc — see the POLICIES view branch for "refund-policy".
  { id: "refund-policy", label: "Refund Policy" },
];

const DOCS = {
  "terms-use": {
    title: "Terms of Use",
    intro:
      "These Terms of Use govern your access to and use of the ConfirmSeats website and app (the “Service”). By creating an account, signing in, or using the Service, you agree to these terms. If you do not agree, please do not use the Service.",
    sections: [
      [
        "What ConfirmSeats is",
        "ConfirmSeats is a booking platform that connects passengers with independent commercial car, taxi, cab and bus operators running scheduled trips on the Purvanchal Expressway and connected routes serving Bahraich, Lucknow, Sultanpur, Ayodhya, Ambedkar Nagar, Azamgarh, Gorakhpur, Mau, Varanasi, Ghazipur and Ballia. ConfirmSeats is an online seat-booking platform for scheduled road transport. It is not a travel agency and does not sell tour packages, hotels or flights. ConfirmSeats is a technology intermediary — it does not own or operate any vehicle, and it is not the transport operator for your journey.",
      ],
      [
        "Your account",
        "You must be at least 18 years old to create an account. You must provide accurate information (name, phone number and email) and keep your password secret. You are responsible for all activity on your account. One person may hold one account. We may suspend or close an account that uses false details, abuses the Service, or breaks these terms.",
      ],
      [
        "Using the Service",
        "You may search scheduled commercial cars, taxis, cabs and buses, reserve seats, pay the ₹20 per passenger seat booking charge, track your trip, rate completed trips and contact support. You must board only at the authorised stop shown on your ticket. Boarding from the expressway carriageway, ramps or unauthorised kilometre stones is strictly prohibited. You must follow the operator's reasonable instructions during the journey.",
      ],
      [
        "Fair use",
        "Do not misuse the Service: no fake bookings, no fraud or impersonation, no bulk or automated (bot) access, no scraping, no attempts to break seat locking or payment flows, no abuse of staff, operators or other passengers, and no use of the Service for anything unlawful. You must not carry or ask an operator to carry prohibited, illegal or dangerous goods, and you must not use a booking made in someone else's name without their permission.",
      ],
      [
        "Content and intellectual property",
        "The ConfirmSeats name, logo, design and content of the Service belong to ConfirmSeats and may not be copied or reproduced without permission. Content you submit (such as ratings or support messages) may be used by us to run and improve the Service.",
      ],
      [
        "Availability",
        "We work to keep the Service available, but it may be interrupted for maintenance, updates or reasons beyond our control. We do not guarantee uninterrupted or error-free access.",
      ],
      [
        "Liability",
        "To the extent permitted by law, ConfirmSeats' total liability for any claim relating to a booking is limited to the seat booking charge paid for that booking. Nothing in these terms limits liability that cannot be limited under Indian law.",
      ],
      [
        "Changes to these terms",
        "We may update these terms from time to time. The updated terms apply from the date they are published in the app. Continued use of the Service after an update means you accept the updated terms. Material changes will be highlighted in the app.",
      ],
      [
        "Complaints, grievances and disputes",
        "If you have a complaint or grievance about a booking, payment, refund or operator, raise it through Help & Support inside the app or by email at support@confirmseats.in with your booking ID. We will acknowledge your complaint and work to resolve it; for a dispute with an operator about the journey itself, we will help you contact the operator and review the booking record.",
      ],
      [
        "Governing law",
        "These terms are governed by the laws of India. The courts at Lucknow, Uttar Pradesh, shall have jurisdiction over any dispute arising from the Service.",
      ],
      [
        "Contact",
        "Questions about these terms can be raised through Help & Support inside the app or by email at support@confirmseats.in.",
      ],
    ],
  },
  "terms-service": {
    title: "Terms of Service",
    intro:
      "These Terms of Service describe the booking service itself — fares, payments, seat locking, cancellations and refunds, operator obligations and boarding rules. They apply together with the Terms of Use.",
    sections: [
      [
        "The service",
        "ConfirmSeats lets you search scheduled commercial cars, taxis, cabs and buses serving Bahraich, Lucknow, Sultanpur, Ayodhya, Ambedkar Nagar, Azamgarh, Gorakhpur, Mau, Varanasi, Ghazipur and Ballia, reserve seats, hold seats while you complete a booking, pay the ₹20 per passenger seat booking charge online, pay the operator full fare at boarding, track your trip, and rate completed trips. Seat availability and trip details are published by the operator and shown to you before you book. ConfirmSeats is an online seat-booking platform for scheduled road transport. It is not a travel agency and does not sell tour packages, hotels or flights.",
      ],
      [
        "Fares and the ₹20 seat booking charge",
        "The fare shown at booking is the operator fare for your segment. Every booking carries a flat ₹20 per passenger seat booking charge, payable online at booking time. The ₹20 goes to ConfirmSeats and is separate from the operator fare — it is not an advance against the fare and is not subtracted from the fare. The operator full fare is paid directly to the operator or conductor when you board. ConfirmSeats does not charge operators a fee to publish a trip. The total amount payable is shown to you at checkout before you pay. ConfirmSeats does not charge you anything over and above the amounts shown at checkout.",
      ],
      [
        "Payment methods",
        "You pay the ₹20 per passenger seat booking charge online using the payment options shown at checkout (such as UPI to the ConfirmSeats UPI ID shown there, or a payment gateway partner where that option is offered) and the operator full fare in cash at boarding. Manual UPI bookings stay PENDING_VERIFICATION until the ConfirmSeats admin confirms or rejects the payment; a UTR can be used only once. Always check the ConfirmSeats UPI ID shown at checkout before paying.",
      ],
      [
        "Booking confirmation and ticket delivery",
        "When your booking is confirmed, your e-ticket is available immediately in the app under My Bookings and can be downloaded from there; no physical ticket is sent. If you pay by manual UPI, the booking is confirmed only after ConfirmSeats verifies your payment, and the e-ticket appears in the app once the booking is confirmed.",
      ],
      [
        "Failed payments",
        "If money is deducted from your account but your booking is not confirmed, the deducted amount will be refunded to your original payment method within 7 working days. If it does not arrive in that time, contact us through Help & Support or at support@confirmseats.in with your booking ID and payment reference.",
      ],
      [
        "Seat lock",
        "When you select seats and proceed to checkout, those seats are locked for 10 minutes while you complete the booking. If the booking is not completed in time, the lock expires and the seats are released automatically for other passengers.",
      ],
      [
        "Cancellation and refunds",
        "If you cancel more than 2 hours before the scheduled departure from your boarding stop, your ₹20 seat booking charge is refunded minus a ₹10 per seat processing fee. If you cancel within 2 hours of departure, or do not show up, the seat booking charge is non-refundable. If the operator cancels the trip or the vehicle breaks down, your seat booking charge is refunded 100% by ConfirmSeats — this also applies to a booking still pending verification (PENDING_VERIFICATION) where your payment has already been received. Refunds go to your original payment method within 7 working days; bank processing time may vary.",
      ],
      [
        "Operator terms",
        "Operators are approved after identity and driving licence checks by the admin. A vehicle is approved for publishing based on verification of its registration certificate (RC); permit, fitness and insurance documents may also be submitted and are optional for vehicle approval on ConfirmSeats. Approval on ConfirmSeats does not replace the operator's legal duty to hold every document the law requires for carrying passengers, and operators must keep their documents valid, publish accurate timings and fares, and honour confirmed bookings. False details lead to rejection or removal. ConfirmSeats does not charge operators a fee to publish a trip.",
      ],
      [
        "Boarding rules",
        "Board at the authorised stop printed on your ticket and reach the stop at least 10 minutes before departure. Your booking ID or ticket may be checked before boarding. Boarding from the expressway carriageway, acceleration ramps or unauthorised points is not allowed and may lead to cancellation of your booking without refund.",
      ],
      [
        "No-show and conduct",
        "If you do not board, the ₹20 seat booking charge is forfeited. Abusive behaviour towards operators, conductors or fellow passengers, or repeated no-shows, may lead to suspension of your account.",
      ],
      [
        "Ratings",
        "You may rate a completed trip once per booking (1–5 stars, plus whether you felt safe). Ratings are shown to the operator as an average. Ratings that abuse the system may be removed.",
      ],
      [
        "Trip changes by the operator",
        "An operator may change or cancel a trip. If your trip is cancelled by the operator, you will be notified in the app and your ₹20 seat booking charge will be refunded in full by ConfirmSeats as per the cancellation section above.",
      ],
      [
        "Our role",
        "ConfirmSeats is an intermediary. Operators are independent businesses, and the journey itself is provided by the operator. Beyond the refund set out above, ConfirmSeats is not liable for delays, vehicle condition, or the operator's conduct. To the extent permitted by law, ConfirmSeats' total liability for any claim relating to a booking is limited to the seat booking charge paid for that booking. Nothing in these terms limits liability that cannot be limited under Indian law.",
      ],
      [
        "Contact",
        "For questions about these terms, use Help & Support on confirmseats.in or email us at support@confirmseats.in. If you have a complaint or grievance about a booking, payment, refund or operator, raise it through Help & Support inside the app or by email at support@confirmseats.in with your booking ID. We will acknowledge your complaint and work to resolve it; for a dispute with an operator about the journey itself, we will help you contact the operator and review the booking record.",
      ],
    ],
  },
  privacy: {
    title: "Privacy Policy",
    intro:
      "This policy explains what personal information ConfirmSeats collects, how it is used, what is shared, and the choices you have. By using the Service you agree to this policy.",
    sections: [
      [
        "What we collect",
        "When you create an account and book, we collect your name, phone number, email address and password (stored hashed, never in plain text), your bookings and trips, ratings and support messages. If you add a profile photo, we store that photo; a driver photo provided for a trip may be shown on the trip card so passengers can recognise the driver. If you use Help & Support as a guest, we collect the name and phone number you enter and any photos you send in the chat. If you allow notifications, we store a push notification token for your device or browser. Operators additionally provide identity and licence details, an Aadhaar number (only the last 4 digits of the Aadhaar number are stored, and it is checked by the admin during operator approval), vehicle RC, permit, fitness and insurance details, and their UPI ID where applicable so payments can reach them. When you use Track Bus/Car we use your trip details and approximate device information to show the trip status.",
      ],
      [
        "How we use it",
        "Your information is used to run your bookings, verify operators, process payments, show your trips and tickets, provide safety and SOS features, answer support requests, improve the Service, and meet legal obligations.",
      ],
      [
        "What we share",
        "Your name and phone number are shared with the operator of your booked trip only, so they can identify you at boarding. The driver phone number for a trip is shown only to passengers booked on that trip. Payment details go to the payment processor for that payment. Vehicle registration numbers are checked against official or licensed vehicle databases for verification. We share information with authorities only when legally required. We do not sell your personal information to anyone.",
      ],
      [
        "RC verification results",
        "When a vehicle RC is verified, we store the verification result (verified or not, vehicle class, and whether the vehicle is commercial) — not the vehicle owner's personal details.",
      ],
      [
        "Document photos and AI/OCR services",
        "When an operator or driver uploads a driving licence or vehicle RC photo for verification, the photo (or the text read from it) may be sent to third-party OCR and AI services (such as OCR.space, Google Gemini, Google Vision and Groq) only to read the details printed on the document and fill the verification form. We do not sell this information, and it is not used for advertising. The document itself stays in access-controlled storage; only the operator and the ConfirmSeats admin can open it.",
      ],
      [
        "Live location, trip sharing and support chat",
        "Live GPS sharing starts only when the operator chooses to start it for an in-progress trip; it is never switched on automatically. While it is on, the operator phone location is shared only with passengers booked on that trip, and sharing stops when the operator stops it or the trip ends. If you create a trip share link, anyone who has the link can view the shared trip details until the link expires, which is no later than 72 hours after it is created. Photos sent in Help & Support chat are stored as files that can be opened by anyone who has the file link, so please do not send photos you would not want opened from a shared link.",
      ],
      [
        "Payment information",
        "ConfirmSeats does not collect or store your card number, CVV or net-banking credentials. Where a payment gateway partner is used, your payment is processed by that gateway under its own privacy policy, and we receive only the payment status and reference needed to confirm your booking. For manual UPI payments we store the UTR (transaction reference) you enter, the amount and the verification status, so the payment can be verified and refunded if needed. Never share your UPI PIN, OTP or card details with anyone claiming to be from ConfirmSeats.",
      ],
      [
        "Storage and security",
        "Data is stored with Firebase (Google Cloud) and protected by access controls. Passwords are never stored in plain text. Access to your data inside ConfirmSeats is limited to what is needed to run the Service and support you.",
      ],
      [
        "How long we keep it",
        "Booking records are kept while your account is active and as long as required by law or for accounting and safety records. You can delete your account and its associated personal data from your Profile in the app, or by email as explained on confirmseats.in/delete-account; booking and payment records must be retained for legal or accounting reasons even after deletion.",
      ],
      [
        "Your rights",
        "You can view and correct your profile details in the app, delete your account and its associated personal data from your Profile, and ask us to access, correct or delete your personal information through Help & Support or by email. You can withdraw consent by deleting your account — the Service will then no longer be available to you.",
      ],
      [
        "Children",
        "The Service is for users aged 18 and above. We do not knowingly collect personal information from children.",
      ],
      [
        "Cookies and analytics",
        "We use the session and security data needed to keep you signed in and the Service working. If you allow notifications, the push notification token mentioned above is used only to send ConfirmSeats notifications to that device or browser. We also use Google Analytics for Firebase to understand how the Service is used — page views, sessions, device and browser type, and approximate location. We do not send your name, phone number, email or booking details to Analytics, and we do not use third-party advertising trackers or sell your data. You can block analytics cookies in your browser settings; the Service will still work.",
      ],
      [
        "Changes and contact",
        "This policy may be updated from time to time; the updated policy applies from the date it is published in the app. Questions or grievances about your privacy can be raised through Help & Support inside the app or by email at support@confirmseats.in.",
      ],
    ],
  },
  disclaimer: {
    title: "Disclaimer",
    intro:
      "Please read this disclaimer carefully. It explains the limits of what ConfirmSeats provides and is responsible for.",
    sections: [
      [
        "ConfirmSeats is an intermediary",
        "ConfirmSeats is a technology platform that connects passengers with independent commercial car, taxi, cab and bus operators. It does not own, operate or control any vehicle, driver or conductor. The journey itself is provided by the operator, not by ConfirmSeats.",
      ],
      [
        "Accuracy of trip information",
        "Trip timings, routes, fares, seat availability and vehicle details are published by the operator and displayed as given. ConfirmSeats cannot guarantee that this information is complete, current or error-free, and the operator may change it.",
      ],
      [
        "Track Bus/Car and live location",
        "Track Bus/Car shows trip status based on the published schedule. When the operator starts live sharing for an in-progress trip, passengers booked on that trip can see the vehicle live location on a map. Live location depends on the operator phone, network and GPS signal, so it may be delayed, interrupted or unavailable, and the actual arrival time may differ from any estimate shown.",
      ],
      [
        "Verification is not a guarantee",
        "Operator and vehicle verification reflects database records and documents at the time of checking. It is not a guarantee of the vehicle's condition, safety, roadworthiness or legal compliance on the day of travel.",
      ],
      [
        "Travel at your own risk",
        "Travel is at your own risk. Follow the operator's safety instructions, board only at authorised stops, and keep your belongings safe — your luggage and valuables remain your own responsibility, and ConfirmSeats is not responsible for loss of or damage to them. Delays can happen because of traffic, weather, road conditions or vehicle issues, and arrival times are estimates only. In an emergency, call 112 first, then inform the operator and ConfirmSeats support. ConfirmSeats is not responsible for loss, injury or delay arising from the journey itself.",
      ],
      [
        "Payments to operators",
        "The operator full fare is paid directly to the operator at boarding; the ₹20 per passenger seat booking charge is paid to ConfirmSeats. Before paying by UPI, always confirm the UPI ID shown for that payment. ConfirmSeats is not responsible for payments made to a wrong UPI ID.",
      ],
      [
        "Limit of liability",
        "To the extent permitted by law, ConfirmSeats' liability for any booking is limited to the seat booking charge paid for that booking. ConfirmSeats is not liable for indirect or consequential losses, including missed connections or onward travel.",
      ],
      [
        "Contact and grievances",
        "If you have a complaint or grievance about a booking, payment, refund or operator, raise it through Help & Support inside the app or by email at support@confirmseats.in with your booking ID. We will acknowledge your complaint and work to resolve it; for a dispute with an operator about the journey itself, we will help you contact the operator and review the booking record.",
      ],
      [
        "Third-party content",
        "Content, links or information provided by operators or other third parties are their responsibility, not ConfirmSeats'.",
      ],
    ],
  },
};

export default function LegalDocContent({ doc, L = (s) => s }) {
  const d = DOCS[doc];
  if (!d) return null;
  return (
    <div className="space-y-4 text-xs text-slate-600 leading-relaxed">
      <h3 className="text-lg font-bold text-brand-navy">{L(d.title)}</h3>
      <p className="text-slate-400">{L(doc === "privacy" ? "Last updated: 23 December 2026" : "Last updated: 21 December 2026")}</p>
      <p>{L(d.intro)}</p>
      <p>{L("ConfirmSeats is a proprietorship owned by Raghavendra Nath Chaturvedi.")}</p>
      {d.sections.map(([heading, text], i) => (
        <div key={i}>
          <h4 className="font-bold text-slate-900 text-sm mb-1">
            {i + 1}. {L(heading)}
          </h4>
          <p>{L(text)}</p>
        </div>
      ))}
    </div>
  );
}
