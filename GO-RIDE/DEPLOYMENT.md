# Panduan deployment (ringkas)

## API (Railway)
1. Buat project PostgreSQL dan service Node dari folder `server`.
2. Set Root Directory ke `server`.
3. Build command: `npm install && npx prisma generate && npm run build`
4. Start command: `npx prisma migrate deploy && npm start`
5. Isi seluruh environment variable dari `server/.env.example`, gunakan secret acak kuat.
6. Jalankan seed admin hanya melalui prosedur aman satu kali; ubah password awal segera.

## Web (Vercel)
1. Import repository, Root Directory `client`.
2. Build command `npm run build`, output `dist`.
3. Set `VITE_API_URL=https://domain-api-anda/api` dan `VITE_SOCKET_URL=https://domain-api-anda`.
4. Pastikan CORS server mengizinkan domain frontend.

## Produksi wajib
- HTTPS, database private networking, backup terjadwal, secret manager.
- Matikan/ubah seed admin lokal; jangan expose credential.
- Tambahkan verifikasi email/OTP dengan provider resmi.
- Gunakan storage privat dengan signed URL untuk dokumen identitas.
- Tambahkan RBAC granular (contoh permission safety:read) dan audit log tahan manipulasi.
- Tambahkan persetujuan lokasi yang tercatat dan mekanisme pencabutan consent.
- Uji load, keamanan, dan pemulihan insiden sebelum menerima pengguna sungguhan.
