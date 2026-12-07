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

Dalam **mode lokal** (bawaan) tidak ada backend. Semua data (profil, akun, post, token) disimpan di `localStorage` browser, dan file media disimpan di `IndexedDB`. Penjadwal mengecek post yang sudah waktunya setiap 15 detik selama tab terbuka. Post yang terlewat saat tab ditutup langsung diproses ketika aplikasi dibuka lagi. Untuk jadwal yang jalan 24 jam dan koneksi ke AI, pakai **mode server** (lihat di bawah).

> Token akun live hanya tersimpan di browser kamu dan dikirim langsung ke platform terkait. Jangan pakai di komputer umum.

## Server & MCP (hubungkan ke AI)

Selain mode lokal, Post Now punya server opsional di folder [server/](server/) yang berjalan di **Cloudflare Workers** (paket gratis, tanpa kartu kredit). Dengan server:

- Post terjadwal diterbitkan oleh cron tiap menit, **walaupun browser ditutup**.
- Data tersimpan di Durable Object (SQLite), jadi bisa dibuka dari banyak perangkat.
- AI (Claude, Cursor, dan klien MCP lain) bisa mengelola post lewat endpoint **MCP** di `/mcp`.

### Tools MCP

| Tool | Fungsi |
| --- | --- |
| `get_overview` | Waktu server, jumlah post per status, jadwal terdekat |
| `list_platforms` | Batas karakter, aturan media, live atau demo |
| `list_profiles`, `create_profile` | Kelola profil |
| `list_accounts`, `connect_account` | Lihat dan hubungkan akun (live atau demo) |
| `validate_post` | Cek konten tanpa membuat post |
| `create_post` | Posting sekarang, jadwalkan, atau simpan draft (media lewat URL) |
| `list_posts`, `get_post`, `update_post`, `delete_post` | Kelola post |
| `publish_post`, `retry_failed_posts` | Terbitkan sekarang atau coba ulang yang gagal |
| `get_analytics`, `best_time_to_post` | Analitik dan jam terbaik |
| `list_inbox`, `reply_inbox` | Baca dan balas pesan/komentar |

Contoh perintah ke AI: *"Lihat akun saya, lalu jadwalkan post promo besok jam 7 malam ke semua akun Kopi Senja."*

### Deploy server (sekali saja)

1. Buat akun gratis di [dash.cloudflare.com](https://dash.cloudflare.com). Buka menu **Workers & Pages** sekali supaya subdomain `*.workers.dev` kamu dibuat.
2. Di folder proyek:
   ```bash
   npm install
   npx wrangler login
   npm run server:deploy
   cd server && npx wrangler secret put API_KEY
   ```
   Isi `API_KEY` dengan kunci rahasia buatan sendiri, misalnya hasil `node -e "console.log(crypto.randomUUID())"`.
3. Wrangler menampilkan alamat seperti `https://post-now-api.namakamu.workers.dev`.
4. Di web Post Now, buka **Server & AI**, isi alamat dan API key, lalu klik **Sambungkan**.

**Deploy otomatis lewat GitHub Actions** (opsional): isi secret repo di *Settings > Secrets and variables > Actions*:
`CLOUDFLARE_API_TOKEN` (buat di Cloudflare: *My Profile > API Tokens > template "Edit Cloudflare Workers"*), `CLOUDFLARE_ACCOUNT_ID`, dan `POSTNOW_API_KEY`. Setelah itu setiap push ke `main` yang mengubah server langsung di-deploy.

### Hubungkan AI

- **Claude Code:** `claude mcp add --transport http post-now https://ALAMAT/mcp --header "Authorization: Bearer API_KEY"`
- **Claude.ai / Claude Desktop:** *Settings > Connectors > Add custom connector*, URL: `https://ALAMAT/mcp?key=API_KEY`
- **Cursor / VS Code / lainnya:** `{"mcpServers": {"post-now": {"url": "https://ALAMAT/mcp", "headers": {"Authorization": "Bearer API_KEY"}}}}`

Halaman **Server & AI** di web menampilkan perintah ini lengkap dengan alamat dan kunci kamu.

### Menjalankan server di komputer

```bash
echo API_KEY=dev-key > server/.dev.vars
npm run server:dev
```

Server lokal ada di `http://127.0.0.1:8787` (MCP di `/mcp`). Buka `http://127.0.0.1:8787/__scheduled` untuk menjalankan cron secara manual.

## Teknologi

React 19, TypeScript, Vite, Tailwind CSS 4, Zustand, React Router, Lucide Icons. Server: Cloudflare Workers, Durable Objects (SQLite), cron trigger, dan MCP (Streamable HTTP, ditulis tanpa SDK). Logika validasi, posting, dan perubahan data ([src/lib/ops.ts](src/lib/ops.ts), [src/lib/publishCore.ts](src/lib/publishCore.ts)) dipakai bersama oleh browser dan server. Deploy otomatis ke GitHub Pages dan Cloudflare lewat GitHub Actions.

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
  lib/          logika: store, adapter API tiap platform, penjadwal, analitik, sinkron server
  pages/        halaman (dashboard, composer, kalender, inbox, server & AI, dll)
server/
  src/index.ts  worker, durable object, cron, api untuk web
  src/mcp.ts    endpoint mcp dan semua tools untuk AI
```
