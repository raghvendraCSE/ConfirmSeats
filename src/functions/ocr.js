// Driver licence OCR — same engine chain as the BookBridge project
// (14 Dec 2026): 1. OCR.space, 2. Gemini vision, 3. Google Cloud Vision.
// Browser Tesseract stays as the client-side fallback when keys are unset
// or every engine fails. Keys in Secret Manager:
// OCR_SPACE_API_KEY, GEMINI_API_KEY, GOOGLE_VISION_API_KEY.
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { defineSecret } = require("firebase-functions/params");

const OCR_SPACE_API_KEY = defineSecret("OCR_SPACE_API_KEY");
const GEMINI_API_KEY = defineSecret("GEMINI_API_KEY");
const GOOGLE_VISION_API_KEY = defineSecret("GOOGLE_VISION_API_KEY");
const GROQ_API_KEY = defineSecret("GROQ_API_KEY");
const REGION = "asia-south1";

// --- Rate limits (security batch, 20 Dec 2026) ----------------------------
// checkPhoneRegistered is callable without sign-in (it runs before the
// login OTP), so without a limit anyone could probe which numbers have
// accounts; readLicenceOcr spends paid OCR/AI quota per call. Counters
// live in Firestore functionRateLimits/{hash} via the Admin SDK (the
// collection has no client rules match, so clients cannot read or reset
// them). Keys are SHA-256 hashes — a raw phone number or IP is never
// stored. expiresAt is set so a Firestore TTL policy on that field can
// sweep old counters (Console step, optional).
// App Check is NOT enforced here yet: enforcing before the web app is
// registered in App Check (reCAPTCHA site key + client init) would
// break phone login and OCR for everyone. Register first, watch the
// App Check metrics, then add enforceAppCheck: true to both callables.
const crypto = require("crypto");

function rateKey(scope, value) {
  return scope + "_" + crypto.createHash("sha256").update(String(value)).digest("hex");
}

// Fixed-window counter. Throws resource-exhausted past the limit. If
// Firestore itself is unreachable the call is allowed through (fail
// open): a counter outage must not lock real users out of login/OCR.
async function consumeRateLimit(scope, value, limit, windowMs) {
  try {
    const { getFirestore } = require("firebase-admin/firestore");
    const db = getFirestore();
    const ref = db.collection("functionRateLimits").doc(rateKey(scope, value));
    const now = Date.now();
    const allowed = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const data = snap.exists ? snap.data() : null;
      const windowStart = data && typeof data.windowStart === "number" ? data.windowStart : 0;
      if (!data || now - windowStart >= windowMs) {
        tx.set(ref, {
          count: 1,
          windowStart: now,
          expiresAt: new Date(now + windowMs),
        });
        return true;
      }
      if (data.count >= limit) return false;
      tx.update(ref, { count: data.count + 1 });
      return true;
    });
    if (!allowed) {
      throw new HttpsError(
        "resource-exhausted",
        "Too many attempts. Please wait a while and try again.",
      );
    }
  } catch (e) {
    if (e instanceof HttpsError) throw e;
    console.log("Rate limit check failed, allowing call:", e.message);
  }
}

function callerIp(request) {
  const forwarded = String(request.rawRequest?.headers?.["x-forwarded-for"] || "");
  const first = forwarded.split(",")[0].trim();
  return first || request.rawRequest?.ip || "unknown";
}

const RC_GEMINI_PROMPT =
  "This is a photo of an Indian vehicle Registration Certificate (RC). Read it and reply with ONLY a JSON " +
  'object with these keys: "reg_number", "owner_name", "model", "colour", "year", "capacity", ' +
  '"permit_number", "fitness_valid_until", "insurance_valid_until", "raw_text". Use an empty string for ' +
  "anything you cannot see clearly - never guess or invent. Dates as DD-MM-YYYY.";

const GEMINI_PROMPT =
  "This is a photo of an Indian driving licence (front side). Read it and reply with ONLY a JSON " +
  'object with these keys: "name", "licence_number", "date_of_birth", "valid_until", "rto", ' +
  '"licence_class", "emergency_contact", "raw_text". Use an empty string for anything you cannot see clearly - never ' +
  "guess or invent. Dates as DD-MM-YYYY. licence_number with no spaces.";

