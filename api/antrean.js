
export default async function handler(req, res) {
  const URL = process.env.SUPABASE_URL;
  const KEY = process.env.SUPABASE_SECRET_KEY;

  if (!URL || !KEY) {
    return res.status(500).json({
      error: "Konfigurasi Supabase belum lengkap."
    });
  }

  const base = URL.replace(/\/$/, "") + "/rest/v1/antrean";

  async function db(path = "", options = {}) {
    const response = await fetch(base + path, {
      ...options,
      headers: {
        apikey: KEY,
        Authorization: `Bearer ${KEY}`,
        "Content-Type": "application/json",
        Prefer: "return=representation",
        ...options.headers
      }
    });

    const data = await response.json().catch(() => null);

    if (!response.ok) {
      throw new Error(data?.message || "Database error");
    }

    return data;
  }

  try {
    // MENAMPILKAN DATA ANTREAN
    if (req.method === "GET") {
      const rows = await db("?select=*&order=id.asc");

      const waiting = rows.filter(
        r => r.status === "Menunggu"
      );

      const called = rows
        .filter(r => r.status === "Dipanggil")
        .sort(
          (a, b) =>
            new Date(b.called_at) - new Date(a.called_at)
        );

      const lokets = [1, 2, 3].map(n => ({
        loket: n,
        antrean: called.find(r => r.loket === n) || null
      }));

      return res.status(200).json({
        lokets,
        waiting: waiting.slice(0, 8),
        totalWaiting: waiting.length
      });
    }

    if (req.method !== "POST") {
      return res.status(405).json({
        error: "Metode tidak diizinkan."
      });
    }

    const { action, loket, layanan } = req.body || {};

    // MEMBUAT NOMOR ANTREAN
    if (action === "create") {
      const rows = await db("?select=nomor");

      const numbers = rows.map(
        r => Number(r.nomor?.split("-")[1]) || 0
      );

      const next = Math.max(0, ...numbers) + 1;
      const nomor = "A-" + next;

      const data = await db("", {
        method: "POST",
        body: JSON.stringify({
          nomor,
          layanan: layanan || "Pelayanan PTSP",
          status: "Menunggu"
        })
      });

      return res.status(200).json({
        success: true,
        antrean: data[0]
      });
    }

    if (![1, 2, 3].includes(Number(loket))) {
      return res.status(400).json({
        error: "Loket tidak valid."
      });
    }

    const loketNumber = Number(loket);

    const current = await db(
      `?select=id,nomor,layanan&status=eq.Dipanggil&loket=eq.${loketNumber}&order=called_at.desc&limit=1`
    );

    // MEMANGGIL ANTREAN BERIKUTNYA
    if (action === "call_next") {
      const waiting = await db(
        "?select=id,nomor,layanan&status=eq.Menunggu&order=id.asc&limit=1"
      );

      if (!waiting.length) {
        return res.status(404).json({
          error: "Tidak ada antrean menunggu."
        });
      }

      const data = await db(`?id=eq.${waiting[0].id}`, {
        method: "PATCH",
        body: JSON.stringify({
          status: "Dipanggil",
          loket: loketNumber,
          called_at: new Date().toISOString()
        })
      });

      return res.status(200).json({
        success: true,
        antrean: data[0]
      });
    }

    if (action === "reset") {
      await db("?id=not.is.null", {
        method: "DELETE"
      });

      return res.status(200).json({
        success: true
      });
    }

    if (!current.length) {
      return res.status(404).json({
        error: "Belum ada antrean di loket ini."
      });
    }

    const id = current[0].id;

    // PANGGIL ULANG
    if (action === "repeat") {
      const data = await db(`?id=eq.${id}`, {
        method: "PATCH",
        body: JSON.stringify({
          called_at: new Date().toISOString()
        })
      });

      return res.status(200).json({
        success: true,
        antrean: data[0]
      });
    }

    // SELESAI ATAU LEWATI
    if (action === "complete" || action === "skip") {
      const data = await db(`?id=eq.${id}`, {
        method: "PATCH",
        body: JSON.stringify({
          status: action === "complete" ? "Selesai" : "Dilewati",
          completed_at: new Date().toISOString()
        })
      });

      return res.status(200).json({
        success: true,
        antrean: data[0]
      });
    }

    return res.status(400).json({
      error: "Perintah tidak dikenal."
    });

  } catch (error) {
    return res.status(500).json({
      error: error.message
    });
  }
}
