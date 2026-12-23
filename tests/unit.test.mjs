// Core logic unit tests — run: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  seatClaimKeys,
  PLATFORM_FEE_PER_PASSENGER_RUPEES,
  platformFeeRupees,
  bookingAmounts,
  passwordChecks,
  isStrongPassword,
} from "../src/lib/coreLogic.ts";
import { calculateFare } from "../src/features/booking/bookingLogic.js";

test("seatClaimKeys: one key per seat per segment", () => {
  assert.deepEqual(seatClaimKeys([12], 2, 5), ["12_2", "12_3", "12_4"]);
  assert.deepEqual(seatClaimKeys([1, 2], 0, 2), ["1_0", "1_1", "2_0", "2_1"]);
});

test("seatClaimKeys: overlapping segments share keys, disjoint do not", () => {
  const a = seatClaimKeys([7], 0, 4);
  const b = seatClaimKeys([7], 3, 8);
  const c = seatClaimKeys([7], 4, 8);
  assert.ok(a.some((k) => b.includes(k)), "overlap must collide");
  assert.ok(!a.some((k) => c.includes(k)), "adjacent must not collide");
});

test("seatClaimKeys: invalid input throws", () => {
  assert.throws(() => seatClaimKeys([], 0, 2));
  assert.throws(() => seatClaimKeys([1], 5, 5));
  assert.deepEqual(seatClaimKeys([1], 5, 2), ["1_2", "1_3", "1_4"]); // reverse route
  assert.throws(() => seatClaimKeys([1.5], 0, 2));
});

test("platform fee: ₹20 per passenger to ConfirmSeats, on top of fare", () => {
  assert.equal(PLATFORM_FEE_PER_PASSENGER_RUPEES, 20);
  assert.equal(platformFeeRupees(1), 20);
  assert.equal(platformFeeRupees(3), 60);
  assert.equal(platformFeeRupees(0), 0);
  assert.equal(platformFeeRupees(-2), 0);
});

test("bookingAmounts: operator gets full fare, fee separate", () => {
  assert.deepEqual(bookingAmounts(500, 2), {
    operatorFare: 1000,
    platformFee: 40,
    totalPayable: 1040,
    balanceDue: 1000,
  });
  assert.deepEqual(bookingAmounts(500, 0), {
    operatorFare: 0,
    platformFee: 0,
    totalPayable: 0,
    balanceDue: 0,
  });
});

// --- Route order / search direction / boarding points / master list ---
import {
  ROUTES,
  routeBetween,
  isValidTripRoute,
  tripServesSegment,
  tripHasCrossedStop,
  boardingPointsFor,
} from "../src/data/routes.js";
import {
  CITY_MASTER_LIST,
  ENABLED_CITY_IDS,
  UP_CORRIDORS,
} from "../src/data/cityMasterList.js";
import { AUTHORIZED_STOPS } from "../src/data/seedData.js";

test("routes: main line and branches in road order", () => {
  assert.deepEqual(ROUTES[0].stops, ["LKO", "SLN", "AYD", "ABN", "AZM", "MAU", "GZP", "BUI"]);
  assert.equal(routeBetween("LKO", "SLN").forward, true);
  assert.equal(routeBetween("SLN", "LKO").forward, false);
  assert.equal(routeBetween("SLN", "SLN"), null);
  assert.equal(routeBetween("LKO", "GKP").route.id, "gorakhpur-branch");
  assert.equal(routeBetween("AZM", "VNS").route.id, "varanasi-branch");
  assert.equal(routeBetween("GKP", "VNS"), null); // no car runs this pair
  assert.equal(routeBetween("MAU", "GKP"), null);
  // Bahraich branch: only Lucknow <-> Bahraich runs.
  assert.equal(routeBetween("BHR", "LKO").route.id, "bahraich-branch");
  assert.equal(routeBetween("LKO", "BHR").forward, false);
  assert.equal(routeBetween("BHR", "GZP"), null);
  assert.equal(routeBetween("BHR", "BHR"), null);
});

