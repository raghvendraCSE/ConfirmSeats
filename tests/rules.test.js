// ConfirmSeats — Firestore rules emulator tests (firestore.rules v2.6).
//
// Run with the emulator (needs Java, so this runs in CI, not on the dev VM):
//   npm run test:rules
//   -> firebase emulators:exec --only firestore 'node --test tests/rules.test.js'
//
// These tests exist because of the 12 Dec 2026 `manifestBookings` white
// screen: rules + code that are never exercised before deploy will break
// live. Keep adding a test whenever a rule changes.

import { describe, it, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
} from "@firebase/rules-unit-testing";
import {
  Timestamp,
  arrayUnion,
  deleteDoc,
  deleteField,
  doc,
  collection,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  runTransaction,
  serverTimestamp,
  writeBatch,
} from "firebase/firestore";

const RULES = readFileSync(new URL("../firestore.rules", import.meta.url), "utf8");
const PROJECT_ID = "confirmseat-rules-test";

const PASSENGER = { sub: "passenger1", email: "passenger@example.com", email_verified: true };
const PASSENGER2 = { sub: "passenger2", email: "passenger2@example.com", email_verified: true };
const OPERATOR = { sub: "op1", email: "op@example.com", email_verified: true };
const OPERATOR_PENDING = { sub: "op2", email: "op2@example.com", email_verified: true };
const ADMIN = { sub: "admin1", email: "admin@example.com", email_verified: true };
// Phase 4 (Dec 2026): a phone-OTP user has no email; the emulator token
// carries sign_in_provider 'phone' instead of email_verified.
const PHONE_USER = {
  sub: "phone1",
  phone_number: "+919876543210",
  firebase: { sign_in_provider: "phone" },
};

// --- Seed data (written with rules disabled) --------------------------------

const TRIP = {
  id: "TRIP1",
  vehicleId: "VEH1",
  operatorId: "op1",
  operatorName: "Op One",
  vehicleModel: "Bus",
  regNo: "UP32DE4356",
  originId: "LKO",
  destinationId: "GZP",
  departureTime: "08:00",
  estimatedArrivalTime: "14:00",
  date: "2026-12-20",
  farePerKm: 1.2,
  baseFare: 50,
  acceptedPaymentMethods: "CASH",
  status: "SCHEDULED",
  safetyInspectionCompleted: true,
};

const VEHICLE_APPROVED = {
  id: "VEH1",
  operatorId: "op1",
  operatorName: "Op One",
  regNo: "UP32DE4356",
  category: "BUS",
  model: "Bus",
  year: 2022,
  approvedCapacity: 16,
  capacity: 16,
  layoutType: "2x2",
  documents: {},
  status: "APPROVED",
  rating: 0,
  submittedAt: "2026-12-01 10:00",
};

const VEHICLE_PENDING = {
  ...VEHICLE_APPROVED,
  id: "VEH2",
  regNo: "UP32AA1111",
  status: "PENDING",
};

function validBooking(overrides = {}) {
  return {
    passengerId: "passenger1",
    operatorId: "op1",
    tripId: "TRIP1",
    vehicleId: "VEH1",
    passengerName: "Test Passenger",
    passengerPhone: "9876543210",
    passengerEmail: "passenger@example.com",
    seats: [1],
    originId: "LKO",
    destinationId: "GZP",
    originSeq: 1,
    destSeq: 9,
    // LKO->GZP: 340 km x 1.2 = 408, rounded to 410 (fare rules
    // recompute this from the trip doc; keep in sync with TRIP).
    totalFare: 410,
    operatorFare: 410,
    advancePaid: 20,
    platformFee: 20,
    totalPayable: 430,
    balanceDue: 410,
    paymentStatus: "ADVANCE_PAID",
    balanceStatus: "PENDING",
    balanceMethod: "ON_BOARD",
    operatorReportedCollected: false,
    bookingTime: "2026-12-20 08:00",
    groupSize: 1,
    razorpayPaymentId: "pay_test123456",
    paymentMode: "RAZORPAY",
    status: "CONFIRMED",
    utr: "",
    cashCollected: false,
    // Phase 4 (Dec 2026): reschedule link — "" normally; the rules require
    // this field on EVERY new booking (hasAll in validNewBooking).
    rescheduledFrom: "",
    id: "CS-TEST1",
    updatedAt: serverTimestamp(),
    ...overrides,
  };
}

function seatMapFor(bookingId) {
  return {
    tripId: "TRIP1",
    claims: { "1_1": bookingId, "1_2": bookingId, "1_3": bookingId, "1_4": bookingId, "1_5": bookingId, "1_6": bookingId, "1_7": bookingId, "1_8": bookingId },
    lastBookingId: bookingId,
    updatedAt: serverTimestamp(),
  };
}

// Every seat-segment claim key of a booking, mirroring seatClaimKeys()
// in src/lib/coreLogic.ts (originSeq/destSeq are already min/max, so a
// reverse-direction booking claims the same units).
function claimsFor(booking) {
  const claims = {};
  for (const seat of booking.seats) {
    for (let unit = booking.originSeq; unit < booking.destSeq; unit += 1) {
      claims[`${seat}_${unit}`] = booking.id;
    }
  }
  return claims;
}

// A booking + its seatMap claims must be written in ONE transaction:
// validNewBooking reads the seatMap with getAfter(), and validSeatMapWrite
// reads the booking with getAfter().
async function createBookingTx(db, booking) {
  return runTransaction(db, async (tx) => {
    tx.set(doc(db, "bookings", booking.id), booking);
    tx.set(doc(db, "seatMaps", booking.tripId), {
      tripId: booking.tripId,
      claims: claimsFor(booking),
      lastBookingId: booking.id,
      updatedAt: serverTimestamp(),
    });
  });
}

let testEnv;

before(async () => {
  const hostPort = (process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8080").split(":");
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: { rules: RULES, host: hostPort[0], port: Number(hostPort[1]) },
  });
});

after(async () => {
  if (testEnv) await testEnv.cleanup();
});

beforeEach(async () => {
  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, "trips", "TRIP1"), TRIP);
    await setDoc(doc(db, "trips", "TRIP2"), { ...TRIP, id: "TRIP2", operatorId: "op2" });
    await setDoc(doc(db, "livePositions", "TRIP1"), {
      tripId: "TRIP1",
      operatorId: "op1",
      lat: 26.9,
      lng: 81.2,
      speedKmph: 55,
      heading: 90,
      status: "LIVE",
      passengerIds: ["passenger1"],
      updatedAt: serverTimestamp(),
    });
    // Family live-trip sharing (13 Dec 2026): TRIP3 has a live, valid
    // share; TRIP4's share is expired. TRIP1 deliberately has NO share,
    // so the "guest cannot read a live position" test below keeps
    // passing.
    await setDoc(doc(db, "livePositions", "TRIP3"), {
      tripId: "TRIP3",
      operatorId: "op1",
      lat: 26.9,
      lng: 81.2,
      speedKmph: 55,
      heading: 90,
      status: "LIVE",
      passengerIds: ["passenger1"],
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, "tripShares", "TRIP3"), {
      tripId: "TRIP3",
      shareId: "share-trip3-secret",
      createdBy: "passenger1",
      createdAt: serverTimestamp(),
      expiresAt: Timestamp.fromDate(new Date(Date.now() + 24 * 60 * 60 * 1000)),
    });
    await setDoc(doc(db, "livePositions", "TRIP4"), {
      tripId: "TRIP4",
      operatorId: "op1",
      lat: 26.9,
      lng: 81.2,
      speedKmph: 55,
      heading: 90,
      status: "LIVE",
      passengerIds: ["passenger1"],
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, "tripShares", "TRIP4"), {
      tripId: "TRIP4",
      shareId: "share-trip4-secret",
      createdBy: "passenger1",
      createdAt: serverTimestamp(),
      expiresAt: Timestamp.fromDate(new Date(Date.now() - 60 * 60 * 1000)),
    });
    await setDoc(doc(db, "vehicles", "VEH1"), VEHICLE_APPROVED);
    await setDoc(doc(db, "vehicles", "VEH2"), {
      ...VEHICLE_PENDING,
      documents: { rc: "UPLOADED", fitness: "NOT_UPLOADED", permit: "NOT_UPLOADED", insurance: "NOT_UPLOADED" },
    });
    await setDoc(doc(db, "vehicleDocuments", "VEH2"), {
      operatorId: "op1",
      documentUrls: { rc: "https://storage.example/rc.jpg" },
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, "operatorStatus", "op1"), {
      operatorId: "op1",
      activeUntil: Date.now() + 24 * 60 * 60 * 1000,
      businessName: "Op One",
    });
    await setDoc(doc(db, "operatorApplications", "op1"), {
      operatorId: "op1",
      status: "APPROVED",
    });
    await setDoc(doc(db, "operatorApplications", "op2"), {
      operatorId: "op2",
      status: "PENDING",
    });
    await setDoc(doc(db, "admins", "admin1"), { enabled: true });
    // Default seed: Razorpay live, so existing RAZORPAY booking tests pass.
    // The test-mode guard test removes this doc.
    await setDoc(doc(db, "paymentsConfig", "public"), { mode: "live" });
    await setDoc(doc(db, "bookings", "CS-SEED"), validBooking({ id: "CS-SEED" }));
  });
});

describe("guests (signed out)", () => {
  it("can list trips", async () => {
    const db = testEnv.unauthenticatedContext().firestore();
    await assertSucceeds(getDocs(collection(db, "trips")));
  });

  it("can list vehicles", async () => {
    const db = testEnv.unauthenticatedContext().firestore();
    await assertSucceeds(getDocs(collection(db, "vehicles")));
  });

  it("cannot read a booking", async () => {
    const db = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(db, "bookings", "CS-SEED")));
  });

  it("cannot list bookings", async () => {
    const db = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDocs(collection(db, "bookings")));
  });

  it("cannot create a booking", async () => {
    const db = testEnv.unauthenticatedContext().firestore();
    await assertFails(setDoc(doc(db, "bookings", "CS-GUEST"), validBooking({ id: "CS-GUEST" })));
  });
});

