# Setup Guide — xoda-finance (Abuse Mode)

Panduan ringkas menghubungkan **Mobile PWA** (`https://manofficial13-boop.github.io/xoda-finance/`), **Telegram Bot (1-Minute Polling)**, dan **Weekly Gmail Report** ke satu backend Google Sheets + Apps Script.

---

## 1. Buat Bot Telegram & Ambil `chat_id`

1. Buka Telegram, cari **`@BotFather`**, lalu kirim `/newbot`.
2. Ikuti instruksi nama & username bot sampai muncul **HTTP API Token** (contoh: `7123456789:AAH...`). Simpan sebagai `TELEGRAM_BOT_TOKEN`.
3. Cari **`@userinfobot`** di Telegram lalu tekan **Start**.
4. Catat angka di **`Id`** (contoh: `123456789`). Simpan sebagai `ALLOWED_TELEGRAM_CHAT_ID` agar **hanya akun kamu** yang bisa membaca/menulis data.

---

## 2. Google Sheet, Paste `Code.gs`, & Script Properties

1. Buat Google Spreadsheet baru di [sheets.new](https://sheets.new). Tab `Transactions` dan header kolom dibuat otomatis oleh script.
2. Buka **Extensions → Apps Script**.
3. Ganti seluruh isi `Code.gs` dengan file `apps-script/Code.gs` dari repo ini, lalu **Save** (`Ctrl+S`).
4. Buka **Project Settings** (ikon gerigi kiri) → pastikan **Time zone** = `(GMT+07:00) Jakarta`.
5. Scroll ke **Script Properties → Add script property**, tambahkan:

| Property | Isi / Keterangan |
| :--- | :--- |
| `API_SECRET` | Password acak buatanmu (contoh: `abm_9xK2pL7qR4`) |
| `TARGET_EMAIL` | Alamat Gmail tujuan laporan mingguan |
| `TELEGRAM_BOT_TOKEN` | Token dari `@BotFather` |
| `ALLOWED_TELEGRAM_CHAT_ID` | Angka `Id` dari `@userinfobot` |
| `WEBAPP_URL` | Web app URL `/exec` *(diisi pada Langkah 3)* |
| `SHEET_NAME` | *(Opsional)* default `Transactions` |
| `INITIAL_BALANCE` | *(Otomatis)* offset saldo awal — dikelola oleh `/setbalance` |

> `LAST_TELEGRAM_UPDATE_ID` juga dibuat otomatis oleh polling Telegram. Jangan hapus kecuali ingin reset posisi update.

---

## 3. Deploy Web App & Simpan `WEBAPP_URL`

1. Di Apps Script Editor, klik **Deploy → New deployment**.
2. Klik ikon gerigi di *Select type* → pilih **Web app**.
3. Atur:
   - **Description**: `v1`
   - **Execute as**: `Me`
   - **Who has access**: `Anyone`
4. Klik **Deploy** → **Authorize access** → pilih akun Google → *(jika muncul peringatan, klik **Advanced → Go to ... (unsafe) → Allow**)*.
5. Copy **Web app URL** yang berakhiran `/exec`.
6. Simpan URL tersebut ke **Project Settings → Script Properties → `WEBAPP_URL`**.

---

## 4. Aktifkan Polling Telegram & Jadwal Weekly Report (Sekali Saja)

Mode webhook (`setupTelegramWebhook()`) **sudah deprecated** karena redirect HTTP 302 Apps Script memicu retry storm dan duplikasi baris. Gunakan **1-minute polling**:

1. Kembali ke tab **Editor (`Code.gs`)**.
2. Pilih fungsi **`setupPollingTrigger`** → klik **Run**.
   - Menghapus webhook lama (`deleteWebhook?drop_pending_updates=true`) lalu membuat trigger `pollTelegramUpdates` setiap **1 menit** (dilengkapi lock + idempoten `tg_<update_id>`).
3. Pilih fungsi **`setupWeeklyTrigger`** → klik **Run**.
   - Membuat jadwal laporan HTML ke Gmail setiap **Minggu pukul 20:00 WIB** (`Asia/Jakarta`).
4. Uji cepat di bot Telegram:
   - Kirim `/help` atau `/start`
   - Kirim `/setbalance 170k` untuk mengatur saldo saat ini
   - Kirim `15k es americano` lalu cek balasan & Google Sheet
   - Kirim `/undo` untuk membatalkan entri tes tersebut

---

## 5. Buka Web App & Pasang ke Home Screen HP (PWA)

Live URL: **https://manofficial13-boop.github.io/xoda-finance/**

### Hubungkan Kredensial
1. Buka URL di atas lewat browser HP.
2. Ketuk ikon **Settings (gerigi)** di pojok kanan atas.
3. Masukkan:
   - **GAS Web App URL**: URL `/exec` dari Langkah 3
   - **API Secret**: sama persis dengan `API_SECRET` di Script Properties
4. Ketuk **Simpan & Sinkronkan** hingga status berubah menjadi **Synced**.
5. *(Opsional)* Gunakan **Set Saldo Saat Ini (Rp)** dan **Kirim Test Report Gmail** langsung dari Settings.

### Install sebagai Aplikasi
- **Android (Chrome):** Menu `⋮` → **Add to Home screen / Install app**.
- **iOS (Safari):** Tombol **Share** (ikon kotak panah atas) → **Add to Home Screen** → **Add**.

*(Untuk deploy repo sendiri: push ke branch `main` dan aktifkan **Settings → Pages → Source: GitHub Actions**. Workflow `.github/workflows/deploy.yml` akan build & publish otomatis.)*

---

## Format Cepat & Perintah Bot Telegram

### Kategori
- **Pengeluaran (7):** `Makan`, `Minum`, `Transport`, `Operasional`, `Tagihan`, `Belanja`, `Lainnya`
  - Classifier Telegram memakai **word-boundary regex** (`/\b(...)\b/i`), dan `Minum` dicek sebelum `Makan`.
  - Kata pendek seperti `es`, `teh`, `air`, atau `mie` **tidak** salah cocok dengan kata seperti `mesin`, `tes`, `kesehatan`, `desain`, atau `pesanan`.
- **Pemasukan (3):** `Utama`, `Side Hustle`, `Lainnya`

### Contoh Input
| Pesan | Hasil Tercatat |
| :--- | :--- |
| `10k es americano` | Keluar `Rp 10.000` · `Minum` · `E-Wallet / QRIS` |
| `15k es teh qris` | Keluar `Rp 15.000` · `Minum` · `E-Wallet / QRIS` |
| `20k kopi susu bank` | Keluar `Rp 20.000` · `Minum` · `Bank` |
| `20k nasi padang` | Keluar `Rp 20.000` · `Makan` · `E-Wallet / QRIS` |
| `18k mie goreng` | Keluar `Rp 18.000` · `Makan` · `E-Wallet / QRIS` |
| `1.5jt tagihan listrik bank` | Keluar `Rp 1.500.000` · `Tagihan` · `Bank` |
| `+500k side hustle dp klien bank` | Masuk `Rp 500.000` · `Side Hustle` · `Bank` |
| `+2jt utama` | Masuk `Rp 2.000.000` · `Utama` · `E-Wallet / QRIS` |

### Daftar Perintah
| Perintah | Fungsi |
| :--- | :--- |
| `/setbalance <nominal>` (`/setsaldo`) | Atur saldo saat ini via offset `INITIAL_BALANCE` (mendukung `0`, `170k`, `1,5jt`) |
| `/saldo` (`/balance`) | Cek `Total Saldo`, `Saldo Awal`, total masuk & keluar (all-time) |
| `/hari` | Ringkasan pemasukan, pengeluaran, net, dan saldo hari ini |
| `/minggu` | Ringkasan 7 hari terakhir + top 3 kategori + saldo |
| `/undo` | Hapus transaksi Telegram terakhir & tampilkan saldo terbaru |
| `/report` | Kirim Weekly HTML Report ke Gmail sekarang |
| `/help` / `/start` | Tampilkan panduan singkat |

---

## Cara Update Tanpa Install Ulang

### 1. Update Backend (`apps-script/Code.gs`)
1. Copy-paste isi terbaru `apps-script/Code.gs` ke Apps Script Editor → **Save** (`Ctrl+S`).
2. Klik **Deploy → Manage deployments → Edit (ikon pensil) → Version: New version → Deploy**.
3. **Jangan** klik *New deployment* supaya `WEBAPP_URL` tidak berubah dan HP tidak perlu konfigurasi ulang. Trigger `pollTelegramUpdates` dan `sendWeeklyReport` tetap berjalan otomatis.

### 2. Update Frontend (Web / PWA)
1. Push perubahan ke branch `main` (`git push`) → `.github/workflows/deploy.yml` otomatis build & deploy ke GitHub Pages.
2. Di HP, tutup lalu buka kembali aplikasi — **atau** buka **Settings → Muat Ulang Versi Terbaru** untuk memuat aset terbaru (tanpa menghapus `localStorage`).
3. Tidak perlu uninstall/install ulang ikon Home Screen kecuali `public/manifest.json` atau file icon berubah.

> **Penting:** Sebelum pernah menghapus ikon aplikasi dari Home Screen (atau menghapus data browser), **backup dulu `GAS_WEBAPP_URL` dan `API_SECRET`**, karena keduanya hanya disimpan di `localStorage` perangkat.
