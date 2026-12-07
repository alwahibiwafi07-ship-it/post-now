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
- **Akun**: hubungkan akun (login resmi untuk YouTube, TikTok, Instagram, Facebook), cek kesehatan token, atur privasi video, pindahkan akun ke profil lain.
- **Analitik**: tayangan per hari, statistik per platform, post terbaik, pertumbuhan pengikut, dan heatmap jam terbaik untuk posting.
- **Inbox**: pesan, komentar, dan mention dari semua akun, bisa dibalas langsung.
- **Pengaturan**: tema terang/gelap, backup dan pulihkan data (JSON), reset data contoh.

## Mode Live dan Demo

| Platform | Mode | Cara menghubungkan |
| --- | --- | --- |
| YouTube | **Live** (login) | Login Google lewat server, upload video |
| TikTok | **Live** (login) | Login TikTok lewat server, upload video |
| Instagram | **Live** (login) | Login akun Instagram Business/Creator lewat server, foto, carousel, Reels |
| Facebook | **Live** (login) | Login Facebook lewat server, posting ke Page yang kamu kelola |
| Bluesky | **Live** | Handle + app password (Settings > Privacy and security > App passwords) |
| Mastodon | **Live** | Alamat server + access token (Preferences > Development) |
| Telegram | **Live** | Bot token dari @BotFather + ID channel (bot harus jadi admin) |
| Discord | **Live** | Webhook URL channel |
| X, LinkedIn, Threads, Pinterest | Demo | Nama dan username saja |