describe("bookings (verified passenger)", () => {
  it("can create a valid RAZORPAY booking with its seat claims", async () => {
    const db = testEnv.authenticatedContext(PASSENGER.sub, PASSENGER).firestore();
    await assertSucceeds(createBookingTx(db, validBooking()));
  });

  // Audit point C (20 Dec 2026): seat claims are enforced key by key,
  // not just count + first + last. A hand-crafted client that skips a
  // middle segment key and pads the count with a bogus key must fail,
  // or the same seat could be sold again on the middle segment.
  it("rejects a booking that skips a middle seat-claim key", async () => {
    const db = testEnv.authenticatedContext(PASSENGER.sub, PASSENGER).firestore();
    const booking = validBooking({ destinationId: "GKP", destSeq: 6, totalFare: 330, operatorFare: 330, balanceDue: 330, totalPayable: 350 }); // seat 1, units 1,2,3,4,5
    await assertFails(runTransaction(db, async (tx) => {
      tx.set(doc(db, "bookings", booking.id), booking);
      tx.set(doc(db, "seatMaps", booking.tripId), {
        tripId: booking.tripId,
        // First and last keys present, count correct (5) — but 1_2 is
        // missing and 9_0 is bogus padding.
        claims: { "1_1": booking.id, "1_3": booking.id, "1_4": booking.id, "1_5": booking.id, "9_0": booking.id },
        lastBookingId: booking.id,
        updatedAt: serverTimestamp(),
      });
    }));
  });

  it("multi-seat multi-segment and reverse bookings claim every key", async () => {
    const db = testEnv.authenticatedContext(PASSENGER.sub, PASSENGER).firestore();
    // Two seats over five segment units: 10 claim keys.
    await assertSucceeds(createBookingTx(db, validBooking({
      seats: [1, 2], groupSize: 2, destinationId: "GKP", destSeq: 6,
      totalFare: 660, operatorFare: 660, balanceDue: 660,
      advancePaid: 40, platformFee: 40, totalPayable: 700,
    })));
  });

  it("reverse-direction booking (seq already min/max) succeeds", async () => {
    // A wapsi booking rides a wapsi trip (Ghazipur -> Lucknow);
    // originSeq/destSeq are stored min/max (1..9), so the claim units
    // are 1..8 exactly like the outward trip.
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "trips", "TRIP-REV"), {
        ...TRIP, id: "TRIP-REV", originId: "GZP", destinationId: "LKO",
      });
    });
    const db = testEnv.authenticatedContext(PASSENGER.sub, PASSENGER).firestore();
    await assertSucceeds(createBookingTx(db, validBooking({
      id: "CS-REV1", tripId: "TRIP-REV", seats: [3],
      originId: "GZP", destinationId: "LKO",
      originSeq: 1, destSeq: 9,
    })));
  });

  it("same seat cannot be re-sold on a middle segment, but can after drop", async () => {
    const db = testEnv.authenticatedContext(PASSENGER.sub, PASSENGER).firestore();
    // Seat 1 sold for units 1,2,3,4,5 (Lucknow -> Gorakhpur span).
    await assertSucceeds(createBookingTx(db, validBooking({ destinationId: "GKP", destSeq: 6, totalFare: 330, operatorFare: 330, balanceDue: 330, totalPayable: 350 })));

    const db2 = testEnv.authenticatedContext(PASSENGER2.sub, PASSENGER2).firestore();
    const base2 = {
      passengerId: PASSENGER2.sub,
      passengerEmail: PASSENGER2.email,
    };
    // Middle segment only (unit 3): the seat is already claimed there.
    const middle = validBooking({
      ...base2, id: "CS-MID1", originId: "AYD", destinationId: "AZM",
      originSeq: 3, destSeq: 5,
      totalFare: 160, operatorFare: 160, balanceDue: 160, totalPayable: 180,
    });
    await assertFails(runTransaction(db2, async (tx) => {
      tx.set(doc(db2, "bookings", middle.id), middle);
      tx.update(doc(db2, "seatMaps", middle.tripId), {
        "claims.1_3": middle.id,
        lastBookingId: middle.id,
        updatedAt: serverTimestamp(),
      });
    }));
    // After the first passenger's drop (unit 6): the same seat is free.
    const after = validBooking({
      ...base2, id: "CS-AFT1", originId: "GKP", destinationId: "MAU",
      originSeq: 6, destSeq: 7,
      totalFare: 50, operatorFare: 50, balanceDue: 50, totalPayable: 70,
    });
    await assertSucceeds(runTransaction(db2, async (tx) => {
      tx.set(doc(db2, "bookings", after.id), after);
      tx.update(doc(db2, "seatMaps", after.tripId), {
        "claims.1_6": after.id,
        lastBookingId: after.id,
        updatedAt: serverTimestamp(),
      });
    }));
  });

  it("cancel release must remove exactly its own claim keys", async () => {
    const db = testEnv.authenticatedContext(PASSENGER.sub, PASSENGER).firestore();
    const booking = validBooking({ destinationId: "GKP", destSeq: 6, totalFare: 330, operatorFare: 330, balanceDue: 330, totalPayable: 350 }); // claims 1_1,1_2,1_3,1_4,1_5
    await assertSucceeds(createBookingTx(db, booking));
    // Another booking's claim sits beside it.
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), "seatMaps", "TRIP1"), {
        "claims.2_1": "CS-OTHER",
      });
    });
    const cancelTx = (keys) => runTransaction(db, async (tx) => {
      tx.update(doc(db, "bookings", booking.id), {
        status: "CANCELLED", refundAmount: 10, updatedAt: serverTimestamp(),
      });
      const release = { lastBookingId: booking.id, updatedAt: serverTimestamp() };
      for (const key of keys) release[`claims.${key}`] = deleteField();
      tx.update(doc(db, "seatMaps", "TRIP1"), release);
    });
    // Keeping the middle key and freeing the other booking's key
    // instead: same count, first/last removed — must fail.
    await assertFails(cancelTx(["1_1", "1_3", "1_4", "1_5", "2_1"]));
    // Honest release of exactly its own five keys succeeds.
    await assertSucceeds(cancelTx(["1_1", "1_2", "1_3", "1_4", "1_5"]));
  });

  it("test mode: non-admin RAZORPAY blocked, admin-UPI works, CASH rejected", async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const { deleteDoc } = await import("firebase/firestore");
      await deleteDoc(doc(ctx.firestore(), "paymentsConfig", "public"));
    });
    const db = testEnv.authenticatedContext(PASSENGER.sub, PASSENGER).firestore();
    await assertFails(createBookingTx(db, validBooking()));
    // No booking without the ₹20 fee online: pure CASH is rejected.
    await assertFails(createBookingTx(db, validBooking({
      paymentMode: "CASH", paymentStatus: "PENDING", razorpayPaymentId: null,
    })));
    // Admin-UPI: fee to ConfirmSeats, UTR claimed once site-wide.
    const upiBooking = validBooking({
      paymentMode: "UPI_MANUAL", paymentStatus: "PENDING",
      razorpayPaymentId: null, status: "PENDING_VERIFICATION",
      utr: "UTR123456",
    });
    await assertSucceeds(runTransaction(db, async (tx) => {
      tx.set(doc(db, "bookings", upiBooking.id), upiBooking);
      tx.set(doc(db, "seatMaps", upiBooking.tripId), seatMapFor(upiBooking.id));
      tx.set(doc(db, "utrClaims", "CONFIRMSEATS_UTR123456"), {
        utr: "UTR123456", operatorId: "CONFIRMSEATS",
        bookingId: upiBooking.id, createdAt: serverTimestamp(),
      });
    }));
  });

  it("rejects a booking with the wrong advancePaid (must be 20 x seats)", async () => {
    const db = testEnv.authenticatedContext(PASSENGER.sub, PASSENGER).firestore();
    await assertFails(createBookingTx(db, validBooking({ advancePaid: 10, platformFee: 10, totalPayable: 470 })));
  });

  it("rejects a RAZORPAY booking whose status is not CONFIRMED", async () => {
    const db = testEnv.authenticatedContext(PASSENGER.sub, PASSENGER).firestore();
    await assertFails(createBookingTx(db, validBooking({ status: "PENDING" })));
  });

  it("rejects a RAZORPAY booking with a fake payment id", async () => {
    const db = testEnv.authenticatedContext(PASSENGER.sub, PASSENGER).firestore();
    await assertFails(createBookingTx(db, validBooking({ razorpayPaymentId: "not-a-pay-id" })));
  });

  it("rejects a booking whose balanceDue is not the operator full fare", async () => {
    const db = testEnv.authenticatedContext(PASSENGER.sub, PASSENGER).firestore();
    await assertFails(createBookingTx(db, validBooking({ balanceDue: 440 })));
  });

  // Fare integrity (20 Dec 2026): totalFare is recomputed in the rules
  // from the trip doc (segment km x farePerKm, nearest ₹10,
  // x seats). A hand-crafted client writing fare 0 — or any fare other
  // than the trip's real fare — must fail, or the operator is unpaid
  // at boarding.
  it("rejects a booking with totalFare 0 or an invented fare", async () => {
    const db = testEnv.authenticatedContext(PASSENGER.sub, PASSENGER).firestore();
    await assertFails(createBookingTx(db, validBooking({
      totalFare: 0, operatorFare: 0, balanceDue: 0, totalPayable: 20,
    })));
    await assertFails(createBookingTx(db, validBooking({
      totalFare: 100, operatorFare: 100, balanceDue: 100, totalPayable: 120,
    })));
    await assertFails(createBookingTx(db, validBooking({
      totalFare: 9990, operatorFare: 9990, balanceDue: 9990, totalPayable: 10010,
    })));
  });

  it("segment fare succeeds (Ayodhya -> Ghazipur on a Lucknow trip)", async () => {
    const db = testEnv.authenticatedContext(PASSENGER.sub, PASSENGER).firestore();
    // 205 km x 1.2 = 246 -> 250.
    await assertSucceeds(createBookingTx(db, validBooking({
      id: "CS-SEG1", originId: "AYD", originSeq: 3,
      totalFare: 250, operatorFare: 250, balanceDue: 250, totalPayable: 270,
    })));
  });

  it("Sultanpur segment succeeds both directions (22 Dec 2026)", async () => {
    const db = testEnv.authenticatedContext(PASSENGER.sub, PASSENGER).firestore();
    // Lucknow -> Sultanpur: 122 km x 1.2 = 146.4 -> 150, seq 1..2.
    await assertSucceeds(createBookingTx(db, validBooking({
      id: "CS-SLN1", destinationId: "SLN", destSeq: 2,
      totalFare: 150, operatorFare: 150, balanceDue: 150, totalPayable: 170,
    })));
    // Wapsi Sultanpur -> Lucknow on a return trip, seq stored min/max.
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "trips", "TRIP-SLN-REV"), {
        ...TRIP, id: "TRIP-SLN-REV", originId: "SLN", destinationId: "LKO",
      });
    });
    await assertSucceeds(createBookingTx(db, validBooking({
      id: "CS-SLN2", tripId: "TRIP-SLN-REV", seats: [2],
      originId: "SLN", destinationId: "LKO", originSeq: 1, destSeq: 2,
      totalFare: 150, operatorFare: 150, balanceDue: 150, totalPayable: 170,
    })));
  });

  it("Ambedkar Nagar segment succeeds both directions (22 Dec 2026)", async () => {
    const db = testEnv.authenticatedContext(PASSENGER.sub, PASSENGER).firestore();
    // Lucknow -> Ambedkar Nagar: 161 km x 1.2 = 193.2 -> 190, seq 1..4.
    await assertSucceeds(createBookingTx(db, validBooking({
      id: "CS-ABN1", destinationId: "ABN", destSeq: 4,
      totalFare: 190, operatorFare: 190, balanceDue: 190, totalPayable: 210,
    })));
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "trips", "TRIP-ABN-REV"), {
        ...TRIP, id: "TRIP-ABN-REV", originId: "ABN", destinationId: "LKO",
      });
    });
    await assertSucceeds(createBookingTx(db, validBooking({
      id: "CS-ABN2", tripId: "TRIP-ABN-REV", seats: [2],
      originId: "ABN", destinationId: "LKO", originSeq: 1, destSeq: 4,
      totalFare: 190, operatorFare: 190, balanceDue: 190, totalPayable: 210,
    })));
  });

  it("Bahraich segment succeeds both directions (22 Dec 2026)", async () => {
    const db = testEnv.authenticatedContext(PASSENGER.sub, PASSENGER).firestore();
    // Lucknow -> Bahraich branch trip: 128 km x 1.2 = 153.6 -> 150,
    // seq stored min/max 0..1 (Bahraich is sequence 0, before Lucknow).
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const adminDb = ctx.firestore();
      await setDoc(doc(adminDb, "trips", "TRIP-BHR"), {
        ...TRIP, id: "TRIP-BHR", originId: "LKO", destinationId: "BHR",
      });
      await setDoc(doc(adminDb, "trips", "TRIP-BHR-REV"), {
        ...TRIP, id: "TRIP-BHR-REV", originId: "BHR", destinationId: "LKO",
      });
    });
    await assertSucceeds(createBookingTx(db, validBooking({
      id: "CS-BHR1", tripId: "TRIP-BHR", destinationId: "BHR",
      originSeq: 0, destSeq: 1,
      totalFare: 150, operatorFare: 150, balanceDue: 150, totalPayable: 170,
    })));
    await assertSucceeds(createBookingTx(db, validBooking({
      id: "CS-BHR2", tripId: "TRIP-BHR-REV", seats: [2],
      originId: "BHR", destinationId: "LKO", originSeq: 0, destSeq: 1,
      totalFare: 150, operatorFare: 150, balanceDue: 150, totalPayable: 170,
    })));
  });

  it("whole-car fare succeeds (every seat at the per-seat fare)", async () => {
    const db = testEnv.authenticatedContext(PASSENGER.sub, PASSENGER).firestore();
    // Whole car = every seat at the normal per-seat fare (4 x 410).
    await assertSucceeds(createBookingTx(db, validBooking({
      id: "CS-WHOLE1", seats: [1, 2, 3, 4], groupSize: 4,
      totalFare: 1640, operatorFare: 1640, balanceDue: 1640,
      advancePaid: 80, platformFee: 80, totalPayable: 1720,
    })));
  });

  it("seq/id mismatch, unknown stop, wrong direction, beyond trip", async () => {
    const db = testEnv.authenticatedContext(PASSENGER.sub, PASSENGER).firestore();
    // Seq numbers that do not match the stop ids are refused.
    await assertFails(createBookingTx(db, validBooking({
      id: "CS-BADSEQ", seats: [6], originSeq: 0, destSeq: 3,
    })));
    // Unknown/legacy stop id is refused.
    await assertFails(createBookingTx(db, validBooking({
      id: "CS-BADSTOP", seats: [6], destinationId: "TND",
    })));
    // Reverse direction on an outward trip is refused (the trip runs
    // Lucknow -> Ghazipur; this booking claims Ghazipur -> Lucknow).
    await assertFails(createBookingTx(db, validBooking({
      id: "CS-WRONGDIR", seats: [6], originId: "GZP", destinationId: "LKO",
    })));
    // Beyond the trip's destination is refused.
    await assertFails(createBookingTx(db, validBooking({
      id: "CS-BEYOND", seats: [6], destinationId: "BUI", destSeq: 10,
      totalFare: 460, operatorFare: 460, balanceDue: 460, totalPayable: 480,
    })));
  });

  it("operator cannot confirm a UPI fee; admin can", async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "bookings", "CS-PENDING"), validBooking({
        id: "CS-PENDING", paymentMode: "UPI_MANUAL", paymentStatus: "PENDING",
        razorpayPaymentId: null, status: "PENDING_VERIFICATION", utr: "UTR999999",
      }));
    });
    const opDb = testEnv.authenticatedContext(OPERATOR.sub, OPERATOR).firestore();
    await assertFails(updateDoc(doc(opDb, "bookings", "CS-PENDING"), {
      status: "CONFIRMED", paymentStatus: "ADVANCE_PAID", updatedAt: serverTimestamp(),
    }));
    const adminDb = testEnv.authenticatedContext(ADMIN.sub, ADMIN).firestore();
    await assertSucceeds(updateDoc(doc(adminDb, "bookings", "CS-PENDING"), {
      status: "CONFIRMED", paymentStatus: "ADVANCE_PAID", updatedAt: serverTimestamp(),
    }));
  });

  it("no new tripPayments records", async () => {
    const db = testEnv.authenticatedContext(OPERATOR.sub, OPERATOR).firestore();
    await assertFails(setDoc(doc(db, "tripPayments", "pay_x_TRIP1"), {
      tripId: "TRIP1", operatorId: "op1", amount: 49, paymentId: "pay_x",
      publishAttemptId: "pub_1", status: "PAID", createdAt: serverTimestamp(),
    }));
  });
});

