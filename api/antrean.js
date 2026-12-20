import { requireAuth } from "./_auth.js";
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
      throw new Error(
        data?.message || data?.details || "Database error"
      );
    }

    return data;
  }

  const tanggalHariIni = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(new Date());

 const tanggalBesokDate = new Date(`${tanggalHariIni}T00:00:00Z`);
tanggalBesokDate.setUTCDate(tanggalBesokDate.getUTCDate() + 1);
const tanggalBesok = tanggalBesokDate.toISOString().slice(0, 10);

  try {
    if (req.method === "GET") {
      res.setHeader(
        "Cache-Control",
        "no-store, no-cache, must-revalidate"
      );

      const semuaRows = await db("?select=*&order=id.asc");

      const rows = semuaRows.filter(r => {
        const tanggalAntrean = new Intl.DateTimeFormat("en-CA", {
          timeZone: "Asia/Jakarta",
          year: "numeric",
          month: "2-digit",
          day: "2-digit"
        }).format(new Date(r.created_at));

        return tanggalAntrean === tanggalHariIni;
      });

      const waiting = rows.filter(
        r => r.status === "Menunggu"
      );

      const called = rows
        .filter(r => r.status === "Dipanggil")
        .sort(
          (a, b) =>
            new Date(b.called_at) - new Date(a.called_at)
        );

      return res.status(200).json({
        lokets: [1, 2, 3].map(n => ({
          loket: n,
          antrean:
            called.find(r => Number(r.loket) === n) || null
        })),
        waiting: waiting.slice(0, 8),
        totalWaiting: waiting.length
      });
    }

   if (req.method !== "POST") {
      return res.status(405).json({
        error: "Metode tidak diizinkan."
      });
    }

    if (!requireAuth(req, res)) return;
    const { action, loket } = req.body || {};
    if (action === "start_from") {
  const nomorAwal = Number(req.body.nomorAwal);
  const loketAwal = Number(loket);

  if (!Number.isInteger(nomorAwal) || nomorAwal < 1) {
    return res.status(400).json({
      error: "Nomor awal tidak valid."
    });
  }

  if (![1, 2, 3].includes(loketAwal)) {
    return res.status(400).json({
      error: "Loket tidak valid."
    });
  }

  const response = await fetch(
    URL.replace(/\/$/, "") +
      "/rest/v1/rpc/mulai_antrean",
    {
      method: "POST",
      headers: {
        apikey: KEY,
        Authorization: `Bearer ${KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        p_nomor_awal: nomorAwal,
        p_loket: loketAwal
      })
    }
  );

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(
      data?.message || data?.details || "Gagal memulai antrean."
    );
  }

  const antrean = Array.isArray(data) ? data[0] : data;

  return res.status(200).json({
    success: true,
    antrean
  });
}

    // Reset manual tetap tersedia.
    // PERHATIAN: tindakan ini menghapus seluruh riwayat.
    if (action === "reset") {
      await db("?id=not.is.null", {
        method: "DELETE"
      });

      const resetResponse = await fetch(
        URL.replace(/\/$/, "") +
          "/rest/v1/rpc/reset_nomor_antrean",
        {
          method: "POST",
          headers: {
            apikey: KEY,
            Authorization: `Bearer ${KEY}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({})
        }
      );

      if (!resetResponse.ok) {
        throw new Error("Gagal mereset nomor antrean.");
      }

      return res.status(200).json({ success: true });
    }

    if (action === "create") {
      const response = await fetch(
        URL.replace(/\/$/, "") +
          "/rest/v1/rpc/buat_antrean",
        {
          method: "POST",
          headers: {
            apikey: KEY,
            Authorization: `Bearer ${KEY}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({})
        }
      );

      const data = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(
          data?.message ||
          data?.details ||
          "Gagal membuat antrean."
        );
      }

      const antrean = Array.isArray(data) ? data[0] : data;

      return res.status(200).json({
        success: true,
        antrean
      });
    }

    if (![1, 2, 3].includes(Number(loket))) {
      return res.status(400).json({
        error: "Loket tidak valid."
      });
    }

    const loketNumber = Number(loket);

    const current = await db(
      `?select=id,nomor,layanan&status=eq.Dipanggil&loket=eq.${loketNumber}&created_at=gte.${tanggalHariIni}T00:00:00%2B07:00&created_at=lt.${tanggalBesok}T00:00:00%2B07:00&order=called_at.desc&limit=1`
    );

    if (action === "call_next") {
      if (current.length) {
        await db(`?id=eq.${current[0].id}`, {
          method: "PATCH",
          body: JSON.stringify({
            status: "Selesai",
            completed_at: new Date().toISOString()
          })
        });
      }

      const response = await fetch(
        URL.replace(/\/$/, "") +
          "/rest/v1/rpc/buat_antrean",
        {
          method: "POST",
          headers: {
            apikey: KEY,
            Authorization: `Bearer ${KEY}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({})
        }
      );

      const antreanBaru = await response.json();

      if (!response.ok) {
        throw new Error(
          antreanBaru?.message || "Gagal membuat antrean."
        );
      }

      const antrean = Array.isArray(antreanBaru)
        ? antreanBaru[0]
        : antreanBaru;

      const data = await db(`?id=eq.${antrean.id}`, {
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

    if (!current.length) {
      return res.status(404).json({
        error: "Belum ada antrean di loket ini."
      });
    }

    const id = current[0].id;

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

    if (action === "complete" || action === "skip") {
      const data = await db(`?id=eq.${id}`, {
        method: "PATCH",
        body: JSON.stringify({
          status:
            action === "complete" ? "Selesai" : "Dilewati",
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