// Provider error text for logs/attempts (21 Dec 2026): status + the
// provider's own message, so a failure says WHY (quota, bad key, billing
// cap) instead of a bare "failed". The key itself is stripped out first —
// a provider message must never carry a secret into logs or the client.
function safeDetail(value, apiKey) {
  let text = Array.isArray(value) ? value.join("; ") : String(value || "");
  if (apiKey) text = text.split(apiKey).join("[redacted]");
  return text.replace(/\s+/g, " ").trim().slice(0, 240);
}

async function viaOcrSpace(apiKey, base64) {
  const form = new FormData();
  form.append("base64Image", "data:image/jpeg;base64," + base64);
  form.append("language", "eng");
  form.append("OCREngine", "2");
  form.append("scale", "true");
  const resp = await fetch("https://api.ocr.space/parse/image", {
    method: "POST",
    headers: { apikey: apiKey },
    body: form,
  });
  const data = await resp.json().catch(() => null);
  const text = data?.ParsedResults?.[0]?.ParsedText || "";
  if (!resp.ok || data?.IsErroredOnProcessing || !text) {
    const detail = safeDetail(
      data?.ErrorMessage || data?.ParsedResults?.[0]?.ErrorMessage || data?.ErrorDetails,
      apiKey,
    );
    throw new Error(
      "OCR.space HTTP " + resp.status + (detail ? ": " + detail : ": no text returned"),
    );
  }
  return { engine: "ocrspace", text, fields: null };
}

async function viaGemini(apiKey, base64, prompt = GEMINI_PROMPT) {
  const resp = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
    {
      method: "POST",
      headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [
          { inlineData: { mimeType: "image/jpeg", data: base64 } },
          { text: prompt },
        ] }],
        generationConfig: { temperature: 0, responseMimeType: "application/json" },
      }),
    },
  );
  const data = await resp.json().catch(() => null);
  const raw = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
  if (!resp.ok || !raw) {
    const detail = safeDetail(
      data?.error?.message || data?.promptFeedback?.blockReason,
      apiKey,
    );
    throw new Error(
      "Gemini HTTP " + resp.status + (detail ? ": " + detail : ": no text returned"),
    );
  }
  let fields = null;
  try { fields = JSON.parse(raw); } catch { fields = null; }
  return { engine: "gemini", text: fields?.raw_text || raw, fields };
}



// Third engine (21 Dec 2026): the GOOGLE_VISION_API_KEY secret already
// exists in Secret Manager, it just was never wired up. Key goes in a
// header, never in the URL, so it cannot land in request logs.
async function viaGoogleVision(apiKey, base64) {
  const resp = await fetch("https://vision.googleapis.com/v1/images:annotate", {
    method: "POST",
    headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json" },
    body: JSON.stringify({
      requests: [{
        image: { content: base64 },
        features: [{ type: "DOCUMENT_TEXT_DETECTION" }],
      }],
    }),
  });
  const data = await resp.json().catch(() => null);
  const first = data?.responses?.[0] || {};
  const text = first.fullTextAnnotation?.text || "";
  if (!resp.ok || first.error || !text) {
    const detail = safeDetail(
      first.error?.message || data?.error?.message,
      apiKey,
    );
    throw new Error(
      "Google Vision HTTP " + resp.status + (detail ? ": " + detail : ": no text returned"),
    );
  }
  return { engine: "googlevision", text, fields: null };
}

async function groqFields(apiKey, text, kind = "licence") {
  const resp = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: "Bearer " + apiKey, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "llama-3.3-70b-versatile",
      temperature: 0,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: kind === "rc"
          ? "You read raw OCR text of an Indian vehicle Registration Certificate (RC) and sort it into fields. Reply with ONLY one JSON object: {\"reg_number\": string, \"owner_name\": string, \"model\": string, \"colour\": string, \"year\": string, \"capacity\": string, \"permit_number\": string, \"fitness_valid_until\": string, \"insurance_valid_until\": string}. Dates DD-MM-YYYY, empty string when unsure - never guess."
          : "You read raw OCR text of an Indian driving licence and sort it into fields. Reply with ONLY one JSON object: {\"name\": string, \"licence_number\": string, \"date_of_birth\": string, \"valid_until\": string, \"rto\": string, \"licence_class\": string, \"emergency_contact\": string}. Dates DD-MM-YYYY, licence_number no spaces, emergency_contact is the 10-digit mobile number printed on the licence (often on the back), empty string when unsure - never guess." },
        { role: "user", content: text.slice(0, 4000) },
      ],
    }),
  });
  const data = await resp.json().catch(() => null);
  const raw = data?.choices?.[0]?.message?.content || "";
  if (!resp.ok || !raw) {
    const detail = safeDetail(data?.error?.message, apiKey);
    throw new Error(
      "Groq HTTP " + resp.status + (detail ? ": " + detail : ": no fields returned"),
    );
  }
  return JSON.parse(raw);
}