describe("trips (operators)", () => {
  function newTrip(overrides = {}) {
    return {
      id: "TRIP2",
      vehicleId: "VEH1",
      operatorId: "op1",
      operatorName: "Op One",
      vehicleModel: "Bus",
      regNo: "UP32DE4356",
      originId: "LKO",
      destinationId: "GZP",
      departureTime: "09:00",
      estimatedArrivalTime: "15:00",
      date: "2026-12-21",
      farePerKm: 1.2,
      baseFare: 50,
      acceptedPaymentMethods: "CASH",
      status: "SCHEDULED",
      safetyInspectionCompleted: true,
      ...overrides,
    };
  }

  it("approved operator can create a trip on their APPROVED vehicle", async () => {
    const db = testEnv.authenticatedContext(OPERATOR.sub, OPERATOR).firestore();
    // NOTE: TRIP2 is already seeded (operatorId op2), so a setDoc there is
    // evaluated as an UPDATE, not a create — use a fresh id for the create.
    await assertSucceeds(setDoc(doc(db, "trips", "TRIP3"), newTrip({ id: "TRIP3" })));
  });

  it("operator without an APPROVED application cannot create a trip", async () => {
    const db = testEnv.authenticatedContext(OPERATOR_PENDING.sub, OPERATOR_PENDING).firestore();
    await assertFails(
      setDoc(doc(db, "trips", "TRIP2"), newTrip({ operatorId: "op2" })),
    );
  });

  it("approved operator cannot create a trip on a PENDING (unapproved) vehicle", async () => {
    const db = testEnv.authenticatedContext(OPERATOR.sub, OPERATOR).firestore();
    await assertFails(
      setDoc(doc(db, "trips", "TRIP2"), newTrip({ vehicleId: "VEH2", regNo: "UP32AA1111" })),
    );
  });

  it("operator cannot create a trip for another operator", async () => {
    const db = testEnv.authenticatedContext(OPERATOR.sub, OPERATOR).firestore();
    await assertFails(
      setDoc(doc(db, "trips", "TRIP2"), newTrip({ operatorId: "op2" })),
    );
  });
});

describe("admin-only rules", () => {
  it("non-admin cannot approve an operator application", async () => {
    const db = testEnv.authenticatedContext(OPERATOR.sub, OPERATOR).firestore();
    await assertFails(updateDoc(doc(db, "operatorApplications", "op2"), { status: "APPROVED" }));
  });

  it("admin can approve an operator application", async () => {
    const db = testEnv.authenticatedContext(ADMIN.sub, ADMIN).firestore();
    await assertSucceeds(updateDoc(doc(db, "operatorApplications", "op2"), { status: "APPROVED", reviewedBy: "admin1" }));
  });

  it("non-admin cannot write config/payment", async () => {
    const db = testEnv.authenticatedContext(OPERATOR.sub, OPERATOR).firestore();
    await assertFails(setDoc(doc(db, "config", "payment"), { adminUpiId: "x@okhdfc" }));
  });

  it("admin can write config/payment", async () => {
    const db = testEnv.authenticatedContext(ADMIN.sub, ADMIN).firestore();
    await assertSucceeds(setDoc(doc(db, "config", "payment"), { adminUpiId: "x@okhdfc" }));
  });

  it("non-admin cannot create an admins doc", async () => {
    const db = testEnv.authenticatedContext(OPERATOR.sub, OPERATOR).firestore();
    await assertFails(setDoc(doc(db, "admins", "op1"), { enabled: true }));
  });
});

describe("livePositions — real GPS (Phase 5)", () => {
  function livePosition(overrides = {}) {
    return {
      tripId: "TRIP1",
      operatorId: "op1",
      lat: 26.9,
      lng: 81.2,
      speedKmph: 55,
      heading: 90,
      status: "LIVE",
      passengerIds: ["passenger1"],
      updatedAt: serverTimestamp(),
      ...overrides,
    };
  }

  it("operator can write their own trip's live position", async () => {
    const db = testEnv.authenticatedContext(OPERATOR.sub, OPERATOR).firestore();
    await assertSucceeds(setDoc(doc(db, "livePositions", "TRIP1"), livePosition()));
  });

  it("operator cannot write a live position for another operator's trip", async () => {
    const db = testEnv.authenticatedContext(OPERATOR.sub, OPERATOR).firestore();
    await assertFails(
      setDoc(doc(db, "livePositions", "TRIP2"), livePosition({ tripId: "TRIP2" })),
    );
  });

  it("passenger with a booking on the trip can read its live position", async () => {
    const db = testEnv.authenticatedContext(PASSENGER.sub, PASSENGER).firestore();
    await assertSucceeds(getDoc(doc(db, "livePositions", "TRIP1")));
  });

  it("passenger without a booking on the trip cannot read its live position", async () => {
    const db = testEnv.authenticatedContext(PASSENGER2.sub, PASSENGER2).firestore();
    await assertFails(getDoc(doc(db, "livePositions", "TRIP1")));
  });

  it("passenger cannot write a live position", async () => {
    const db = testEnv.authenticatedContext(PASSENGER.sub, PASSENGER).firestore();
    await assertFails(setDoc(doc(db, "livePositions", "TRIP1"), livePosition()));
  });

  it("guest cannot read a live position", async () => {
    const db = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(db, "livePositions", "TRIP1")));
  });

  it("operator cannot write a live position with an out-of-range latitude", async () => {
    const db = testEnv.authenticatedContext(OPERATOR.sub, OPERATOR).firestore();
    await assertFails(setDoc(doc(db, "livePositions", "TRIP1"), livePosition({ lat: 120 })));
  });
});

