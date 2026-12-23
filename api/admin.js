export default async function handler(req, res) {
  const URL = process.env.SUPABASE_URL;
  const KEY = process.env.SUPABASE_SECRET_KEY;
  const ADMIN_PASS = process.env.ADMIN_PASSWORD || "admin123"; // Disarankan set ADMIN_PASSWORD di Vercel

  if (!URL || !KEY) {
    return res.status(500).json({ error: "Konfigurasi Supabase belum lengkap." });
  }

  if (req.method !== "GET") {
    return res.status(405).json({ error: "Metode tidak diizinkan." });
  }

  // Cek password dari header
  const token = req.headers["x-admin-password"];
  if (!token || token !== ADMIN_PASS) {
    return res.status(401).json({ error: "Password admin salah." });
  }

  const baseUrl = URL.replace(/\/$/, "");

  // Ambil tanggal dari query param ?tanggal=YYYY-MM-DD (default: hari ini WIB)
  const defaultToday = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(new Date());

  const tanggal = /^\d{4}-\d{2}-\d{2}$/.test(req.query.tanggal || "")
    ? req.query.tanggal
    : defaultToday;

  const besokDate = new Date(`${tanggal}T00:00:00Z`);
  besokDate.setUTCDate(besokDate.getUTCDate() + 1);
  const besok = besokDate.toISOString().slice(0, 10);

  const query =
    `?select=id,nomor,loket,status,created_at,called_at,completed_at` +
    `&created_at=gte.${tanggal}T00:00:00%2B07:00` +
    `&created_at=lt.${besok}T00:00:00%2B07:00` +
    `&order=id.asc&limit=2000`;

  try {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");

    const response = await fetch(`${baseUrl}/rest/v1/antrean${query}`, {
      headers: {
        apikey: KEY,
        Authorization: `Bearer ${KEY}`,
        "Content-Type": "application/json"
      }
    });

    const rows = await response.json().catch(() => null);

    if (!response.ok || !Array.isArray(rows)) {
      throw new Error(rows?.message || "Gagal mengambil data dari Supabase.");
    }

    // Hitung durasi setiap baris
    const enriched = rows.map(r => {
      let durasiDetik = null;
      if (r.called_at && r.completed_at) {
        durasiDetik = Math.max(
          0,
          Math.round((new Date(r.completed_at) - new Date(r.called_at)) / 1000)
        );
      }
      return {
        ...r,
        durasi_detik: durasiDetik
      };
    });

    const selesaiRows = enriched.filter(r => r.status === "Selesai");
    const dilewatiRows = enriched.filter(r => r.status === "Dilewati");
    const dipanggilRows = enriched.filter(r => r.status === "Dipanggil");

    const validDurations = enriched
      .map(r => r.durasi_detik)
      .filter(d => d !== null);

    const avgAll = validDurations.length
      ? Math.round(validDurations.reduce((a, b) => a + b, 0) / validDurations.length)
      : null;

    const fastCalls = enriched.filter(
      r => r.durasi_detik !== null && r.durasi_detik < 30
    ).length;

    // Statistik per loket
    const perLoket = [1, 2, 3].map(loketNum => {
      const loketRows = enriched.filter(r => Number(r.loket) === loketNum);
      const durations = loketRows
        .map(r => r.durasi_detik)
        .filter(d => d !== null);

      return {
        loket: loketNum,
        total: loketRows.length,
        selesai: loketRows.filter(r => r.status === "Selesai").length,
        dilewati: loketRows.filter(r => r.status === "Dilewati").length,
        cepat: durations.filter(d => d < 30).length,
        avgDetik: durations.length
          ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length)
          : null,
        minDetik: durations.length ? Math.min(...durations) : null,
        maxDetik: durations.length ? Math.max(...durations) : null
      };
    });

    return res.status(200).json({
      tanggal,
      summary: {
        total: enriched.length,
        selesai: selesaiRows.length,
        dilewati: dilewatiRows.length,
        dipanggil: dipanggilRows.length,
        avgDetik: avgAll,
        fastCalls
      },
      perLoket,
      rows: enriched
    });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
}