test("trip publish: both directions valid on one route", () => {
  assert.equal(isValidTripRoute("LKO", "GZP"), true);
  assert.equal(isValidTripRoute("GZP", "LKO"), true); // wapsi
  assert.equal(isValidTripRoute("BUI", "AYD"), true);
  assert.equal(isValidTripRoute("GKP", "VNS"), false);
  assert.equal(isValidTripRoute("LKO", "LKO"), false);
  assert.equal(isValidTripRoute("LKO", "SLN"), true);
  assert.equal(isValidTripRoute("SLN", "LKO"), true);
  assert.equal(isValidTripRoute("LKO", "BHR"), true);
  assert.equal(isValidTripRoute("BHR", "LKO"), true);
  assert.equal(isValidTripRoute("BHR", "AYD"), false);
});

test("search: intermediate boarding allowed, reverse/branch blocked", () => {
  const outward = { originId: "LKO", destinationId: "GZP" };
  assert.equal(tripServesSegment(outward, "LKO", "GZP"), true);
  assert.equal(tripServesSegment(outward, "AYD", "GZP"), true);
  assert.equal(tripServesSegment(outward, "LKO", "SLN"), true);
  assert.equal(tripServesSegment(outward, "SLN", "AYD"), true);
  assert.equal(tripServesSegment(outward, "SLN", "LKO"), false);
  assert.equal(tripServesSegment(outward, "AZM", "MAU"), true);
  assert.equal(tripServesSegment(outward, "GZP", "LKO"), false); // reverse
  assert.equal(tripServesSegment(outward, "LKO", "GKP"), false); // branch
  assert.equal(tripServesSegment(outward, "LKO", "BUI"), false); // beyond dest
  const ret = { originId: "GZP", destinationId: "LKO" };
  assert.equal(tripServesSegment(ret, "GZP", "LKO"), true);
  assert.equal(tripServesSegment(ret, "MAU", "AYD"), true);
  assert.equal(tripServesSegment(ret, "LKO", "GZP"), false);
  const gkpCar = { originId: "LKO", destinationId: "GKP" };
  assert.equal(tripServesSegment(gkpCar, "AYD", "GKP"), true);
  assert.equal(tripServesSegment(gkpCar, "AYD", "AZM"), false);
});

test("seat overlap case: Lucknow->Ghazipur vs Ayodhya->Ghazipur share seat segment", () => {
  // Global sequence units (existing claims space): BHR 0, LKO 1, SLN 2, AYD 3, ABN 4, GZP 9.
  const seq = Object.fromEntries(AUTHORIZED_STOPS.map((s) => [s.id, s.sequence]));
  const a = seatClaimKeys([1], seq.LKO, seq.GZP);
  const b = seatClaimKeys([1], seq.AYD, seq.GZP);
  assert.ok(a.some((k) => b.includes(k)), "same seat must collide");
  // Seat freed after drop: LKO->AYD then AYD->GZP reuses the seat.
  const c = seatClaimKeys([1], seq.LKO, seq.AYD);
  assert.ok(!c.some((k) => b.includes(k)), "adjacent legs must not collide");
});

test("running trip: crossed boarding stop no longer bookable, both directions", () => {
  const outward = { originId: "LKO", destinationId: "GZP", currentStopId: "AYD" };
  assert.equal(tripHasCrossedStop(outward, "LKO"), true);
  assert.equal(tripHasCrossedStop(outward, "AZM"), false);
  const ret = { originId: "GZP", destinationId: "LKO", currentStopId: "MAU" };
  assert.equal(tripHasCrossedStop(ret, "GZP"), true);
  assert.equal(tripHasCrossedStop(ret, "AYD"), false);
});