describe("family live-trip sharing + push tokens (13 Dec 2026)", () => {
  function validShare(overrides = {}) {
    return {
      tripId: "TRIP1",
      shareId: "share-trip1-secret",
      createdBy: "passenger1",
      createdAt: serverTimestamp(),
      expiresAt: Timestamp.fromDate(new Date(Date.now() + 24 * 60 * 60 * 1000)),
      ...overrides,
    };
  }

  it("guest can read a tripShares doc (the shareId in the link is the secret)", async () => {
    const db = testEnv.unauthenticatedContext().firestore();
    await assertSucceeds(getDoc(doc(db, "tripShares", "TRIP3")));
  });

  it("guest cannot list tripShares", async () => {
    const db = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDocs(collection(db, "tripShares")));
  });

  it("passenger can create a share for a trip", async () => {
    const db = testEnv.authenticatedContext(PASSENGER.sub, PASSENGER).firestore();
    await assertSucceeds(setDoc(doc(db, "tripShares", "TRIP1"), validShare()));
  });

  it("passenger cannot create a share as another user", async () => {
    const db = testEnv.authenticatedContext(PASSENGER.sub, PASSENGER).firestore();
    await assertFails(
      setDoc(doc(db, "tripShares", "TRIP1"), validShare({ createdBy: "passenger2" })),
    );
  });

  it("guest cannot create a share", async () => {
    const db = testEnv.unauthenticatedContext().firestore();
    await assertFails(setDoc(doc(db, "tripShares", "TRIP1"), validShare()));
  });

  it("creator can stop sharing (delete their share)", async () => {
    const db = testEnv.authenticatedContext(PASSENGER.sub, PASSENGER).firestore();
    await assertSucceeds(deleteDoc(doc(db, "tripShares", "TRIP3")));
  });

  it("another passenger cannot stop someone else's sharing", async () => {
    const db = testEnv.authenticatedContext(PASSENGER2.sub, PASSENGER2).firestore();
    await assertFails(deleteDoc(doc(db, "tripShares", "TRIP3")));
  });

  it("guest can read a live position while its share is valid", async () => {
    const db = testEnv.unauthenticatedContext().firestore();
    await assertSucceeds(getDoc(doc(db, "livePositions", "TRIP3")));
  });

  it("guest cannot read a live position once its share has expired", async () => {
    const db = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(db, "livePositions", "TRIP4")));
  });

  it("owner can save their own push token, others cannot", async () => {
    const ownerDb = testEnv.authenticatedContext(PASSENGER.sub, PASSENGER).firestore();
    await assertSucceeds(
      setDoc(doc(ownerDb, "fcmTokens", "passenger1"), {
        tokens: ["token-abc"],
        platform: "web",
        updatedAt: serverTimestamp(),
      }),
    );
    await assertSucceeds(getDoc(doc(ownerDb, "fcmTokens", "passenger1")));
    const otherDb = testEnv.authenticatedContext(PASSENGER2.sub, PASSENGER2).firestore();
    await assertFails(
      setDoc(doc(otherDb, "fcmTokens", "passenger1"), {
        tokens: ["token-xyz"],
        platform: "web",
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(getDoc(doc(otherDb, "fcmTokens", "passenger1")));
  });

  it("guest cannot read or write push tokens", async () => {
    const db = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(db, "fcmTokens", "passenger1")));
    await assertFails(
      setDoc(doc(db, "fcmTokens", "passenger1"), {
        tokens: ["token-abc"],
        platform: "web",
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it("operator can register a vehicle with a colour", async () => {
    const db = testEnv.authenticatedContext(OPERATOR.sub, OPERATOR).firestore();
    await assertSucceeds(
      setDoc(
        doc(db, "vehicles", "VEH3"),
        { ...VEHICLE_PENDING, id: "VEH3", regNo: "UP32AA2222", colour: "White" },
      ),
    );
  });

  it("operator can publish a trip snapshotting the vehicle colour", async () => {
    const db = testEnv.authenticatedContext(OPERATOR.sub, OPERATOR).firestore();
    await assertSucceeds(
      setDoc(
        doc(db, "trips", "TRIP9"),
        { ...TRIP, id: "TRIP9", vehicleColour: "White" },
      ),
    );
  });

  it("operator can write a lastChange notice with a time/fare edit", async () => {
    const db = testEnv.authenticatedContext(OPERATOR.sub, OPERATOR).firestore();
    await assertSucceeds(
      updateDoc(doc(db, "trips", "TRIP1"), {
        departureTime: "09:00",
        baseFare: 60,
        lastChange: {
          type: "time",
          message: "Departure time changed to 09:00",
          at: serverTimestamp(),
        },
      }),
    );
  });

  it("operator cannot write a lastChange notice with a bad type", async () => {
    const db = testEnv.authenticatedContext(OPERATOR.sub, OPERATOR).firestore();
    await assertFails(
      updateDoc(doc(db, "trips", "TRIP1"), {
        departureTime: "09:00",
        lastChange: {
          type: "bogus",
          message: "Departure time changed to 09:00",
          at: serverTimestamp(),
        },
      }),
    );
  });
});

describe("QR boarding check-in (Phase 5)", () => {
  function checkInUpdate(overrides = {}) {
    return {
      checkedIn: true,
      checkedInAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      ...overrides,
    };
  }

  it("operator can mark their own CONFIRMED booking checked-in", async () => {
    const db = testEnv.authenticatedContext(OPERATOR.sub, OPERATOR).firestore();
    await assertSucceeds(updateDoc(doc(db, "bookings", "CS-SEED"), checkInUpdate()));
  });

  it("passenger cannot mark a booking checked-in", async () => {
    const db = testEnv.authenticatedContext(PASSENGER.sub, PASSENGER).firestore();
    await assertFails(updateDoc(doc(db, "bookings", "CS-SEED"), checkInUpdate()));
  });

  it("operator cannot change anything else through the check-in update", async () => {
    const db = testEnv.authenticatedContext(OPERATOR.sub, OPERATOR).firestore();
    await assertFails(
      updateDoc(doc(db, "bookings", "CS-SEED"), checkInUpdate({ totalFare: 1 })),
    );
  });
});

describe("phone OTP users + reschedule (Phase 4)", () => {
  it("phone user can create their users profile", async () => {
    const db = testEnv.authenticatedContext(PHONE_USER.sub, PHONE_USER).firestore();
    await assertSucceeds(
      setDoc(doc(db, "users", "phone1"), {
        phone: "+919876543210",
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it("phone user can create a valid booking", async () => {
    const db = testEnv.authenticatedContext(PHONE_USER.sub, PHONE_USER).firestore();
    await assertSucceeds(
      createBookingTx(
        db,
        validBooking({
          id: "CS-PHONE1",
          passengerId: "phone1",
          passengerPhone: "+919876543210",
        }),
      ),
    );
  });

  it("phone user can create a PENDING operator application (admin still approves)", async () => {
    const db = testEnv.authenticatedContext(PHONE_USER.sub, PHONE_USER).firestore();
    await assertSucceeds(
      setDoc(doc(db, "operatorApplications", "phone1"), {
        uid: "phone1",
        fullName: "Phone User",
        email: "",
        phone: "9876543210",
        operatorProfile: { businessName: "Phone Travels" },
        status: "PENDING",
        rejectionReason: "",
        createdAt: serverTimestamp(),
        reviewedAt: null,
      }),
    );
    // ...but cannot approve their own application.
    await assertFails(
      updateDoc(doc(db, "operatorApplications", "phone1"), { status: "APPROVED" }),
    );
  });

  it("passenger cancel with rescheduledTo succeeds", async () => {
    const db = testEnv.authenticatedContext(PASSENGER.sub, PASSENGER).firestore();
    await assertSucceeds(
      updateDoc(doc(db, "bookings", "CS-SEED"), {
        status: "CANCELLED",
        refundAmount: 10,
        cancelledAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        rescheduledTo: "CS-NEW1",
      }),
    );
  });

  it("passenger cancel with any other extra field still fails", async () => {
    const db = testEnv.authenticatedContext(PASSENGER.sub, PASSENGER).firestore();
    await assertFails(
      updateDoc(doc(db, "bookings", "CS-SEED"), {
        status: "CANCELLED",
        refundAmount: 10,
        cancelledAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        rescheduledTo: "CS-NEW1",
        totalFare: 1,
      }),
    );
  });

  it("passenger can link an already-cancelled booking to its replacement", async () => {
    const db = testEnv.authenticatedContext(PASSENGER.sub, PASSENGER).firestore();
    await assertSucceeds(
      updateDoc(doc(db, "bookings", "CS-SEED"), {
        status: "CANCELLED",
        refundAmount: 10,
        updatedAt: serverTimestamp(),
      }),
    );
    await assertSucceeds(
      updateDoc(doc(db, "bookings", "CS-SEED"), {
        rescheduledTo: "CS-NEW1",
        updatedAt: serverTimestamp(),
      }),
    );
  });
});

describe("vehicle document privacy (16 Dec 2026)", () => {
  it("guest and passenger cannot read private document URLs", async () => {
    const guestDb = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(guestDb, "vehicleDocuments", "VEH2")));
    const passengerDb = testEnv.authenticatedContext(PASSENGER.sub, PASSENGER).firestore();
    await assertFails(getDoc(doc(passengerDb, "vehicleDocuments", "VEH2")));
    await assertFails(getDocs(collection(passengerDb, "vehicleDocuments")));
  });

  it("owning operator and admin can read private document URLs", async () => {
    const opDb = testEnv.authenticatedContext(OPERATOR.sub, OPERATOR).firestore();
    await assertSucceeds(getDoc(doc(opDb, "vehicleDocuments", "VEH2")));
    const adminDb = testEnv.authenticatedContext(ADMIN.sub, ADMIN).firestore();
    await assertSucceeds(getDoc(doc(adminDb, "vehicleDocuments", "VEH2")));
    await assertSucceeds(getDocs(collection(adminDb, "vehicleDocuments")));
  });

  it("operator cannot put a document URL on the public vehicle doc", async () => {
    const db = testEnv.authenticatedContext(OPERATOR.sub, OPERATOR).firestore();
    await assertFails(
      setDoc(doc(db, "vehicles", "VEH9"), {
        ...VEHICLE_PENDING,
        id: "VEH9",
        regNo: "UP32AA3333",
        documents: { rc: "https://storage.example/rc.jpg" },
      }),
    );
    await assertSucceeds(
      setDoc(doc(db, "vehicles", "VEH9"), {
        ...VEHICLE_PENDING,
        id: "VEH9",
        regNo: "UP32AA3333",
        documents: { rc: "UPLOADED", fitness: "NOT_UPLOADED", permit: "NOT_UPLOADED", insurance: "NOT_UPLOADED" },
      }),
    );
  });

  it("admin decision batch preserves URLs and stamps reviewer; missing stays NOT_UPLOADED", async () => {
    const db = testEnv.authenticatedContext(ADMIN.sub, ADMIN).firestore();
    const batch = writeBatch(db);
    batch.update(doc(db, "vehicles", "VEH2"), {
      status: "APPROVED",
      documents: { rc: "VERIFIED", fitness: "NOT_UPLOADED", permit: "NOT_UPLOADED", insurance: "NOT_UPLOADED" },
      reviewedBy: "admin1",
      reviewedAt: serverTimestamp(),
    });
    batch.set(
      doc(db, "vehicleDocuments", "VEH2"),
      {
        operatorId: "op1",
        documentUrls: { rc: "https://storage.example/rc.jpg" },
        documentStatus: { rc: "VERIFIED", fitness: "NOT_UPLOADED", permit: "NOT_UPLOADED", insurance: "NOT_UPLOADED" },
        reviewedBy: "admin1",
        reviewedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );
    await assertSucceeds(batch.commit());
    const snap = await getDoc(doc(db, "vehicleDocuments", "VEH2"));
    assert.equal(snap.data().documentUrls.rc, "https://storage.example/rc.jpg");
    assert.equal(snap.data().reviewedBy, "admin1");
  });

  it("operator cannot stamp their own review or swap documents after approval", async () => {
    // Approve first: while PENDING the operator may still fix their own
    // documents, so the swap must be attempted after the decision.
    const adminDb = testEnv.authenticatedContext(ADMIN.sub, ADMIN).firestore();
    await assertSucceeds(
      updateDoc(doc(adminDb, "vehicles", "VEH2"), {
        status: "APPROVED",
        documents: { rc: "VERIFIED", fitness: "NOT_UPLOADED", permit: "NOT_UPLOADED", insurance: "NOT_UPLOADED" },
        reviewedBy: "admin1",
        reviewedAt: serverTimestamp(),
      }),
    );
    const db = testEnv.authenticatedContext(OPERATOR.sub, OPERATOR).firestore();
    await assertFails(
      setDoc(
        doc(db, "vehicleDocuments", "VEH2"),
        { operatorId: "op1", reviewedBy: "op1", updatedAt: serverTimestamp() },
        { merge: true },
      ),
    );
    await assertFails(
      setDoc(
        doc(db, "vehicleDocuments", "VEH2"),
        {
          operatorId: "op1",
          documentUrls: { rc: "https://storage.example/swapped.jpg" },
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      ),
    );
  });

  it("operator cannot squat another vehicle's document record (batch 1)", async () => {
    const db = testEnv.authenticatedContext(OPERATOR.sub, OPERATOR).firestore();
    // No such vehicle at all.
    await assertFails(setDoc(doc(db, "vehicleDocuments", "VEH-NOPE"), {
      operatorId: "op1", documentUrls: { rc: "https://storage.example/x.jpg" },
      updatedAt: serverTimestamp(),
    }));
    // Own vehicle but already APPROVED (VEH1): no late document record.
    await assertFails(setDoc(doc(db, "vehicleDocuments", "VEH1"), {
      operatorId: "op1", documentUrls: { rc: "https://storage.example/x.jpg" },
      updatedAt: serverTimestamp(),
    }));
    // Someone else's PENDING vehicle.
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "vehicles", "VEH-OTHER"), {
        ...VEHICLE_PENDING, id: "VEH-OTHER", operatorId: "op2",
      });
    });
    await assertFails(setDoc(doc(db, "vehicleDocuments", "VEH-OTHER"), {
      operatorId: "op1", documentUrls: { rc: "https://storage.example/x.jpg" },
      updatedAt: serverTimestamp(),
    }));
    // Own PENDING vehicle without a record yet: allowed.
    await assertSucceeds(setDoc(doc(db, "vehicles", "VEH10"), {
      ...VEHICLE_PENDING, id: "VEH10", regNo: "UP32AA4444",
      documents: { rc: "UPLOADED", fitness: "NOT_UPLOADED", permit: "NOT_UPLOADED", insurance: "NOT_UPLOADED" },
    }));
    await assertSucceeds(setDoc(doc(db, "vehicleDocuments", "VEH10"), {
      operatorId: "op1", documentUrls: { rc: "https://storage.example/rc10.jpg" },
      updatedAt: serverTimestamp(),
    }));
  });

  it("admin-created legacy vehicle starts PENDING, never APPROVED (batch 1)", async () => {
    const db = testEnv.authenticatedContext(ADMIN.sub, ADMIN).firestore();
    await assertFails(setDoc(doc(db, "vehicles", "VEH-LEGACY"), {
      ...VEHICLE_PENDING, id: "VEH-LEGACY", status: "APPROVED",
      documents: { rc: "NOT_UPLOADED", fitness: "NOT_UPLOADED", permit: "NOT_UPLOADED", insurance: "NOT_UPLOADED" },
    }));
    await assertSucceeds(setDoc(doc(db, "vehicles", "VEH-LEGACY"), {
      ...VEHICLE_PENDING, id: "VEH-LEGACY", status: "PENDING",
      documents: { rc: "NOT_UPLOADED", fitness: "NOT_UPLOADED", permit: "NOT_UPLOADED", insurance: "NOT_UPLOADED" },
    }));
  });
});

describe("operator vehicle edit re-approval (22 Dec 2026)", () => {
  it("operator edits own APPROVED vehicle: lands PENDING with documents in one batch", async () => {
    const db = testEnv.authenticatedContext(OPERATOR.sub, OPERATOR).firestore();
    const batch = writeBatch(db);
    batch.update(doc(db, "vehicles", "VEH1"), {
      model: "Innova Crysta",
      colour: "White",
      year: 2023,
      capacity: 7,
      approvedCapacity: 7,
      documents: { rc: "UPLOADED", fitness: "NOT_UPLOADED", permit: "NOT_UPLOADED", insurance: "NOT_UPLOADED" },
      status: "PENDING",
      submittedAt: "2026-12-22T00:00:00.000Z",
    });
    batch.set(doc(db, "vehicleDocuments", "VEH1"), {
      operatorId: "op1",
      rcOwner: "Op One",
      permitNo: "P-123",
      documentUrls: { rc: "https://storage.example/rc-new.jpg" },
      updatedAt: serverTimestamp(),
    }, { merge: true });
    await assertSucceeds(batch.commit());
    const snap = await getDoc(doc(db, "vehicles", "VEH1"));
    assert.equal(snap.data().status, "PENDING");
    assert.equal(snap.data().model, "Innova Crysta");
  });

  it("operator cannot edit an APPROVED vehicle and keep it APPROVED", async () => {
    const db = testEnv.authenticatedContext(OPERATOR.sub, OPERATOR).firestore();
    await assertFails(updateDoc(doc(db, "vehicles", "VEH1"), { model: "Sneaky" }));
    await assertFails(updateDoc(doc(db, "vehicles", "VEH1"), {
      model: "Sneaky", status: "APPROVED",
    }));
  });

  it("operator cannot swap documents while the vehicle stays APPROVED", async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "vehicleDocuments", "VEH1"), {
        operatorId: "op1",
        documentUrls: { rc: "https://storage.example/rc-old.jpg" },
        documentStatus: { rc: "VERIFIED" },
        reviewedBy: "admin1",
        reviewedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
    const db = testEnv.authenticatedContext(OPERATOR.sub, OPERATOR).firestore();
    await assertFails(setDoc(doc(db, "vehicleDocuments", "VEH1"), {
      operatorId: "op1",
      documentUrls: { rc: "https://storage.example/rc-swapped.jpg" },
      updatedAt: serverTimestamp(),
    }, { merge: true }));
    // Same swap inside an edit batch that returns the vehicle to PENDING
    // succeeds, and the admin review stamp on the record stays untouched.
    const batch = writeBatch(db);
    batch.update(doc(db, "vehicles", "VEH1"), { status: "PENDING" });
    batch.set(doc(db, "vehicleDocuments", "VEH1"), {
      operatorId: "op1",
      documentUrls: { rc: "https://storage.example/rc-swapped.jpg" },
      updatedAt: serverTimestamp(),
    }, { merge: true });
    await assertSucceeds(batch.commit());
  });

  it("operator cannot forge the admin review stamp while editing", async () => {
    const db = testEnv.authenticatedContext(OPERATOR.sub, OPERATOR).firestore();
    const batch = writeBatch(db);
    batch.update(doc(db, "vehicles", "VEH2"), { model: "Edited", status: "PENDING" });
    batch.set(doc(db, "vehicleDocuments", "VEH2"), {
      operatorId: "op1",
      documentStatus: { rc: "VERIFIED" },
      reviewedBy: "op1",
      updatedAt: serverTimestamp(),
    }, { merge: true });
    await assertFails(batch.commit());
  });

  it("admin can approve the edited vehicle again from the queue", async () => {
    const opDb = testEnv.authenticatedContext(OPERATOR.sub, OPERATOR).firestore();
    await assertSucceeds(updateDoc(doc(opDb, "vehicles", "VEH1"), {
      model: "Innova Crysta", status: "PENDING",
    }));
    const adminDb = testEnv.authenticatedContext(ADMIN.sub, ADMIN).firestore();
    await assertSucceeds(updateDoc(doc(adminDb, "vehicles", "VEH1"), {
      status: "APPROVED",
      documents: { rc: "VERIFIED", fitness: "NOT_UPLOADED", permit: "NOT_UPLOADED", insurance: "NOT_UPLOADED" },
      reviewedBy: "admin1",
      reviewedAt: serverTimestamp(),
    }));
  });
});

// CI rerun marker: vehicle document privacy + batch 1 security rules.

describe("admin batch 2 (16 Dec 2026)", () => {
  it("admin can suspend and unsuspend an approved operator; operator cannot", async () => {
    const adminDb = testEnv.authenticatedContext(ADMIN.sub, ADMIN).firestore();
    await assertSucceeds(updateDoc(doc(adminDb, "operatorApplications", "op1"), {
      status: "SUSPENDED", rejectionReason: "test", reviewedAt: serverTimestamp(), reviewedBy: "admin1",
    }));
    const opDb = testEnv.authenticatedContext(OPERATOR.sub, OPERATOR).firestore();
    await assertFails(updateDoc(doc(opDb, "operatorApplications", "op1"), {
      status: "APPROVED", rejectionReason: "", reviewedAt: serverTimestamp(), reviewedBy: "op1",
    }));
    await assertSucceeds(updateDoc(doc(adminDb, "operatorApplications", "op1"), {
      status: "APPROVED", rejectionReason: "", reviewedAt: serverTimestamp(), reviewedBy: "admin1",
    }));
  });

  it("suspended operator cannot publish a trip or add a driver", async () => {
    const adminDb = testEnv.authenticatedContext(ADMIN.sub, ADMIN).firestore();
    await assertSucceeds(updateDoc(doc(adminDb, "operatorApplications", "op1"), {
      status: "SUSPENDED", rejectionReason: "test", reviewedAt: serverTimestamp(), reviewedBy: "admin1",
    }));
    const opDb = testEnv.authenticatedContext(OPERATOR.sub, OPERATOR).firestore();
    await assertFails(setDoc(doc(opDb, "trips", "TRIP-NEW"), { ...TRIP, id: "TRIP-NEW" }));
    await assertFails(setDoc(doc(opDb, "driverApplications", "DRV-1"), {
      operatorId: "op1", name: "Driver", status: "PENDING", identityApproved: false,
    }));
  });

  it("admin can hide and restore a suspended operator's trip", async () => {
    const adminDb = testEnv.authenticatedContext(ADMIN.sub, ADMIN).firestore();
    await assertSucceeds(updateDoc(doc(adminDb, "trips", "TRIP1"), {
      status: "SUSPENDED", suspendedAt: serverTimestamp(),
    }));
    await assertSucceeds(updateDoc(doc(adminDb, "trips", "TRIP1"), {
      status: "SCHEDULED", suspendedAt: null,
    }));
    const opDb = testEnv.authenticatedContext(OPERATOR.sub, OPERATOR).firestore();
    await assertFails(updateDoc(doc(opDb, "trips", "TRIP1"), {
      status: "SUSPENDED", suspendedAt: serverTimestamp(),
    }));
  });

  it("rejected operator can re-apply but cannot self-approve", async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "operatorApplications", "op2"), {
        uid: "op2", fullName: "Op Two", email: "op2@example.com", phone: "9876543210",
        operatorProfile: { businessName: "Op Two Travels" },
        status: "REJECTED", rejectionReason: "documents unclear",
        createdAt: serverTimestamp(), reviewedAt: serverTimestamp(), reviewedBy: "admin1",
      });
    });
    const opDb = testEnv.authenticatedContext(OPERATOR_PENDING.sub, OPERATOR_PENDING).firestore();
    await assertFails(updateDoc(doc(opDb, "operatorApplications", "op2"), {
      status: "APPROVED", rejectionReason: "", reviewedAt: null,
    }));
    await assertSucceeds(updateDoc(doc(opDb, "operatorApplications", "op2"), {
      fullName: "Op Two", email: "op2@example.com", phone: "9876543210",
      operatorProfile: { businessName: "Op Two Travels" },
      status: "PENDING", rejectionReason: "", createdAt: serverTimestamp(), reviewedAt: null,
    }));
  });

  it("operator cannot approve their own driver; admin can", async () => {
    const opDb = testEnv.authenticatedContext(OPERATOR.sub, OPERATOR).firestore();
    await assertSucceeds(setDoc(doc(opDb, "driverApplications", "DRV-2"), {
      operatorId: "op1", name: "Driver Two", status: "PENDING", identityApproved: false,
    }));
    await assertFails(updateDoc(doc(opDb, "driverApplications", "DRV-2"), {
      status: "APPROVED", identityApproved: true,
    }));
    const adminDb = testEnv.authenticatedContext(ADMIN.sub, ADMIN).firestore();
    await assertSucceeds(updateDoc(doc(adminDb, "driverApplications", "DRV-2"), {
      status: "APPROVED", identityApproved: true,
    }));
    // Operator can read back their own approved driver (filtered list).
    const snap = await getDoc(doc(opDb, "driverApplications", "DRV-2"));
    assert.equal(snap.data().status, "APPROVED");
  });

  it("admin can list all SOS incidents; passenger only their own", async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "sosIncidents", "SOS-1"), {
        userId: "passenger1", userName: "P", userPhone: "9876543210", userEmail: "p@example.com",
        userRole: "PASSENGER", type: "Safety concern", description: "help", tripId: "", location: "",
        status: "OPEN", createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
      });
    });
    const adminDb = testEnv.authenticatedContext(ADMIN.sub, ADMIN).firestore();
    const adminSnap = await getDocs(collection(adminDb, "sosIncidents"));
    assert.equal(adminSnap.size, 1);
    const passengerDb = testEnv.authenticatedContext(PASSENGER2.sub, PASSENGER2).firestore();
    await assertFails(getDocs(collection(passengerDb, "sosIncidents")));
  });
});

