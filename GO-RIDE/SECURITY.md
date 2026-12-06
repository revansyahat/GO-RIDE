# Security & privacy notes

- Password disimpan dengan bcrypt cost 12; access token 15 menit; refresh token disimpan dalam bentuk hash.
- Semua endpoint sensitif menggunakan autentikasi dan role guard.
- Trip location hanya diterima dari rider/driver yang terikat pada trip aktif.
- Admin active-trip endpoint mencatat setiap akses ke AdminActivityLog.
- Lokasi live dihapus ketika trip diselesaikan. Audit log tidak menyimpan koordinat.
- SOS hanya dibuat oleh akun terautentikasi. Laporan admin disimpan terpisah.
- Untuk produksi: tambah CSRF protection bila memakai cookie, refresh-token rotation, device/session inventory,
  encryption at rest, field-level retention, alerting, backup, dan review hukum PDP Indonesia.
- Jangan menganggap koordinat GPS selalu akurat. Tampilkan timestamp/accuracy dan minta verifikasi manusia.
