import {
  isAuthConfigured,
  safeEqual,
  createSessionCookie
} from "./_auth.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Metode tidak diizinkan." });
  }

  if (!isAuthConfigured()) {
    return res.status(500).json({
      error: "Konfigurasi login di Vercel belum lengkap."
    });
  }

  let body = {};
  try {
    body =
      typeof req.body === "string"
        ? JSON.parse(req.body || "{}")
        : req.body || {};
  } catch {
    return res.status(400).json({ error: "Data login tidak valid." });
  }

  const username = String(body.username || "").trim();
  const password = String(body.password || "");
  const remember = Boolean(body.remember);

  const expectedUser = process.env.OPERATOR_USERNAME.trim();
  const expectedPass = process.env.OPERATOR_PASSWORD;

  const userOk = safeEqual(username, expectedUser);
  const passOk = safeEqual(password, expectedPass);

  if (!userOk || !passOk) {
    return res.status(401).json({
      error: "ID Operator atau kata sandi salah."
    });
  }

  res.setHeader("Set-Cookie", createSessionCookie(req, expectedUser, remember));
  return res.status(200).json({
    success: true,
    redirect: "/"
  });
}