exports.readLicenceOcr = onCall(
  { region: REGION, secrets: [OCR_SPACE_API_KEY, GEMINI_API_KEY, GOOGLE_VISION_API_KEY, GROQ_API_KEY] },
  async (request) => {
    if (!request.auth) throw new HttpsError("unauthenticated", "Please sign in.");
    // Per-user OCR budget: onboarding needs a handful of scans (licence
    // + RC, with retries); 10/hour and 30/day is generous for that and
    // stops one account draining the paid OCR/AI quota.
    await consumeRateLimit("ocr-hour", request.auth.uid, 10, 60 * 60 * 1000);
    await consumeRateLimit("ocr-day", request.auth.uid, 30, 24 * 60 * 60 * 1000);
    const base64 = String(request.data?.imageBase64 || "");
    if (!base64 || base64.length > 4 * 1024 * 1024) {
      throw new HttpsError("invalid-argument", "Image missing or too large.");
    }
    const kind = request.data?.kind === "rc" ? "rc" : "licence";
    const engines = [
      { name: "ocrspace", key: OCR_SPACE_API_KEY.value(), run: viaOcrSpace },
      { name: "gemini", key: GEMINI_API_KEY.value(), run: (k, b) => viaGemini(k, b, kind === "rc" ? RC_GEMINI_PROMPT : GEMINI_PROMPT) },
      { name: "googlevision", key: GOOGLE_VISION_API_KEY.value(), run: viaGoogleVision },
    ];
    // Two different failures, two different messages (21 Dec 2026): no
    // keys configured at all vs keys present but every engine failed.
    // The old code said "keys are not set yet" for both, which sent the
    // owner hunting for keys that were already there.
    if (!engines.some((engine) => engine.key)) {
      console.log("OCR: no engine keys configured");
      throw new HttpsError("failed-precondition", "OCR keys are not set yet.", {
        reason: "no-keys",
        attempts: [],
      });
    }
    const attempts = [];
    for (const engine of engines) {
      if (!engine.key) {
        attempts.push(engine.name + ": key not set, skipped");
        continue;
      }
      try {
        const result = await engine.run(engine.key, base64);
        console.log("OCR engine", result.engine, "textLen", (result.text || "").length);
        if (!result.fields && result.text && GROQ_API_KEY.value()) {
          try {
            result.fields = await groqFields(GROQ_API_KEY.value(), result.text, kind);
          } catch (e) {
            console.log("OCR groq fields failed", e.message);
          }
        }
        result.attempts = attempts;
        return result;
      } catch (e) {
        console.log("OCR engine failed", engine.name, e.message);
        attempts.push(engine.name + ": " + e.message);
      }
    }
    console.log("OCR: every engine failed", attempts.join(" | "));
    throw new HttpsError("unavailable", "Cloud OCR could not read this photo.", {
      reason: "engines-failed",
      attempts,
    });
  },
);

// Before sending a login OTP, check the number already has an account.
// Unregistered numbers go to Sign up first (15 Dec 2026) instead of
// receiving an OTP that silently creates an account.
exports.checkPhoneRegistered = onCall({ region: REGION }, async (request) => {
  const digits = String(request.data?.phone || "").replace(/\D/g, "").slice(-10);
  if (digits.length !== 10) throw new HttpsError("invalid-argument", "Invalid phone number.");
  // Enumeration guard: a real login checks one number a few times.
  // 10 checks/hour for the same number and 60/hour from one IP (shared
  // college/hostel NAT included) keeps login working and makes probing
  // which numbers have accounts impractically slow.
  await consumeRateLimit("phone-check-number", digits, 10, 60 * 60 * 1000);
  await consumeRateLimit("phone-check-ip", callerIp(request), 60, 60 * 60 * 1000);
  const { getAuth } = require("firebase-admin/auth");
  try {
    await getAuth().getUserByPhoneNumber("+91" + digits);
    return { registered: true };
  } catch (e) {
    if (e.code === "auth/user-not-found") return { registered: false };
    throw new HttpsError("internal", "Could not check phone number.");
  }
});
