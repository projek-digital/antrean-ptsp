import { clearSessionCookie } from "./_auth.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Metode tidak diizinkan." });
  }

  res.setHeader("Set-Cookie", clearSessionCookie(req));
  return res.status(200).json({ success: true });
}