test("boarding points seeded for every enabled city", () => {
  for (const id of ENABLED_CITY_IDS) {
    assert.ok(boardingPointsFor(id).length >= 2, id);
  }
  assert.ok(boardingPointsFor("LKO").includes("Charbagh"));
});

test("master list: 75 districts, only 9 enabled, all in a corridor", () => {
  assert.equal(CITY_MASTER_LIST.length, 75);
  assert.deepEqual(
    [...ENABLED_CITY_IDS].sort(),
    AUTHORIZED_STOPS.map((s) => s.id).sort(),
  );
  const covered = new Set(UP_CORRIDORS.flatMap((c) => c.stops));
  for (const city of CITY_MASTER_LIST) {
    assert.ok(covered.has(city.id), `${city.id} missing from corridors`);
    assert.ok(city.nameHi.length > 0, `${city.id} missing Hindi name`);
  }
});

import { distanceKm } from "../src/data/routes.js";
test("nearest enabled city for a non-enabled district (Amethi)", () => {
  const place = CITY_MASTER_LIST.find((c) => c.id === "UP-AMETHI");
  const enabled = CITY_MASTER_LIST.filter((c) => c.enabledInFromTo);
  const ranked = enabled
    .map((c) => ({ id: c.id, km: distanceKm([place.lat, place.lng], [c.lat, c.lng]) }))
    .sort((a, b) => a.km - b.km);
  assert.ok(ranked[0].km > 0 && ranked[0].km < 150, JSON.stringify(ranked[0]));
  assert.equal(ranked[0].id, "SLN");
  for (const c of CITY_MASTER_LIST) {
    assert.ok(Number.isFinite(c.lat) && Number.isFinite(c.lng), c.id);
  }
});

import {
  POPULAR_CITY_IDS,
  searchMasterList,
  nearestEnabledCity,
} from "../src/data/cityMasterList.js";

test("search: empty field shows only 5-8 popular enabled cities", () => {
  assert.ok(POPULAR_CITY_IDS.length >= 5 && POPULAR_CITY_IDS.length <= 8);
  for (const id of POPULAR_CITY_IDS) {
    const city = CITY_MASTER_LIST.find((c) => c.id === id);
    assert.ok(city && city.enabledInFromTo, `${id} must be enabled`);
  }
  assert.deepEqual(searchMasterList(""), []);
  assert.deepEqual(searchMasterList("   "), []);
});

test("search: typing searches all 75 districts, enabled first", () => {
  // Every district is findable by its own name.
  for (const city of CITY_MASTER_LIST) {
    const hits = searchMasterList(city.name);
    assert.ok(hits.some((c) => c.id === city.id), `${city.name} not found`);
  }
  // Partial + Hindi match; Sultanpur is enabled/bookable (22 Dec 2026).
  const sultanpur = searchMasterList("sultan");
  assert.ok(sultanpur.some((c) => c.id === "SLN" && c.enabledInFromTo));
  const hindi = searchMasterList("सुल्तानपुर");
  assert.ok(hindi.some((c) => c.id === "SLN"));
  // Ambedkar Nagar is enabled/bookable (22 Dec 2026), Hindi match too.
  const ambedkar = searchMasterList("ambedkar");
  assert.ok(ambedkar.some((c) => c.id === "ABN" && c.enabledInFromTo));
  assert.ok(searchMasterList("अम्बेडकर").some((c) => c.id === "ABN"));
  // Bahraich is enabled/bookable (22 Dec 2026), Hindi match too.
  const bahraich = searchMasterList("bahraich");
  assert.ok(bahraich.some((c) => c.id === "BHR" && c.enabledInFromTo));
  assert.ok(searchMasterList("बहराइच").some((c) => c.id === "BHR"));
  // Enabled matches rank before non-enabled ones.
  const mixed = searchMasterList("a");
  const firstDisabled = mixed.findIndex((c) => !c.enabledInFromTo);
  assert.ok(mixed.slice(0, firstDisabled).every((c) => c.enabledInFromTo));
  assert.ok(mixed.length > 10, "search must reach beyond the 11 enabled cities");
});

