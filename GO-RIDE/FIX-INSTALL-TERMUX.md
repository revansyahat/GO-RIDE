# Perbaikan instalasi GO-RIDE (Termux / Linux)

Perbaikan versi ini merapikan Prisma schema menjadi format multi-baris, memperbaiki query
monitoring admin yang kehilangan kurung penutup, menambahkan field `Booking.service` yang
memang dipakai endpoint pemesanan, serta menyelaraskan versi tipe Express dan React Leaflet.

Jalankan dari folder `server`:

```bash
rm -rf node_modules
npm install
npx prisma format
npx prisma validate
npx prisma generate
npx prisma migrate dev --name init
npm run seed
npm run dev
```

Jika database belum dibuat, buat database PostgreSQL bernama `goride` dan pastikan
`DATABASE_URL` di `.env` sesuai. Jangan menjalankan `npm run seed` sebelum `prisma generate`.

Frontend di terminal kedua:

```bash
cd ../client
rm -rf node_modules
npm install
npm run dev
```

Catatan: `npm install` dan perintah Prisma memerlukan koneksi internet saat pertama kali.
Jika `prisma validate` masih gagal, periksa kembali `DATABASE_URL` dan pastikan file schema
adalah `server/prisma/schema.prisma` dari arsip perbaikan ini.
