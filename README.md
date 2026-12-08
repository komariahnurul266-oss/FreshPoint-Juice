# FreshPoint Juice POS & Geospatial Dashboard

Aplikasi POS dan dashboard admin untuk FreshPoint Juice di Pangkalpinang. Backend dan frontend dijalankan terpisah. Database membutuhkan MySQL 8.0.16+ (MySQL 8.4+ direkomendasikan) untuk tipe `POINT SRID 4326` dan indeks spasial.

## Struktur proyek

```text
freshpoint-juice/
├── schema.sql
├── backend/
│   ├── package.json
│   └── src/
│       ├── db.js
│       └── server.js
└── frontend/
    ├── index.html
    ├── package.json
    ├── postcss.config.js
    ├── tailwind.config.js
    ├── vite.config.js
    └── src/
        ├── App.jsx
        ├── main.jsx
        └── styles.css
```

## Persiapan

Pastikan Node.js 20+ dan MySQL 8.4+ sudah terpasang dan layanan MySQL berjalan. Buka PowerShell pada direktori proyek:

```powershell
cd "C:\Users\ASUS\Downloads\db Freshpoint juice"
```

### 1. Buat database dan isi data awal

Jalankan perintah import menggunakan MySQL CLI. Ganti `root` sesuai akun MySQL Anda; CLI akan meminta kata sandi:

```powershell
cmd /c "mysql -u root -p < schema.sql"
```

Script membuat database `freshpoint_juice_db`, empat tabel, indeks, relasi foreign key, dan data contoh. Seed menggunakan `INSERT IGNORE` dengan ID tetap agar aman dijalankan ulang dan tidak menghapus data yang sudah ada.

### 2. Atur dan jalankan backend

Buka terminal PowerShell pertama:

```powershell
cd "C:\Users\ASUS\Downloads\db Freshpoint juice\backend"
```

