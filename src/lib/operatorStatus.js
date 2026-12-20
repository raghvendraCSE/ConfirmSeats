// ConfirmSeats — legacy operator status (operatorStatus/{operatorId}).
//
// Legacy operator status docs. The passenger ₹20 platform fee goes to
// the admin UPI, so nothing here is written any more. Old docs may
// still carry an operator UPI ID, so the rules make them admin-only
// (security batch, 20 Dec 2026); only subscribe from an admin session,
// and clean the docs up with deleteLegacyOperatorStatus() in
// cloudData.js (admin panel button).

import { db } from "./firebase.js";
import { collection, onSnapshot } from "firebase/firestore";

export const OPERATOR_STATUS_COLLECTION = "operatorStatus";

// Live listener for the legacy operator status docs. Admin-only read
// in the rules — subscribing as anyone else just errors. onError keeps
// the last list.
export function subscribeOperatorStatus(onData, onError) {
  try {
    return onSnapshot(
      collection(db, OPERATOR_STATUS_COLLECTION),
      (snapshot) => {
        onData(
          snapshot.docs.map((item) => ({ id: item.id, ...item.data() })),
        );
      },
      (error) => {
        console.warn("Operator status unavailable:", error);
        if (onError) onError(error);
      },
    );
  } catch (error) {
    console.warn("Operator status unavailable:", error);
    if (onError) onError(error);
    return () => {};
  }
}
