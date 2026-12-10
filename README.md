# Cek Kesehatan Server Dinas

Layanan REST API berbasis TypeScript dan Express untuk membantu tim IT Support memantau ketersediaan endpoint HTTP/HTTPS, latensi respons, dan sisa masa berlaku sertifikat TLS pada server aplikasi instansi pemerintah daerah (Portal PPID, SIAKAD Dinas Pendidikan, API Kependudukan, dan API Pajak Daerah). Aplikasi ini menyediakan operasi CRUD daftar endpoint serta menerjemahkan kode layanan (`SRV-PPID-PUB`, `SRV-DIK-INT`, `SRV-DUK-API`) dan kode status HTTP dari basis data menjadi tingkat keparahan gangguan (`Normal`, `Waspada Lambat`, `Gangguan Kritis`) beserta prosedur eskalasi piket. Jika peladen MySQL lokal belum dijalankan, aplikasi otomatis beralih ke cadangan penyimpanan memori dengan 8 data awal layanan dinas.

## Perangkat dan Pustaka

- Node.js 22+ dan TypeScript 5
- Express untuk peladen REST API
- MySQL 8 (`mysql2/promise`) dengan cadangan penyimpanan memori
- Modul bawaan `node:http`, `node:https`, dan `node:test` untuk uji probe HTTP/HTTPS serta unit test
- Docker Compose (layanan API, MySQL, dan phpMyAdmin) beserta koleksi Postman

## Struktur Modul

| Jalur Berkas | Keterangan |
|---|---|
| `sql/skema_server_dinas.sql` | Skema tabel `endpoint_server` dan `riwayat_probe_http` beserta 8 endpoint awal instansi |
| `src/types/serverDinas.ts` | Definisi tipe data endpoint server, profil dinas, hasil probe, dan ringkasan gangguan |
| `src/utils/polaStatusLayanan.ts` | Penerjemah kode layanan dan kode status HTTP menjadi tingkat keparahan serta eskalasi piket |
| `src/services/httpProbeService.ts` | Pemeriksa endpoint HTTP/HTTPS tunggal dan massal beserta pembacaan masa berlaku sertifikat TLS |
| `src/repositories/serverRepository.ts` | Repositori CRUD endpoint dan pencatat riwayat probe dengan dukungan MySQL maupun memori |
| `src/server.ts` | Peladen Express untuk endpoint `/health`, `/api/endpoints`, `/api/endpoints/:id/probe`, `/api/probe-batch`, `/api/evaluasi`, dan `/api/ringkasan-gangguan` |
| `tests/polaStatusLayanan.test.mjs` | 8 skenario unit test pemetaan kode layanan, validasi input, probe HTTP lokal, dan repositori memori |
| `postman/cek_server_dinas.postman_collection.json` | Koleksi permintaan REST API untuk diimpor ke Postman |

## Cara Menjalankan

Untuk menjalankan pemeriksaan sintaks dan unit test tanpa memasang paket eksternal (memerlukan Node.js 22+):

```bash
node --check tests/polaStatusLayanan.test.mjs
node --test tests/polaStatusLayanan.test.mjs
```

Untuk mengompilasi TypeScript dan menjalankan peladen REST API secara lokal:

```bash
npm install
npm run build
npm start
```

Atau jalankan layanan API, MySQL, dan phpMyAdmin sekaligus melalui Docker Compose:

```bash
docker compose up --build
```

## Lisensi

Proyek ini menggunakan [BSD 2-Clause License](LICENSE).