describe("admin batch 3 — permanent audit log (17 Dec 2026)", () => {
  const entry = (overrides = {}) => ({
    actorId: "admin1",
    actorRole: "ADMIN",
    action: "OPERATOR_APPROVED",
    targetType: "operator",
    targetId: "op1",
    message: "Approved operator request for op@example.com.",
    createdAt: serverTimestamp(),
    ...overrides,
  });

  it("admin can append and read audit entries", async () => {
    const adminDb = testEnv.authenticatedContext(ADMIN.sub, ADMIN).firestore();
    await assertSucceeds(setDoc(doc(adminDb, "adminAuditLog", "LOG-1"), entry()));
    const snap = await getDocs(collection(adminDb, "adminAuditLog"));
    assert.equal(snap.size, 1);
    assert.equal(snap.docs[0].data().action, "OPERATOR_APPROVED");
  });

  it("non-admin cannot read or write the audit log", async () => {
    const opDb = testEnv.authenticatedContext(OPERATOR.sub, OPERATOR).firestore();
    await assertFails(setDoc(doc(opDb, "adminAuditLog", "LOG-2"), entry({ actorId: "op1" })));
    await assertFails(getDocs(collection(opDb, "adminAuditLog")));
    const guestDb = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDocs(collection(guestDb, "adminAuditLog")));
  });

  it("admin cannot forge another actor, invent an action, or edit/delete entries", async () => {
    const adminDb = testEnv.authenticatedContext(ADMIN.sub, ADMIN).firestore();
    await assertFails(setDoc(doc(adminDb, "adminAuditLog", "LOG-3"), entry({ actorId: "someone-else" })));
    await assertFails(setDoc(doc(adminDb, "adminAuditLog", "LOG-4"), entry({ action: "MADE_UP" })));
    await assertSucceeds(setDoc(doc(adminDb, "adminAuditLog", "LOG-5"), entry()));
    // DRIVER_PHONE_MIGRATION is a real action (was missing from the
    // allowlist, so that entry silently failed — security batch 4).
    await assertSucceeds(setDoc(doc(adminDb, "adminAuditLog", "LOG-6"),
      entry({ action: "DRIVER_PHONE_MIGRATION", targetType: "trip", targetId: "" })));
    await assertSucceeds(setDoc(doc(adminDb, "adminAuditLog", "LOG-7"),
      entry({ action: "OPERATOR_STATUS_CLEANUP", targetType: "operatorStatus", targetId: "" })));
    await assertFails(updateDoc(doc(adminDb, "adminAuditLog", "LOG-5"), { message: "edited" }));
    await assertFails(deleteDoc(doc(adminDb, "adminAuditLog", "LOG-5")));
  });
});