test("search: non-enabled district resolves to nearest enabled city, never itself", () => {
  for (const place of CITY_MASTER_LIST.filter((c) => !c.enabledInFromTo)) {
    const nearest = nearestEnabledCity(place);
    assert.ok(nearest, place.id);
    assert.ok(nearest.city.enabledInFromTo, place.id);
    assert.notEqual(nearest.city.id, place.id);
    assert.ok(Number.isFinite(nearest.km) && nearest.km > 0, place.id);
  }
  const amethi = CITY_MASTER_LIST.find((c) => c.id === "UP-AMETHI");
  assert.equal(nearestEnabledCity(amethi).city.id, "SLN");
});

import {
  DISTRICT_POINTS,
  districtPointsFor,
  nearestEnabledPoint,
} from "../src/data/cityMasterList.js";
import { BOARDING_POINTS } from "../src/data/routes.js";

test("points: every district has 3-4 boarding points with Hindi names + coords", () => {
  for (const city of CITY_MASTER_LIST) {
    const points = city.enabledInFromTo
      ? boardingPointsFor(city.id).map((name) => ({ name }))
      : districtPointsFor(city.id);
    assert.ok(points.length >= 3 && points.length <= 5, `${city.id}: ${points.length}`);
    if (!city.enabledInFromTo) {
      for (const pt of points) {
        assert.ok(pt.nameHi.length > 0, `${city.id} ${pt.name} Hindi`);
        assert.ok(Number.isFinite(pt.lat) && Number.isFinite(pt.lng), `${city.id} ${pt.name} coords`);
      }
    }
  }
  assert.equal(Object.keys(DISTRICT_POINTS).length, 66);
  for (const id of ENABLED_CITY_IDS) {
    assert.ok(BOARDING_POINTS[id].length >= 4, `${id} topped up to 4+`);
  }
});

test("nearest suggestion resolves to an enabled boarding point", () => {
  const amethi = CITY_MASTER_LIST.find((c) => c.id === "UP-AMETHI");
  const nearest = nearestEnabledPoint(amethi);
  assert.equal(nearest.city.id, "SLN");
  assert.ok(boardingPointsFor("SLN").includes(nearest.point));
  assert.ok(nearest.km > 0 && nearest.km < 150);
  for (const place of CITY_MASTER_LIST.filter((c) => !c.enabledInFromTo)) {
    const n = nearestEnabledPoint(place);
    assert.ok(n.city.enabledInFromTo && n.point, place.id);
  }
});

// --- P0 passenger fixes (15 Dec 2026): return-trip seat/lock overlap ---
import {
  doSegmentsOverlap,
  getOccupiedSeatsForSegment,
} from "../src/features/booking/bookingLogic.js";

test("overlap: return trip (fromSeq > toSeq) still overlaps", () => {
  assert.equal(doSegmentsOverlap(8, 0, 0, 3), true);
  assert.equal(doSegmentsOverlap(8, 3, 0, 3), false); // adjacent, seat reusable
  assert.equal(doSegmentsOverlap(3, 8, 8, 3), true);
});

test("occupied seats: live lock blocks seat on return leg", () => {
  const lock = [{ tripId: "T", seats: [4], originSeq: 0, destSeq: 3, expiresAt: Date.now() + 60000 }];
  assert.deepEqual(getOccupiedSeatsForSegment("T", 8, 0, [], lock), [4]);
  const revLock = [{ tripId: "T", seats: [5], originSeq: 3, destSeq: 0, expiresAt: Date.now() + 60000 }];
  assert.deepEqual(getOccupiedSeatsForSegment("T", 0, 8, [], revLock), [5]);
});

