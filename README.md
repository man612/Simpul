# Simpul — Buku kerja teknisi
Aplikasi local workspace untuk dokumentasi instalasi IT. UI turunan Langkah/TREK (AGPL-3.0). Lisensi asli dipertahankan.
## Mulai di sini — pengembangan berkelanjutan
- [AGENTS.md](AGENTS.md): instruksi wajib untuk coding agent, termasuk Codex Cloud.
- [Dokumentasi dan peta baca](docs/START-HERE.md): visi, spesifikasi, arsitektur dan desain.
- [Status aktual](docs/STATUS.md), [master roadmap](docs/ROADMAP.md), [handoff](docs/HANDOFF.md).
- [Roadmap produk](docs/roadmaps/PRODUCT.md), [roadmap software engineering](docs/roadmaps/SOFTWARE-ENGINEERING.md), [standar kode](docs/SOFTWARE-ENGINEERING.md), [audit software](docs/SOFTWARE-AUDIT.md).
- [Setup dan pengujian](docs/DEVELOPMENT.md), [prompt Project Hub / Codex](docs/PROJECT-HUB.md).
Branch `main` adalah sumber kebenaran. Roadmap adalah target, bukan daftar fitur yang sudah selesai. Audit 2026-12-03 memperbarui pemahaman batas dukungan DXF/IFC/GLB dan rute 3D; baca STATUS/ENGINEERING untuk batas aktual. Jangan mengunggah data pelanggan atau backup ke repo.
## Jalankan di Windows
1. podman machine start (jika belum aktif)
2. cd F:\PROJECTS\Simpul
3. podman build -t localhost/simpul:0.1 .
4. powershell -ExecutionPolicy Bypass -File .\Start-Simpul.ps1
5. buka http://127.0.0.1:4290
PostgreSQL 17 menggunakan volume simpul-db-data dan jaringan simpul-net. Password lokal di .env, tidak dimasukkan ke git. Jangan hapus volume jika masih membutuhkan data.
## Fitur
- Proyek, lokasi, lantai, ruangan, titik/perangkat, terminal, kabel, catatan, wiring, pengujian, pemeliharaan, material, RAB, referensi, tugas, dan template.
- Spesifikasi sistem CCTV, LAN, PABX, nurse call, fire alarm, akses, audio, GPS, komputer, lainnya.
- Form dengan komponen MSheet, MIconBtn, MGlassBar, AnimatedSelect, SheetFrame dan tema Langkah, tanggal custom, dark mode, haptic adapter.
- Denah gambar, titik dan perpindahan titik, filter layer, rute kabel dengan belokan, estimasi horizontal berdasarkan skala, SVG, penelusuran koneksi terdokumentasi.
- Wiring T568A/B/custom, kalkulator kabel, CCTV HDD, PoE, hukum Ohm, UPS, voltage drop, subnet, RJ45.
- Lampiran <=2 MB per file, checklist, duplikasi, QR label, laporan CSV, backup JSON.
- PostgreSQL + Drizzle + Fastify; salinan lokal IndexedDB; revisi sinkronisasi optimistik dengan penolakan konflik.
- PWA, Android project Capacitor (belum APK).
## Verifikasi
Build Vite/PWA dan container berhasil. Health API PostgreSQL, penyimpanan, konflik revisi, pembuatan proyek dan kalkulator pada viewport 320 dan 390 px telah diuji; test tambahan rute kabel (19.79 m) dan pemilih tanggal berhasil. Data QA dihapus. Screenshot di docs/.
## Batas
Implementasi sinkronisasi per-record sudah masuk main dan diuji pada database sintetis; mode lama tetap berlaku hingga cutover yang disetujui pemilik. Belum ada verifikasi migrasi data asli atau perangkat Android fisik. Lihat [STATUS](docs/STATUS.md) dan [prosedur cutover](docs/decisions/P0-03-record-sync-storage.md).
Localhost single user; belum autentikasi, multi-user, SQLite native, object storage, PDF laporan, PDF denah, anotasi foto, QR scanner, network probe, editor blok penuh, denah CAD, pengukuran vertikal otomatis, pinch gesture penuh atau pengujian HP fisik. API native perlu alamat server aman yang dapat dijangkau; saat ini Android scaffold tidak dipastikan tersambung ke PostgreSQL host. Jangan gunakan konfigurasi localhost ini untuk akses publik. Validasi sistem fire alarm/nurse call dengan manual dan teknisi kompeten. Jangan simpan kredensial sensitif dalam catatan biasa. 
## Referensi
https://capacitorjs.com/docs/getting-started
https://capacitorjs.com/docs/v8/guides/storage
https://orm.drizzle.team/docs/get-started/postgresql-new
https://fastify.dev/docs/latest/Guides/Database/
https://github.com/liketrek/TREK
