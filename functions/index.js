// Cek pending order tiap 1 menit. Kalau harga XAU sudah menyentuh entry,
// posisi diubah jadi live (pending: false) dan push notification dikirim ke HP.
const { onSchedule } = require("firebase-functions/v2/scheduler");
const { logger } = require("firebase-functions");
const { initializeApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
const { getMessaging } = require("firebase-admin/messaging");

initializeApp();
const db = getFirestore();

const jakartaNow = () =>
  new Date().toLocaleString("sv-SE", { timeZone: "Asia/Jakarta" }).slice(0, 16).replace(" ", "T");

// Arah order: dari harga saat order dibuat. Di atas entry = menunggu turun (Buy Limit / Sell Stop).
const direction = (t) => {
  const e = Number(t.entry), pp = Number(t.placePx);
  if (Number.isFinite(pp) && pp !== e) return pp > e ? "down" : "up";
  return t.side === "Buy" ? "down" : "up";
};
const touched = (t, px) => {
  const e = Number(t.entry);
  if (!Number.isFinite(e) || !Number.isFinite(px)) return false;
  return direction(t) === "down" ? px <= e : px >= e;
};

async function livePrice() {
  const r = await fetch("https://xaus.com/api/v1/spot?compact=1", { headers: { "cache-control": "no-cache" } });
  if (!r.ok) throw new Error(`price http ${r.status}`);
  const j = await r.json();
  return Number(j?.xau?.price ?? j?.spot_usd_oz);
}

async function pushToUser(uid, title, body, tag) {
  const devs = await db.collection(`users/${uid}/devices`).get();
  if (devs.empty) return;
  const tokens = devs.docs.map((d) => d.id);
  const res = await getMessaging().sendEachForMulticast({
    tokens,
    data: { title, body, tag },
    webpush: { headers: { Urgency: "high", TTL: "3600" } },
  });
  // Hapus token yang sudah tidak berlaku (aplikasi di-uninstall, izin dicabut).
  await Promise.all(
    res.responses.map((r, i) => {
      const code = r.error?.code || "";
      if (code.includes("registration-token-not-registered") || code.includes("invalid-registration-token") || code.includes("invalid-argument")) {
        return db.doc(`users/${uid}/devices/${tokens[i]}`).delete();
      }
      return null;
    })
  );
}

exports.checkPending = onSchedule(
  { schedule: "every 1 minutes", region: "asia-southeast2", memory: "256MiB", timeoutSeconds: 60, maxInstances: 1, retryCount: 0 },
  async () => {
    const snap = await db.collectionGroup("trades").where("pending", "==", true).get();
    if (snap.empty) return;
    const px = await livePrice();
    if (!Number.isFinite(px)) throw new Error("harga tidak valid");
    for (const doc of snap.docs) {
      const t = doc.data();
      if (t.status && t.status !== "Open") continue;
      if (!touched(t, px)) continue;
      const uid = doc.ref.parent.parent?.id;
      await doc.ref.update({ pending: false, filledAt: jakartaNow(), filledBy: "server", filledPx: px, updated: new Date().toISOString() });
      logger.info("filled", { uid, id: doc.id, entry: t.entry, px });
      if (uid) {
        await pushToUser(uid, "Pending order jadi live", `${t.side} ${t.lot} lot @ ${t.entry} sudah tersentuh. Posisi sekarang live.`, `fill-${doc.id}`);
      }
    }
  }
);