describe("admin batch 4 — trip/booking control, passenger block, guest spam guard (17 Dec 2026)", () => {
  const adminDb = () => testEnv.authenticatedContext(ADMIN.sub, ADMIN).firestore();
  const guestTicket = (overrides = {}) => ({
    userId: "guest",
    userName: "Guest One",
    userEmail: "",
    userPhone: "9876543210",
    userRole: "PASSENGER",
    category: "Booking problem",
    priority: "Normal",
    subject: "Help needed",
    description: "My booking is not showing.",
    bookingId: "",
    status: "OPEN",
    adminReply: "",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  });

  it("admin can hide, restore and cancel a trip; operator cannot hide", async () => {
    const db = adminDb();
    await assertSucceeds(updateDoc(doc(db, "trips", "TRIP1"), {
      status: "SUSPENDED", suspendedAt: serverTimestamp(),
      adminHidden: true, adminHiddenReason: "check", adminHiddenBy: "admin1",
    }));
    await assertSucceeds(updateDoc(doc(db, "trips", "TRIP1"), {
      status: "SCHEDULED", adminHidden: false, adminHiddenReason: "",
    }));
    await assertSucceeds(updateDoc(doc(db, "trips", "TRIP1"), {
      status: "CANCELLED", cancelledAt: serverTimestamp(),
      cancelReason: "fraud", cancelledByAdmin: "admin1",
    }));
    const opDb = testEnv.authenticatedContext(OPERATOR.sub, OPERATOR).firestore();
    await assertFails(updateDoc(doc(opDb, "trips", "TRIP2"), {
      status: "SUSPENDED", suspendedAt: serverTimestamp(), adminHidden: true,
    }));
  });

  it("admin can cancel a booking and release its seat claims in one batch", async () => {
    const db = adminDb();
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "seatMaps", "TRIP1"), seatMapFor("CS-SEED"));
    });
    const batch = writeBatch(db);
    batch.update(doc(db, "bookings", "CS-SEED"), {
      status: "CANCELLED", refundAmount: 20, cancelledAt: serverTimestamp(),
      cancelReason: "admin check", cancelledByAdmin: "admin1", updatedAt: serverTimestamp(),
    });
    const { deleteField } = await import("firebase/firestore");
    batch.update(doc(db, "seatMaps", "TRIP1"), {
      "claims.1_1": deleteField(), "claims.1_2": deleteField(),
      "claims.1_3": deleteField(), "claims.1_4": deleteField(),
      "claims.1_5": deleteField(), "claims.1_6": deleteField(),
      "claims.1_7": deleteField(), "claims.1_8": deleteField(),
      lastBookingId: "CS-SEED", updatedAt: serverTimestamp(),
    });
    await assertSucceeds(batch.commit());
  });

  it("blocked passenger cannot book; only admin writes the block", async () => {
    const db = adminDb();
    await assertSucceeds(setDoc(doc(db, "blockedUsers", "passenger1"), {
      uid: "passenger1", blocked: true, reason: "abuse",
      passengerName: "Test", passengerPhone: "9876543210",
      updatedBy: "admin1", updatedAt: serverTimestamp(),
    }));
    const pDb = testEnv.authenticatedContext(PASSENGER.sub, PASSENGER).firestore();
    await assertFails(createBookingTx(pDb, validBooking()));
    // Passenger can read own block record, cannot lift it.
    await assertSucceeds(getDoc(doc(pDb, "blockedUsers", "passenger1")));
    await assertFails(updateDoc(doc(pDb, "blockedUsers", "passenger1"), { blocked: false }));
    // Unblock restores booking.
    await assertSucceeds(setDoc(doc(db, "blockedUsers", "passenger1"), {
      uid: "passenger1", blocked: false, reason: "",
      passengerName: "Test", passengerPhone: "9876543210",
      updatedBy: "admin1", updatedAt: serverTimestamp(),
    }, { merge: true }));
    await assertSucceeds(createBookingTx(pDb, validBooking()));
  });

  it("guest ticket needs the rate-limit stamp and respects 60s spacing", async () => {
    const guestDb = testEnv.unauthenticatedContext().firestore();
    // No stamp -> refused.
    await assertFails(setDoc(doc(guestDb, "supportTickets", "CS-HELP-1"), guestTicket()));
    // Ticket + stamp in one batch -> accepted.
    const batch = writeBatch(guestDb);
    batch.set(doc(guestDb, "supportTickets", "CS-HELP-2"), guestTicket());
    batch.set(doc(guestDb, "guestTicketLimits", "9876543210"), {
      lastTicketAt: serverTimestamp(), ticketId: "CS-HELP-2",
    }, { merge: true });
    await assertSucceeds(batch.commit());
    // Immediate second ticket from same phone -> refused.
    const batch2 = writeBatch(guestDb);
    batch2.set(doc(guestDb, "supportTickets", "CS-HELP-3"), guestTicket());
    batch2.set(doc(guestDb, "guestTicketLimits", "9876543210"), {
      lastTicketAt: serverTimestamp(), ticketId: "CS-HELP-3",
    }, { merge: true });
    await assertFails(batch2.commit());
  });
});

describe("live chat (17 Dec 2026)", () => {
  const thread = (overrides = {}) => ({
    userId: "passenger1", userName: "Test", userPhone: "9876543210",
    userEmail: "passenger@example.com", userRole: "PASSENGER",
    category: "Booking problem", priority: "Normal",
    status: "OPEN", lastMessage: "hello", lastMessageAt: serverTimestamp(),
    lastSender: "USER", unreadForAdmin: 1, unreadForUser: 0,
    rateWindowStart: serverTimestamp(), rateCount: 1,
    createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    ...overrides,
  });
  const msg = (overrides = {}) => ({
    senderId: "passenger1", senderRole: "USER", text: "hello",
    createdAt: serverTimestamp(), ...overrides,
  });

  it("passenger starts own thread + message in one batch; other passenger cannot read", async () => {
    const pDb = testEnv.authenticatedContext(PASSENGER.sub, PASSENGER).firestore();
    const batch = writeBatch(pDb);
    batch.set(doc(pDb, "supportChats", "user_passenger1"), thread());
    batch.set(doc(pDb, "supportChats", "user_passenger1", "messages", "m1"), msg());
    await assertSucceeds(batch.commit());
    const p2Db = testEnv.authenticatedContext(PASSENGER2.sub, PASSENGER2).firestore();
    await assertFails(getDoc(doc(p2Db, "supportChats", "user_passenger1")));
    await assertFails(getDocs(collection(p2Db, "supportChats", "user_passenger1", "messages")));
    await assertFails(getDocs(collection(p2Db, "supportChats")));
  });

  it("admin reads inbox and replies; passenger cannot fake an admin message", async () => {
    // beforeEach clears Firestore, so seed the thread first.
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "supportChats", "user_passenger1"), thread());
    });
    const aDb = testEnv.authenticatedContext(ADMIN.sub, ADMIN).firestore();
    await assertSucceeds(getDocs(collection(aDb, "supportChats")));
    const batch = writeBatch(aDb);
    batch.set(doc(aDb, "supportChats", "user_passenger1", "messages", "m2"),
      msg({ senderId: "admin1", senderRole: "ADMIN", text: "namaste" }));
    batch.update(doc(aDb, "supportChats", "user_passenger1"), {
      lastMessage: "namaste", lastMessageAt: serverTimestamp(),
      lastSender: "ADMIN", unreadForUser: 1, unreadForAdmin: 0,
      updatedAt: serverTimestamp(),
    });
    await assertSucceeds(batch.commit());
    const pDb = testEnv.authenticatedContext(PASSENGER.sub, PASSENGER).firestore();
    const fake = writeBatch(pDb);
    fake.set(doc(pDb, "supportChats", "user_passenger1", "messages", "m3"),
      msg({ senderRole: "ADMIN", text: "fake" }));
    fake.update(doc(pDb, "supportChats", "user_passenger1"), {
      lastMessage: "fake", lastMessageAt: serverTimestamp(),
      lastSender: "ADMIN", updatedAt: serverTimestamp(),
    });
    await assertFails(fake.commit());
  });

  it("unverified-email signed-in user can still start own chat (17 Dec fix)", async () => {
    const uDb = testEnv.authenticatedContext("passenger3",
      { sub: "passenger3", email: "p3@example.com", email_verified: false }).firestore();
    const batch = writeBatch(uDb);
    batch.set(doc(uDb, "supportChats", "user_passenger3"),
      thread({ userId: "passenger3", userEmail: "p3@example.com" }));
    batch.set(doc(uDb, "supportChats", "user_passenger3", "messages", "m1"),
      msg({ senderId: "passenger3" }));
    await assertSucceeds(batch.commit());
    await assertSucceeds(getDoc(doc(uDb, "supportChats", "user_passenger3")));
    // Still cannot read someone else's thread or list the inbox.
    await assertFails(getDocs(collection(uDb, "supportChats")));
  });

