import crypto from "crypto";

const COOKIE_NAME = "ptsp_session";

function getSigningKey() {
  const secret = process.env.AUTH_SECRET;
  const password = process.env.OPERATOR_PASSWORD;
  if (!secret || !password) return null;

  return crypto
    .createHash("sha256")
    .update(`${secret}:${password}`)
    .digest();
}

export function isAuthConfigured() {
  return Boolean(
    process.env.OPERATOR_USERNAME &&
    process.env.OPERATOR_PASSWORD &&
    process.env.AUTH_SECRET
  );
}

export function safeEqual(a, b) {
  const hashA = crypto.createHash("sha256").update(String(a)).digest();
  const hashB = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function parseCookies(cookieHeader = "") {
  const result = {};
  cookieHeader.split(";").forEach(part => {
    const idx = part.indexOf("=");
    if (idx === -1) return;
    const key = part.slice(0, idx).trim();
    const raw = part.slice(idx + 1).trim();
    try {
      result[key] = decodeURIComponent(raw);
    } catch {
      result[key] = raw;
    }
  });
  return result;
}

function isSecureRequest(req) {
  const proto = String(req.headers["x-forwarded-proto"] || "")
    .split(",")[0]
    .trim();
  return proto === "https" || Boolean(process.env.VERCEL);
}

export function createSessionCookie(req, username, remember = false) {
  const key = getSigningKey();
  if (!key) {
    throw new Error("AUTH_SECRET atau OPERATOR_PASSWORD belum diatur.");
  }

  const maxAgeSeconds = remember
    ? 7 * 24 * 60 * 60 // 7 hari jika centang "Ingat sesi"
    : 12 * 60 * 60;    // 12 jam jika tidak dicentang

  const payload = {
    u: username,
    exp: Date.now() + maxAgeSeconds * 1000
  };

  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = crypto
    .createHmac("sha256", key)
    .update(encoded)
    .digest("base64url");

  const token = `${encoded}.${signature}`;
  const attrs = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax"
  ];

  if (remember) {
    attrs.push(`Max-Age=${maxAgeSeconds}`);
  }

  if (isSecureRequest(req)) {
    attrs.push("Secure");
  }

  return attrs.join("; ");
}

export function clearSessionCookie(req) {
  const attrs = [
    `${COOKIE_NAME}=`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=0"
  ];

  if (isSecureRequest(req)) {
    attrs.push("Secure");
  }

  return attrs.join("; ");
}

export function getSession(req) {
  const key = getSigningKey();
  const expectedUser = process.env.OPERATOR_USERNAME?.trim();
  if (!key || !expectedUser) return null;

  const cookies = parseCookies(req.headers.cookie || "");
  const token = cookies[COOKIE_NAME];
  if (!token || typeof token !== "string") return null;

  const parts = token.split(".");
  if (parts.length !== 2) return null;

  const [encoded, signature] = parts;
  const expectedSig = crypto
    .createHmac("sha256", key)
    .update(encoded)
    .digest("base64url");

  if (!safeEqual(signature, expectedSig)) return null;

  try {
    const payload = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    );
    if (!payload || typeof payload.exp !== "number") return null;
    if (Date.now() > payload.exp) return null;
    if (!safeEqual(payload.u || "", expectedUser)) return null;
    return payload;
  } catch {
    return null;
  }
}

export function requireAuth(req, res) {
  if (!isAuthConfigured()) {
    res.status(500).json({
      error: "Konfigurasi login di Vercel belum lengkap."
    });
    return false;
  }

  const session = getSession(req);
  if (!session) {
    res.status(401).json({
      error: "Sesi login tidak valid atau sudah habis. Silakan login ulang."
    });
    return false;
  }

  return true;
}
