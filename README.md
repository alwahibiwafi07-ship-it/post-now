# Post Now

Aplikasi web untuk menulis, menjadwalkan, dan memposting konten ke banyak media sosial dari satu tempat. Dibuat sebagai proyek portofolio, gratis dan tanpa fitur berbayar.

**Demo:** https://alwahibiwafi07-ship-it.github.io/post-now/

## Fitur

- **Dashboard**: ringkasan jadwal, post terbit, post gagal, aktivitas, dan kesehatan akun.
- **Composer multi-platform**: tulis sekali, kirim ke banyak akun. Ada penghitung karakter per platform, teks khusus per platform, upload gambar/video (seret dan lepas), preview tampilan tiap platform, dan validasi otomatis (batas karakter, wajib video untuk TikTok/YouTube, jumlah media, ukuran file).
- **Penjadwalan**: posting sekarang, jadwalkan, atau simpan draft. Ada tombol "pakai waktu terbaik" yang memilih jam dengan engagement tertinggi.
- **Kalender konten**: tampilan bulanan, klik tanggal untuk menjadwalkan post.
- **Daftar post**: filter per status, cari, edit, duplikat, hapus, coba ulang yang gagal (satu per satu atau sekaligus).
- **Profil**: kelompokkan akun per brand atau klien, lalu ganti profil aktif.
- **Akun**: hubungkan akun, cek kesehatan token, pindahkan akun ke profil lain.
- **Analitik**: tayangan per hari, statistik per platform, post terbaik, pertumbuhan pengikut, dan heatmap jam terbaik untuk posting.
- **Inbox**: pesan, komentar, dan mention dari semua akun, bisa dibalas langsung.
- **Pengaturan**: tema terang/gelap, backup dan pulihkan data (JSON), reset data contoh.

## Mode Live dan Demo

| Platform | Mode | Cara menghubungkan |
| --- | --- | --- |
| Bluesky | **Live** | Handle + app password (Settings > Privacy and security > App passwords) |
| Mastodon | **Live** | Alamat server + access token (Preferences > Development) |
| Telegram | **Live** | Bot token dari @BotFather + ID channel (bot harus jadi admin) |
| Discord | **Live** | Webhook URL channel |
| X, Instagram, TikTok, YouTube, Facebook, LinkedIn, Threads, Pinterest | Demo | Nama dan username saja |

Akun **Live** benar-benar memposting lewat API resmi, langsung dari browser. Platform lain wajib memakai aplikasi resmi yang sudah lolos review (Meta, TikTok, Google) dan server OAuth, jadi di proyek ini berjalan dalam **mode demo**: posting, metrik, dan inbox disimulasikan, termasuk kegagalan acak supaya fitur coba ulang bisa dicoba.

Fitur khusus akun live:
- Bluesky: link dan hashtag otomatis aktif, upload sampai 4 gambar, ambil like/reply/repost, sinkron mention dan balasan ke inbox, balas dari inbox.
- Mastodon: upload gambar/video, ambil metrik favorit/boost/reply.
- Telegram: teks, foto, video, dan album.
- Discord: teks dan lampiran file.

## Cara kerja

Tidak ada backend. Semua data (profil, akun, post, token) disimpan di `localStorage` browser, dan file media disimpan di `IndexedDB`. Penjadwal mengecek post yang sudah waktunya setiap 15 detik selama tab terbuka. Post yang terlewat saat tab ditutup langsung diproses ketika aplikasi dibuka lagi.

> Token akun live hanya tersimpan di browser kamu dan dikirim langsung ke platform terkait. Jangan pakai di komputer umum.

## Teknologi

React 19, TypeScript, Vite, Tailwind CSS 4, Zustand, React Router, Lucide Icons. Deploy otomatis ke GitHub Pages lewat GitHub Actions.

## Menjalankan di komputer

```bash
npm install
npm run dev
```

Buka alamat yang muncul di terminal. Untuk build produksi: `npm run build`.

## Struktur folder

```
src/
  components/   komponen UI (layout, preview post, badge platform)
  lib/          logika: store, adapter API tiap platform, penjadwal, analitik
  pages/        halaman (dashboard, composer, kalender, inbox, dll)
```
