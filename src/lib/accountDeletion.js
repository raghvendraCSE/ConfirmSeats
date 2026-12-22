// In-app account deletion (23 Dec 2026, Google Play requirement).
//
// Deleting the Firebase sign-in account alone left the profile,
// operator documents, push token and support chat behind. This helper
// removes the account's own data first; the caller deletes the sign-in
// account (deleteUser) only after this succeeds, because once the
// sign-in account is gone the client has no permission left to delete
// anything.
//
// What is deleted: profile, operator application + legacy operator
// status, staff/expenses settings, push token, support chats (with
// messages), support tickets, driver applications, the operator's
// vehicles and vehicle-document records, ratings the user wrote, and
// the user's Storage files (profile photos, operator documents, chat
// photos).
//
// What is deliberately kept: bookings, trips, payment/UTR records and
// SOS incidents. Those are the accounting, refund, dispute and safety
// records the delete-account page says may be retained; they are not
// touched here.
//
// Firestore/Storage rules only allow deleting your OWN records, so a
// hand-crafted client cannot use this path on anyone else's data.

import {
  collection,
  doc,
  getDocs,
  query,
  where,
  writeBatch,
} from "firebase/firestore";
import { ref, listAll, deleteObject } from "firebase/storage";
import { auth, authReady, db, storage } from "./firebase.js";

// deleteUser() needs a recent sign-in. Check BEFORE deleting any data,
// so a stale session is told to sign in again with everything still
// intact instead of losing the data and keeping the account.
const RECENT_LOGIN_MS = 5 * 60 * 1000;

export function assertRecentLogin(user) {
  const last = Date.parse(user?.metadata?.lastSignInTime || "");
  if (!Number.isFinite(last) || Date.now() - last > RECENT_LOGIN_MS) {
    const err = new Error("Recent sign-in required before account deletion.");
    err.code = "auth/requires-recent-login";
    throw err;
  }
}

async function deleteStorageFolder(path) {
  const folder = ref(storage, path);
  let listing;
  try {
    listing = await listAll(folder);
  } catch (err) {
    // No folder yet (never uploaded) is fine; anything else (rules not
    // published, offline) must stop the deletion so we never claim the
    // files are gone when they are not.
    if (err?.code === "storage/object-not-found") return;
    throw err;
  }
  await Promise.all(listing.items.map((item) => deleteObject(item)));
  for (const prefix of listing.prefixes) {
    await deleteStorageFolder(prefix.fullPath);
  }
}

async function collectQueryRefs(name, field, uid) {
  const snap = await getDocs(
    query(collection(db, name), where(field, "==", uid)),
  );
  return snap.docs.map((d) => d.ref);
}

export async function deleteAccountData(uid) {
  await authReady;
  if (!uid || auth.currentUser?.uid !== uid) {
    throw new Error("Please sign in again before deleting your account.");
  }
  assertRecentLogin(auth.currentUser);

  // 1. Storage files first: if this fails (e.g. new Storage rules not
  //    published yet) nothing else has been touched and the user can
  //    retry or email support.
  await deleteStorageFolder(`profile-photos/${uid}`);
  await deleteStorageFolder(`operator-docs/${uid}`);
  await deleteStorageFolder(`support-chat-images/user_${uid}`);

  // 2. Firestore records owned by this account.
  const refs = [
    doc(db, "users", uid),
    doc(db, "operatorApplications", uid),
    doc(db, "operatorStatus", uid),
    doc(db, "fcmTokens", uid),
    doc(db, "userSettings", uid),
  ];

  // Support chats: messages live in a subcollection, delete both.
  const chats = await getDocs(
    query(collection(db, "supportChats"), where("userId", "==", uid)),
  );
  for (const chat of chats.docs) {
    const messages = await getDocs(collection(db, "supportChats", chat.id, "messages"));
    refs.push(...messages.docs.map((m) => m.ref), chat.ref);
  }

  refs.push(...(await collectQueryRefs("supportTickets", "userId", uid)));
  refs.push(...(await collectQueryRefs("driverApplications", "operatorId", uid)));
  refs.push(...(await collectQueryRefs("tripRatings", "passengerId", uid)));

  // Operator vehicles + their document records. Trips and bookings
  // that reference them stay as the retained travel/payment record.
  const vehicles = await collectQueryRefs("vehicles", "operatorId", uid);
  for (const vehicleRef of vehicles) {
    refs.push(doc(db, "vehicleDocuments", vehicleRef.id), vehicleRef);
  }

  // Batch deletes in chunks (Firestore caps a batch at 500 writes).
  for (let i = 0; i < refs.length; i += 400) {
    const batch = writeBatch(db);
    for (const r of refs.slice(i, i + 400)) batch.delete(r);
    await batch.commit();
  }

  // 3. This device's leftover per-user keys (staff/expenses legacy).
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.includes(uid)) localStorage.removeItem(key);
    }
  } catch {
    // Storage unavailable (private mode): nothing to clean.
  }
}