it("unified support: category/priority required and validated on create", async () => {
    const pDb = testEnv.authenticatedContext(PASSENGER.sub, PASSENGER).firestore();
    const noCat = writeBatch(pDb);
    const t = thread(); delete t.category;
    noCat.set(doc(pDb, "supportChats", "user_passenger1"), t);
    noCat.set(doc(pDb, "supportChats", "user_passenger1", "messages", "m1"), msg());
    await assertFails(noCat.commit());
    const badCat = writeBatch(pDb);
    badCat.set(doc(pDb, "supportChats", "user_passenger1"),
      thread({ category: "Hacked", priority: "Whenever" }));
    badCat.set(doc(pDb, "supportChats", "user_passenger1", "messages", "m1"), msg());
    await assertFails(badCat.commit());
    const good = writeBatch(pDb);
    good.set(doc(pDb, "supportChats", "user_passenger1"),
      thread({ category: "Refund request", priority: "Urgent" }));
    good.set(doc(pDb, "supportChats", "user_passenger1", "messages", "m1"), msg());
    await assertSucceeds(good.commit());
  });

  it("admin reply moves status to IN_PROGRESS; unverified user can send follow-up", async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "supportChats", "user_passenger3"),
        thread({ userId: "passenger3", userEmail: "p3@example.com" }));
    });
    const aDb = testEnv.authenticatedContext(ADMIN.sub, ADMIN).firestore();
    const reply = writeBatch(aDb);
    reply.set(doc(aDb, "supportChats", "user_passenger3", "messages", "m2"),
      msg({ senderId: "admin1", senderRole: "ADMIN", text: "checking" }));
    reply.update(doc(aDb, "supportChats", "user_passenger3"), {
      status: "IN_PROGRESS", lastMessage: "checking",
      lastMessageAt: serverTimestamp(), lastSender: "ADMIN",
      unreadForUser: 1, unreadForAdmin: 0, updatedAt: serverTimestamp(),
    });
    await assertSucceeds(reply.commit());
    const uDb = testEnv.authenticatedContext("passenger3",
      { sub: "passenger3", email: "p3@example.com", email_verified: false }).firestore();
    const follow = writeBatch(uDb);
    follow.set(doc(uDb, "supportChats", "user_passenger3", "messages", "m3"),
      msg({ senderId: "passenger3", text: "any update" }));
    follow.update(doc(uDb, "supportChats", "user_passenger3"), {
      status: "OPEN", category: "Payment problem", priority: "High",
      lastMessage: "any update", lastMessageAt: serverTimestamp(),
      lastSender: "USER", unreadForAdmin: 1, unreadForUser: 0,
      rateCount: 2,
      updatedAt: serverTimestamp(),
    });
    await assertSucceeds(follow.commit());
  });

  it("guest chat needs unguessable id + rate stamp; guest threads cannot be listed", async () => {
    const gDb = testEnv.unauthenticatedContext().firestore();
    const chatId = "guest_0123456789abcdef0123456789abcdef";
    // Guessable id refused even with stamp.
    const bad = writeBatch(gDb);
    bad.set(doc(gDb, "supportChats", "guest_1"),
      thread({ userId: "guest", userEmail: "", userPhone: "9812345678" }));
    bad.set(doc(gDb, "guestTicketLimits", "9812345678"),
      { lastTicketAt: serverTimestamp(), ticketId: "guest_1" }, { merge: true });
    await assertFails(bad.commit());
    // Proper id + stamp + first message accepted.
    const batch = writeBatch(gDb);
    batch.set(doc(gDb, "supportChats", chatId),
      thread({ userId: "guest", userEmail: "", userPhone: "9812345678" }));
    batch.set(doc(gDb, "supportChats", chatId, "messages", "m1"),
      msg({ senderId: "guest" }));
    batch.set(doc(gDb, "guestTicketLimits", "9812345678"),
      { lastTicketAt: serverTimestamp(), ticketId: chatId }, { merge: true });
    await assertSucceeds(batch.commit());
    // Knowing the id reads the thread; listing all chats is denied.
    await assertSucceeds(getDoc(doc(gDb, "supportChats", chatId)));
    await assertFails(getDocs(collection(gDb, "supportChats")));
  });
  it("chat enhancements: photo message, presence, rating", async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "supportChats", "user_passenger1"),
        thread({ status: "CLOSED" }));
    });
    const pDb = testEnv.authenticatedContext(PASSENGER.sub, PASSENGER).firestore();
    const aDb = testEnv.authenticatedContext(ADMIN.sub, ADMIN).firestore();
    const gDb = testEnv.unauthenticatedContext().firestore();
    // Photo-only message with a Firebase Storage URL is accepted.
    const photo = writeBatch(pDb);
    photo.set(doc(pDb, "supportChats", "user_passenger1", "messages", "mp"),
      msg({ text: "", imageUrl: "https://firebasestorage.googleapis.com/v0/b/x/o/y?alt=media" }));
    photo.update(doc(pDb, "supportChats", "user_passenger1"), {
      status: "OPEN", lastMessage: "Photo", lastMessageAt: serverTimestamp(),
      lastSender: "USER", unreadForAdmin: 1, unreadForUser: 0,
      rateCount: 2,
      updatedAt: serverTimestamp(),
    });
    await assertSucceeds(photo.commit());
    // Non-storage image URL is refused.
    const badPhoto = writeBatch(pDb);
    badPhoto.set(doc(pDb, "supportChats", "user_passenger1", "messages", "mb"),
      msg({ text: "", imageUrl: "https://evil.example/x.png" }));
    badPhoto.update(doc(pDb, "supportChats", "user_passenger1"), {
      lastMessage: "Photo", lastMessageAt: serverTimestamp(),
      lastSender: "USER", updatedAt: serverTimestamp(),
    });
    await assertFails(badPhoto.commit());
    // Presence: guest can read, only admin can write.
    await assertSucceeds(getDoc(doc(gDb, "supportPresence", "admin")));
    await assertFails(setDoc(doc(pDb, "supportPresence", "admin"),
      { online: true, lastSeenAt: serverTimestamp(), updatedBy: "passenger1" }));
    await assertSucceeds(setDoc(doc(aDb, "supportPresence", "admin"),
      { online: true, lastSeenAt: serverTimestamp(), updatedBy: "admin1" }));
    // Rating: owner rates own closed thread; bad rating refused.
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "supportChats", "user_passenger1"),
        thread({ status: "CLOSED" }));
    });
    const { updateDoc } = await import("firebase/firestore");
    await assertSucceeds(updateDoc(doc(pDb, "supportChats", "user_passenger1"), {
      rating: 5, ratingComment: "great", ratingAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(pDb, "supportChats", "user_passenger1"), {
      rating: 9, ratingAt: serverTimestamp(), updatedAt: serverTimestamp(),
    }));
  });

  it("user/guest cannot close or mark in-progress; only reopen (batch 1)", async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "supportChats", "user_passenger1"), thread());
    });
    const pDb = testEnv.authenticatedContext(PASSENGER.sub, PASSENGER).firestore();
    await assertFails(updateDoc(doc(pDb, "supportChats", "user_passenger1"), {
      status: "CLOSED", updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(pDb, "supportChats", "user_passenger1"), {
      status: "IN_PROGRESS", updatedAt: serverTimestamp(),
    }));
    const gDb = testEnv.unauthenticatedContext().firestore();
    const guestId = "guest_0123456789abcdef0123456789abcdef";
    const guestBatch = writeBatch(gDb);
    guestBatch.set(doc(gDb, "supportChats", guestId),
      thread({ userId: "guest", userEmail: "", userPhone: "9812345678" }));
    guestBatch.set(doc(gDb, "supportChats", guestId, "messages", "m1"),
      msg({ senderId: "guest" }));
    guestBatch.set(doc(gDb, "guestTicketLimits", "9812345678"),
      { lastTicketAt: serverTimestamp(), ticketId: guestId }, { merge: true });
    await assertSucceeds(guestBatch.commit());
    await assertFails(updateDoc(doc(gDb, "supportChats", guestId), {
      status: "CLOSED", updatedAt: serverTimestamp(),
    }));
    // Admin closes; user reopens by messaging (status OPEN) — allowed.
    const aDb = testEnv.authenticatedContext(ADMIN.sub, ADMIN).firestore();
    await assertSucceeds(updateDoc(doc(aDb, "supportChats", "user_passenger1"), {
      status: "CLOSED", updatedAt: serverTimestamp(),
    }));
    await assertSucceeds(updateDoc(doc(pDb, "supportChats", "user_passenger1"), {
      status: "OPEN", updatedAt: serverTimestamp(),
    }));
  });

  it("user message rate limit: 10 per 60s window, admin exempt (security batch 4)", async () => {
    // Window already full: 10 user messages in the current window.
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "supportChats", "user_passenger1"),
        thread({ rateCount: 10 }));
    });
    const pDb = testEnv.authenticatedContext(PASSENGER.sub, PASSENGER).firestore();
    const aDb = testEnv.authenticatedContext(ADMIN.sub, ADMIN).firestore();
    const sendAs = (db, senderId, senderRole, summary) => {
      const batch = writeBatch(db);
      batch.set(doc(db, "supportChats", "user_passenger1", "messages", "mx" + Math.random()),
        msg({ senderId, senderRole, text: "spam" }));
      batch.update(doc(db, "supportChats", "user_passenger1"), summary);
      return batch.commit();
    };
    const userSummary = (overrides = {}) => ({
      status: "OPEN", lastMessage: "spam", lastMessageAt: serverTimestamp(),
      lastSender: "USER", unreadForAdmin: 1, unreadForUser: 0,
      updatedAt: serverTimestamp(), ...overrides,
    });
    // 11th message in the window refused, however it is stamped.
    await assertFails(sendAs(pDb, "passenger1", "USER", userSummary({ rateCount: 11 })));
    await assertFails(sendAs(pDb, "passenger1", "USER",
      userSummary({ rateWindowStart: serverTimestamp(), rateCount: 1 })));
    await assertFails(sendAs(pDb, "passenger1", "USER", userSummary()));
    // Typing/read updates still work and cannot reset the window.
    await assertSucceeds(updateDoc(doc(pDb, "supportChats", "user_passenger1"), {
      typingUserAt: serverTimestamp(), updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(pDb, "supportChats", "user_passenger1"), {
      rateCount: 1, updatedAt: serverTimestamp(),
    }));
    // Admin reply is not rate-limited and leaves the window untouched.
    await assertSucceeds(sendAs(aDb, "admin1", "ADMIN", {
      status: "IN_PROGRESS", lastMessage: "namaste",
      lastMessageAt: serverTimestamp(), lastSender: "ADMIN",
      unreadForUser: 1, unreadForAdmin: 0, updatedAt: serverTimestamp(),
    }));
    // Window expired: next user message opens a fresh window at 1.
    const { Timestamp } = await import("firebase/firestore");
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "supportChats", "user_passenger1"),
        thread({
          rateCount: 10,
          rateWindowStart: Timestamp.fromMillis(Date.now() - 120000),
        }));
    });
    await assertSucceeds(sendAs(pDb, "passenger1", "USER",
      userSummary({ rateWindowStart: serverTimestamp(), rateCount: 1 })));
  });
});

describe("audit batch 1 — driver phone, restore guard (20 Dec 2026)", () => {
  const contact = {
    tripId: "TRIP1",
    operatorId: "op1",
    driverName: "Driver One",
    driverPhone: "9812345678",
    passengerIds: [],
  };

  it("trip create with driverPhone on the public doc is refused", async () => {
    const opDb = testEnv.authenticatedContext(OPERATOR.sub, OPERATOR).firestore();
    await assertFails(setDoc(doc(opDb, "trips", "TRIP-PHONE"), {
      ...TRIP, id: "TRIP-PHONE", driverPhone: "9812345678",
    }));
    await assertSucceeds(setDoc(doc(opDb, "trips", "TRIP-NOPHONE"), {
      ...TRIP, id: "TRIP-NOPHONE",
    }));
  });

  it("operator writes contact with the trip in one batch; others cannot squat it", async () => {
    const opDb = testEnv.authenticatedContext(OPERATOR.sub, OPERATOR).firestore();
    const batch = writeBatch(opDb);
    batch.set(doc(opDb, "trips", "TRIP-NEW"), { ...TRIP, id: "TRIP-NEW" });
    batch.set(doc(opDb, "tripDriverContacts", "TRIP-NEW"), {
      ...contact, tripId: "TRIP-NEW",
    });
    await assertSucceeds(batch.commit());
    // Another operator cannot create a contact for op1's trip.
    const op2Db = testEnv.authenticatedContext(OPERATOR_PENDING.sub, OPERATOR_PENDING).firestore();
    await assertFails(setDoc(doc(op2Db, "tripDriverContacts", "TRIP1"), {
      ...contact, operatorId: "op2",
    }));
  });

  it("contact readable only by operator, admin, or listed booked passenger", async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "tripDriverContacts", "TRIP1"), contact);
    });
    const pDb = testEnv.authenticatedContext(PASSENGER.sub, PASSENGER).firestore();
    const p2Db = testEnv.authenticatedContext(PASSENGER2.sub, PASSENGER2).firestore();
    const opDb = testEnv.authenticatedContext(OPERATOR.sub, OPERATOR).firestore();
    const aDb = testEnv.authenticatedContext(ADMIN.sub, ADMIN).firestore();
    const gDb = testEnv.unauthenticatedContext().firestore();
    // Signed-in but not booked: no read, no list, no self-add without
    // a booking of theirs on this trip (CS-SEED is passenger1's).
    await assertFails(getDoc(doc(p2Db, "tripDriverContacts", "TRIP1")));
    await assertFails(getDocs(collection(p2Db, "tripDriverContacts")));
    await assertFails(updateDoc(doc(p2Db, "tripDriverContacts", "TRIP1"), {
      passengerIds: arrayUnion("passenger2"), lastBookingId: "CS-SEED",
    }));
    await assertFails(getDoc(doc(gDb, "tripDriverContacts", "TRIP1")));
    // Booked passenger (CS-SEED, CONFIRMED, TRIP1) registers, then reads.
    await assertFails(getDoc(doc(pDb, "tripDriverContacts", "TRIP1")));
    await assertSucceeds(updateDoc(doc(pDb, "tripDriverContacts", "TRIP1"), {
      passengerIds: arrayUnion("passenger1"), lastBookingId: "CS-SEED",
    }));
    await assertSucceeds(getDoc(doc(pDb, "tripDriverContacts", "TRIP1")));
    // Operator and admin read directly.
    await assertSucceeds(getDoc(doc(opDb, "tripDriverContacts", "TRIP1")));
    await assertSucceeds(getDoc(doc(aDb, "tripDriverContacts", "TRIP1")));
  });

  it("admin cannot restore a suspended operator's trip or a manual-UPI hold", async () => {
    const aDb = testEnv.authenticatedContext(ADMIN.sub, ADMIN).firestore();
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, "operatorApplications", "op1"), {
        operatorId: "op1", status: "SUSPENDED",
      });
      await setDoc(doc(db, "trips", "TRIP1"), {
        ...TRIP, status: "SUSPENDED", adminHidden: true,
      });
    });
    await assertFails(updateDoc(doc(aDb, "trips", "TRIP1"), {
      status: "SCHEDULED", adminHidden: false, adminHiddenReason: "",
    }));
    // Operator unsuspended first: restore works again.
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "operatorApplications", "op1"), {
        operatorId: "op1", status: "APPROVED",
      });
    });
    await assertSucceeds(updateDoc(doc(aDb, "trips", "TRIP1"), {
      status: "SCHEDULED", adminHidden: false, adminHiddenReason: "",
    }));
    // Manual-UPI hold: never restored through Trip Control.
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "trips", "TRIP1"), {
        ...TRIP, status: "SUSPENDED", adminHidden: true,
        manualPaymentUtr: "UTR123456",
      });
    });
    await assertFails(updateDoc(doc(aDb, "trips", "TRIP1"), {
      status: "SCHEDULED", adminHidden: false, adminHiddenReason: "",
    }));
  });
});

