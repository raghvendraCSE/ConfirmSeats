// --- PURVANCHAL EXPRESSWAY AUTHORIZED STOPS ---
    // Strict compliance: Only lawful interchanges, service plazas & toll plazas (No ramp/carriageway stopping)
// RULE (Giri, 14 Dec 2026): any new stop MUST be inserted serial-wise at
// its real route position (by km) with sequences renumbered, never appended
// at the end. lat/lng power GPS auto current-stop detection — keep them.
export const AUTHORIZED_STOPS = [
      // Bahraich (22 Dec 2026): NOT on the Purvanchal Expressway — a
      // north branch from Lucknow via Barabanki (NH-27/NH-927, ~128 km
      // by road). Signed km is negative (opposite direction from the
      // expressway stops) so |km difference| stays the true road
      // distance; sequence 0 (before Lucknow) keeps the Lucknow-
      // Bahraich seat-claim span at 1 unit, and every later stop
      // renumbered +1 per the rule above.
      { id: 'BHR', lat: 27.5752, lng: 81.5954, name: 'Bahraich', km: -128, sequence: 0, hub: 'Bahraich' },
      { id: 'LKO', lat: 26.8467, lng: 80.9462, name: 'Lucknow', km: 0, sequence: 1, hub: 'Lucknow' },
      // Sultanpur (22 Dec 2026): Purvanchal Expressway Sultanpur
      // interchange chainage 121+860 (SH-9 Sultanpur-Faizabad Road),
      // before Ayodhya on the expressway — km 122, sequence 1, and
      // every later stop renumbered +1 per the rule above.
      { id: 'SLN', lat: 26.2589, lng: 82.0717, name: 'Sultanpur', km: 122, sequence: 2, hub: 'Sultanpur' },
      { id: 'AYD', lat: 26.7922, lng: 82.1998, name: 'Ayodhya', km: 135, sequence: 3, hub: 'Ayodhya' },
      // Ambedkar Nagar (22 Dec 2026): Purvanchal Expressway Akbarpur-
      // Dostpur cut chainage 161 (MDR-113E), after Ayodhya and before
      // Azamgarh — km 161, sequence 3, later stops renumbered +1.
      { id: 'ABN', lat: 26.4201, lng: 82.5383, name: 'Ambedkar Nagar', km: 161, sequence: 4, hub: 'Ambedkar Nagar' },
      { id: 'AZM', lat: 26.0666, lng: 83.1859, name: 'Azamgarh', km: 270, sequence: 5, hub: 'Azamgarh' },
      { id: 'GKP', lat: 26.7606, lng: 83.3732, name: 'Gorakhpur', km: 275, sequence: 6, hub: 'Gorakhpur' },
      { id: 'MAU', lat: 25.9417, lng: 83.5619, name: 'Mau', km: 320, sequence: 7, hub: 'Mau' },
      { id: 'VNS', lat: 25.3176, lng: 82.9739, name: 'Varanasi', km: 320, sequence: 8, hub: 'Varanasi' },
      { id: 'GZP', lat: 25.584, lng: 83.577, name: 'Ghazipur', km: 340, sequence: 9, hub: 'Ghazipur' },
      { id: 'BUI', lat: 25.7588, lng: 84.1489, name: 'Ballia', km: 380, sequence: 10, hub: 'Ballia' }
    ];

    // Default search date (kept for compatibility with the existing App import).
export const DEMO_DATE = new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10); // IST date (UTC+5:30) — toISOString() is UTC, so 00:00-05:30 IST it returned tomorrow
export const INITIAL_VEHICLES = [];

export const INITIAL_TRIPS = [];

    export const INITIAL_BOOKINGS = [];

    
export const ADMIN_EMAIL = 'rnc93056@gmail.com';

// Car model (13 Dec 2026): one car on Lucknow-Ghazipur, booked per seat
// or as a whole car. `seats` is passenger seats (driver excluded) and
// `layout` drives the car seat map: front passenger seat, then rear rows.
export const OP_VEHICLE_TYPES = [
      { label: 'Hatchback (4 seats)', layout: 'car4', seats: 4 },
      { label: 'Sedan (4 seats)', layout: 'car4', seats: 4 },
      { label: 'SUV / MUV (6 seats)', layout: 'car6', seats: 6 },
      { label: 'SUV / MUV (7 seats)', layout: 'car7', seats: 7 }
    ];
export const OP_DL_TYPES = [
      { id: 'LMV-TR', label: 'LMV Transport (commercial car)' }
    ];
export const OP_DOC_LABELS = {
      dl: 'Driving licence',
      rc: 'Registration Certificate (RC)',
      permit: 'Route / tourist permit',
      fitness: 'Fitness certificate',
      insurance: 'Insurance policy'
    };
// Operator signup collects only the account section; identity/vehicle
// details are added later from the operator portal after approval.
export const EMPTY_OP_FORM = {
      businessName: '',
      consent: false
    };


