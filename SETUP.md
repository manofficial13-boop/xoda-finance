# Setup Guide — Abuse Mode Personal Finance

Panduan singkat 5 langkah untuk menghubungkan **PWA Web App**, **Telegram Bot**, dan **Weekly Gmail Report** ke satu backend Google Sheets + Apps Script.

---

## 1. Buat Bot Telegram & Ambil `chat_id`

1. Buka Telegram, cari **`@BotFather`**, lalu kirim `/newbot`.
2. Ikuti instruksi nama & username bot sampai muncul **HTTP API Token** (contoh: `7123456789:AAH...`). Simpan token ini sebagai `TELEGRAM_BOT_TOKEN`.
3. Cari **`@userinfobot`** di Telegram lalu tekan **Start**.
4. Catat angka di bagian **`Id`** (contoh: `123456789`). Simpan sebagai `ALLOWED_TELEGRAM_CHAT_ID` agar **hanya akun Telegram kamu** yang bisa membaca/menulis data.

---

## 2. Buat Google Sheet, Paste `Code.gs`, & Isi Script Properties

1. Buat Google Spreadsheet baru di [sheets.new](https://sheets.new) (misal nama: `Abuse Mode Finance`). Tab `Transactions` dan header kolom akan dibuat otomatis oleh script.
2. Di menu atas Google Sheets, klik **Extensions → Apps Script**.
3. Hapus seluruh isi default `Code.gs`, lalu copy-paste seluruh isi file `apps-script/Code.gs` dari repo ini dan tekan **Save** (`Ctrl+S`).
4. Klik ikon **Project Settings** (gerigi kiri) → pastikan **Time zone** diatur ke `(GMT+07:00) Jakarta` (centang *Show "appsscript.json"* jika perlu cek, atau biarkan script memakai `Asia/Jakarta`).
5. Scroll ke **Script Properties → Add script property**, lalu tambahkan:

| Property | Contoh / Isi |
| :--- | :--- |
| `API_SECRET` | Password acak buatanmu (misal `abm_9xK2pL7qR4`) |
| `TARGET_EMAIL` | Alamat Gmail tujuan laporan mingguan |
| `TELEGRAM_BOT_TOKEN` | Token dari `@BotFather` |
| `ALLOWED_TELEGRAM_CHAT_ID` | Angka `Id` dari `@userinfobot` |
| `SHEET_NAME` | `Transactions` *(opsional, default `Transactions`)* |

> `WEBAPP_URL` akan diisi pada langkah 3 setelah deploy.

---

## 3. Deploy Web App & Simpan `WEBAPP_URL`

1. Di Apps Script Editor, klik **Deploy → New deployment**.
2. Klik ikon gerigi di *Select type* → pilih **Web app**.
3. Atur konfigurasi persis seperti ini:
   - **Description**: `v1`
   - **Execute as**: `Me`
   - **Who has access**: `Anyone`
4. Klik **Deploy** → klik **Authorize access** → pilih akun Google kamu → *(jika muncul layar "Google hasn't verified this app", klik **Advanced → Go to ... (unsafe) → Allow**)*.
5. Copy **Web app URL** yang berakhiran `/exec`.
6. Kembali ke **Project Settings → Script Properties**, tambahkan property baru:
   - `WEBAPP_URL` = *(paste Web app URL `/exec` tadi)* → klik **Save script properties**.

> **Catatan:** Jika suatu saat kamu mengedit `Code.gs`, lakukan **Deploy → Manage deployments → Edit (ikon pensil) → Version: New version → Deploy** agar URL tetap sama.

---

## 4. Aktifkan Telegram Webhook & Jadwal Weekly Report (Sekali Saja)

1. Kembali ke tab **Editor (`Code.gs`)**.
2. Di dropdown fungsi (sebelah tombol **Run**), pilih **`setupTelegramWebhook`** lalu klik **Run**.
   - Pastikan di Execution Log muncul `"ok":true` dan `"Webhook was set"`.
3. Pilih **`setupWeeklyTrigger`** di dropdown fungsi lalu klik **Run**.
   - Otomatis membuat jadwal kirim laporan HTML ke Gmail setiap **Minggu pukul 20:00 WIB**.
4. *(Opsional)* Uji langsung di bot Telegram kamu:
   - Ketik `/help`
   - Ketik `25k makan soto` → cek balasan bot dan cek baris baru di Google Sheet.
   - Ketik `/undo` jika ingin membatalkan transaksi tes tersebut.

---

## 5. Hubungkan Web App & Pasang ke Home Screen HP (PWA)

### Deploy ke GitHub Pages
1. Build frontend:
   ```bash
   npm install
   npm run build
   ```
2. Upload isi folder `dist/` ke GitHub Pages (atau aktifkan GitHub Actions / branch `gh-pages`). Karena `vite.config.ts` sudah memakai `base: './'`, asset langsung berjalan tanpa konfigurasi path tambahan.

### Hubungkan Kredensial di HP
1. Buka URL GitHub Pages di browser HP.
2. Ketuk ikon **Settings (gerigi)** di pojok kanan atas.
3. Masukkan:
   - **GAS Web App URL**: URL `/exec` dari Langkah 3
   - **API Secret**: sama persis dengan `API_SECRET` di Langkah 2
4. Ketuk **Simpan & Sinkronkan** (status atas berubah menjadi **Synced** dan transaksi Telegram otomatis muncul).
5. Ketuk **Kirim Test Report Gmail** untuk memastikan email HTML langsung masuk ke inbox.

### Pasang sebagai Aplikasi (Add to Home Screen)
- **Android (Chrome):** Menu `⋮` → **Add to Home screen / Install app**.
- **iOS (Safari):** Tombol **Share** (ikon kotak panah atas) → **Add to Home Screen** → **Add**.

---

## Format Cepat Bot Telegram

| Contoh Pesan | Hasil Tercatat |
| :--- | :--- |
| `25k makan soto` | Keluar `Rp 25.000` · `Makan` · `E-Wallet / QRIS` · note `soto` |
| `15000 kopi qris` | Keluar `Rp 15.000` · `Makan` · `E-Wallet / QRIS` · note `kopi` |
| `1.5jt tagihan listrik bank` | Keluar `Rp 1.500.000` · `Tagihan` · `Bank` · note `listrik` |
| `+500k side hustle dp klien bank` | Masuk `Rp 500.000` · `Side Hustle` · `Bank` · note `dp klien` |
| `+2jt utama` | Masuk `Rp 2.000.000` · `Utama` · `E-Wallet / QRIS` |

**Perintah Bot:** `/hari` · `/minggu` · `/undo` · `/report` · `/help`