describe("legacy driver phone migration (20 Dec 2026)", () => {
  it("admin copies the exact number private first, then may delete the public field", async () => {
    const aDb = testEnv.authenticatedContext(ADMIN.sub, ADMIN).firestore();
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "trips", "TRIP-LEGACY"), {
        ...TRIP, id: "TRIP-LEGACY", driverName: "Driver One",
        driverPhone: "9812345678",
      });
    });
    // Delete before the private copy exists: refused.
    await assertFails(updateDoc(doc(aDb, "trips", "TRIP-LEGACY"), {
      driverPhone: deleteField(),
    }));
    // Wrong number or wrong operator on create: refused.
    await assertFails(setDoc(doc(aDb, "tripDriverContacts", "TRIP-LEGACY"), {
      tripId: "TRIP-LEGACY", operatorId: "op1", driverName: "Driver One",
      driverPhone: "9000000000", passengerIds: [],
    }));
    await assertFails(setDoc(doc(aDb, "tripDriverContacts", "TRIP-LEGACY"), {
      tripId: "TRIP-LEGACY", operatorId: "op2", driverName: "Driver One",
      driverPhone: "9812345678", passengerIds: [],
    }));
    // Exact copy: allowed, then the public field may be removed.
    await assertSucceeds(setDoc(doc(aDb, "tripDriverContacts", "TRIP-LEGACY"), {
      tripId: "TRIP-LEGACY", operatorId: "op1", driverName: "Driver One",
      driverPhone: "9812345678", passengerIds: [],
    }));
    await assertSucceeds(updateDoc(doc(aDb, "trips", "TRIP-LEGACY"), {
      driverPhone: deleteField(),
    }));
  });

  it("admin fills a missing number without touching passengerIds", async () => {
    const aDb = testEnv.authenticatedContext(ADMIN.sub, ADMIN).firestore();
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, "trips", "TRIP-LEGACY2"), {
        ...TRIP, id: "TRIP-LEGACY2", driverName: "Driver One",
        driverPhone: "9812345678",
      });
      await setDoc(doc(db, "tripDriverContacts", "TRIP-LEGACY2"), {
        tripId: "TRIP-LEGACY2", operatorId: "op1", driverName: "",
        driverPhone: "", passengerIds: ["passenger1"],
      });
    });
    // Admin can never rewrite passengerIds through the migration path.
    await assertFails(updateDoc(doc(aDb, "tripDriverContacts", "TRIP-LEGACY2"), {
      passengerIds: [],
    }));
    await assertSucceeds(updateDoc(doc(aDb, "tripDriverContacts", "TRIP-LEGACY2"), {
      driverPhone: "9812345678", driverName: "Driver One",
    }));
    const snap = await getDoc(doc(aDb, "tripDriverContacts", "TRIP-LEGACY2"));
    assert.deepEqual(snap.data().passengerIds, ["passenger1"]);
    await assertSucceeds(updateDoc(doc(aDb, "trips", "TRIP-LEGACY2"), {
      driverPhone: deleteField(),
    }));
  });

  it("empty legacy field can be removed with no private copy", async () => {
    const aDb = testEnv.authenticatedContext(ADMIN.sub, ADMIN).firestore();
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "trips", "TRIP-LEGACY3"), {
        ...TRIP, id: "TRIP-LEGACY3", driverPhone: "",
      });
    });
    await assertSucceeds(updateDoc(doc(aDb, "trips", "TRIP-LEGACY3"), {
      driverPhone: deleteField(),
    }));
  });
});

describe("security batch — share expiry cap + legacy operatorStatus (20 Dec 2026)", () => {
  const share = (overrides = {}) => ({
    tripId: "TRIP1",
    shareId: "share-trip1-secret",
    createdBy: "passenger1",
    createdAt: serverTimestamp(),
    expiresAt: Timestamp.fromDate(new Date(Date.now() + 24 * 60 * 60 * 1000)),
    ...overrides,
  });

  it("passenger can create a share expiring within 72 hours", async () => {
    const db = testEnv.authenticatedContext(PASSENGER.sub, PASSENGER).firestore();
    await assertSucceeds(setDoc(doc(db, "tripShares", "TRIP1"),
      share({ expiresAt: Timestamp.fromDate(new Date(Date.now() + 71 * 60 * 60 * 1000)) })));
  });

  it("passenger cannot create a share expiring more than 72 hours out", async () => {
    const db = testEnv.authenticatedContext(PASSENGER.sub, PASSENGER).firestore();
    await assertFails(setDoc(doc(db, "tripShares", "TRIP1"),
      share({ expiresAt: Timestamp.fromDate(new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)) })));
  });

  it("passenger cannot create an already-expired share", async () => {
    const db = testEnv.authenticatedContext(PASSENGER.sub, PASSENGER).firestore();
    await assertFails(setDoc(doc(db, "tripShares", "TRIP1"),
      share({ expiresAt: Timestamp.fromDate(new Date(Date.now() - 60 * 1000)) })));
  });

  it("guest cannot read a live position through a share older than 72 hours, even with a far-future expiry", async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, "livePositions", "TRIP5"), {
        tripId: "TRIP5", operatorId: "op1", lat: 26.9, lng: 81.2,
        speedKmph: 55, heading: 90, status: "LIVE",
        passengerIds: ["passenger1"], updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, "tripShares", "TRIP5"), {
        tripId: "TRIP5", shareId: "share-trip5-secret",
        createdBy: "passenger1",
        createdAt: Timestamp.fromDate(new Date(Date.now() - 80 * 60 * 60 * 1000)),
        expiresAt: Timestamp.fromDate(new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)),
      });
    });
    const guestDb = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(guestDb, "livePositions", "TRIP5")));
  });

  it("signed-in non-admin cannot get or list legacy operatorStatus docs", async () => {
    const db = testEnv.authenticatedContext(PASSENGER.sub, PASSENGER).firestore();
    await assertFails(getDoc(doc(db, "operatorStatus", "op1")));
    await assertFails(getDocs(collection(db, "operatorStatus")));
    const guestDb = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(guestDb, "operatorStatus", "op1")));
  });

  it("admin can list and delete legacy operatorStatus docs, but not create or update them", async () => {
    const db = testEnv.authenticatedContext(ADMIN.sub, ADMIN).firestore();
    await assertSucceeds(getDocs(collection(db, "operatorStatus")));
    await assertFails(setDoc(doc(db, "operatorStatus", "op9"), { operatorId: "op9" }));
    await assertFails(updateDoc(doc(db, "operatorStatus", "op1"), { businessName: "Changed" }));
    await assertSucceeds(deleteDoc(doc(db, "operatorStatus", "op1")));
  });
});

describe("account deletion (23 Dec 2026)", () => {
  it("owner can delete own profile, application, chat and tickets; others cannot", async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, "users", "passenger1"), { fullName: "Test", phone: "9876543210" });
      await setDoc(doc(db, "supportChats", "user_passenger1"), {
        userId: "passenger1", userName: "Test", userPhone: "9876543210",
        userEmail: "passenger@example.com", userRole: "PASSENGER",
        status: "OPEN", lastMessage: "hi", lastMessageAt: serverTimestamp(),
        lastSender: "USER", unreadForAdmin: 1, unreadForUser: 0,
        createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, "supportChats", "user_passenger1", "messages", "m1"), {
        senderId: "passenger1", senderRole: "USER", text: "hi",
        createdAt: serverTimestamp(),
      });
      await setDoc(doc(db, "supportTickets", "T1"), {
        userId: "passenger1", status: "OPEN",
      });
    });
    const otherDb = testEnv.authenticatedContext(PASSENGER2.sub, PASSENGER2).firestore();
    await assertFails(deleteDoc(doc(otherDb, "users", "passenger1")));
    await assertFails(deleteDoc(doc(otherDb, "supportChats", "user_passenger1")));
    await assertFails(deleteDoc(doc(otherDb, "supportChats", "user_passenger1", "messages", "m1")));
    await assertFails(deleteDoc(doc(otherDb, "supportTickets", "T1")));
    await assertFails(deleteDoc(doc(otherDb, "operatorApplications", "op1")));

    const db = testEnv.authenticatedContext(PASSENGER.sub, PASSENGER).firestore();
    const batch = writeBatch(db);
    batch.delete(doc(db, "supportChats", "user_passenger1", "messages", "m1"));
    batch.delete(doc(db, "supportChats", "user_passenger1"));
    batch.delete(doc(db, "supportTickets", "T1"));
    batch.delete(doc(db, "users", "passenger1"));
    await assertSucceeds(batch.commit());
  });

  it("operator can delete own application, vehicle, documents and status; others cannot", async () => {
    const otherDb = testEnv.authenticatedContext(PASSENGER.sub, PASSENGER).firestore();
    await assertFails(deleteDoc(doc(otherDb, "vehicles", "VEH1")));
    await assertFails(deleteDoc(doc(otherDb, "vehicleDocuments", "VEH2")));
    await assertFails(deleteDoc(doc(otherDb, "operatorStatus", "op1")));

    const opDb = testEnv.authenticatedContext(OPERATOR.sub, OPERATOR).firestore();
    const batch = writeBatch(opDb);
    batch.delete(doc(opDb, "vehicleDocuments", "VEH2"));
    batch.delete(doc(opDb, "vehicles", "VEH2"));
    batch.delete(doc(opDb, "vehicles", "VEH1"));
    batch.delete(doc(opDb, "operatorStatus", "op1"));
    batch.delete(doc(opDb, "operatorApplications", "op1"));
    await assertSucceeds(batch.commit());
  });
});
