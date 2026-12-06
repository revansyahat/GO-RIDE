# GO-RIDE — Full-stack starter

GO-RIDE adalah fondasi aplikasi transportasi online dengan tiga role (rider, driver, admin),
pemesanan, Socket.IO, GPS berbasis izin perangkat, SOS, audit akses lokasi, dan dashboard operasional.

## Stack
- Web: React + Vite + TypeScript + Tailwind CSS
- API: Node.js + Express + TypeScript
- Database: PostgreSQL + Prisma
- Realtime: Socket.IO
- Map: Leaflet + OpenStreetMap (tanpa API key)
- Auth: JWT access token + refresh token, bcrypt
- Upload dokumen: endpoint lokal untuk pengembangan; gunakan object storage privat saat produksi.

## Menjalankan lokal
Prasyarat: Node.js 20+, npm, PostgreSQL 15+.

1. Salin `.env.example` menjadi `.env` di `server/`, isi `DATABASE_URL`, `JWT_ACCESS_SECRET`,
   `JWT_REFRESH_SECRET`, dan `CLIENT_ORIGIN`.
2. Jalankan database PostgreSQL.
3. `cd server && npm install && npx prisma generate && npx prisma migrate dev --name init`
4. `npm run seed` untuk membuat admin awal.
5. `npm run dev`
6. Terminal kedua: `cd client && npm install && npm run dev`
7. Buka alamat Vite yang ditampilkan (umumnya http://localhost:5173).

Admin awal seed: `admin@goride.local` / `ChangeMe123!` — segera ubah setelah login.
Seed hanya untuk lingkungan lokal. Jangan gunakan kredensial ini di produksi.

## Fitur yang tersedia pada fondasi ini
- Registrasi/login, role-based API authorization, refresh token.
- Profil driver dan kendaraan dasar.
- Buat booking, driver menerima booking, mulai/selesaikan trip.
- GPS browser dengan persetujuan eksplisit dan Socket.IO selama trip aktif.
- Lokasi pengguna opsional dan hanya dikirim setelah izin.
- Peta Leaflet untuk posisi yang diizinkan.
- SOS dan pencatatan laporan insiden.
- Admin dapat melihat trip aktif dan lokasi hanya melalui endpoint terotorisasi; akses dicatat di audit log.
- Tarif dasar dapat diatur melalui environment.
- Validasi request, rate limit, Helmet, CORS, password hashing.

## Batasan penting sebelum produksi
Ini adalah source code fondasi/MVP yang perlu diuji dan disesuaikan untuk operasi nyata. Belum termasuk:
- Verifikasi SMS/email provider, pembayaran sungguhan, chat/telepon, navigasi turn-by-turn,
  matching geospasial skala besar, fraud detection, dan aplikasi native background GPS.
- Proses KYC otomatis. Dokumen driver harus ditinjau admin; implementasi upload privat perlu
  storage provider dan signed URL.
- SLA, observability, backup, penetration test, legal review, dan prosedur respons darurat.
- Socket.IO/GPS browser tidak menjamin update ketika browser ditutup atau OS membatasi aplikasi.
  Untuk tracking andal di ponsel diperlukan aplikasi native dan kebijakan izin yang sesuai.

Jangan gunakan lokasi untuk memantau seseorang tanpa persetujuan dan dasar operasional yang sah.
Lokasi hanya tersedia selama trip aktif; endpoint admin dibatasi ke admin dengan permission
`safety:read` dan setiap pembacaan dicatat.

## Struktur
- `server/` API, Prisma schema, migration-ready, seed, Socket.IO
- `client/` React app, role dashboard, booking, GPS, map
- `.env.example` dan dokumentasi