// --- Passenger fixes round 2 (15 Dec 2026) ---
import {
  rescheduleSeatCapacity,
  isRescheduleCandidate,
} from "../src/features/booking/rescheduleLogic.js";

test("reschedule capacity: derived from vehicle, never invented 16", () => {
  const trip = { id: "T1", vehicleId: "V1" }; // raw trip doc: no totalCapacity
  assert.equal(rescheduleSeatCapacity(trip, [{ id: "V1", approvedCapacity: 4 }]), 4);
  assert.equal(rescheduleSeatCapacity(trip, []), 0);
  assert.equal(rescheduleSeatCapacity({ totalCapacity: 7 }, []), 7);
});

test("reschedule candidate: segment match + women-only guard", () => {
  const booking = { tripId: "OLD", originId: "AYD", destinationId: "MAU", passengerGender: "Male" };
  const segTrip = { id: "T2", status: "SCHEDULED", date: "2026-12-20", originId: "LKO", destinationId: "GZP" };
  assert.equal(isRescheduleCandidate(segTrip, booking, "2026-12-15"), true);
  assert.equal(isRescheduleCandidate({ ...segTrip, womenOnly: true }, booking, "2026-12-15"), false);
  assert.equal(isRescheduleCandidate({ ...segTrip, date: "2026-12-01" }, booking, "2026-12-15"), false);
});

test("search: Faizabad alias finds Ayodhya", () => {
  const hits = searchMasterList("Faizabad");
  assert.ok(hits.some((c) => c.district === "Ayodhya"), "Ayodhya district expected");
});

// --- Operator A–Z fixes (15 Dec 2026) ---
import {
  linkedOperatorVehicles,
  approvedOperatorVehicles,
  normalizeIndianMobile,
  manifestEmptyMessage,
} from "../src/features/operator/operatorLogic.js";
import { HI_TEXT, STRINGS } from "../src/lib/i18n.js";
import { readFileSync } from "node:fs";

test("operator vehicles: count only this operator's approved vehicles", () => {
  const vehicles = [
    { id: "V1", operatorId: "OP1", status: "APPROVED" },
    { id: "V2", operatorId: "OP1", status: "PENDING" },
    { id: "V3", operatorId: "OP2", status: "APPROVED" },
    { id: "V4", operatorId: "OP3", status: "APPROVED" },
  ];
  assert.deepEqual(linkedOperatorVehicles(vehicles, "OP1").map((v) => v.id), ["V1", "V2"]);
  assert.deepEqual(approvedOperatorVehicles(vehicles, "OP1").map((v) => v.id), ["V1"]);
  assert.equal(approvedOperatorVehicles(vehicles, "OP-NONE").length, 0);
  assert.equal(linkedOperatorVehicles(null, "OP1").length, 0);
});

test("phone normalization: +91 and leading 0 become 10-digit mobile", () => {
  assert.equal(normalizeIndianMobile("9876543210"), "9876543210");
  assert.equal(normalizeIndianMobile("09876543210"), "9876543210");
  assert.equal(normalizeIndianMobile("+91 98765 43210"), "9876543210");
  assert.equal(normalizeIndianMobile("919876543210"), "9876543210");
  assert.equal(normalizeIndianMobile(""), "");
  assert.equal(normalizeIndianMobile("12345"), "12345"); // incomplete: untouched
});

test("manifest empty state: everyone-checked-in only when true", () => {
  assert.equal(
    manifestEmptyMessage({ filter: "BOOKED", totalBookings: 0, confirmedCount: 0, checkedInCount: 0 }),
    "No passengers yet.",
  );
  assert.equal(
    manifestEmptyMessage({ filter: "BOOKED", totalBookings: 2, confirmedCount: 2, checkedInCount: 2 }),
    "No booked passengers waiting. Everyone has checked in.",
  );
  assert.equal(
    manifestEmptyMessage({ filter: "BOOKED", totalBookings: 1, confirmedCount: 0, checkedInCount: 0 }),
    "No booked passengers waiting.",
  );
  assert.equal(
    manifestEmptyMessage({ filter: "CHECKED_IN", totalBookings: 1, confirmedCount: 1, checkedInCount: 0 }),
    "No passenger has checked in yet. Scan a ticket to check in.",
  );
});