Akun **Live** benar-benar memposting lewat API resmi. YouTube, TikTok, Instagram, dan Facebook memakai login resmi (OAuth) seperti Zernio, jadi butuh **mode server** dan aplikasi developer milikmu sendiri (gratis, langkahnya ada di [Hubungkan YouTube, TikTok, Instagram, Facebook](#hubungkan-youtube-tiktok-instagram-facebook)). X, LinkedIn, Threads, dan Pinterest berjalan dalam **mode demo**: posting, metrik, dan inbox disimulasikan, termasuk kegagalan acak supaya fitur coba ulang bisa dicoba.

Fitur khusus akun live:
- YouTube: upload video dengan judul, deskripsi, privasi (publik, unlisted, privat), dan label konten AI.
- TikTok: upload video langsung ke profil, privasi mengikuti pilihan yang diizinkan TikTok, label konten AI.
- Instagram: satu foto, carousel sampai 10 media, atau Reels.
- Facebook: teks, satu foto, atau satu video ke Page.
- Bluesky: link dan hashtag otomatis aktif, upload sampai 4 gambar, ambil like/reply/repost, sinkron mention dan balasan ke inbox, balas dari inbox.
- Mastodon: upload gambar/video, ambil metrik favorit/boost/reply.
- Telegram: teks, foto, video, dan album.
- Discord: teks dan lampiran file.

## Cara kerja

Dalam **mode lokal** (bawaan) tidak ada backend. Semua data (profil, akun, post, token) disimpan di `localStorage` browser, dan file media disimpan di `IndexedDB`. Penjadwal mengecek post yang sudah waktunya setiap 15 detik selama tab terbuka. Post yang terlewat saat tab ditutup langsung diproses ketika aplikasi dibuka lagi. Untuk jadwal yang jalan 24 jam dan koneksi ke AI, pakai **mode server** (lihat di bawah).

> Di mode lokal, token akun live hanya tersimpan di browser kamu dan dikirim langsung ke platform terkait. Jangan pakai di komputer umum. Token login YouTube, TikTok, Instagram, dan Facebook hanya disimpan di server milikmu dan tidak pernah dikirim ke browser atau AI.

## Server & MCP (hubungkan ke AI)

Selain mode lokal, Post Now punya server opsional di folder [server/](server/) yang berjalan di **Cloudflare Workers** (paket gratis, tanpa kartu kredit). Dengan server:

- Post terjadwal diterbitkan oleh cron tiap menit, **walaupun browser ditutup**.
- Data tersimpan di Durable Object (SQLite), jadi bisa dibuka dari banyak perangkat.
- AI (Claude, Cursor, dan klien MCP lain) bisa mengelola post lewat endpoint **MCP** di `/mcp`.
- Akun YouTube, TikTok, Instagram, dan Facebook bisa dihubungkan lewat login resmi.

### Tools MCP

| Tool | Fungsi |
| --- | --- |
| `get_overview` | Waktu server, jumlah post per status, jadwal terdekat |
| `list_platforms` | Batas karakter, aturan media, live atau demo |
| `list_profiles`, `create_profile` | Kelola profil |
| `list_accounts`, `connect_account` | Lihat dan hubungkan akun. Untuk YouTube, TikTok, Instagram, Facebook, AI memberi link login |
| `check_account`, `update_account` | Cek login akun masih berlaku, ubah privasi bawaan video |
| `validate_post` | Cek konten tanpa membuat post |
| `create_post` | Posting sekarang, jadwalkan, atau simpan draft (media lewat URL, judul video, label AI, privasi) |
| `list_posts`, `get_post`, `update_post`, `delete_post` | Kelola post |
| `publish_post`, `retry_failed_posts` | Terbitkan sekarang atau coba ulang yang gagal |
| `get_analytics`, `best_time_to_post` | Analitik dan jam terbaik |
| `list_inbox`, `reply_inbox` | Baca dan balas pesan/komentar |

Contoh perintah ke AI: *"Lihat akun saya, lalu jadwalkan post promo besok jam 7 malam ke semua akun Kopi Senja."*

### Alur video AI

1. Buat video dengan tool video AI pilihanmu. Pastikan hasilnya punya **link publik langsung ke file** (berakhiran `.mp4` atau bisa diunduh tanpa login), maksimal 40 MB.
2. Minta AI yang tersambung ke Post Now, misalnya: *"Posting video ini ke YouTube dan TikTok saya, judulnya 'Kucing astronot', caption-nya lucu dan pakai 3 hashtag: https://.../video.mp4"*
3. AI memanggil `create_post` dengan `media_urls` berisi link itu dan `ai_generated: true`. Server mengunduh video, mengunggahnya ke tiap platform, lalu mengembalikan link post.
4. Upload video bisa makan waktu 1 sampai 2 menit. Kalau AI menerima `still_publishing`, minta AI cek lagi dengan `get_post`.

Bisa juga dijadwalkan: *"...terbitkan besok jam 19.00 WIB"*. Server yang memposting, jadi komputer dan browser boleh dimatikan.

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
`CLOUDFLARE_API_TOKEN` (buat di Cloudflare: *My Profile > API Tokens > template "Edit Cloudflare Workers"*), `CLOUDFLARE_ACCOUNT_ID`, dan `POSTNOW_API_KEY`. Secret platform (`GOOGLE_CLIENT_ID`, `TIKTOK_CLIENT_KEY`, dan seterusnya) yang diisi di sana juga ikut dipasang. Setelah itu setiap push ke `main` yang mengubah server langsung di-deploy.

### Hubungkan YouTube, TikTok, Instagram, Facebook

Setiap platform butuh **aplikasi developer** milikmu sendiri (gratis). Kunci aplikasi disimpan sebagai secret di server, lalu akun dihubungkan lewat tombol **Login** di halaman **Akun** (atau lewat link yang diberikan AI).

Alamat redirect untuk tiap platform (ganti `ALAMAT` dengan alamat worker kamu, juga terlihat di jendela Hubungkan akun):

```
https://ALAMAT/oauth/youtube/callback
https://ALAMAT/oauth/tiktok/callback
https://ALAMAT/oauth/instagram/callback
https://ALAMAT/oauth/facebook/callback
```

Simpan kunci dengan `cd server && npx wrangler secret put NAMA_SECRET`, atau isi sebagai secret repo GitHub dengan nama yang sama supaya dipasang otomatis saat deploy.

**YouTube** (secret `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`)
1. Buka [Google Cloud Console](https://console.cloud.google.com/), buat project, lalu aktifkan **YouTube Data API v3**.
2. Atur **OAuth consent screen** (tipe External). Tambahkan email Google kamu sebagai test user, lalu ubah status ke **In production** supaya login tidak kedaluwarsa setiap 7 hari. Peringatan "Google belum memverifikasi aplikasi ini" boleh dilewati (Advanced > lanjutkan) karena aplikasinya milikmu sendiri.
3. Buat **OAuth client ID** tipe *Web application*, masukkan alamat redirect YouTube di atas.
4. Batasan: video dari project yang belum lolos audit YouTube API otomatis **privat**. Setelah upload, kamu bisa mengubahnya jadi publik di YouTube Studio, atau ajukan audit ke Google supaya langsung publik. Kuota upload per hari juga terbatas.

**TikTok** (secret `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET`)
1. Buka [TikTok for Developers](https://developers.tiktok.com/apps), buat aplikasi.
2. Tambahkan produk **Login Kit** (masukkan alamat redirect TikTok di atas) dan **Content Posting API** dengan **Direct Post** aktif.
3. Aktifkan scope `user.info.basic`, `user.info.profile`, `user.info.stats`, `video.publish`.
4. Sebelum aplikasi diaudit TikTok, pakai mode **Sandbox**, tambahkan akun TikTok kamu sebagai *target user*, dan set akun TikTok ke **privat**. Video akan terbit dengan privasi *Hanya saya*. Setelah lolos audit, video bisa langsung publik.

**Instagram** (secret `INSTAGRAM_APP_ID`, `INSTAGRAM_APP_SECRET`)
1. Akun Instagram harus **Business** atau **Creator** (ubah di pengaturan Instagram, gratis).
2. Buka [Meta for Developers](https://developers.facebook.com/apps), buat aplikasi, pilih use case untuk mengelola konten Instagram, lalu tambahkan **Instagram API with Instagram Login**.
3. Di *Business login settings*, masukkan alamat redirect Instagram. Pakai **Instagram app ID** dan **Instagram app secret** yang tertera di halaman itu (bukan app ID Facebook).
4. Selama aplikasi masih mode development, tambahkan akunmu di *App roles > Instagram testers*, lalu terima undangannya di Instagram (Pengaturan > Aplikasi dan situs web).
5. Instagram hanya menerima gambar JPEG. Video diposting sebagai Reels.

**Facebook Page** (secret `FACEBOOK_APP_ID`, `FACEBOOK_APP_SECRET`)
1. Di Meta for Developers, buat aplikasi (atau pakai yang sama), tambahkan **Facebook Login for Business**, lalu masukkan alamat redirect Facebook di *Valid OAuth Redirect URIs*.
2. Minta izin `pages_show_list`, `pages_manage_posts`, `pages_read_engagement`. Selama mode development, izin ini sudah bisa dipakai oleh admin aplikasi (kamu sendiri).
3. Saat login, pilih Page yang ingin dihubungkan. Setiap Page menjadi akun tersendiri di Post Now.

Batas ukuran file untuk keempat platform ini 40 MB karena video diproses oleh server Cloudflare gratis.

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

Server lokal ada di `http://127.0.0.1:8787` (MCP di `/mcp`). Buka `http://127.0.0.1:8787/__scheduled` untuk menjalankan cron secara manual. Untuk mencoba login YouTube dan lainnya di komputer, tambahkan secret platform ke `server/.dev.vars` dan daftarkan `http://127.0.0.1:8787/oauth/<platform>/callback` sebagai alamat redirect (tidak semua platform menerima alamat http lokal).

## Teknologi

React 19, TypeScript, Vite, Tailwind CSS 4, Zustand, React Router, Lucide Icons. Server: Cloudflare Workers, Durable Objects (SQLite dan alarm), cron trigger, OAuth 2.0, dan MCP (Streamable HTTP, ditulis tanpa SDK). API platform: YouTube Data API v3 (upload resumable), TikTok Content Posting API, Instagram API with Instagram Login, Facebook Graph API. Logika validasi, posting, dan perubahan data ([src/lib/ops.ts](src/lib/ops.ts), [src/lib/publishCore.ts](src/lib/publishCore.ts)) dipakai bersama oleh browser dan server. Deploy otomatis ke GitHub Pages dan Cloudflare lewat GitHub Actions.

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
  src/index.ts  worker, durable object, cron, api untuk web, rute login oauth
  src/oauth.ts  login, tukar token, dan perpanjang token tiap platform
  src/social.ts upload ke youtube, tiktok, instagram, facebook
  src/mcp.ts    endpoint mcp dan semua tools untuk AI
```
