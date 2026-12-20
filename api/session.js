import { isAuthConfigured, getSession } from "./_auth.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "GET") {
    return res.status(405).json({ error: "Metode tidak diizinkan." });
  }

  if (!isAuthConfigured()) {
    return res.status(500).json({
      authenticated: false,
      error: "Konfigurasi login di Vercel belum lengkap."
    });
  }

  const session = getSession(req);
  if (!session) {
    return res.status(401).json({ authenticated: false });
  }

  return res.status(200).json({
    authenticated: true,
    username: session.u
  });
}