test("operator Hindi labels and commercial-car-first wording are present", () => {
  assert.equal(HI_TEXT["Collection"], "कलेक्शन");
  assert.equal(HI_TEXT["Add Vehicle"], "वाहन जोड़ें");
  assert.ok(STRINGS.hi["seats.advance"].includes("ConfirmSeats"));
  assert.equal(STRINGS.en["track.title"], "Track Your Bus or Car — Live");
  assert.equal(STRINGS.en["hero.titleB"], "Commercial Cars, Taxis & Buses");
  assert.equal(STRINGS.hi["hero.titleA"], "कमर्शियल कार, टैक्सी व बस में");
  assert.ok(STRINGS.hi["checkout.modeUpi"].includes("ConfirmSeats"));
  const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.ok(app.includes("Lucknow to Ghazipur Commercial Car, Taxi & Bus Booking"));
  assert.ok(app.includes("Purvanchal Expressway commercial cars, taxis & buses"));
  assert.ok(!app.includes("Lucknow to Ghazipur Bus Booking"));
  assert.ok(!app.includes("buses & vans"));
  const manifest = readFileSync(new URL("../public/manifest.webmanifest", import.meta.url), "utf8");
  assert.ok(manifest.includes("commercial car, taxi & bus booking"));
  const index = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.ok(index.includes("Lucknow to Ghazipur Commercial Car, Taxi &amp; Bus Booking"));
  assert.ok(!manifest.includes("bus booking. Search buses,"));
});

test("password policy: 8+ chars with a letter and a number", () => {
  assert.equal(isStrongPassword("ram12345"), true);
  assert.equal(isStrongPassword("Ram@2026"), true);
  assert.equal(isStrongPassword("12345678"), false); // no letter
  assert.equal(isStrongPassword("abcdefgh"), false); // no number
  assert.equal(isStrongPassword("ram123"), false); // too short
  assert.equal(isStrongPassword(""), false);
  assert.deepEqual(passwordChecks("ram12345"), { length: true, letter: true, number: true });
  assert.deepEqual(passwordChecks("123"), { length: false, letter: false, number: true });
});

import { splitVehicleDocuments, reviewedDocumentStatuses } from "../src/lib/coreLogic.ts";

test("vehicle documents: URLs split out, public doc keeps statuses only", () => {
  const { statuses, urls } = splitVehicleDocuments({
    rc: "https://firebasestorage.example/rc.jpg?token=x",
    fitness: "PENDING_REVIEW",
    permit: "VERIFIED",
  });
  assert.deepEqual(statuses, {
    rc: "UPLOADED",
    fitness: "NOT_UPLOADED",
    permit: "VERIFIED",
    insurance: "NOT_UPLOADED",
  });
  assert.deepEqual(Object.keys(urls), ["rc"]);
});

test("vehicle documents: missing upload never becomes VERIFIED", () => {
  const out = reviewedDocumentStatuses(
    { rc: "UPLOADED", fitness: "NOT_UPLOADED" },
    ["rc"],
    true,
  );
  assert.equal(out.rc, "VERIFIED");
  assert.equal(out.fitness, "NOT_UPLOADED");
  assert.equal(out.permit, "NOT_UPLOADED");
  const rejected = reviewedDocumentStatuses({}, ["insurance"], false);
  assert.equal(rejected.insurance, "REJECTED");
  assert.equal(rejected.rc, "NOT_UPLOADED");
});