Buat `backend\.env` dengan nilai koneksi database lokal (`DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, dan `DB_PORT`) sesuai konfigurasi MySQL Anda. Selanjutnya:

```powershell
npm install
npm run dev
```

API tersedia di `http://localhost:5000`. Periksa koneksi dengan membuka `http://localhost:5000/api/health`.

### 3. Jalankan frontend

Buka terminal PowerShell kedua:

```powershell
cd "C:\Users\ASUS\Downloads\db Freshpoint juice\frontend"
npm install
npm run dev
```

Buka URL yang ditampilkan Vite, biasanya `http://localhost:5173`.

Untuk konfigurasi pembayaran, nilai opsional `VITE_BANK_ACCOUNT_NUMBER` dan `VITE_ADMIN_WHATSAPP_NUMBER` (format digit internasional tanpa `+`) dapat ditambahkan ke `frontend\.env`. Frontend memanggil backend lokal di `http://localhost:5000`. Admin dapat mengunggah QRIS PNG/JPG/JPEG hingga 1,5 MiB dari Dashboard. Gambar dikompres menjadi PNG lossless dengan Canvas (dimensi terpanjang maksimal 1.600 px dan ukuran hasil maksimal 900 KiB), lalu disimpan di localStorage dengan key `freshpoint_qris_image`. QRIS kustom hanya tersedia pada browser tempat gambar diunggah. Checkout menggunakan gambar QRIS kustom terlebih dahulu, lalu mencoba aset `frontend\public\qris-freshpoint.png`, `.jpg`, dan `.jpeg` berurutan. Tanpa kode merchant valid, kartu QRIS tetap memberi tahu pelanggan bahwa kode belum disetel; aplikasi tidak menampilkan QR contoh.

## Fitur dan API

- Kasir: pilih pelanggan dan lokasi, ubah jumlah item, lihat total, simpan transaksi, dan lihat struk. Checkout memakai satu database transaction; setiap baris menu disimpan sebagai satu record pada tabel `transactions`.
- Saat belum memiliki sesi, halaman pertama menampilkan portal FreshPoint untuk masuk/daftar pelanggan, masuk admin, atau melihat katalog sebagai tamu. Login pelanggan mencocokkan nama dan nomor WhatsApp dengan profil di `/api/users`; pendaftaran menyimpan nama, WhatsApp, dan alamat melalui `POST /api/users`. Profil login tersimpan pada `freshpoint_customer_session` di browser dan otomatis mengisi data checkout. Pencocokan tanpa OTP tidak membuktikan kepemilikan nomor, sehingga login pelanggan ini tidak boleh dianggap sebagai verifikasi identitas yang kuat.
- Katalog pelanggan menyediakan navigasi Rumah, Keranjang, Riwayat, dan Log Out. Rumah membuka portal tanpa menghapus sesi; Log Out menghapus sesi pelanggan/admin dari browser. Tamu dapat melihat katalog dan memakai checkout yang sudah ada.
- Setiap item keranjang disimpan sebagai record transaksi melalui `/api/transactions`. Riwayat pelanggan meminta `/api/transactions?user_id=...` dan menyajikan record akun itu satu per satu karena skema tidak memiliki ID pesanan bersama. Status metode pembayaran dan bukti yang diunggah tetap menggunakan localStorage browser yang sama; detail/nota menampilkan total, menu, lokasi, waktu, status, dan bukti yang tersedia.
- Admin Data Menu dapat mengubah nama/harga melalui `PUT /api/products/:id` dan mengganti gambar memakai URL atau upload PNG/JPEG/WebP/GIF. Override gambar per `product_id` disimpan di localStorage browser, sehingga tampil bersama pada katalog, POS, dan Data Menu. Foto bawaan lima jus disimpan sebagai gambar produk tunggal di `frontend\public\menu\` dan dipetakan sesuai panel kolase. Saat katalog diminta, API menyelaraskan lima nama dan harga Cup Reguler di `products` (Alpukat Rp12.000, Jeruk Rp9.000, Mangga Rp11.000, Melon Rp10.000, Semangka Rp8.000); harga Botol/Cup Besar Rp2.000 lebih tinggi.
- Checkout pelanggan dan form lokasi Admin mendukung GPS; checkout, POS, dan peta menyediakan tautan Google Maps untuk koordinat yang tersedia. Jarak Haversine dihitung dari outlet utama (`-2.1291, 106.1100`) tanpa batas jarak pengantaran: sampai dengan 20 km ongkir `ceil(km) × Rp2.000`, sedangkan di atas 20 km `ceil(km) × Rp2.500` (minimum ongkir pengantaran Rp2.000). Checkout pelanggan dapat memilih antar ke lokasi atau ambil di gerai (ongkir Rp0); zona di atas 20 km menampilkan badge tarif khusus. Checkout pengantaran pelanggan dengan GPS membuat lokasi `CUSTOMER` baru melalui `POST /api/locations`, lalu memakai ID itu untuk transaksi dan pin peta. Geolocation memerlukan izin browser dan HTTPS (atau localhost).
- Checkout pelanggan dan POS menyediakan Tunai, COD, Transfer Bank, serta QRIS. Metode/status pembayaran disimpan di localStorage per `transaction_id` dan ditampilkan pada nota/riwayat tanpa menambah kolom tabel. Bukti transfer/QRIS dapat diunggah sebagai gambar dan disimpan di localStorage per ID transaksi; admin bisa melihatnya di Riwayat Transaksi pada browser yang sama. Kartu QRIS berdesain krem berilustrasi buah menampilkan nominal dinamis dan QR merchant dari gambar custom di localStorage atau aset `/qris-freshpoint.png`, `.jpg`, maupun `.jpeg`. Gambar QRIS tetap proporsional di dalam kartu; jika tidak ada kode yang valid, aplikasi tidak menampilkan kode contoh. Unggah kode resmi sebelum menerima pembayaran QRIS. Rekening BCA bawaan `0411XXXXXX` (a.n. Nurul Komariah) tersamarkan; isi `VITE_BANK_ACCOUNT_NUMBER` dengan nomor penuh sebelum menerima transfer. Isi `VITE_ADMIN_WHATSAPP_NUMBER` agar konfirmasi diarahkan langsung ke Admin dan menyertakan rincian metode pembayaran serta status bukti.
- Login Admin divalidasi secara lokal: username `freshpoint`, password `123456788` (akun cadangan `admin` / `freshpoint123` juga didukung). Sesi Admin disimpan pada localStorage key `freshpoint_auth`.
- Status outlet dan stok menu disimpan di localStorage browser Admin dan hanya digunakan oleh tampilan lokal. Saat outlet ditandai tutup atau menu ditandai habis, katalog pada browser tersebut menonaktifkan pemesanan menu terkait.
- Agar skema empat tabel tetap utuh, ongkir disimpan pada nilai transaksi item yang ada; tidak ada tabel/kolom tambahan atau migrasi.
- Menu menyediakan Cup Reguler dan Botol/Cup Besar dengan harga acuan dari `products.price`; Botol/Cup Besar Rp2.000 lebih tinggi. Gambar serta deskripsi default diturunkan dari `juice_name`; ilustrasi fallback disediakan jika gambar kolase tidak dapat dimuat. Tidak diperlukan kolom baru atau migrasi tabel.
- E-Menu pelanggan menampilkan nama menu ramah pelanggan seperti Mangga Harum Manis, Jeruk Peras, Melon Madu, Alpukat Kocok, dan Jus Semangka, tanpa mengubah nama produk pada database.
- Dashboard: ringkasan omzet, transaksi/item, pelanggan, dan lokasi; grafik penjualan tujuh hari berbasis SVG; peta Leaflet dengan warna marker per tipe dan daftar transaksi terbaru.
- CRUD menu, pelanggan, dan lokasi geospasial; pencarian riwayat transaksi.
- Endpoint utama: `GET/POST/PUT/DELETE /api/products`, `/api/users`, dan `/api/locations`; `GET /api/transactions?search=...` (Admin) atau `GET /api/transactions?user_id=...` (riwayat pelanggan, seluruh record akun); `POST /api/transactions`; `GET /api/dashboard`; `GET /api/health`.
- Pada SRID 4326, kode menyimpan WKT dalam urutan longitude, latitude dengan opsi `axis-order=long-lat`; hasil JSON mengembalikan `ST_X` sebagai longitude dan `ST_Y` sebagai latitude untuk Leaflet.

Peta menggunakan tile OpenStreetMap. Data pelanggan, bukti bayar, pengaturan outlet, gambar QRIS kustom, dan gambar produk kustom yang menggunakan localStorage terbatas pada browser asal. API frontend dikonfigurasi untuk backend lokal `http://localhost:5000`.
