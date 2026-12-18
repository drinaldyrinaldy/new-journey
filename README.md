# New Journey

Jurnal trading XAU: catat posisi (entry, lot, reason checklist), floating P&L live, input hasil setelah close, rekap reason, rekap bulanan dan growth akun.

- Hosting: GitHub Pages
- Login & database: Firebase (Google sign-in + Firestore), konfigurasi di `config.js`
- Aturan keamanan Firestore: `firestore.rules` (tempel di Firebase Console → Firestore → Rules)
- Harga live: [XAUS API](https://xaus.com/api), harga indikatif, diperbarui sekitar tiap 60 detik