test("calculateFare: unknown/legacy stop id falls back, never crashes", () => {
  const trip = { farePerKm: 1.15, baseFare: 60 };
  assert.equal(calculateFare({ farePerKm: 1.2 }, "LKO", "SLN"), 150); // 122 km x 1.2 -> 150
  assert.equal(calculateFare({ farePerKm: 1.2 }, "SLN", "LKO"), 150); // reverse same fare
  assert.equal(calculateFare({ farePerKm: 1.2 }, "LKO", "ABN"), 190); // 161 km x 1.2 -> 190
  assert.equal(calculateFare({ farePerKm: 1.2 }, "ABN", "LKO"), 190); // reverse same fare
  assert.equal(calculateFare({ farePerKm: 1.2 }, "LKO", "BHR"), 150); // 128 km x 1.2 -> 150
  assert.equal(calculateFare({ farePerKm: 1.2 }, "BHR", "LKO"), 150); // reverse same fare
  assert.equal(calculateFare(trip, "XXX", "GZP"), calculateFare(trip, "LKO", "GZP"));
  assert.ok(calculateFare(trip, "LKO", "GZP") > calculateFare(trip, "LKO", "AYD"));
});

// --- Fare integrity + stops single source (20 Dec 2026) ---
// AUTHORIZED_STOPS (seedData) is the canonical stop list. The server
// copy in src/functions/payments.js and stopInfo in
// firestore.rules cannot import it (functions deploy only
// src/functions; rules are not code), so this test compares all three
// and fails if any drifts — that is what keeps one source of truth.
test("stops: seedData, payments.js and firestore.rules agree", () => {
  const payments = readFileSync(
    new URL("../src/functions/payments.js", import.meta.url), "utf8",
  );
  const rules = readFileSync(
    new URL("../firestore.rules", import.meta.url), "utf8",
  );
  for (const stop of AUTHORIZED_STOPS) {
    assert.ok(
      payments.includes(`${stop.id}: { km: ${stop.km}, seq: ${stop.sequence} }`),
      `payments.js STOPS missing/mismatched ${stop.id}`,
    );
    assert.ok(
      rules.includes(`id == '${stop.id}' ? [${stop.sequence}, ${stop.km}]`),
      `firestore.rules stopInfo missing/mismatched ${stop.id}`,
    );
  }
  // No legacy stops left on the server.
  for (const legacy of ["BBK", "AMH", "AKB", "TND"]) {
    assert.ok(!payments.includes(`${legacy}: {`), `payments.js still has ${legacy}`);
  }
  // Reverse route allowed and phone-OTP counts as verified server-side,
  // matching verifiedUser() in firestore.rules.
  assert.ok(payments.includes("d.seq === o.seq"), "reverse route must be allowed");
  assert.ok(!payments.includes("d.seq <= o.seq"), "reverse route still rejected");
  assert.ok(
    payments.includes('sign_in_provider === "phone"'),
    "phone-OTP must count as verified in payments.js",
  );
  // Rules recompute the fare from the trip doc.
  assert.ok(rules.includes("expectedTotalFare(b, trip,"), "rules fare check missing");
});

test("calculateFare: segment, reverse and whole-car amounts", () => {
  const trip = { farePerKm: 1.2, baseFare: 50 };
  assert.equal(calculateFare(trip, "LKO", "GZP"), 410); // 340x1.2=408->410, baseFare ignored
  assert.equal(calculateFare(trip, "GZP", "LKO"), 410); // wapsi, same fare
  assert.equal(calculateFare(trip, "AYD", "GZP"), 250); // segment 205 km
  assert.equal(calculateFare(trip, "LKO", "GKP"), 330); // Gorakhpur exists
  assert.equal(calculateFare(trip, "LKO", "BUI"), 460); // Ballia exists
  assert.equal(calculateFare(trip, "AZM", "VNS"), 60); // Varanasi segment
  // Whole car = per-seat fare x every seat, no special price.
  assert.equal(calculateFare(trip, "LKO", "GZP") * 4, 1640);
});

test("authDomain is the site domain, not firebaseapp.com (phone Google redirect)", () => {
  // Phone Google sign-in uses signInWithRedirect; its helper lives on
  // authDomain. A different site there gets storage-partitioned by phone
  // browsers and the return dies with "missing initial state". Hosting
  // serves /__/auth/* on confirmseats.in itself, so no rewrite is needed.
  const firebaseJs = readFileSync(
    new URL("../src/lib/firebase.js", import.meta.url),
    "utf8",
  );
  assert.ok(
    firebaseJs.includes('VITE_FIREBASE_AUTH_DOMAIN || "confirmseats.in"'),
    "firebase.js authDomain fallback must be confirmseats.in",
  );
  assert.ok(
    !firebaseJs.includes('|| "confirmseat-e39a8.firebaseapp.com"'),
    "firebase.js must not fall back to the firebaseapp.com authDomain",
  );
  const sw = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");
  assert.ok(
    sw.includes('authDomain: "confirmseats.in"'),
    "sw.js config copy must match firebase.js authDomain",
  );
});

test("OCR failures say why, and the client message stays plain", () => {
  // 21 Dec 2026: every engine failure used to surface as "OCR keys are
  // not set yet" even when keys existed and the engines had failed for
  // quota/key/billing reasons, and the log carried no reason at all.
  const ocr = readFileSync(
    new URL("../src/functions/ocr.js", import.meta.url),
    "utf8",
  );
  assert.ok(ocr.includes('defineSecret("GOOGLE_VISION_API_KEY")'), "Vision secret must be wired");
  assert.ok(ocr.includes("viaGoogleVision"), "Vision engine missing");
  assert.ok(ocr.includes('"no-keys"'), "no-keys failure must be distinct");
  assert.ok(ocr.includes('"engines-failed"'), "engine failure must be distinct");
  assert.ok(ocr.includes("attempts"), "per-engine attempts must reach the client");
  assert.ok(!ocr.includes('throw new Error("OCR.space failed")'), "bare OCR.space error is back");
  assert.ok(!ocr.includes('throw new Error("Gemini failed")'), "bare Gemini error is back");
  const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.ok(!app.includes("Cloud OCR failed:"), "technical OCR line must not reach the operator");
  assert.ok(
    app.includes("Photo could not be read online. Trying in your browser"),
    "plain OCR fallback message missing",
  );
  assert.ok(app.includes("imageFileToBase64"), "photo must be shrunk before cloud OCR");
});

test("desktop header switchers stay hidden below xl (phone overflow)", () => {
  // 21 Dec 2026: .cs-switch { display:inline-flex } sits later in the
  // built CSS than Tailwind .hidden at equal specificity, so the
  // desktop role/language switchers (hidden xl:inline-flex) showed on
  // phones and, with the nowrap header row, pushed the page wider
  // than the screen. The guard rule must stay.
  const css = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
  assert.ok(
    css.includes(".cs-switch.hidden { display: none; }"),
    "cs-switch hidden guard missing — desktop switchers will leak onto phones",
  );
  assert.ok(
    css.includes("html, body { overflow-x: clip; }"),
    "html+body overflow-x clip safeguard missing",
  );
});

test("every major view has its own URL (address bar routing)", () => {
  // 23 Dec 2026: address bar stayed on confirmseats.in for every page.
  const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
  for (const pair of [
    'AUTH: "/login"', 'PROFILE: "/profile"', 'SUPPORT: "/help"',
    'MY_BOOKINGS: "/my-bookings"', 'OPERATOR_DASH: "/operator"',
    'ADMIN_DASH: "/admin"',
  ]) {
    assert.ok(app.includes(pair), `route missing: ${pair}`);
  }
  assert.ok(app.includes("useState(viewFromPath)"), "initial view must come from URL");
  assert.ok(
    app.includes('window.history.pushState({ view: currentView }, "", url)'),
    "view change must push its path",
  );
});
