import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity, ArrowUpRight, BarChart3, Check, CirclePlus, ClipboardList, CupSoda, DollarSign,
  Edit3, Home, LocateFixed, Lock, LogOut, MapPin, Minus, Phone, Plus,
  QrCode, Search, ShoppingBag, Trash2, Upload, User, Users, X
} from 'lucide-react';
import { CircleMarker, MapContainer, Popup, TileLayer, useMap, useMapEvents } from 'react-leaflet';

const API = 'http://localhost:5000/api';
const outletCoordinates = { latitude: -2.1291, longitude: 106.1100 };
const center = [outletCoordinates.latitude, outletCoordinates.longitude];
const adminWhatsAppNumber = String(import.meta.env.VITE_ADMIN_WHATSAPP_NUMBER || '').replace(/\D/g, '');
const productImageStorageKey = 'freshpoint_product_images';
const paymentStorageKey = 'freshpoint_transaction_payments';
const paymentProofStorageKey = 'freshpoint_payment_proofs';
const qrisImageStorageKey = 'freshpoint_qris_image';
const storeSettingsStorageKey = 'freshpoint_store_settings';
const paymentMethods = [
  { id: 'cash', label: 'Tunai', detail: 'Bayar tunai saat pesanan diserahkan' },
  { id: 'cod', label: 'COD', detail: 'Bayar langsung ke kurir saat jus tiba' },
  { id: 'transfer', label: 'Transfer Bank (TF)', detail: 'BCA · a.n. Nurul Komariah' },
  { id: 'qris', label: 'QRIS', detail: 'Pembayaran QR instan' }
];
const configuredBankAccountNumber = String(import.meta.env.VITE_BANK_ACCOUNT_NUMBER || '').trim();
const transferAccount = {
  bank: 'BCA',
  number: configuredBankAccountNumber || '0411XXXXXX',
  accountName: 'Nurul Komariah',
  isMasked: !configuredBankAccountNumber || /X/i.test(configuredBankAccountNumber)
};
const qrisImageSources = ['/qris-freshpoint.png', '/qris-freshpoint.jpg', '/qris-freshpoint.jpeg'];
const maxQrisUploadBytes = 1.5 * 1024 * 1024;
const maxStoredQrisBytes = 900 * 1024;
const maxQrisImageDimension = 1600;
const minQrisImageDimension = 640;
const tabs = [
  { id: 'dashboard', label: 'Dashboard', icon: BarChart3 },
  { id: 'pos', label: 'Kasir / POS', icon: ShoppingBag },
  { id: 'products', label: 'Data Menu', icon: CupSoda },
  { id: 'users', label: 'Pelanggan', icon: Users },
  { id: 'locations', label: 'Lokasi Geospasial', icon: MapPin },
  { id: 'transactions', label: 'Riwayat Transaksi', icon: ClipboardList }
];
const slogan = 'Segar Alami Setiap Tegukan — Harga Mahasiswa, Kualitas Juara!';
const authStorageKey = 'freshpoint_auth';
const customerSessionStorageKey = 'freshpoint_customer_session';
const defaultStoreSettings = { isStoreOpen: true, outOfStockIds: [] };

function getDataUrlSizeInBytes(dataUrl) {
  const payload = String(dataUrl || '').split(',')[1] || '';
  const padding = payload.endsWith('==') ? 2 : payload.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor(payload.length * 3 / 4) - padding);
}

function formatFileSize(bytes) {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toLocaleString('id-ID', { maximumFractionDigits: 1 })} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function readBlobAsDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result.startsWith('data:image/png;base64,')) {
        resolve(reader.result);
      } else {
        reject(new Error('Hasil kompresi QRIS tidak dapat dibaca.'));
      }
    };
    reader.onerror = () => reject(new Error('Hasil kompresi QRIS gagal dibaca oleh browser.'));
    reader.readAsDataURL(blob);
  });
}

async function compressQrisImage(file) {
  const objectUrl = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = objectUrl;
    await image.decode();
    if (!image.naturalWidth || !image.naturalHeight) {
      throw new Error('Gambar QRIS tidak memiliki dimensi yang valid.');
    }

    const naturalLongestEdge = Math.max(image.naturalWidth, image.naturalHeight);
    let longestEdge = Math.min(naturalLongestEdge, maxQrisImageDimension);
    while (true) {
      const scale = longestEdge / naturalLongestEdge;
      const width = Math.max(1, Math.round(image.naturalWidth * scale));
      const height = Math.max(1, Math.round(image.naturalHeight * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d', { alpha: true });
      if (!context) throw new Error('Browser tidak menyediakan Canvas untuk memproses gambar QRIS.');
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = 'high';
      context.drawImage(image, 0, 0, width, height);

      const blob = await new Promise((resolve, reject) => {
        canvas.toBlob((result) => {
          if (result) resolve(result);
          else reject(new Error('Browser gagal mengompres gambar QRIS.'));
        }, 'image/png');
      });
      if (blob.size <= maxStoredQrisBytes) {
        return { dataUrl: await readBlobAsDataUrl(blob), sizeBytes: blob.size };
      }
      if (longestEdge <= minQrisImageDimension) {
        throw new Error('QRIS masih lebih dari 900 KB setelah kompresi aman. Gunakan file yang lebih sederhana atau beresolusi lebih rendah.');
      }

      const estimatedScale = Math.sqrt(maxStoredQrisBytes / blob.size) * 0.9;
      const nextLongestEdge = Math.max(
        minQrisImageDimension,
        Math.floor(longestEdge * Math.min(0.85, estimatedScale))
      );
      if (nextLongestEdge >= longestEdge) {
        throw new Error('QRIS tidak dapat dikompres hingga batas 900 KB tanpa mengecilkan kode secara berlebihan.');
      }
      longestEdge = nextLongestEdge;
    }
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

const packageOptions = {
  regular: { label: 'Cup Reguler', shortLabel: 'Reguler' },
  large: { label: 'Botol / Cup Besar', shortLabel: 'Besar' }
};
const fruitDetails = {
  mangga: {
    displayName: 'Jus Mangga Harum Manis',
    accent: 'bg-amber-50 text-amber-700',
    image: '/menu/mango-juice.jpeg',
    description: 'Mangga matang yang manis, lembut, dan menyegarkan.',
    prices: { regular: 9000, large: 11000 }
  },
  alpukat: {
    displayName: 'Jus Alpukat Kocok',
    accent: 'bg-lime-50 text-lime-700',
    image: '/menu/avocado-shake.jpeg',
    description: 'Alpukat pilihan yang creamy dan kaya rasa.',
    prices: { regular: 12000, large: 14000 }
  },
  jeruk: {
    displayName: 'Jus Jeruk Peras',
    accent: 'bg-orange-50 text-orange-700',
    image: '/menu/orange-juice.jpeg',
    description: 'Jeruk segar dengan rasa cerah dan kaya vitamin C.',
    prices: { regular: 9000, large: 11000 }
  },
  melon: {
    displayName: 'Jus Melon Madu',
    accent: 'bg-emerald-50 text-emerald-700',
    image: '/menu/honey-melon.jpeg',
    description: 'Melon dingin dengan kesegaran lembut alami.',
    prices: { regular: 10000, large: 12000 }
  },
  semangka: {
    displayName: 'Jus Semangka Segar',
    accent: 'bg-rose-50 text-rose-700',
    image: '/menu/watermelon-juice.jpeg',
    description: 'Semangka berair yang ringan dan melepas dahaga.',
    prices: { regular: 8000, large: 10000 }
  }
};
const fallbackJuiceImage = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360"%3E%3Crect width="640" height="360" fill="%23f3f7ed"/%3E%3Ccircle cx="500" cy="90" r="95" fill="%23ffedc8"/%3E%3Cpath d="M265 70h110l-18 205a20 20 0 0 1-20 18h-34a20 20 0 0 1-20-18z" fill="%23ed941c" stroke="%23527431" stroke-width="9"/%3E%3Cpath d="M292 50l48-33 42 13-34 40" fill="none" stroke="%23527431" stroke-width="12" stroke-linecap="round"/%3E%3Cpath d="M285 183h76" stroke="%23fff7e8" stroke-width="10" stroke-linecap="round"/%3E%3C/svg%3E';
const typeNames = {
  BUSINESS: 'Outlet', CAMPUS: 'Kampus', CUSTOMER: 'Pelanggan', POTENTIAL_CUSTOMER: 'Potensial'
};
const markerColors = {
  BUSINESS: '#ed941c', CAMPUS: '#527431', CUSTOMER: '#3983c4', POTENTIAL_CUSTOMER: '#a16bc1'
};
const currency = (amount) => new Intl.NumberFormat('id-ID', {
  style: 'currency', currency: 'IDR', maximumFractionDigits: 0
}).format(Number(amount || 0));
const dateTime = (value) => value ? new Date(value).toLocaleString('id-ID', {
  dateStyle: 'medium', timeStyle: 'short'
}) : '-';
function readLocalStorageObject(key) {
  try {
    const saved = JSON.parse(window.localStorage.getItem(key) || '{}');
    return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
  } catch {
    return {};
  }
}
function readLocalStoreSettings() {
  const saved = readLocalStorageObject(storeSettingsStorageKey);
  let qrisImageData = '';
  try {
    qrisImageData = window.localStorage.getItem(qrisImageStorageKey) || '';
  } catch {
    qrisImageData = '';
  }
  return {
    ...defaultStoreSettings,
    ...saved,
    isStoreOpen: typeof saved.isStoreOpen === 'boolean' ? saved.isStoreOpen : true,
    outOfStockIds: Array.isArray(saved.outOfStockIds)
      ? [...new Set(saved.outOfStockIds.map(Number).filter((id) => Number.isInteger(id) && id > 0))]
      : [],
    qrisImageData: saved.qrisImageData || qrisImageData
  };
}
function persistLocalStoreSettings(settings) {
  window.localStorage.setItem(storeSettingsStorageKey, JSON.stringify({
    isStoreOpen: settings.isStoreOpen,
    outOfStockIds: settings.outOfStockIds
  }));
}
function readAdminSession() {
  try {
    const saved = JSON.parse(window.localStorage.getItem(authStorageKey) || 'null');
    if (['freshpoint', 'admin'].includes(saved?.username) && ['Admin', 'Kasir'].includes(saved.role)) return saved;
    return null;
  } catch {
    return null;
  }
}
function readCustomerSession() {
  try {
    const saved = JSON.parse(window.localStorage.getItem(customerSessionStorageKey) || 'null');
    if (!isCustomerProfile(saved)) return null;
    return {
      user_id: Number(saved.user_id),
      full_name: String(saved.full_name),
      phone_number: String(saved.phone_number),
      address: String(saved.address || '')
    };
  } catch {
    return null;
  }
}
function getPaymentProofForTransaction(paymentProofs, transactionId) {
  const saved = paymentProofs?.[transactionId];
  if (typeof saved !== 'string') return '';
  return saved.startsWith('ref:') ? paymentProofs[saved.slice(4)] || '' : saved;
}
function distanceToOutlet(latitude, longitude) {
  const radians = (degrees) => degrees * Math.PI / 180;
  const lat1 = radians(outletCoordinates.latitude);
  const lat2 = radians(latitude);
  const deltaLatitude = lat2 - lat1;
  const deltaLongitude = radians(longitude - outletCoordinates.longitude);
  const haversine = Math.sin(deltaLatitude / 2) ** 2
    + Math.cos(lat1) * Math.cos(lat2) * Math.sin(deltaLongitude / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
}
function locationDistanceFromOutlet(location) {
  if (!location || location.latitude == null || location.longitude == null
    || location.latitude === '' || location.longitude === '') {
    return Math.max(0, Number(location?.distance_from_campus_km) || 0);
  }
  const latitude = Number(location?.latitude);
  const longitude = Number(location?.longitude);
  if (Number.isFinite(latitude) && Number.isFinite(longitude)) return distanceToOutlet(latitude, longitude);
  return Math.max(0, Number(location?.distance_from_campus_km) || 0);
}
function deliveryFeeForDistance(distance) {
  const numericDistance = Math.max(0, Number(distance) || 0);
  const roundedKm = Math.ceil(numericDistance);
  const ratePerKm = numericDistance > 20 ? 2500 : 2000;
  return roundedKm === 0 ? 2000 : roundedKm * ratePerKm;
}
function googleMapsDirectionsUrl(latitude, longitude) {
  return `https://www.google.com/maps/dir/?api=1&origin=${latitude},${longitude}&destination=${outletCoordinates.latitude},${outletCoordinates.longitude}`;
}
function paymentStatusFor(method, proofAttached = false) {
  if (['transfer', 'qris'].includes(method) && proofAttached) return 'Menunggu Verifikasi Pembayaran (Bukti Terlampir)';
  if (method === 'cash') return 'Menunggu pembayaran tunai';
  if (method === 'cod') return 'Bayar langsung ke kurir';
  return 'Menunggu konfirmasi pembayaran';
}
function getCurrentPosition() {
  if (!navigator.geolocation) return Promise.reject(new Error('Browser ini tidak mendukung layanan lokasi.'));
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ latitude: coords.latitude, longitude: coords.longitude }),
      (error) => reject(new Error(error.code === 1
        ? 'Izin lokasi ditolak. Aktifkan izin lokasi pada browser lalu coba lagi.'
        : error.code === 2 ? 'Lokasi tidak dapat ditentukan. Periksa GPS atau jaringan Anda.'
          : 'Permintaan lokasi melewati batas waktu. Coba lagi.')),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  });
}
function getFruitDetails(product) {
  const name = String(product.juice_name || '').toLocaleLowerCase('id-ID');
  const key = Object.keys(fruitDetails).find((fruit) => name.includes(fruit));
  if (key) {
    const regular = Number(product.price) || fruitDetails[key].prices.regular;
    return {
      ...fruitDetails[key],
      prices: { regular, large: regular + 2000 }
    };
  }
  const regular = Math.min(10000, Math.max(8000, Number(product.price) || 8000));
  return {
    image: fallbackJuiceImage,
    description: 'Jus buah segar, dibuat langsung untuk menemani harimu.',
    prices: { regular, large: Math.min(12000, Math.max(10000, regular + 2000)) }
  };
}
function getPackagePrice(product, sizeOption) {
  return getFruitDetails(product).prices[sizeOption];
}
function getProductDisplayName(product) {
  const details = getFruitDetails(product);
  return details.displayName || product.juice_name;
}
function getProductImage(product, imageOverrides) {
  return imageOverrides?.[product.product_id] || getFruitDetails(product).image;
}
function normalizePhoneNumber(value) {
  const digits = String(value || '').replace(/\D/g, '');
  return digits.startsWith('0') ? `62${digits.slice(1)}` : digits;
}
function isCustomerProfile(profile) {
  return Boolean(profile && typeof profile === 'object' && !Array.isArray(profile)
    && Number.isInteger(Number(profile.user_id)) && Number(profile.user_id) > 0
    && typeof profile.full_name === 'string' && profile.full_name.trim()
    && typeof profile.phone_number === 'string' && normalizePhoneNumber(profile.phone_number));
}

async function request(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  const response = await fetch(`${API}${path}`, {
    ...options,
    headers
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error || 'Permintaan gagal. Periksa server API.');
  }
  return response.status === 204 ? null : response.json();
}

function MapPicker({ value, onChange, onUseGps, gpsBusy }) {
  const hasCoordinates = value.latitude !== '' && value.latitude != null
    && value.longitude !== '' && value.longitude != null
    && Number.isFinite(Number(value.latitude)) && Number.isFinite(Number(value.longitude));
  const position = hasCoordinates ? [Number(value.latitude), Number(value.longitude)] : center;
  function PickEvents() {
    useMapEvents({
      click(event) { onChange({ latitude: event.latlng.lat, longitude: event.latlng.lng }); }
    });
    return null;
  }
  function FocusPosition({ coordinates }) {
    const map = useMap();
    useEffect(() => {
      if (coordinates) map.setView(coordinates, Math.max(map.getZoom(), 16), { animate: true });
    }, [coordinates, map]);
    return null;
  }
  return (
    <div className="space-y-2">
      <button type="button" disabled={gpsBusy} onClick={onUseGps} className="inline-flex items-center gap-2 rounded-xl border border-avocado-200 px-3 py-2 text-xs font-semibold text-avocado-700 hover:bg-avocado-50 disabled:opacity-50">
        <LocateFixed size={15} />{gpsBusy ? 'Mengambil GPS...' : 'Titik fokus GPS saya'}
      </button>
      {hasCoordinates && <a href={googleMapsDirectionsUrl(value.latitude, value.longitude)} target="_blank" rel="noreferrer" className="ml-2 inline-flex items-center rounded-xl bg-avocado-50 px-3 py-2 text-xs font-semibold text-avocado-700 hover:bg-avocado-100">Buka Rute di Google Maps</a>}
      <div className="h-52 overflow-hidden rounded-xl border border-stone-200">
        <MapContainer center={position} zoom={14} scrollWheelZoom className="h-full w-full">
          <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
          <PickEvents />
          <FocusPosition coordinates={hasCoordinates ? position : null} />
          {hasCoordinates && <CircleMarker center={position} radius={8} pathOptions={{ color: markerColors.BUSINESS, fillOpacity: 0.85 }} />}
        </MapContainer>
      </div>
      <p className="text-xs text-stone-500">Klik peta untuk memilih titik koordinat. Pangkalpinang dan sekitarnya.</p>
    </div>
  );
}

function LocationsMap({ locations, onSelect }) {
  return (
    <div className="h-[360px] overflow-hidden rounded-2xl border border-stone-100">
      <MapContainer center={center} zoom={13} scrollWheelZoom className="h-full w-full">
        <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
        {locations.filter((loc) => Number.isFinite(Number(loc.latitude)) && Number.isFinite(Number(loc.longitude))).map((loc) => (
          <CircleMarker
            key={loc.location_id}
            center={[Number(loc.latitude), Number(loc.longitude)]}
            radius={loc.location_type === 'BUSINESS' ? 10 : 8}
            pathOptions={{ color: markerColors[loc.location_type] || '#668d3c', fillColor: markerColors[loc.location_type] || '#668d3c', fillOpacity: 0.9 }}
            eventHandlers={{ click: () => onSelect?.(loc) }}
          >
            <Popup>
              <div className="min-w-40">
                <strong>{loc.location_name}</strong>
                <p className="mb-1 mt-1 text-xs">{typeNames[loc.location_type] || loc.location_type}</p>
                <p className="m-0 text-xs">Jarak outlet: {locationDistanceFromOutlet(loc).toFixed(2)} km</p>
                <p className="m-0 text-xs">Kondisi jalan: {loc.road_condition || '-'}</p>
                <a href={googleMapsDirectionsUrl(loc.latitude, loc.longitude)} target="_blank" rel="noreferrer" className="mt-2 inline-block text-xs font-semibold text-avocado-700">Buka Rute di Google Maps</a>
              </div>
            </Popup>
          </CircleMarker>
        ))}
      </MapContainer>
    </div>
  );
}

function Modal({ title, children, onClose }) {
  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-stone-950/40 p-4" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl sm:p-7">
        <div className="mb-5 flex items-center justify-between gap-4">
          <h2 className="text-xl font-bold">{title}</h2>
          <button className="rounded-lg p-2 text-stone-500 hover:bg-stone-100" onClick={onClose} aria-label="Tutup"><X size={20} /></button>
        </div>
        {children}
      </section>
    </div>
  );
}

function App() {
  const [auth, setAuth] = useState(readAdminSession);
  const [customerSession, setCustomerSession] = useState(readCustomerSession);
  const [portalOpen, setPortalOpen] = useState(() => !readAdminSession() && !readCustomerSession());
  const [portalMode, setPortalMode] = useState('customer-login');
  const [guestMode, setGuestMode] = useState(false);
  const [customerView, setCustomerView] = useState('menu');
  const [customerTransactions, setCustomerTransactions] = useState([]);
  const [customerHistoryLoading, setCustomerHistoryLoading] = useState(false);
  const [customerHistoryError, setCustomerHistoryError] = useState('');
  const [active, setActive] = useState('dashboard');
  const [dashboard, setDashboard] = useState({ stats: {}, recent: [], locations: [] });
  const [products, setProducts] = useState([]);
  const [storeSettings, setStoreSettings] = useState(readLocalStoreSettings);
  const [productImages, setProductImages] = useState(() => readLocalStorageObject(productImageStorageKey));
  const [qrisImage, setQrisImage] = useState(() => readLocalStoreSettings().qrisImageData);
  const [qrisUploadBusy, setQrisUploadBusy] = useState(false);
  const [users, setUsers] = useState([]);
  const [locations, setLocations] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [paymentRecords, setPaymentRecords] = useState(() => readLocalStorageObject(paymentStorageKey));
  const [paymentProofs, setPaymentProofs] = useState(() => readLocalStorageObject(paymentProofStorageKey));
  const [cart, setCart] = useState({});
  const [customerId, setCustomerId] = useState('');
  const [locationId, setLocationId] = useState('');
  const [gpsCoordinates, setGpsCoordinates] = useState(null);
  const [fulfillmentMode, setFulfillmentMode] = useState('delivery');
  const [paymentMethod, setPaymentMethod] = useState('cod');
  const [paymentProof, setPaymentProof] = useState('');
  const [checkoutCustomer, setCheckoutCustomer] = useState(() => ({
    full_name: customerSession?.full_name || '',
    phone_number: customerSession?.phone_number || '',
    address: customerSession?.address || ''
  }));
  const [search, setSearch] = useState('');
  const [modal, setModal] = useState(null);
  const [toast, setToast] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [geoBusy, setGeoBusy] = useState(false);
  const [customerReceipt, setCustomerReceipt] = useState(null);

  function saveStoreSettings(patch) {
    const next = {
      ...storeSettings,
      ...patch,
      outOfStockIds: Array.isArray(patch.outOfStockIds)
        ? [...new Set(patch.outOfStockIds.map(Number).filter((id) => Number.isInteger(id) && id > 0))]
        : storeSettings.outOfStockIds
    };
    try {
      if (typeof patch.qrisImageData === 'string') {
        if (patch.qrisImageData) window.localStorage.setItem(qrisImageStorageKey, patch.qrisImageData);
        else window.localStorage.removeItem(qrisImageStorageKey);
      }
      persistLocalStoreSettings(next);
    } catch (storageError) {
      setError(`Pengaturan gagal disimpan ke browser: ${storageError.message}`);
      return false;
    }
    setStoreSettings(next);
    if (typeof patch.qrisImageData === 'string') setQrisImage(patch.qrisImageData);
    setError('');
    setToast('Pengaturan disimpan di browser ini.');
    return true;
  }

  async function uploadQrisImage(event) {
    const input = event.currentTarget;
    const [file] = input.files || [];
    input.value = '';
    if (!file) return;
    const hasAllowedExtension = /\.(png|jpe?g)$/i.test(file.name);
    const hasAllowedMimeType = !file.type || ['image/png', 'image/jpeg'].includes(file.type.toLowerCase());
    if (!hasAllowedExtension || !hasAllowedMimeType) {
      setError('Pilih gambar QRIS berformat PNG, JPG, atau JPEG.');
      return;
    }
    if (!file.size) {
      setError('File QRIS kosong atau tidak dapat dibaca.');
      return;
    }
    if (file.size > maxQrisUploadBytes) {
      setError('Ukuran gambar QRIS maksimal 1,5 MB agar dapat disimpan di browser.');
      return;
    }
    setQrisUploadBusy(true);
    setError('');
    try {
      const compressed = await compressQrisImage(file);
      if (saveStoreSettings({ qrisImageData: compressed.dataUrl })) {
        setToast(`Gambar QRIS merchant tersimpan (${formatFileSize(compressed.sizeBytes)}).`);
      }
    } catch (uploadError) {
      setError(uploadError instanceof Error
        ? uploadError.message
        : 'Gambar QRIS gagal diproses oleh browser.');
    } finally {
      setQrisUploadBusy(false);
    }
  }

  function removeQrisImage() {
    if (saveStoreSettings({ qrisImageData: '' })) {
      setToast('QRIS kustom dihapus dari browser ini.');
    }
  }

  const loadData = useCallback(async () => {
    setError('');
    try {
      if (!auth) {
        const [menu, places] = await Promise.all([request('/products'), request('/locations')]);
        setProducts(menu);
        setLocations(places);
        setLocationId((current) => places.some((place) => String(place.location_id) === current)
          ? current : String(places.find((item) => item.location_type === 'BUSINESS')?.location_id || places[0]?.location_id || ''));
        return;
      }
      const [dash, menu, customers, places, history] = await Promise.all([
        request('/dashboard'), request('/products'), request('/users'),
        request('/locations'), request('/transactions')
      ]);
      setDashboard(dash);
      setProducts(menu);
      setUsers(customers);
      setLocations(places);
      setTransactions(history);
      setCustomerId((current) => customers.some((user) => String(user.user_id) === current)
        ? current : String(customers[0]?.user_id || ''));
      setLocationId((current) => places.some((place) => String(place.location_id) === current)
        ? current : String(places.find((item) => item.location_type === 'BUSINESS')?.location_id || places[0]?.location_id || ''));
    } catch (err) {
      setError(err.message);
    }
  }, [auth]);

  const loadCustomerHistory = useCallback(async (userId) => {
    if (!userId) {
      setCustomerTransactions([]);
      setCustomerHistoryError('');
      return;
    }
    setCustomerHistoryLoading(true);
    setCustomerHistoryError('');
    try {
      const history = await request(`/transactions?user_id=${encodeURIComponent(userId)}`);
      setCustomerTransactions(history);
    } catch (err) {
      setCustomerHistoryError(err.message);
    } finally {
      setCustomerHistoryLoading(false);
    }
  }, []);

  useEffect(() => { loadData(); }, [loadData]);
  useEffect(() => {
    if (customerSession?.user_id) loadCustomerHistory(customerSession.user_id);
    else {
      setCustomerTransactions([]);
      setCustomerHistoryError('');
    }
  }, [customerSession, loadCustomerHistory]);
  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(''), 3500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const cartItems = useMemo(() => Object.entries(cart)
    .map(([key, quantity]) => {
      const [id, sizeOption] = key.split(':');
      const product = products.find((item) => item.product_id === Number(id));
      return product ? { product, sizeOption, quantity, unitPrice: getPackagePrice(product, sizeOption) } : null;
    })
    .filter((item) => item && item.quantity > 0), [cart, products]);
  const cartTotal = cartItems.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);

  function signIn(event) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const identity = String(formData.get('identity') || '').trim();
    const secret = String(formData.get('secret') || '').trim();
    setError('');
    const validPrimary = identity === 'freshpoint' && secret === '123456788';
    const validFallback = identity === 'admin' && secret === 'freshpoint123';
    if (!validPrimary && !validFallback) {
      setError('Username atau password Admin tidak sesuai.');
      return;
    }
    try {
      const session = { username: identity, role: 'Admin' };
      window.localStorage.setItem(authStorageKey, JSON.stringify(session));
      window.localStorage.removeItem(customerSessionStorageKey);
      setPortalOpen(false);
      setGuestMode(false);
      setCustomerSession(null);
      setCart({});
      setActive('dashboard');
      setAuth(session);
    } catch (storageError) {
      setError(`Sesi Admin gagal disimpan di browser: ${storageError.message}`);
    }
  }

  function activateCustomerSession(profile) {
    if (!isCustomerProfile(profile)) {
      throw new Error('Server tidak mengembalikan profil pelanggan yang valid.');
    }
    const session = {
      user_id: Number(profile.user_id),
      full_name: String(profile.full_name || '').trim(),
      phone_number: normalizePhoneNumber(profile.phone_number),
      address: String(profile.address || '')
    };
    try {
      window.localStorage.setItem(customerSessionStorageKey, JSON.stringify(session));
    } catch {
      setToast('Profil masuk, tetapi sesi gagal disimpan di browser ini.');
    }
    try {
      window.localStorage.removeItem(authStorageKey);
    } catch {
      setToast('Profil pelanggan masuk, tetapi sesi admin lama gagal dihapus dari browser.');
    }
    setAuth(null);
    setCustomerSession(session);
    setCheckoutCustomer({
      full_name: session.full_name,
      phone_number: session.phone_number,
      address: session.address
    });
    setCustomerView('menu');
    setGuestMode(false);
    setPortalOpen(false);
    setError('');
  }

  async function signInCustomer(event) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const name = String(formData.get('customer_name') || '').trim();
    const enteredPhone = String(formData.get('customer_phone') || '').trim();
    const digits = enteredPhone.replace(/\D/g, '');
    const phone = normalizePhoneNumber(enteredPhone);
    if (!name || name.length > 100 || !/^[\d\s()+.-]+$/.test(enteredPhone)
      || digits.length < 8 || phone.length > 15) {
      setError('Masukkan nama lengkap dan nomor WhatsApp yang valid (8–15 digit).');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const usersList = await request('/users');
      const normalizedName = name.toLocaleLowerCase('id-ID');
      const profile = usersList.find((user) => normalizePhoneNumber(user.phone_number) === phone
        && String(user.full_name || '').trim().toLocaleLowerCase('id-ID') === normalizedName);
      if (!profile) {
        setError('Profil tidak cocok atau belum terdaftar. Silakan daftar pelanggan baru.');
        return;
      }
      activateCustomerSession(profile);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function registerCustomer(event) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const name = String(formData.get('full_name') || '').trim();
    const enteredPhone = String(formData.get('phone_number') || '').trim();
    const address = String(formData.get('address') || '').trim();
    const digits = enteredPhone.replace(/\D/g, '');
    const phone = normalizePhoneNumber(enteredPhone);
    if (!name || name.length > 100 || !address || address.length > 255
      || !/^[\d\s()+.-]+$/.test(enteredPhone) || digits.length < 8 || phone.length > 15) {
      setError('Lengkapi nama, nomor WhatsApp valid (8–15 digit), dan alamat/patokan.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const usersList = await request('/users');
      if (usersList.some((user) => normalizePhoneNumber(user.phone_number) === phone)) {
        setError('Nomor WhatsApp sudah terdaftar. Silakan masuk dengan nama dan nomor yang sesuai.');
        return;
      }
      let profile = await request('/users', {
        method: 'POST',
        body: JSON.stringify({ full_name: name, phone_number: phone, address })
      });
      const matchesSubmittedProfile = (candidate) => isCustomerProfile(candidate)
        && normalizePhoneNumber(candidate.phone_number) === phone
        && candidate.full_name.trim().toLocaleLowerCase('id-ID') === name.toLocaleLowerCase('id-ID');
      if (!matchesSubmittedProfile(profile)) {
        const savedUsers = await request('/users');
        profile = Array.isArray(savedUsers)
          ? savedUsers.find(matchesSubmittedProfile)
          : null;
      }
      if (!matchesSubmittedProfile(profile)) {
        throw new Error('Pendaftaran belum dapat diverifikasi. Jika profil sudah tersimpan, coba masuk dengan nama dan nomor WhatsApp yang sama.');
      }
      activateCustomerSession(profile);
      setToast('Pendaftaran berhasil. Selamat datang di FreshPoint!');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function continueSession(role) {
    setGuestMode(false);
    setPortalOpen(false);
    setError('');
    if (role === 'admin') {
      try {
        window.localStorage.removeItem(customerSessionStorageKey);
      } catch {
        setToast('Sesi admin dilanjutkan, tetapi sesi pelanggan lama gagal dihapus.');
      }
      setCustomerSession(null);
      setAuth((current) => current || readAdminSession());
      setActive('dashboard');
    }
    else if (customerSession) {
      try {
        window.localStorage.removeItem(authStorageKey);
      } catch {
        setToast('Sesi pelanggan dilanjutkan, tetapi sesi admin lama gagal dihapus.');
      }
      setAuth(null);
      setCheckoutCustomer({
        full_name: customerSession.full_name,
        phone_number: customerSession.phone_number,
        address: customerSession.address
      });
      setCustomerView('menu');
    }
  }

  function enterAsGuest() {
    const failedKeys = [];
    [authStorageKey, customerSessionStorageKey].forEach((key) => {
      try {
        window.localStorage.removeItem(key);
      } catch {
        failedKeys.push(key);
      }
    });
    setAuth(null);
    setCustomerSession(null);
    setGuestMode(true);
    setPortalOpen(false);
    setCustomerView('menu');
    setCheckoutCustomer({ full_name: '', phone_number: '', address: '' });
    setError(failedKeys.length ? 'Mode tamu dibuka, tetapi sesi tersimpan gagal dihapus dari browser.' : '');
  }

  function openPortal(mode = 'customer-login') {
    setPortalOpen(true);
    setError('');
    setPortalMode(mode);
  }

  function openCustomerCart() {
    setCustomerView('menu');
    window.setTimeout(() => {
      document.getElementById('customer-checkout')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 0);
  }

  function signOut() {
    const failedKeys = [];
    [authStorageKey, customerSessionStorageKey].forEach((key) => {
      try {
        window.localStorage.removeItem(key);
      } catch {
        failedKeys.push(key);
      }
    });
    setAuth(null);
    setCustomerSession(null);
    setGuestMode(false);
    setPortalOpen(true);
    setPortalMode('customer-login');
    setActive('dashboard');
    setCart({});
    setCustomerReceipt(null);
    setCheckoutCustomer({ full_name: '', phone_number: '', address: '' });
    setError(failedKeys.length
      ? 'Sesi ditutup, tetapi sebagian data sesi gagal dihapus dari penyimpanan browser.'
      : '');
  }

  async function submitTransaction(customerOrder = false) {
    const requiresDelivery = customerOrder ? fulfillmentMode === 'delivery' : paymentMethod !== 'cash';
    const proofAttached = customerOrder && ['transfer', 'qris'].includes(paymentMethod) && Boolean(paymentProof);
    const name = checkoutCustomer.full_name.trim();
    const enteredPhone = checkoutCustomer.phone_number.trim();
    const enteredDigits = enteredPhone.replace(/\D/g, '');
    const phone = normalizePhoneNumber(enteredPhone);
    if (customerOrder && (!name || name.length > 100 || !/^[\d\s()+.-]+$/.test(enteredPhone)
      || enteredDigits.length < 8 || phone.length > 15)) {
      setError('Isi nama dan nomor WhatsApp yang valid (8–15 digit) sebelum memesan.');
      return;
    }
    const pickupLocation = locations.find((place) => place.location_type === 'BUSINESS');
    const activeLocationId = customerOrder && !requiresDelivery
      ? String(pickupLocation?.location_id || '') : locationId;
    if ((!activeLocationId && !(customerOrder && requiresDelivery && gpsCoordinates)) || !cartItems.length || (!customerOrder && !customerId)) {
      setError(customerOrder
        ? 'Pilih titik lokasi pengantaran dan tambahkan minimal satu menu ke keranjang.'
        : 'Pilih pelanggan, titik lokasi, dan minimal satu menu sebelum memproses transaksi.');
      return;
    }
    const savedLocation = locations.find((place) => String(place.location_id) === String(activeLocationId));
    const selectedLocation = customerOrder && requiresDelivery && gpsCoordinates
      ? {
        location_name: 'Lokasi GPS pelanggan',
        address: checkoutCustomer.address,
        latitude: gpsCoordinates.latitude,
        longitude: gpsCoordinates.longitude
      }
      : savedLocation;
    const enteredAddress = checkoutCustomer.address.trim();
    if (requiresDelivery && !enteredAddress && !selectedLocation?.address && !selectedLocation?.location_name) {
      setError('Masukkan alamat pengantaran atau pilih titik lokasi yang tersedia.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      let transactionCustomerId = customerId;
      let orderAddress = enteredAddress;
      let transactionLocationId = activeLocationId;
      if (customerOrder) {
        const knownUsers = await request('/users');
        const existing = customerSession
          ? knownUsers.find((user) => Number(user.user_id) === Number(customerSession.user_id))
          : knownUsers.find((user) => normalizePhoneNumber(user.phone_number) === phone);
        if (customerSession && !existing) {
          throw new Error('Profil pelanggan tidak ditemukan. Silakan keluar lalu masuk kembali.');
        }
        orderAddress = requiresDelivery
          ? enteredAddress || existing?.address || selectedLocation?.address
            || (gpsCoordinates
              ? `Titik GPS ${gpsCoordinates.latitude.toFixed(6)}, ${gpsCoordinates.longitude.toFixed(6)}`
              : selectedLocation?.location_name || '')
          : existing?.address || '';
        const customerRecord = { full_name: name, phone_number: phone, address: orderAddress };
        const savedCustomer = existing
          ? await request(`/users/${existing.user_id}`, { method: 'PUT', body: JSON.stringify(customerRecord) })
          : await request('/users', { method: 'POST', body: JSON.stringify(customerRecord) });
        transactionCustomerId = savedCustomer.user_id;
        if (requiresDelivery && gpsCoordinates) {
          const distance = distanceToOutlet(gpsCoordinates.latitude, gpsCoordinates.longitude);
          const savedLocation = await request('/locations', {
            method: 'POST',
            body: JSON.stringify({
              location_name: `Pengiriman GPS - ${name}`.slice(0, 100),
              address: orderAddress || `Titik GPS ${gpsCoordinates.latitude.toFixed(6)}, ${gpsCoordinates.longitude.toFixed(6)}`,
              distance_from_campus_km: distance,
              latitude: gpsCoordinates.latitude,
              longitude: gpsCoordinates.longitude,
              location_type: 'CUSTOMER'
            })
          });
          transactionLocationId = String(savedLocation.location_id);
        }
      }
      const receipt = await request('/transactions', {
        method: 'POST',
        body: JSON.stringify({
          user_id: Number(transactionCustomerId), location_id: Number(transactionLocationId),
          include_delivery_fee: requiresDelivery,
          customer_order: customerOrder,
          items: cartItems.map(({ product, sizeOption, quantity }) => ({
            product_id: product.product_id, size_option: sizeOption, quantity
          }))
        })
      });
      const nextPaymentProofs = { ...paymentProofs };
      const nextPaymentRecords = { ...paymentRecords };
      let paymentMetadataError = '';
      let proofSaved = false;
      if (receipt.items.some((item) => !item.transaction_id)) {
        paymentMetadataError = 'Transaksi tersimpan, tetapi API tidak mengembalikan ID transaksi untuk metadata pembayaran.';
      } else {
        if (proofAttached && receipt.items.length) {
          const firstTransactionId = String(receipt.items[0].transaction_id);
          nextPaymentProofs[firstTransactionId] = paymentProof;
          receipt.items.slice(1).forEach((item) => {
            nextPaymentProofs[String(item.transaction_id)] = `ref:${firstTransactionId}`;
          });
          try {
            window.localStorage.setItem(paymentProofStorageKey, JSON.stringify(nextPaymentProofs));
            setPaymentProofs(nextPaymentProofs);
            proofSaved = true;
          } catch {
            paymentMetadataError = 'Transaksi tersimpan, tetapi bukti pembayaran gagal disimpan di browser. Bukti tidak akan tersedia di Riwayat Admin.';
          }
        }
        receipt.items.forEach((item) => {
          nextPaymentRecords[item.transaction_id] = {
            payment_method: paymentMethod,
            payment_status: paymentStatusFor(paymentMethod, proofSaved)
          };
        });
        try {
          window.localStorage.setItem(paymentStorageKey, JSON.stringify(nextPaymentRecords));
          setPaymentRecords(nextPaymentRecords);
        } catch {
          paymentMetadataError = [paymentMetadataError, 'Transaksi tersimpan, tetapi metadata pembayaran gagal disimpan di browser.']
            .filter(Boolean).join(' ');
        }
      }
      const completedReceipt = {
        ...receipt,
        payment_method: paymentMethod,
        payment_status: paymentStatusFor(paymentMethod, proofSaved),
        payment_proof: proofSaved ? paymentProof : '',
        fulfillment_mode: requiresDelivery ? 'delivery' : 'pickup'
      };
      if (customerOrder) {
        setCustomerReceipt(completedReceipt);
        setCheckoutCustomer((current) => ({ ...current, full_name: name, phone_number: phone, address: orderAddress }));
        if (customerSession && String(customerSession.user_id) === String(transactionCustomerId)) {
          const updatedSession = {
            user_id: Number(transactionCustomerId),
            full_name: name,
            phone_number: phone,
            address: orderAddress
          };
          setCustomerSession(updatedSession);
          try {
            window.localStorage.setItem(customerSessionStorageKey, JSON.stringify(updatedSession));
          } catch {
            setError('Pesanan tersimpan, tetapi profil sesi gagal diperbarui di penyimpanan browser.');
          }
        }
        setPaymentProof('');
      }
      else setModal({ kind: 'receipt', record: completedReceipt });
      setCart({});
      if (!customerOrder) await loadData();
      if (paymentMetadataError) setError(paymentMetadataError);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  async function saveRecord(kind, record, id) {
    const path = kind === 'products' ? '/products' : kind === 'users' ? '/users' : '/locations';
    const method = id ? 'PUT' : 'POST';
    const { image_url: imageUrl, ...payload } = record;
    const saved = await request(id ? `${path}/${id}` : path, { method, body: JSON.stringify(payload) });
    let imageSaveError = '';
    if (kind === 'products') {
      const nextImages = { ...productImages };
      if (imageUrl) nextImages[saved.product_id] = imageUrl;
      else delete nextImages[saved.product_id];
      try {
        window.localStorage.setItem(productImageStorageKey, JSON.stringify(nextImages));
        setProductImages(nextImages);
      } catch {
        imageSaveError = 'Data menu tersimpan, tetapi gambar gagal disimpan di browser. Kurangi ukuran file atau kosongkan penyimpanan browser.';
      }
    }
    if (kind === 'users' && !id) setCustomerId(String(saved.user_id));
    setModal(null);
    if (!imageSaveError) setToast(id ? 'Data berhasil diperbarui.' : 'Data baru berhasil ditambahkan.');
    await loadData();
    if (imageSaveError) setError(imageSaveError);
  }

  async function deleteRecord(kind, id, label) {
    if (!window.confirm(`Hapus ${label}?`)) return;
    const path = kind === 'products' ? 'products' : kind === 'users' ? 'users' : 'locations';
    try {
      await request(`/${path}/${id}`, { method: 'DELETE' });
      let imageDeleteError = '';
      if (kind === 'products') {
        const nextImages = { ...productImages };
        delete nextImages[id];
        try {
          window.localStorage.setItem(productImageStorageKey, JSON.stringify(nextImages));
          setProductImages(nextImages);
        } catch {
          imageDeleteError = 'Menu terhapus, tetapi gambar lama gagal dihapus dari penyimpanan browser.';
        }
      }
      if (!imageDeleteError) setToast('Data berhasil dihapus.');
      await loadData();
      if (imageDeleteError) setError(imageDeleteError);
    } catch (err) { setError(err.message); }
  }

  async function loadSearchResults(value) {
    setSearch(value);
    try {
      setTransactions(await request(`/transactions?search=${encodeURIComponent(value)}`));
    } catch (err) { setError(err.message); }
  }

  function selectCustomerLocation(value) {
    setLocationId(value);
    setGpsCoordinates(null);
    setFulfillmentMode('delivery');
  }

  async function useCustomerGps() {
    setGeoBusy(true);
    setError('');
    try {
      const coordinates = await getCurrentPosition();
      setGpsCoordinates(coordinates);
      setLocationId('');
      setFulfillmentMode('delivery');
    } catch (err) {
      setError(err.message);
    } finally {
      setGeoBusy(false);
    }
  }

  const nav = (
    <nav className="space-y-1">
      {tabs.map(({ id, label, icon: Icon }) => (
        <button key={id} onClick={() => setActive(id)} className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-medium transition ${active === id ? 'bg-avocado-600 text-white shadow-sm' : 'text-stone-600 hover:bg-avocado-50 hover:text-avocado-700'}`}>
          <Icon size={18} /><span>{label}</span>
        </button>
      ))}
    </nav>
  );

  if (portalOpen) return <WelcomePortal
    mode={portalMode}
    onModeChange={setPortalMode}
    adminSession={auth}
    customerSession={customerSession}
    onContinue={continueSession}
    onSignOut={signOut}
    onGuest={enterAsGuest}
    onSubmitAdmin={signIn}
    onSubmitCustomer={signInCustomer}
    onRegisterCustomer={registerCustomer}
    error={error}
    busy={busy}
  />;
  if (!auth || guestMode) return <CustomerPage
    products={products}
    productImages={productImages}
    qrisImage={qrisImage}
    storeSettings={storeSettings}
    customerSession={guestMode ? null : customerSession}
    view={customerView}
    onOpenPortal={() => openPortal('customer-login')}
    onOpenAdmin={() => openPortal('admin')}
    onOpenCart={openCustomerCart}
    onOpenHistory={() => {
      if (!customerSession || guestMode) openPortal('customer-login');
      else setCustomerView('history');
    }}
    onLogout={signOut}
    customerTransactions={guestMode ? [] : customerTransactions}
    customerHistoryLoading={customerHistoryLoading}
    customerHistoryError={customerHistoryError}
    onRetryCustomerHistory={() => loadCustomerHistory(customerSession?.user_id)}
    paymentRecords={paymentRecords}
    paymentProofs={paymentProofs}
    onViewPaymentProof={(image) => setModal({ kind: 'payment-proof', image })}
    onViewCustomerReceipt={(record) => setModal({ kind: 'customer-history-receipt', record })}
    locations={locations}
    locationId={locationId}
    onLocationChange={selectCustomerLocation}
    gpsCoordinates={gpsCoordinates}
    onUseGps={useCustomerGps}
    geoBusy={geoBusy}
    checkoutCustomer={checkoutCustomer}
    setCheckoutCustomer={setCheckoutCustomer}
    cartItems={cartItems}
    cart={cart}
    setCart={setCart}
    total={cartTotal}
    paymentMethod={paymentMethod}
    onPaymentChange={setPaymentMethod}
    fulfillmentMode={fulfillmentMode}
    onFulfillmentChange={setFulfillmentMode}
    paymentProof={paymentProof}
    onPaymentProofChange={setPaymentProof}
    onCheckout={() => submitTransaction(true)}
    busy={busy}
    error={error}
    onDismissError={() => setError('')}
    receipt={customerReceipt}
    onCloseReceipt={() => setCustomerReceipt(null)}
  />;

  return (
    <div className="min-h-screen md:flex">
      <aside className="hidden w-64 shrink-0 flex-col border-r border-stone-200/70 bg-white px-4 py-6 md:flex">
        <Brand />
        <p className="mb-3 mt-9 px-3 text-[11px] font-bold uppercase tracking-[.16em] text-stone-400">Menu utama</p>
        {nav}
        <div className="mt-auto pt-6">
          <div className="mb-4 rounded-2xl bg-avocado-50 p-4">
          <div className="mb-2 flex items-center gap-2 text-avocado-700"><LocateFixed size={17} /><span className="text-sm font-bold">Pangkalpinang</span></div>
          <p className="m-0 text-xs leading-5 text-stone-500">Melayani jus segar untuk mahasiswa dan masyarakat sekitar.</p>
          </div>
          <button onClick={signOut} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm font-semibold text-stone-600 transition hover:bg-red-50 hover:text-red-600">
            <LogOut size={18} />Keluar
          </button>
        </div>
      </aside>
      <main className="min-w-0 flex-1">
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-stone-200/70 bg-white/90 px-4 py-3 backdrop-blur md:px-8">
          <div className="flex items-center gap-3">
            <div className="md:hidden"><Brand compact /></div>
            <div className="hidden md:block">
              <p className="m-0 text-xs text-stone-500">FreshPoint Juice / Pangkalpinang</p>
              <h1 className="m-0 mt-1 text-lg font-bold">{tabs.find((item) => item.id === active)?.label}</h1>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button onClick={() => openPortal('admin')} className="inline-flex items-center gap-2 rounded-xl border border-stone-200 px-3 py-2 text-sm text-stone-600 hover:bg-stone-50" aria-label="Kembali ke portal">
              <Home size={16} /><span className="hidden sm:inline">Rumah</span>
            </button>
            <button onClick={loadData} className="rounded-xl border border-stone-200 px-3 py-2 text-sm text-stone-600 hover:bg-stone-50">Muat ulang</button>
            <span className="hidden text-sm font-semibold text-avocado-700 sm:inline">{auth.role} FreshPoint</span>
            <span className="hidden h-9 w-9 items-center justify-center rounded-full bg-mango-100 text-sm font-bold text-mango-600 sm:flex">{auth.role.slice(0, 1)}</span>
            <button onClick={signOut} className="flex items-center gap-2 rounded-xl border border-stone-200 px-3 py-2 text-sm font-semibold text-stone-600 hover:border-red-200 hover:bg-red-50 hover:text-red-600" aria-label="Logout">
              <LogOut size={16} /><span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </header>
        <div className="border-b border-stone-200 bg-white px-3 py-2 md:hidden">
          <div className="flex gap-2 overflow-x-auto">{tabs.map(({ id, label, icon: Icon }) => <button key={id} onClick={() => setActive(id)} className={`flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-xs ${active === id ? 'bg-avocado-600 text-white' : 'bg-stone-50 text-stone-600'}`}><Icon size={15} />{label}</button>)}</div>
        </div>
        <div className="mx-auto max-w-[1500px] p-4 md:p-8">
          {error && <div className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"><span>{error}</span><button onClick={() => setError('')} aria-label="Tutup pesan"><X size={17} /></button></div>}
          {active === 'dashboard' && <Dashboard
            dashboard={dashboard}
            locations={locations}
            transactions={transactions}
            products={products}
            qrisImage={qrisImage}
            storeSettings={storeSettings}
            qrisUploadBusy={qrisUploadBusy}
            onQrisImageUpload={uploadQrisImage}
            onQrisImageRemove={removeQrisImage}
            onStoreOpenChange={(isStoreOpen) => saveStoreSettings({ isStoreOpen })}
            onToggleStock={(productId) => {
              const outOfStockIds = new Set(storeSettings.outOfStockIds);
              if (outOfStockIds.has(Number(productId))) outOfStockIds.delete(Number(productId));
              else outOfStockIds.add(Number(productId));
              saveStoreSettings({ outOfStockIds: [...outOfStockIds] });
            }}
          />}
          {active === 'pos' && <PosPage products={products} productImages={productImages} qrisImage={qrisImage} storeSettings={storeSettings} users={users} locations={locations} cartItems={cartItems} cart={cart} setCart={setCart} customerId={customerId} setCustomerId={setCustomerId} locationId={locationId} setLocationId={setLocationId} total={cartTotal} paymentMethod={paymentMethod} onPaymentChange={setPaymentMethod} onCheckout={() => submitTransaction(false)} busy={busy} onAddCustomer={() => setModal({ kind: 'form', entity: 'users', record: null })} />}
          {['products', 'users', 'locations'].includes(active) && <CrudPage kind={active} data={active === 'products' ? products : active === 'users' ? users : locations} imageOverrides={productImages} onEdit={(record) => setModal({ kind: 'form', entity: active, record })} onDelete={(record) => deleteRecord(active, record[active === 'products' ? 'product_id' : active === 'users' ? 'user_id' : 'location_id'], record.juice_name || record.full_name || record.location_name)} onAdd={() => setModal({ kind: 'form', entity: active, record: null })} />}
          {active === 'transactions' && <HistoryPage transactions={transactions} paymentRecords={paymentRecords} paymentProofs={paymentProofs} onViewProof={(image) => setModal({ kind: 'payment-proof', image })} search={search} onSearch={loadSearchResults} />}
        </div>
      </main>
      {modal?.kind === 'form' && <RecordForm entity={modal.entity} record={modal.record} imageOverrides={productImages} onClose={() => setModal(null)} onSave={saveRecord} />}
      {modal?.kind === 'receipt' && <Receipt receipt={modal.record} onClose={() => setModal(null)} />}
      {modal?.kind === 'payment-proof' && <PaymentProofModal image={modal.image} onClose={() => setModal(null)} />}
      {modal?.kind === 'customer-history-receipt' && <CustomerHistoryReceipt record={modal.record} onClose={() => setModal(null)} />}
      {toast && <div className="fixed bottom-5 right-5 z-[1100] flex items-center gap-2 rounded-xl bg-avocado-700 px-4 py-3 text-sm font-semibold text-white shadow-xl"><Check size={18} />{toast}</div>}
    </div>
  );
}

function WelcomePortal({ mode, onModeChange, adminSession, customerSession, onContinue, onSignOut, onGuest, onSubmitAdmin, onSubmitCustomer, onRegisterCustomer, error, busy }) {
  const primaryActionClass = 'w-full rounded-xl bg-gradient-to-r from-[#1B5E20] via-[#2E7D32] to-[#388E3C] px-4 py-3 text-sm font-bold text-white shadow-lg shadow-emerald-950/10 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-xl focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-500/20 disabled:cursor-wait disabled:opacity-70';
  const portalInputClass = 'w-full rounded-xl border border-slate-200 bg-slate-50/60 py-3 pl-10 pr-4 text-sm text-slate-900 outline-none transition-all placeholder:text-slate-400 focus:border-[#2E7D32] focus:bg-white focus:ring-4 focus:ring-emerald-500/10';
  const fieldIconClass = 'pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400';
  return <main className="fresh-login flex min-h-screen items-center justify-center bg-[#F6F8F3] p-4 sm:p-6">
    <div className="login-shell grid w-full max-w-5xl grid-cols-1 overflow-hidden rounded-3xl border border-emerald-900/10 bg-white shadow-2xl lg:grid-cols-12">
      <section className="login-promo relative flex min-h-[29rem] flex-col justify-between overflow-hidden p-8 text-white sm:p-9 lg:col-span-5 lg:min-h-0 lg:p-10">
        <div className="relative z-10"><Brand light /></div>
        <div className="login-promo-copy relative z-10">
          <div className="max-w-[22rem]">
            <span className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/15 px-3.5 py-2 text-[10px] font-bold tracking-wide text-white shadow-sm backdrop-blur-md sm:text-xs"><Check size={14} aria-hidden="true" />100% Buah Segar Pilihan</span>
            <h1 className="m-0 text-3xl font-extrabold leading-tight tracking-tight xl:text-4xl">Segarnya Bikin Semangat!</h1>
            <p className="mb-0 mt-3 max-w-sm text-sm leading-6 text-white/90 sm:text-base">{slogan}</p>
          </div>
          <div className="login-fruit-stage mt-3 flex justify-end">
            <LoginFruitIllustration />
          </div>
        </div>
        <div className="login-benefits relative z-10 border-t border-white/20 pt-4">
          <p className="mb-3 text-[10px] font-bold uppercase tracking-[.16em] text-lime-100">Pilihan segar untuk harimu</p>
          <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-1">
            <div className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-white/10 px-3 py-2.5 text-xs font-semibold text-white/95"><LocateFixed size={16} className="shrink-0 text-lime-200" aria-hidden="true" /><span>Antar Cepat GPS</span></div>
            <div className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-white/10 px-3 py-2.5 text-xs font-semibold text-white/95"><QrCode size={16} className="shrink-0 text-lime-200" aria-hidden="true" /><span>QRIS &amp; COD</span></div>
            <div className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-white/10 px-3 py-2.5 text-xs font-semibold text-white/95"><CupSoda size={16} className="shrink-0 text-lime-200" aria-hidden="true" /><span>Racikan Segar</span></div>
          </div>
        </div>
        <div className="login-pattern" aria-hidden="true" />
      </section>
      <section className="login-form-panel flex items-center justify-center bg-white p-6 sm:p-10 lg:col-span-7">
        <div className="w-full max-w-md">
          <div className="mb-4 flex items-center gap-3">
            <div className="login-juice-mark flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl"><LoginJuiceIllustration /></div>
            <div className="min-w-0">
              <p className="mb-0.5 text-xs font-bold text-emerald-800 sm:text-sm">Selamat datang di FreshPoint</p>
              <h2 className="m-0 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">Portal Masuk</h2>
              <p className="mb-0 mt-1 text-xs text-slate-500 sm:text-sm">Pilih akses pelanggan atau administrator.</p>
            </div>
          </div>
          {(adminSession || customerSession) && <div className="mb-4 rounded-2xl border border-emerald-100 bg-emerald-50 p-3">
            <p className="m-0 text-xs font-bold text-emerald-900">Sesi tersimpan</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {customerSession && <button type="button" onClick={() => onContinue('customer')} className="rounded-lg bg-white px-3 py-2 text-xs font-bold text-emerald-800 shadow-sm hover:bg-emerald-100">Lanjutkan sebagai {customerSession.full_name}</button>}
              {adminSession && <button type="button" onClick={() => onContinue('admin')} className="rounded-lg bg-white px-3 py-2 text-xs font-bold text-emerald-800 shadow-sm hover:bg-emerald-100">Lanjutkan ke Dashboard Admin</button>}
              <button type="button" onClick={onSignOut} className="rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50">Keluar dari sesi tersimpan</button>
            </div>
          </div>}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div role="tablist" aria-label="Jenis akses" className="mb-4 grid grid-cols-3 gap-1 rounded-2xl bg-slate-100 p-1.5">
              {[
                ['customer-login', 'Masuk Pelanggan'],
                ['customer-register', 'Daftar Baru'],
                ['admin', 'Admin']
              ].map(([value, label]) => <button key={value} type="button" role="tab" aria-selected={mode === value} onClick={() => onModeChange(value)} className={`rounded-xl px-2 py-2.5 text-[11px] transition-all sm:text-xs ${mode === value ? 'bg-white font-semibold text-[#1B5E20] shadow-sm' : 'font-medium text-slate-500 hover:text-slate-800'}`}>{label}</button>)}
            </div>
            {mode === 'customer-login' && <form onSubmit={onSubmitCustomer} className="space-y-2.5">
              <p className="m-0 text-xs leading-5 text-slate-500">Masuk memakai nama dan nomor WhatsApp yang terdaftar.</p>
              <label className="block"><span className="mb-1.5 block text-xs font-semibold text-slate-700">Nama lengkap</span>
                <div className="relative"><User size={16} className={fieldIconClass} aria-hidden="true" /><input name="customer_name" autoComplete="name" required maxLength={100} className={portalInputClass} placeholder="Nama sesuai pendaftaran" /></div>
              </label>
              <label className="block"><span className="mb-1.5 block text-xs font-semibold text-slate-700">Nomor WhatsApp</span>
                <div className="relative"><Phone size={16} className={fieldIconClass} aria-hidden="true" /><input name="customer_phone" autoComplete="tel" inputMode="tel" required maxLength={24} className={portalInputClass} placeholder="Contoh: 081234567890" /></div>
              </label>
              <button disabled={busy} className={primaryActionClass}>{busy ? 'Memeriksa profil...' : 'Masuk sebagai Pelanggan'}</button>
            </form>}
            {mode === 'customer-register' && <form onSubmit={onRegisterCustomer} className="space-y-2.5">
              <p className="m-0 text-xs leading-5 text-slate-500">Daftarkan profil pelanggan baru untuk menyimpan data ke akunmu.</p>
              <label className="block"><span className="mb-1.5 block text-xs font-semibold text-slate-700">Nama lengkap</span>
                <div className="relative"><User size={16} className={fieldIconClass} aria-hidden="true" /><input name="full_name" autoComplete="name" required maxLength={100} className={portalInputClass} placeholder="Nama lengkap" /></div>
              </label>
              <label className="block"><span className="mb-1.5 block text-xs font-semibold text-slate-700">Nomor WhatsApp</span>
                <div className="relative"><Phone size={16} className={fieldIconClass} aria-hidden="true" /><input name="phone_number" autoComplete="tel" inputMode="tel" required maxLength={24} className={portalInputClass} placeholder="Contoh: 081234567890" /></div>
              </label>
              <label className="block"><span className="mb-1.5 block text-xs font-semibold text-slate-700">Alamat / patokan</span>
                <div className="relative"><MapPin size={16} className="pointer-events-none absolute left-3.5 top-3.5 text-slate-400" aria-hidden="true" /><textarea name="address" autoComplete="street-address" rows={2} required maxLength={255} className={`${portalInputClass} resize-y`} placeholder="Nama kost, jalan, atau patokan" /></div>
              </label>
              <button disabled={busy} className={primaryActionClass}>{busy ? 'Menyimpan profil...' : 'Daftar & Mulai Pesan'}</button>
            </form>}
            {mode === 'admin' && <form onSubmit={onSubmitAdmin} className="space-y-2.5">
              <p className="m-0 text-xs leading-5 text-slate-500">Masuk ke Dashboard Admin dan Kasir POS.</p>
              <label className="block"><span className="mb-1.5 block text-xs font-semibold text-slate-700">Username Admin</span>
                <div className="relative"><User size={16} className={fieldIconClass} aria-hidden="true" /><input name="identity" autoComplete="username" required maxLength={100} className={portalInputClass} placeholder="Masukkan username admin" /></div>
              </label>
              <label className="block"><span className="mb-1.5 block text-xs font-semibold text-slate-700">Password</span>
                <div className="relative"><Lock size={16} className={fieldIconClass} aria-hidden="true" /><input name="secret" type="password" autoComplete="current-password" required maxLength={100} className={portalInputClass} placeholder="Masukkan password admin" /></div>
              </label>
              <button disabled={busy} className={primaryActionClass}>Masuk Dashboard Admin</button>
            </form>}
            {error && <p role="alert" className="mb-0 mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700">{error}</p>}
          </div>
          <div className="my-3 flex items-center gap-3 text-xs text-slate-400 before:h-px before:flex-1 before:bg-slate-200 before:content-[''] after:h-px after:flex-1 after:bg-slate-200 after:content-['']">atau</div>
          <button type="button" onClick={onGuest} className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-700 transition hover:border-emerald-200 hover:bg-emerald-50 hover:text-[#1B5E20]">Lanjut sebagai Tamu (Lihat Menu)</button>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-1 text-center text-[11px] text-slate-400">
            <span>Akses aman dan mudah</span><span aria-hidden="true">·</span><span>FreshPoint Juice</span>
          </div>
        </div>
      </section>
    </div>
  </main>;
}

function LoginFruitIllustration() {
  return <svg className="login-fruit-illustration" viewBox="0 0 220 190" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Ilustrasi alpukat, mangga, dan semangka segar">
    <ellipse cx="113" cy="170" rx="95" ry="12" fill="#064E3B" fillOpacity=".2" />
    <path d="M37 121C24 96 37 61 59 43c22-18 46-9 49 17 2 17-11 50-30 70-18 19-31 13-41-9Z" fill="#A3E635" stroke="#ECFCCB" strokeWidth="5" />
    <path d="M49 113c-7-19 4-44 19-56 13-10 27-4 28 11 1 13-9 38-22 52-13 14-21 10-25-7Z" fill="#D9F99D" />
    <ellipse cx="73" cy="103" rx="11" ry="14" fill="#A16207" />
    <path d="M77 91c15-31 43-47 65-42 19 5 17 26 6 46-12 21-40 39-59 34-15-4-20-19-12-38Z" fill="#FB923C" stroke="#FFEDD5" strokeWidth="5" />
    <path d="M123 49c2-13 12-19 23-19-2 12-9 19-23 19Z" fill="#BEF264" />
    <path d="M128 112 202 142 154 164 112 134 128 112Z" fill="#FB7185" stroke="#DCFCE7" strokeWidth="6" strokeLinejoin="round" />
    <path d="m122 124 64 25-32 15-37-27 5-13Z" fill="#F43F5E" />
    <path d="m123 128 5 2m15 4 5 2m13 5 5 2m-42 3 4 2m22 3 5 2" stroke="#FFF7ED" strokeWidth="3" strokeLinecap="round" />
  </svg>;
}

function LoginJuiceIllustration() {
  return <svg viewBox="0 0 64 64" className="h-10 w-10" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path d="m28 17 12-12" stroke="#15803D" strokeWidth="4" strokeLinecap="round" />
    <path d="M20 20h27l-4 34H24l-4-34Z" fill="#FB923C" stroke="#C2410C" strokeWidth="3" strokeLinejoin="round" />
    <path d="M23 34h21" stroke="#FFEDD5" strokeWidth="4" strokeLinecap="round" />
    <path d="M43 18c0-6 4-10 9-10 0 6-3 10-9 10Z" fill="#BEF264" stroke="#15803D" strokeWidth="2" />
    <path d="M15 20c0-5 4-9 9-9s9 4 9 9H15Z" fill="#FB7185" stroke="#BE123C" strokeWidth="2" />
    <path d="m20 16 1 .5m5-2 .5 1m-6 3 .5.5m6-1 .5.5" stroke="#FFF7ED" strokeWidth="1.5" strokeLinecap="round" />
  </svg>;
}

function CustomerPage({ products, productImages, qrisImage, storeSettings, customerSession, view, onOpenPortal, onOpenAdmin, onOpenCart, onOpenHistory, onLogout, customerTransactions, customerHistoryLoading, customerHistoryError, onRetryCustomerHistory, paymentRecords, paymentProofs, onViewPaymentProof, onViewCustomerReceipt, locations, locationId, onLocationChange, gpsCoordinates, onUseGps, geoBusy, checkoutCustomer, setCheckoutCustomer, cartItems, cart, setCart, total, paymentMethod, onPaymentChange, fulfillmentMode, onFulfillmentChange, paymentProof, onPaymentProofChange, onCheckout, busy, error, onDismissError, receipt, onCloseReceipt }) {
  const savedLocation = locations.find((place) => String(place.location_id) === String(locationId));
  const pickupLocation = locations.find((place) => place.location_type === 'BUSINESS');
  const requiresDelivery = fulfillmentMode === 'delivery';
  const selectedLocation = !requiresDelivery
    ? pickupLocation
    : gpsCoordinates
    ? { location_name: 'Lokasi GPS saya', latitude: gpsCoordinates.latitude, longitude: gpsCoordinates.longitude }
      : savedLocation;
  const distance = selectedLocation ? locationDistanceFromOutlet(selectedLocation) : 0;
  const outsideMainDeliveryZone = requiresDelivery && Boolean(selectedLocation) && distance > 20;
  const deliveryFee = requiresDelivery && selectedLocation ? deliveryFeeForDistance(distance) : 0;
  const checkoutTotal = total + deliveryFee;
  const outOfStockIds = new Set((storeSettings?.outOfStockIds || []).map(Number));
  const cartHasOutOfStock = cartItems.some(({ product }) => outOfStockIds.has(Number(product.product_id)));
  const storeOpen = storeSettings?.isStoreOpen !== false;
  const hasCheckoutLocation = requiresDelivery
    ? Boolean(selectedLocation) : Boolean(pickupLocation);
  const setQuantity = (id, sizeOption, value) => setCart((current) => {
    const next = { ...current };
    const key = `${id}:${sizeOption}`;
    if (value <= 0) delete next[key];
    else next[key] = value;
    return next;
  });
  const itemCount = cartItems.reduce((sum, item) => sum + item.quantity, 0);
  return <div className="customer-store min-h-screen">
    <header className="sticky top-0 z-20 border-b border-stone-200/80 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-6 lg:px-8">
        <Brand showLocation={false} />
        <nav aria-label="Navigasi pelanggan" className="flex flex-wrap items-center justify-end gap-1.5 sm:gap-2">
          <button onClick={onOpenPortal} className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-stone-600 hover:bg-avocado-50 sm:px-3 sm:text-sm"><Home size={16} /><span>Rumah</span></button>
          <a href="#menu" className="hidden rounded-xl px-3 py-2 text-sm font-semibold text-stone-600 hover:bg-avocado-50 sm:inline-flex">Menu</a>
          <button onClick={onOpenCart} className="relative inline-flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-stone-600 hover:bg-avocado-50 sm:px-3 sm:text-sm" aria-label={`Keranjang, ${itemCount} item`}>
            <ShoppingBag size={16} /><span>Keranjang</span><span className="min-w-5 rounded-full bg-avocado-600 px-1.5 py-0.5 text-center text-[10px] font-bold text-white">{itemCount}</span>
          </button>
          <button onClick={onOpenHistory} className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-stone-600 hover:bg-avocado-50 sm:px-3 sm:text-sm"><ClipboardList size={16} /><span>Riwayat</span></button>
          <button onClick={customerSession ? onLogout : onOpenPortal} className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 px-2.5 py-2 text-xs font-semibold text-stone-600 hover:border-red-200 hover:bg-red-50 hover:text-red-700 sm:px-3 sm:text-sm">
            {customerSession ? <><LogOut size={15} /><span>Log Out</span></> : <><Users size={15} /><span>Masuk</span></>}
          </button>
          <button onClick={onOpenAdmin} className="hidden items-center rounded-xl bg-avocado-600 px-3 py-2 text-xs font-bold text-white hover:bg-avocado-700 md:inline-flex">Admin</button>
        </nav>
      </div>
    </header>
    <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <section className="customer-hero mb-7 overflow-hidden rounded-3xl p-6 text-white shadow-card sm:p-8">
        <div className="relative z-10 max-w-2xl">
          <span className="rounded-full bg-white/15 px-3 py-1.5 text-[10px] font-bold tracking-[.16em]">FRESH DARI KEBUN, LANGSUNG KE KAMU</span>
          <h1 className="mb-0 mt-4 text-3xl font-black tracking-tight sm:text-4xl">Segarnya bikin semangat!</h1>
          <p className="mb-0 mt-2 text-sm text-white/85 sm:text-base">Pilih jus favoritmu, tentukan pengantaran atau ambil langsung di gerai, lalu nikmati kesegarannya.</p>
          <p className="mb-0 mt-4 text-sm font-semibold leading-6">{slogan}</p>
        </div>
      </section>
      {!storeOpen && <div role="status" className="mb-5 rounded-2xl border border-orange-200 bg-orange-50 px-4 py-3 text-sm font-semibold text-orange-900">Outlet sedang tutup. Katalog tetap dapat dilihat, tetapi pesanan baru belum dapat dibuat.</div>}
      {error && <div role="alert" className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"><span>{error}</span><button onClick={onDismissError} aria-label="Tutup pesan"><X size={17} /></button></div>}
      {view === 'history' && customerSession
        ? <CustomerOrdersHistory
          transactions={customerTransactions}
          loading={customerHistoryLoading}
          error={customerHistoryError}
          paymentRecords={paymentRecords}
          paymentProofs={paymentProofs}
          onRetry={onRetryCustomerHistory}
          onViewProof={onViewPaymentProof}
          onViewReceipt={onViewCustomerReceipt}
        />
        : <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <section id="menu">
          <div className="mb-4 flex items-end justify-between gap-3"><div><p className="mb-1 text-xs font-bold uppercase tracking-[.15em] text-avocado-600">Dibuat segar setiap hari</p><h2 className="m-0 text-2xl font-extrabold">Menu jus favorit</h2></div></div>
          {products.length ? <div className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">{products.map((product) => {
            const details = getFruitDetails(product);
            const outOfStock = outOfStockIds.has(Number(product.product_id));
            return <article key={product.product_id} className="overflow-hidden rounded-2xl border border-white bg-white shadow-card transition-transform hover:-translate-y-0.5">
              <ProductImage product={product} imageOverrides={productImages} className="aspect-[4/3] w-full" />
              <div className="p-4"><div className="flex items-start justify-between gap-2"><h3 className="m-0 text-base font-bold">{getProductDisplayName(product)}</h3><span className={`rounded-full px-2 py-1 text-[10px] font-semibold ${outOfStock ? 'bg-red-50 text-red-700' : `${details.accent || 'bg-avocado-50 text-avocado-700'}`}`}>{outOfStock ? 'Habis' : 'Fresh'}</span></div>
                <p className="mb-4 mt-2 min-h-10 text-xs leading-5 text-stone-500">{details.description}</p>
                <div className="space-y-2">{Object.entries(packageOptions).map(([sizeOption, option]) => <button key={sizeOption} disabled={!storeOpen || outOfStock} onClick={() => setQuantity(product.product_id, sizeOption, (cart[`${product.product_id}:${sizeOption}`] || 0) + 1)} className="flex w-full items-center justify-between gap-2 rounded-xl border border-stone-200 px-3 py-2.5 text-left transition hover:border-avocado-400 hover:bg-avocado-50 disabled:cursor-not-allowed disabled:opacity-60">
                  <span><span className="block text-xs font-semibold text-stone-700">{option.label}</span><span className="block text-sm font-extrabold text-avocado-700">{currency(details.prices[sizeOption])}</span></span>
                  <span className={`flex items-center gap-1 rounded-lg px-2.5 py-2 text-[11px] font-bold text-white ${storeOpen && !outOfStock ? 'bg-avocado-600' : 'bg-stone-400'}`}><Plus size={14} />{outOfStock ? 'Habis' : storeOpen ? 'Keranjang' : 'Tutup'}</span>
                </button>)}</div>
              </div>
            </article>;
          })}</div> : <div className="rounded-2xl bg-white p-8 text-center text-sm text-stone-500 shadow-card">Menu sedang dimuat atau belum tersedia.</div>}
        </section>
        <aside id="customer-checkout" className="scroll-mt-24 rounded-2xl bg-white p-5 shadow-card xl:sticky xl:top-24">
          <div className="mb-5 flex items-center justify-between"><div><h2 className="m-0 text-lg font-extrabold">Keranjang kamu</h2><p className="m-0 mt-1 text-xs text-stone-500">{itemCount} cup / botol · {cartItems.length} jenis</p></div><span className="rounded-xl bg-avocado-50 p-2.5 text-avocado-700"><ShoppingBag size={19} /></span></div>
          <div className="mb-4 grid grid-cols-2 gap-2 rounded-xl bg-stone-100 p-1">
            <button type="button" aria-pressed={requiresDelivery} onClick={() => onFulfillmentChange('delivery')} className={`rounded-lg px-2 py-2.5 text-xs font-bold transition ${requiresDelivery ? 'bg-white text-avocado-700 shadow-sm' : 'text-stone-500 hover:text-stone-700'}`}>Antar ke Lokasi Saya</button>
            <button type="button" aria-pressed={!requiresDelivery} onClick={() => {
              onFulfillmentChange('pickup');
              if (paymentMethod === 'cod') onPaymentChange('cash');
            }} className={`rounded-lg px-2 py-2.5 text-xs font-bold transition ${!requiresDelivery ? 'bg-white text-avocado-700 shadow-sm' : 'text-stone-500 hover:text-stone-700'}`}>Ambil di Gerai (Gratis)</button>
          </div>
          {requiresDelivery ? <>
            <label className="mb-2 block text-xs font-semibold text-stone-700" htmlFor="customer-location">Titik lokasi pengantaran</label>
            <select id="customer-location" value={locationId} onChange={(event) => onLocationChange(event.target.value)} className="mb-2 w-full rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-avocado-500">
              <option value="">Pilih lokasi pengantaran</option>{locations.map((place) => <option value={place.location_id} key={place.location_id}>{place.location_name}</option>)}
            </select>
            <button type="button" disabled={geoBusy} onClick={onUseGps} className="mb-4 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-avocado-200 px-3 py-2.5 text-sm font-semibold text-avocado-700 transition hover:bg-avocado-50 disabled:opacity-50">
              <LocateFixed size={16} />{geoBusy ? 'Mengambil lokasi...' : '📍 Gunakan Lokasi Saya'}
            </button>
          </> : <div className="mb-4 rounded-xl bg-avocado-50 p-3 text-xs text-avocado-700">
            <p className="m-0 font-semibold">Pesanan diambil di gerai</p>
            <p className="mb-0 mt-1">{pickupLocation?.location_name || 'Lokasi outlet belum tersedia'} · tanpa ongkir</p>
          </div>}
          <div className="mb-4 space-y-3">
            <label className="block"><span className="mb-1.5 block text-xs font-semibold text-stone-700">Nama lengkap</span>
              <input value={checkoutCustomer.full_name} onChange={(event) => setCheckoutCustomer((current) => ({ ...current, full_name: event.target.value }))} readOnly={Boolean(customerSession)} autoComplete="name" maxLength={100} className={`w-full rounded-xl border border-stone-200 px-3 py-2.5 text-sm outline-none focus:border-avocado-500 ${customerSession ? 'bg-stone-50 text-stone-500' : ''}`} placeholder="Nama penerima pesanan" />
            </label>
            <label className="block"><span className="mb-1.5 block text-xs font-semibold text-stone-700">No. WhatsApp / HP</span>
              <input value={checkoutCustomer.phone_number} onChange={(event) => setCheckoutCustomer((current) => ({ ...current, phone_number: event.target.value }))} readOnly={Boolean(customerSession)} inputMode="tel" autoComplete="tel" maxLength={24} className={`w-full rounded-xl border border-stone-200 px-3 py-2.5 text-sm outline-none focus:border-avocado-500 ${customerSession ? 'bg-stone-50 text-stone-500' : ''}`} placeholder="Contoh: 081234567890" />
            </label>
            {requiresDelivery && <label className="block"><span className="mb-1.5 block text-xs font-semibold text-stone-700">Alamat pengantaran</span>
              <textarea value={checkoutCustomer.address} onChange={(event) => setCheckoutCustomer((current) => ({ ...current, address: event.target.value }))} autoComplete="street-address" rows={2} maxLength={255} className="w-full resize-y rounded-xl border border-stone-200 px-3 py-2.5 text-sm outline-none focus:border-avocado-500" placeholder={selectedLocation?.address || 'Nama kost, jalan, atau patokan'} />
            </label>}
          </div>
          {selectedLocation && <div className="mb-4 rounded-xl bg-avocado-50 p-3 text-xs">
            <p className="m-0 flex items-center gap-1.5 font-semibold text-avocado-700"><MapPin size={14} />{selectedLocation.location_name}</p>
            {requiresDelivery && <p className="mb-0 mt-1 text-stone-600">Jarak dari outlet: {distance.toFixed(2)} km</p>}
            {outsideMainDeliveryZone && <p className="mb-0 mt-2 inline-flex rounded-full bg-orange-100 px-2.5 py-1 text-[10px] font-bold text-orange-800">Pengantaran Jarak Jauh (&gt; 20 km) — Tarif Khusus</p>}
            <p className="mb-0 mt-1 text-stone-600">Estimasi ongkir: {currency(deliveryFee)} <span className="text-stone-400">({distance > 20 ? 'Rp2.500' : 'Rp2.000'}/km, dibulatkan ke atas; minimum Rp2.000)</span></p>
            {requiresDelivery && selectedLocation.latitude != null && selectedLocation.longitude != null && <a href={googleMapsDirectionsUrl(selectedLocation.latitude, selectedLocation.longitude)} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 font-semibold text-avocado-700">Buka Rute di Google Maps</a>}
          </div>}
          <div className="max-h-64 space-y-3 overflow-y-auto border-y border-stone-100 py-4">
            {!cartItems.length && <p className="py-6 text-center text-sm text-stone-400">Keranjangmu masih kosong. Tambahkan jus favorit!</p>}
            {cartItems.map(({ product, sizeOption, quantity, unitPrice }) => <div key={`${product.product_id}:${sizeOption}`} className="flex items-center justify-between gap-2">
              <div className="min-w-0"><p className="m-0 truncate text-sm font-semibold">{getProductDisplayName(product)}{outOfStockIds.has(Number(product.product_id)) ? ' · Habis' : ''}</p><p className="m-0 mt-1 text-xs text-stone-400">{packageOptions[sizeOption].shortLabel} · {currency(unitPrice)}</p></div>
              <div className="flex items-center gap-2"><button onClick={() => setQuantity(product.product_id, sizeOption, quantity - 1)} className="rounded-lg border border-stone-200 p-1.5" aria-label="Kurangi jumlah"><Minus size={13} /></button><span className="w-5 text-center text-sm font-semibold">{quantity}</span><button onClick={() => setQuantity(product.product_id, sizeOption, quantity + 1)} className="rounded-lg border border-stone-200 p-1.5" aria-label="Tambah jumlah"><Plus size={13} /></button></div>
            </div>)}
          </div>
          <div className="space-y-2 py-4 text-sm">
            <div className="flex justify-between text-stone-500"><span>Subtotal jus</span><span>{currency(total)}</span></div>
            <div className="flex justify-between text-stone-500"><span>Estimasi ongkir</span><span>{currency(deliveryFee)}</span></div>
            <div className="flex justify-between border-t border-stone-100 pt-3 font-extrabold"><span>Total pesanan</span><span className="text-avocado-700">{currency(checkoutTotal)}</span></div>
          </div>
          <PaymentMethodPicker method={paymentMethod} onChange={onPaymentChange} total={checkoutTotal} qrisImage={qrisImage} />
          {['transfer', 'qris'].includes(paymentMethod) && <PaymentProofUploader proof={paymentProof} onChange={onPaymentProofChange} />}
          <button disabled={busy || !storeOpen || !cartItems.length || !hasCheckoutLocation || cartHasOutOfStock} onClick={onCheckout} className="flex w-full items-center justify-center gap-2 rounded-xl bg-avocado-600 px-4 py-3 font-bold text-white transition hover:bg-avocado-700 disabled:cursor-not-allowed disabled:opacity-50">{busy ? 'Menyimpan pesanan...' : !storeOpen ? 'Outlet Sedang Tutup' : cartHasOutOfStock ? 'Hapus Menu yang Habis' : 'Pesan Sekarang'}<ArrowUpRight size={17} /></button>
          <p className="mb-0 mt-3 text-center text-[10px] leading-4 text-stone-400">Pesanan dan estimasi ongkir akan tercatat di transaksi kamu.</p>
        </aside>
      </div>}
      {receipt && <CustomerReceipt receipt={receipt} phone={checkoutCustomer.phone_number} address={receipt.fulfillment_mode === 'pickup' ? '' : checkoutCustomer.address} onClose={onCloseReceipt} />}
    </main>
  </div>;
}

function CustomerOrdersHistory({ transactions, loading, error, paymentRecords, paymentProofs, onRetry, onViewProof, onViewReceipt }) {
  return <section className="rounded-2xl bg-white p-5 shadow-card sm:p-6">
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <p className="mb-1 text-xs font-bold uppercase tracking-[.15em] text-avocado-600">Akun pelanggan</p>
        <h2 className="m-0 text-2xl font-extrabold">Riwayat Pesanan</h2>
        <p className="mb-0 mt-1 text-sm text-stone-500">Transaksi yang tercatat untuk akun ini.</p>
      </div>
      <span className="rounded-xl bg-avocado-50 px-3 py-2 text-xs font-semibold text-avocado-700">{transactions.length} transaksi</span>
    </div>
    {error && <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700"><span>{error}</span><button type="button" onClick={onRetry} className="font-bold underline">Coba lagi</button></div>}
    {loading && <p className="py-8 text-center text-sm text-stone-500">Memuat riwayat pesanan...</p>}
    {!loading && !error && !transactions.length && <div className="rounded-xl bg-stone-50 px-4 py-10 text-center text-sm text-stone-500">Belum ada transaksi pada akun ini.</div>}
    <div className="space-y-3">
      {transactions.map((transaction) => {
        const payment = paymentRecords[transaction.transaction_id];
        const proof = getPaymentProofForTransaction(paymentProofs, String(transaction.transaction_id));
        const record = { transaction, payment, proof };
        const paymentLabel = paymentMethods.find((item) => item.id === payment?.payment_method)?.label || 'Belum tercatat';
        return <article key={transaction.transaction_id} className="rounded-2xl border border-stone-100 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="m-0 text-sm font-extrabold text-avocado-700">Transaksi #{transaction.transaction_id}</p>
              <p className="mb-0 mt-1 text-xs text-stone-500">{dateTime(transaction.transaction_time)}</p>
            </div>
            <p className="m-0 text-base font-extrabold text-stone-900">{currency(transaction.total_amount)}</p>
          </div>
          <div className="mt-3 grid gap-2 border-t border-stone-100 pt-3 text-sm sm:grid-cols-2">
            <p className="m-0"><span className="text-stone-500">Menu:</span> <strong>{transaction.juice_name || 'Menu dihapus'}</strong> × {transaction.quantity}</p>
            <p className="m-0"><span className="text-stone-500">Lokasi:</span> {transaction.location_name || 'Lokasi dihapus'}</p>
            <p className="m-0"><span className="text-stone-500">Pembayaran:</span> {paymentLabel}</p>
            <p className="m-0"><span className="text-stone-500">Status:</span> {payment?.payment_status || 'Status lokal tidak tersedia'}</p>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={() => onViewReceipt(record)} className="rounded-lg bg-avocado-600 px-3 py-2 text-xs font-bold text-white hover:bg-avocado-700">Lihat Nota</button>
            {proof
              ? <button type="button" onClick={() => onViewProof(proof)} className="rounded-lg border border-orange-200 px-3 py-2 text-xs font-semibold text-orange-800 hover:bg-orange-50">Lihat Bukti Bayar</button>
              : <span className="self-center text-xs text-stone-400">Tidak ada bukti bayar</span>}
          </div>
        </article>;
      })}
    </div>
  </section>;
}

function CustomerHistoryReceipt({ record, onClose }) {
  const { transaction, payment, proof } = record;
  const paymentLabel = paymentMethods.find((item) => item.id === payment?.payment_method)?.label || 'Belum tercatat';
  return <Modal title={`Nota Transaksi #${transaction.transaction_id}`} onClose={onClose}>
    <div className="rounded-2xl bg-avocado-50 p-5">
      <div className="mb-4 flex items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-avocado-600 text-white"><Check size={23} /></span>
        <div><h3 className="m-0 font-bold">{transaction.juice_name || 'Menu dihapus'}</h3><p className="m-0 mt-1 text-xs text-stone-500">Transaksi #{transaction.transaction_id}</p></div>
      </div>
      <div className="space-y-2 border-t border-avocado-100 pt-4 text-sm">
        <div className="flex justify-between gap-4"><span>Jumlah</span><strong>{transaction.quantity}</strong></div>
        <div className="flex justify-between gap-4 border-t border-avocado-100 pt-3 text-base font-extrabold"><span>Total tercatat</span><span className="text-avocado-700">{currency(transaction.total_amount)}</span></div>
        <div className="flex justify-between gap-4 pt-2"><span>Metode pembayaran</span><strong className="text-right">{paymentLabel}</strong></div>
        <div className="flex justify-between gap-4"><span>Status pembayaran</span><strong className="text-right">{payment?.payment_status || 'Status lokal tidak tersedia'}</strong></div>
      </div>
      <p className="mb-0 mt-4 border-t border-avocado-100 pt-3 text-xs text-stone-500">{transaction.location_name || 'Lokasi dihapus'} · {dateTime(transaction.transaction_time)}</p>
      {proof && <div className="mt-4 border-t border-avocado-100 pt-4">
        <p className="mb-2 text-xs font-bold text-orange-800">Bukti pembayaran terlampir</p>
        <img src={proof} alt="Bukti pembayaran transaksi" className="max-h-64 max-w-full rounded-xl border border-stone-200 object-contain" />
      </div>}
    </div>
    <button type="button" onClick={onClose} className="mt-5 w-full rounded-xl bg-avocado-600 py-3 font-semibold text-white hover:bg-avocado-700">Tutup Nota</button>
  </Modal>;
}

function PaymentMethodPicker({ method, onChange, total, qrisImage }) {
  const [copyMessage, setCopyMessage] = useState('');
  const [qrisDownloadError, setQrisDownloadError] = useState('');
  const [qrisImageFailed, setQrisImageFailed] = useState(false);
  const [qrisSourceIndex, setQrisSourceIndex] = useState(qrisImage ? -1 : 0);
  const [qrisPreviewOpen, setQrisPreviewOpen] = useState(false);
  const selectedMethod = paymentMethods.find((item) => item.id === method) || paymentMethods[0];
  const accountNumber = transferAccount.number;
  const qrisSource = qrisImage && qrisSourceIndex === -1
    ? qrisImage
    : qrisImageSources[Math.max(0, qrisSourceIndex)];
  const displayedQrisSource = qrisImageFailed ? '' : qrisSource;
  const qrisAvailable = Boolean(displayedQrisSource);
  const uploadedQrisFormat = qrisImage.match(/^data:image\/([^;]+)/)?.[1]
    || qrisImage.match(/\.(png|jpe?g)(?:[?#]|$)/i)?.[1]
    || 'png';
  const qrisDownloadExtension = qrisImage && qrisSourceIndex === -1
      ? uploadedQrisFormat.replace('jpeg', 'jpg')
      : qrisImageSources[Math.max(0, qrisSourceIndex)].split('.').pop();
  useEffect(() => {
    setQrisSourceIndex(qrisImage ? -1 : 0);
    setQrisImageFailed(false);
  }, [qrisImage]);
  function handleQrisImageError() {
    if (qrisImage && qrisSourceIndex === -1) {
      setQrisSourceIndex(0);
    } else if (qrisSourceIndex < qrisImageSources.length - 1) {
      setQrisSourceIndex((index) => index + 1);
    } else {
      setQrisImageFailed(true);
    }
  }
  async function copyAccountNumber() {
    if (!accountNumber) return;
    try {
      await navigator.clipboard.writeText(accountNumber);
      setCopyMessage(transferAccount.isMasked
        ? 'Nomor tersalin, tetapi masih tersamarkan.'
        : 'Nomor rekening tersalin.');
    } catch {
      setCopyMessage('Gagal menyalin nomor rekening dari browser ini.');
    }
    async function downloadQris(event) {
      event.preventDefault();
      setQrisDownloadError('');
      try {
        const response = await fetch(displayedQrisSource);
        if (!response.ok) throw new Error('Server gagal menyediakan gambar QRIS untuk diunduh.');
        const imageBlob = await response.blob();
        const objectUrl = URL.createObjectURL(imageBlob);
        const downloadLink = document.createElement('a');
        downloadLink.href = objectUrl;
        downloadLink.download = `qris-freshpoint.${qrisDownloadExtension}`;
        document.body.appendChild(downloadLink);
        downloadLink.click();
        downloadLink.remove();
        window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      } catch (downloadError) {
        setQrisDownloadError(downloadError instanceof Error ? downloadError.message : 'QRIS gagal diunduh.');
      }
    }
  }
  return <>
    <section className="mb-4 rounded-xl border border-stone-100 bg-stone-50 p-3">
    <h3 className="m-0 mb-2 text-sm font-bold text-stone-800">Metode pembayaran</h3>
    <div className="grid gap-2 sm:grid-cols-2">
      {paymentMethods.map((item) => <label key={item.id} className={`flex cursor-pointer items-start gap-2 rounded-xl border p-2.5 transition ${method === item.id ? 'border-avocado-400 bg-white ring-1 ring-avocado-200' : 'border-stone-200 bg-white hover:border-avocado-200'}`}>
        <input type="radio" name="payment-method" value={item.id} checked={method === item.id} onChange={() => onChange(item.id)} className="mt-1 accent-avocado-600" />
        <span><span className="block text-xs font-bold">{item.label}</span><span className="block text-[10px] leading-4 text-stone-500">{item.detail}</span></span>
      </label>)}
    </div>
    {method === 'transfer' && <div className="mt-3 rounded-xl border border-blue-100 bg-blue-50 p-3 text-xs">
      <p className="m-0 font-bold text-blue-900">Rekening tujuan</p>
      <p className="mb-0 mt-1 text-blue-800">Bank {transferAccount.bank} · a.n. {transferAccount.accountName}</p>
      <p className="mb-2 mt-1 text-blue-700">No. rekening: <strong>{accountNumber}</strong></p>
      {transferAccount.isMasked && <p className="mb-2 text-orange-800">Nomor rekening dari instruksi masih tersamarkan; pastikan nomor lengkap sebelum melakukan transfer.</p>}
      <p className="mb-2 text-blue-800">Total transfer: <strong>{currency(total)}</strong></p>
      <button type="button" onClick={copyAccountNumber} className="rounded-lg border border-blue-200 bg-white px-3 py-1.5 font-semibold text-blue-800 hover:bg-blue-100">Salin No. Rekening</button>
      {copyMessage && <p className="mb-0 mt-2 text-blue-700">{copyMessage}</p>}
    </div>}
    {method === 'cod' && <p className="mb-0 mt-3 rounded-xl bg-orange-50 p-3 text-xs text-orange-900">Pembayaran dilakukan langsung kepada kurir saat jus tiba.</p>}
    {method === 'qris' && <div className="mt-3 rounded-2xl border border-emerald-100 bg-white p-3 text-center">
      <QrisPaymentCard total={total} qrisSource={displayedQrisSource} onImageError={handleQrisImageError} />
      <p className="mb-0 mt-3 text-xs leading-5 text-stone-600">
        {qrisAvailable
          ? 'Scan QRIS di atas menggunakan GoPay, OVO, DANA, ShopeePay, LinkAja, atau Mobile Banking, lalu unggah bukti bayar di bawah ini.'
          : 'QRIS merchant belum tersedia. Silakan hubungi FreshPoint atau pilih metode pembayaran lain.'}
      </p>
      <p className="mb-0 mt-2 text-xs text-stone-500">Nominal yang harus dibayar</p>
      <p className="m-0 text-lg font-extrabold text-avocado-700">{currency(total)}</p>
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        <button type="button" disabled={!qrisAvailable} onClick={() => setQrisPreviewOpen(true)} className="rounded-lg border border-emerald-200 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-50">Perbesar Kode QR</button>
        {qrisAvailable
          ? <a href={displayedQrisSource} download={`qris-freshpoint.${qrisDownloadExtension}`} onClick={downloadQris} className="rounded-lg bg-avocado-700 px-3 py-2 text-xs font-semibold text-white hover:brightness-90">Download QRIS</a>
          : <button type="button" disabled className="rounded-lg bg-avocado-700 px-3 py-2 text-xs font-semibold text-white opacity-50">Download QRIS</button>}
      </div>
      {qrisDownloadError && <p role="alert" className="mb-0 mt-2 text-xs text-red-700">{qrisDownloadError}</p>}
    </div>}
    <p className="mb-0 mt-2 text-[10px] text-stone-500">Status: {paymentStatusFor(selectedMethod.id)}</p>
    </section>
    {qrisPreviewOpen && qrisAvailable && <Modal title="QRIS FreshPoint Juice" onClose={() => setQrisPreviewOpen(false)}>
      <img src={displayedQrisSource} onError={handleQrisImageError} alt="QRIS merchant resmi FreshPoint Juice" className="mx-auto max-h-[70vh] w-full max-w-xl rounded-2xl border border-emerald-200 object-contain shadow-md" />
      <p className="mb-0 mt-3 text-center text-sm font-bold text-avocado-800">Nominal pembayaran: {currency(total)}</p>
    </Modal>}
  </>;
}

function QrisPaymentCard({ total, qrisSource, onImageError }) {
  return <article className="qris-payment-card relative mx-auto w-full max-w-[340px] overflow-hidden rounded-[1.65rem] border border-[#e7dfc2] bg-[#fff9e9] p-3 text-center shadow-lg">
    <svg aria-hidden="true" viewBox="0 0 360 620" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full">
      <g opacity=".8">
        <path d="M-25 135Q15 95 59 133L45 172Q9 188-25 163Z" fill="#f47b73" stroke="#54824b" strokeWidth="8" />
        <path d="M-17 145l8 5m18-14 3 8m16-2 2 7" stroke="#633c2d" strokeWidth="4" strokeLinecap="round" />
        <ellipse cx="350" cy="142" rx="39" ry="56" fill="#ffb632" transform="rotate(25 350 142)" />
        <path d="M345 87q15-24 34-15-9 19-28 24" fill="#56864a" />
        <ellipse cx="13" cy="339" rx="33" ry="50" fill="#82aa4f" transform="rotate(24 13 339)" />
        <ellipse cx="13" cy="339" rx="11" ry="16" fill="#76513b" transform="rotate(24 13 339)" />
        <path d="M322 354Q352 326 385 355L373 396Q344 410 315 386Z" fill="#f47b73" stroke="#54824b" strokeWidth="8" />
        <path d="M326 362l8 4m15-14 3 8m15 1 2 7" stroke="#633c2d" strokeWidth="4" strokeLinecap="round" />
        <ellipse cx="3" cy="526" rx="39" ry="55" fill="#ffb632" transform="rotate(25 3 526)" />
        <path d="M-1 472q15-24 34-15-9 19-28 24" fill="#56864a" />
        <path d="M-15 588Q21 550 62 587L49 628Q14 642-19 617Z" fill="#f47b73" stroke="#54824b" strokeWidth="8" />
        <ellipse cx="345" cy="582" rx="33" ry="50" fill="#82aa4f" transform="rotate(24 345 582)" />
        <ellipse cx="345" cy="582" rx="11" ry="16" fill="#76513b" transform="rotate(24 345 582)" />
      </g>
    </svg>
    <div className="relative z-10">
      <header className="px-2 pb-3 pt-1">
        <p className="m-0 text-xl font-black tracking-[.08em] text-[#315d35] sm:text-2xl">FRESHPOINT JUICE</p>
        <p className="mb-0 mt-1 text-[10px] font-medium tracking-wide text-[#514b39] sm:text-xs">Segar Alami Setiap Tegukan — Harga Mahasiswa</p>
      </header>
      <div className="rounded-[1.35rem] bg-white px-3 pb-3 pt-3 shadow-[0_8px_24px_rgba(74,74,45,.12)] sm:px-4">
        <p className="m-0 text-[1.7rem] font-black leading-none tracking-[-.08em] text-black">QRIS</p>
        <div className="mx-auto mt-3 flex aspect-square w-full max-w-[228px] items-center justify-center rounded-[1.3rem] border-[3px] border-[#9fbd77] bg-white p-2">
          {qrisSource
            ? <img src={qrisSource} onError={onImageError} alt="Kode QRIS merchant FreshPoint Juice" className="h-full w-full object-contain" />
            : <div className="flex h-full w-full flex-col items-center justify-center rounded-xl bg-[#f7f8f2] px-4 text-emerald-900">
              <QrCode size={55} strokeWidth={1.5} aria-hidden="true" />
              <p className="mb-0 mt-2 text-xs font-bold">QRIS merchant belum disetel</p>
              <p className="mb-0 mt-1 text-[10px] leading-4 text-stone-500">Admin perlu mengunggah kode resmi yang dapat dipindai.</p>
            </div>}
        </div>
        <p className="mb-0 mt-3 text-base font-extrabold tracking-tight text-stone-950 sm:text-lg">{currency(total)}</p>
        <p className="mb-0 mt-0.5 text-xs font-black tracking-[.18em] text-stone-900">TOTAL BAYAR</p>
        <div className="mt-3 border-t border-[#eee6cf] pt-2.5">
          <p className="m-0 text-xs font-extrabold tracking-wide text-stone-900">NURUL KOMARIAH</p>
          <p className="mb-0 mt-0.5 text-[10px] text-stone-500">(the owner)</p>
        </div>
        <div className="mt-2.5 flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 border-t border-[#f1ead8] pt-2.5 text-[10px] font-extrabold">
          <span className="text-red-700">GPN</span>
          <span className="text-orange-600">ShopeePay</span>
          <span className="text-sky-700">GoPay</span>
          <span className="text-violet-800">OVO</span>
          <span className="text-blue-700">DANA</span>
          <span className="text-red-700">LinkAja</span>
          <span className="text-stone-600">Mobile Banking</span>
        </div>
      </div>
    </div>
  </article>;
}

function PaymentProofUploader({ proof, onChange }) {
  const [uploadError, setUploadError] = useState('');
  function readProof(event) {
    const [file] = event.target.files || [];
    event.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setUploadError('Pilih file gambar untuk bukti pembayaran.');
      return;
    }
    if (file.size > 1.5 * 1024 * 1024) {
      setUploadError('Ukuran bukti pembayaran maksimal 1,5 MB agar dapat disimpan di browser.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string' || !reader.result.startsWith('data:image/')) {
        setUploadError('File bukti pembayaran tidak dapat dibaca sebagai gambar.');
        return;
      }
      onChange(reader.result);
      setUploadError('');
    };
    reader.onerror = () => setUploadError('File bukti pembayaran gagal dibaca.');
    reader.readAsDataURL(file);
  }
  return <section className="mb-4 rounded-xl border border-emerald-100 bg-emerald-50/60 p-3">
    <h3 className="m-0 text-sm font-bold text-emerald-900">Unggah Bukti Pembayaran</h3>
    <p className="mb-3 mt-1 text-[11px] leading-4 text-stone-600">Bukti transfer/QRIS disimpan di browser ini dan ditautkan ke ID transaksi; gambar tidak dikirim ke database.</p>
    {proof && <div className="mb-3 flex items-start gap-3 rounded-lg bg-white p-2">
      <img src={proof} alt="Pratinjau bukti pembayaran" className="h-20 w-20 rounded-lg border border-stone-200 object-cover" />
      <div className="flex flex-col gap-2 text-xs">
        <span className="font-semibold text-emerald-800">Bukti siap dilampirkan</span>
        <button type="button" onClick={() => onChange('')} className="text-left font-semibold text-red-600 hover:text-red-700">Hapus / ganti foto</button>
      </div>
    </div>}
    <label className="flex cursor-pointer items-center justify-center rounded-lg border border-dashed border-emerald-300 bg-white px-3 py-3 text-center text-xs font-semibold text-emerald-800 hover:bg-emerald-50">
      {proof ? 'Pilih foto pengganti' : 'Pilih foto dari galeri / kamera'}
      <input type="file" accept="image/*" capture="environment" onChange={readProof} className="sr-only" />
    </label>
    {uploadError && <p role="alert" className="mb-0 mt-2 rounded-lg bg-red-50 p-2 text-xs text-red-700">{uploadError}</p>}
  </section>;
}

function CustomerReceipt({ receipt, phone, address, onClose }) {
  const paymentLabel = paymentMethods.find((item) => item.id === receipt.payment_method)?.label || 'Belum dipilih';
  const orderLines = receipt.items.map((item) => `${getProductDisplayName(item)} (${packageOptions[item.size_option]?.shortLabel || item.size_option}) x${item.quantity}`).join(', ');
  const message = [
    'Halo FreshPoint Juice, saya ingin konfirmasi pesanan:',
    orderLines,
    `Lokasi: ${receipt.location}`,
    ...(address ? [`Alamat: ${address}`] : []),
    `Subtotal: ${currency(receipt.subtotal_amount)}`,
    `Ongkir: ${currency(receipt.delivery_fee)}`,
    `Total: ${currency(receipt.total_amount)}`,
    `Metode pembayaran: ${paymentLabel}`,
    `Pengiriman: ${receipt.fulfillment_mode === 'pickup' ? 'Ambil di gerai' : 'Antar ke lokasi'}`,
    ...(receipt.payment_proof ? ['Bukti pembayaran: terlampir (menunggu verifikasi Admin)'] : []),
    ...(phone ? [`No. kontak: ${phone}`] : []),
    `Status pembayaran: ${receipt.payment_status || 'Belum tersedia'}`
  ].join('\n');
  const whatsappUrl = `https://wa.me/${adminWhatsAppNumber}?text=${encodeURIComponent(message)}`;
  return <Modal title="Pesanan berhasil dibuat!" onClose={onClose}>
    <div className="rounded-2xl bg-avocado-50 p-5">
      <div className="mb-4 flex items-center gap-3"><span className="flex h-11 w-11 items-center justify-center rounded-full bg-avocado-600 text-white"><Check size={23} /></span><div><h3 className="m-0 font-bold">Terima kasih, {receipt.customer}!</h3><p className="m-0 mt-1 text-xs text-stone-500">Pesanan sudah tercatat di FreshPoint Juice.</p></div></div>
      <div className="space-y-2 border-t border-avocado-100 pt-4">{receipt.items.map((item, index) => <div key={`${item.product_id}:${item.size_option}:${index}`} className="flex justify-between gap-4 text-sm"><span>{getProductDisplayName(item)} · {packageOptions[item.size_option]?.label || item.size_option} × {item.quantity}</span><span className="font-semibold">{currency(item.total_amount)}</span></div>)}</div>
      <div className="mt-4 space-y-2 border-t border-avocado-100 pt-4 text-sm">
        <div className="flex justify-between"><span>Subtotal jus</span><span>{currency(receipt.subtotal_amount)}</span></div>
        <div className="flex justify-between"><span>Ongkir</span><span>{currency(receipt.delivery_fee)}</span></div>
        <div className="flex justify-between border-t border-avocado-100 pt-3 text-base font-extrabold"><span>Total pesanan</span><span className="text-avocado-700">{currency(receipt.total_amount)}</span></div>
        <div className="flex justify-between gap-4 pt-2"><span>Metode pembayaran</span><strong className="text-right">{paymentLabel}</strong></div>
        <div className="flex justify-between gap-4"><span>Status pembayaran</span><strong className="text-right">{receipt.payment_status}</strong></div>
      </div>
      <p className="mb-0 mt-3 text-xs text-stone-500">{receipt.location}{address ? ` · ${address}` : ''} · {dateTime(receipt.transaction_time)}</p>
      {receipt.payment_proof && <div className="mt-4 border-t border-avocado-100 pt-4">
        <p className="mb-2 text-xs font-bold text-orange-800">{receipt.payment_status}</p>
        <img src={receipt.payment_proof} alt="Bukti pembayaran pesanan" className="h-28 w-28 rounded-xl border border-stone-200 object-cover" />
      </div>}
    </div>
    <div className="mt-5 grid gap-2 sm:grid-cols-2">
      <a href={whatsappUrl} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-2 rounded-xl bg-green-600 px-4 py-3 text-center text-sm font-bold text-white hover:bg-green-700">Konfirmasi ke Admin via WhatsApp</a>
      <button onClick={onClose} className="rounded-xl border border-stone-200 py-3 text-sm font-semibold text-stone-600 hover:bg-stone-50">Kembali ke Menu</button>
    </div>
    {!adminWhatsAppNumber && <p className="mb-0 mt-3 text-center text-[10px] text-orange-700">Nomor WhatsApp Admin belum dikonfigurasi; tautan membuka WhatsApp untuk memilih penerima.</p>}
    {phone && <p className="mb-0 mt-3 text-center text-[10px] text-stone-400">Nomor kontak: {phone}</p>}
  </Modal>;
}

function Brand({ compact = false, light = false, showLocation = true }) {
  return <div className="flex items-center gap-3">
    <div className={`flex h-10 w-10 items-center justify-center rounded-xl ${light ? 'bg-white/15 text-white' : 'bg-avocado-600 text-white'}`}><CupSoda size={23} /></div>
    {!compact && <div><p className={`m-0 text-base font-extrabold tracking-tight ${light ? 'text-white' : ''}`}>FreshPoint</p>{showLocation && <p className={`m-0 text-[10px] font-semibold uppercase tracking-[.2em] ${light ? 'text-lime-100' : 'text-mango-600'}`}>Juice • Pangkalpinang</p>}</div>}
  </div>;
}

function SalesChart({ transactions }) {
  const dateKey = (date) => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
  const today = new Date();
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 6 + index);
    return { date, total: 0 };
  });
  const totalsByDate = new Map(days.map(({ date }) => [dateKey(date), 0]));
  transactions.forEach((item) => {
    const date = new Date(item.transaction_time);
    if (!Number.isFinite(date.getTime())) return;
    const key = dateKey(date);
    if (totalsByDate.has(key)) totalsByDate.set(key, totalsByDate.get(key) + Number(item.total_amount || 0));
  });
  days.forEach((day) => { day.total = totalsByDate.get(dateKey(day.date)) || 0; });
  const maxTotal = Math.max(...days.map((day) => day.total), 1);
  const chartTop = 22;
  const chartBottom = 156;
  const barWidth = 48;
  const slotWidth = 92;

  return <section className="rounded-2xl bg-white p-5 shadow-card sm:p-6">
    <div className="mb-4"><h3 className="m-0 text-lg font-bold">Penjualan 7 hari terakhir</h3><p className="mb-0 mt-1 text-xs text-stone-500">Ringkasan total transaksi per hari.</p></div>
    <div>
      <svg viewBox="0 0 644 214" className="block h-auto w-full" role="img" aria-label="Grafik penjualan selama tujuh hari terakhir">
        <defs>
          <linearGradient id="sales-bar-gradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#84cc16" />
            <stop offset="100%" stopColor="#15803d" />
          </linearGradient>
        </defs>
        {[0, 1, 2, 3].map((line) => {
          const y = chartTop + ((chartBottom - chartTop) / 3) * line;
          return <line key={line} x1="24" x2="630" y1={y} y2={y} stroke="#e7e5e4" strokeDasharray="4 5" />;
        })}
        {days.map(({ date, total }, index) => {
          const x = 38 + index * slotWidth;
          const height = total ? Math.max(4, ((chartBottom - chartTop - 12) * total) / maxTotal) : 0;
          const y = chartBottom - height;
          return <g key={dateKey(date)}>
            <title>{date.toLocaleDateString('id-ID', { dateStyle: 'full' })}: {currency(total)}</title>
            {total > 0 && <rect x={x} y={y} width={barWidth} height={height} rx="8" fill="url(#sales-bar-gradient)" />}
            <text x={x + barWidth / 2} y="180" textAnchor="middle" fill="#78716c" fontSize="11">
              {date.toLocaleDateString('id-ID', { weekday: 'short' })}
            </text>
            <text x={x + barWidth / 2} y="198" textAnchor="middle" fill="#a8a29e" fontSize="10">
              {date.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })}
            </text>
          </g>;
        })}
      </svg>
    </div>
    {!days.some((day) => day.total > 0) && <p className="mb-0 mt-2 text-center text-xs text-stone-400">Belum ada penjualan pada periode ini.</p>}
  </section>;
}

function Dashboard({ dashboard, locations, transactions, products, qrisImage, storeSettings, qrisUploadBusy, onQrisImageUpload, onQrisImageRemove, onStoreOpenChange, onToggleStock }) {
  const stats = dashboard.stats || {};
  const qrisImageSize = formatFileSize(getDataUrlSizeInBytes(qrisImage));
  const cards = [
    { title: 'Total Pendapatan', value: currency(stats.total_revenue), icon: DollarSign, color: 'bg-avocado-50 text-avocado-700', note: 'Akumulasi penjualan' },
    { title: 'Total Transaksi', value: Number(stats.total_transactions || 0).toLocaleString('id-ID'), icon: Activity, color: 'bg-mango-50 text-mango-600', note: 'Item transaksi tercatat' },
    { title: 'Total Pelanggan', value: Number(stats.total_customers || 0).toLocaleString('id-ID'), icon: Users, color: 'bg-sky-50 text-sky-700', note: 'Pelanggan terdaftar' },
    { title: 'Titik Lokasi', value: Number(stats.total_locations || 0).toLocaleString('id-ID'), icon: MapPin, color: 'bg-violet-50 text-violet-700', note: 'Lokasi pada peta' }
  ];
  return <div className="space-y-6">
    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
      <div><p className="mb-1 text-sm font-medium text-avocado-600">Ringkasan usaha</p><h2 className="m-0 text-2xl font-extrabold tracking-tight sm:text-3xl">Selamat datang kembali 👋</h2><p className="mb-0 mt-2 text-sm text-stone-500">Pantau penjualan dan jangkauan FreshPoint Juice.</p></div>
      <div className="flex items-center gap-2 self-start rounded-xl bg-white px-3 py-2 text-xs text-stone-500 shadow-sm"><span className="h-2 w-2 rounded-full bg-green-500" />Pengaturan tersimpan di browser ini</div>
    </div>
    <div className="rounded-2xl bg-gradient-to-r from-avocado-700 to-avocado-500 p-5 text-white shadow-card sm:p-6">
      <p className="mb-1 text-xs font-bold uppercase tracking-[.18em] text-white/70">FreshPoint Juice</p>
      <p className="m-0 text-lg font-extrabold sm:text-2xl">{slogan}</p>
      <p className="mb-0 mt-2 text-sm text-white/80">Jus Buah Segar Rp 8.000 – Rp 14.000 • Siap Antar Sekitar Kampus Pangkalpinang</p>
    </div>
    <section className="flex flex-col justify-between gap-5 rounded-2xl border border-emerald-100 bg-white p-5 shadow-card sm:flex-row sm:items-center sm:p-6">
      <div>
        <h3 className="m-0 text-lg font-bold">QRIS Merchant</h3>
        <p className="mb-3 mt-1 max-w-xl text-sm text-stone-500">Unggah QRIS PNG, JPG, atau JPEG hingga 1,5 MB. Gambar dikompres dan disimpan di browser ini.</p>
        <label className={`inline-flex items-center gap-2 rounded-xl bg-avocado-600 px-4 py-2.5 text-sm font-semibold text-white transition ${qrisUploadBusy ? 'cursor-wait opacity-70' : 'cursor-pointer hover:bg-avocado-700'}`}>
          <Upload size={17} />{qrisUploadBusy ? 'Memproses QRIS...' : 'Upload Gambar QRIS Merchant'}
          <input type="file" accept="image/png,image/jpeg,.png,.jpg,.jpeg" onChange={onQrisImageUpload} disabled={qrisUploadBusy} className="sr-only" />
        </label>
      </div>
      {qrisImage
        ? <div className="flex min-w-0 flex-col items-center gap-3 sm:items-end">
          <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-end">
            <p role="status" className="m-0 max-w-md rounded-xl bg-emerald-100 px-3 py-2 text-center text-xs font-semibold text-emerald-900 sm:text-right">Gambar QRIS Kustom Aktif ({qrisImageSize}) — Menggantikan aset bawaan</p>
            <button type="button" onClick={onQrisImageRemove} disabled={qrisUploadBusy} className="rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-semibold text-red-700 transition hover:bg-red-50 disabled:cursor-wait disabled:opacity-50">Hapus</button>
          </div>
          <img src={qrisImage} alt="Pratinjau QRIS merchant tersimpan" className="h-32 w-32 rounded-xl border border-emerald-200 bg-white object-contain p-1" />
        </div>
        : <p className="m-0 rounded-xl bg-emerald-50 px-4 py-3 text-xs text-emerald-800">Menggunakan aset bawaan di <code className="rounded bg-white/70 px-1 py-0.5">/qris-freshpoint.png</code></p>}
    </section>
    <section className="grid gap-5 rounded-2xl border border-stone-100 bg-white p-5 shadow-card sm:p-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
      <div className="flex flex-col items-start justify-between gap-4">
        <div>
          <h3 className="m-0 text-lg font-bold">Status Outlet</h3>
          <p className="mb-0 mt-1 text-sm text-stone-500">Status buka/tutup disimpan di browser ini.</p>
        </div>
        <button type="button" onClick={() => onStoreOpenChange(!storeSettings.isStoreOpen)} aria-pressed={storeSettings.isStoreOpen} className={`rounded-xl px-4 py-2.5 text-sm font-bold text-white transition ${storeSettings.isStoreOpen ? 'bg-emerald-700 hover:bg-emerald-800' : 'bg-stone-600 hover:bg-stone-700'}`}>
          {storeSettings.isStoreOpen ? '● Outlet Buka' : '● Outlet Tutup'}
        </button>
      </div>
      <div>
        <div className="mb-3"><h3 className="m-0 text-lg font-bold">Stok Menu</h3><p className="mb-0 mt-1 text-sm text-stone-500">Tandai menu habis atau tersedia pada browser ini.</p></div>
        <div className="grid gap-2 sm:grid-cols-2">
          {products.map((product) => {
            const outOfStock = storeSettings.outOfStockIds.includes(Number(product.product_id));
            return <div key={product.product_id} className="flex items-center justify-between gap-3 rounded-xl border border-stone-100 px-3 py-2.5">
              <span className="truncate text-sm font-semibold text-stone-700">{getProductDisplayName(product)}</span>
              <button type="button" onClick={() => onToggleStock(product.product_id)} aria-pressed={outOfStock} className={`shrink-0 rounded-lg px-2.5 py-1.5 text-[11px] font-bold ${outOfStock ? 'bg-red-50 text-red-700 hover:bg-red-100' : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'}`}>
                {outOfStock ? 'Habis · Jadikan tersedia' : 'Tersedia · Tandai habis'}
              </button>
            </div>;
          })}
          {!products.length && <p className="mb-0 text-sm text-stone-500">Menu belum tersedia.</p>}
        </div>
      </div>
    </section>
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{cards.map(({ title, value, icon: Icon, color, note }, index) => <div key={title} className="rounded-2xl bg-white p-5 shadow-card">
      <div className="flex items-start justify-between"><div className={`rounded-xl p-2.5 ${color}`}><Icon size={20} /></div><span className="rounded-full bg-avocado-50 px-2 py-1 text-[10px] font-semibold text-avocado-700">Live</span></div>
      <p className="mb-1 mt-5 text-sm text-stone-500">{title}</p><p className="m-0 text-2xl font-extrabold tracking-tight">{value}</p><p className="mb-0 mt-2 text-xs text-stone-400">{note}</p>
    </div>)}</div>
    <SalesChart transactions={transactions} />
    <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
      <section className="rounded-2xl bg-white p-5 shadow-card sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><h3 className="m-0 text-lg font-bold">Sebaran titik lokasi</h3><p className="mb-0 mt-1 text-xs text-stone-500">Lokasi outlet, kampus, pelanggan, dan peluang baru</p></div>
          <div className="flex flex-wrap gap-x-3 gap-y-2">{Object.entries(typeNames).map(([type, label]) => <span className="flex items-center gap-1.5 text-[10px] text-stone-500" key={type}><i className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: markerColors[type] }} />{label}</span>)}</div>
        </div>
        <LocationsMap locations={dashboard.locations?.length ? dashboard.locations : locations} />
      </section>
      <section className="rounded-2xl bg-white p-5 shadow-card sm:p-6">
        <div className="mb-4 flex items-center justify-between"><div><h3 className="m-0 text-lg font-bold">Transaksi terbaru</h3><p className="mb-0 mt-1 text-xs text-stone-500">Aktivitas penjualan terkini</p></div><ClipboardList className="text-avocado-600" size={20} /></div>
        <div className="space-y-1">{(dashboard.recent || transactions.slice(0, 6)).slice(0, 7).map((item) => <div key={item.transaction_id} className="flex items-center justify-between gap-3 border-b border-stone-100 py-3 last:border-0">
          <div className="flex min-w-0 items-center gap-3"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-mango-50 text-mango-600"><CupSoda size={17} /></span><div className="min-w-0"><p className="m-0 truncate text-sm font-semibold">{item.juice_name || 'Menu dihapus'}</p><p className="m-0 mt-1 truncate text-xs text-stone-400">{item.full_name || 'Pelanggan'} · {dateTime(item.transaction_time)}</p></div></div>
          <div className="shrink-0 text-right"><p className="m-0 text-sm font-bold">{currency(item.total_amount)}</p><p className="m-0 mt-1 text-xs text-stone-400">{item.quantity} item</p></div>
        </div>)}
          {!dashboard.recent?.length && !transactions.length && <p className="py-8 text-center text-sm text-stone-400">Belum ada transaksi.</p>}
        </div>
      </section>
    </div>
  </div>;
}

function PosPage({ products, productImages, qrisImage, storeSettings, users, locations, cartItems, cart, setCart, customerId, setCustomerId, locationId, setLocationId, total, paymentMethod, onPaymentChange, onCheckout, busy, onAddCustomer }) {
  const selectedLocation = locations.find((place) => String(place.location_id) === String(locationId));
  const requiresDelivery = paymentMethod !== 'cash';
  const distance = selectedLocation ? locationDistanceFromOutlet(selectedLocation) : 0;
  const outsideMainDeliveryZone = requiresDelivery && Boolean(selectedLocation) && distance > 20;
  const deliveryFee = requiresDelivery && selectedLocation ? deliveryFeeForDistance(distance) : 0;
  const totalWithDelivery = total + deliveryFee;
  const cartHasOutOfStock = cartItems.some(({ product }) => storeSettings.outOfStockIds.includes(Number(product.product_id)));
  const setQuantity = (id, sizeOption, value) => setCart((current) => {
    const next = { ...current };
    const key = `${id}:${sizeOption}`;
    if (value <= 0) delete next[key];
    else next[key] = value;
    return next;
  });
  return <div className="grid items-start gap-6 xl:grid-cols-[1fr_370px]">
    <section>
      <div className="mb-5 rounded-2xl bg-mango-50 p-5">
        <p className="mb-1 text-sm font-semibold text-avocado-700">Segar dibuat, langsung dinikmati</p>
        <h2 className="m-0 text-xl font-extrabold sm:text-2xl">{slogan}</h2>
        <p className="mb-0 mt-2 text-sm text-stone-600">Jus Buah Segar Rp 8.000 – Rp 14.000 • Siap Antar Sekitar Kampus Pangkalpinang</p>
      </div>
      <div className="mb-5"><h2 className="m-0 text-2xl font-extrabold">Menu jus buah</h2><p className="mb-0 mt-2 text-sm text-stone-500">Pilih ukuran kemasan untuk mulai membuat pesanan.</p></div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{products.map((product) => {
        const details = getFruitDetails(product);
        const outOfStock = storeSettings.outOfStockIds.includes(Number(product.product_id));
        return <article key={product.product_id} className="overflow-hidden rounded-2xl bg-white shadow-card">
        <ProductImage product={product} imageOverrides={productImages} className="aspect-[4/3] w-full" />
        <div className="p-4"><div className="flex items-start justify-between gap-2"><h3 className="m-0 font-bold">{product.juice_name}</h3><span className={`rounded-full px-2 py-1 text-[10px] font-semibold ${outOfStock ? 'bg-red-50 text-red-700' : 'bg-avocado-50 text-avocado-700'}`}>{outOfStock ? 'Habis' : 'Segar'}</span></div>
          <p className="mb-4 mt-2 min-h-10 text-xs leading-5 text-stone-500">{details.description}</p>
          <div className="grid gap-2">
            {Object.entries(packageOptions).map(([sizeOption, option]) => {
              const price = details.prices[sizeOption];
              return <button key={sizeOption} disabled={outOfStock} onClick={() => setQuantity(product.product_id, sizeOption, (cart[`${product.product_id}:${sizeOption}`] || 0) + 1)} className="flex items-center justify-between gap-2 rounded-xl border border-avocado-100 px-3 py-2 text-left transition hover:border-avocado-400 hover:bg-avocado-50 disabled:cursor-not-allowed disabled:opacity-50">
                <span><span className="block text-xs font-semibold text-stone-700">{option.label}</span><span className="block text-sm font-extrabold text-avocado-700">{currency(price)}</span></span>
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-avocado-600 text-white"><Plus size={16} /></span>
              </button>;
            })}
          </div>
        </div>
      </article>;
      })}</div>
    </section>
    <aside className="rounded-2xl bg-white p-5 shadow-card xl:sticky xl:top-24">
      <div className="mb-5 flex items-center justify-between"><div><h3 className="m-0 text-lg font-bold">Pesanan</h3><p className="m-0 mt-1 text-xs text-stone-500">{cartItems.length} jenis menu</p></div><span className="rounded-xl bg-avocado-50 p-2 text-avocado-700"><ShoppingBag size={19} /></span></div>
      <label className="mb-2 block text-xs font-semibold text-stone-600">Pelanggan</label>
      <div className="mb-4 flex gap-2"><select value={customerId} onChange={(event) => setCustomerId(event.target.value)} className="min-w-0 flex-1 rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-avocado-500"><option value="">Pilih pelanggan</option>{users.map((user) => <option value={user.user_id} key={user.user_id}>{user.full_name}</option>)}</select><button type="button" aria-label="Tambah pelanggan baru" title="Tambah pelanggan baru" onClick={onAddCustomer} className="rounded-xl border border-avocado-200 px-3 text-avocado-700 hover:bg-avocado-50"><CirclePlus size={18} /></button></div>
      <label className="mb-2 block text-xs font-semibold text-stone-600">Titik pesanan / pengantaran</label>
      <select value={locationId} onChange={(event) => setLocationId(event.target.value)} className="mb-5 w-full rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-avocado-500"><option value="">Pilih lokasi</option>{locations.map((loc) => <option value={loc.location_id} key={loc.location_id}>{loc.location_name} · {typeNames[loc.location_type]}</option>)}</select>
      {selectedLocation?.latitude != null && selectedLocation?.longitude != null && <a href={googleMapsDirectionsUrl(selectedLocation.latitude, selectedLocation.longitude)} target="_blank" rel="noreferrer" className="-mt-3 mb-4 inline-flex text-xs font-semibold text-avocado-700">Buka Rute di Google Maps</a>}
      {requiresDelivery && selectedLocation && <div className="mb-4 rounded-xl bg-avocado-50 p-3 text-xs">
        <p className="m-0 text-stone-700">Jarak dari outlet: {distance.toFixed(2)} km</p>
        {outsideMainDeliveryZone && <p className="mb-0 mt-2 inline-flex rounded-full bg-orange-100 px-2.5 py-1 font-bold text-orange-800">Pengantaran Jarak Jauh (&gt; 20 km) — Tarif Khusus</p>}
        <p className="mb-0 mt-1 text-stone-700">Ongkir: {currency(deliveryFee)}</p>
      </div>}
      <div className="max-h-64 space-y-3 overflow-y-auto border-y border-stone-100 py-4">
        {!cartItems.length && <p className="py-6 text-center text-sm text-stone-400">Keranjang masih kosong.</p>}
        {cartItems.map(({ product, sizeOption, quantity, unitPrice }) => <div key={`${product.product_id}:${sizeOption}`} className="flex items-center justify-between gap-2">
          <div className="min-w-0"><p className="m-0 truncate text-sm font-semibold">{product.juice_name}</p><p className="m-0 mt-1 text-xs text-stone-400">{packageOptions[sizeOption].label} · {currency(unitPrice)}</p></div>
          <div className="flex items-center gap-2"><button onClick={() => setQuantity(product.product_id, sizeOption, quantity - 1)} className="rounded-lg border border-stone-200 p-1.5" aria-label="Kurangi jumlah"><Minus size={13} /></button><span className="w-5 text-center text-sm font-semibold">{quantity}</span><button onClick={() => setQuantity(product.product_id, sizeOption, quantity + 1)} className="rounded-lg border border-stone-200 p-1.5" aria-label="Tambah jumlah"><Plus size={13} /></button></div>
          <span className="w-20 text-right text-xs font-bold">{currency(unitPrice * quantity)}</span>
        </div>)}
      </div>
      <div className="space-y-2 py-4">
        <div className="flex justify-between text-sm text-stone-500"><span>Subtotal menu</span><span>{currency(total)}</span></div>
        <div className="flex justify-between text-sm text-stone-500"><span>Ongkir</span><span>{currency(deliveryFee)}</span></div>
        <div className="flex justify-between border-t border-stone-100 pt-3"><span className="text-sm text-stone-500">Total pembayaran</span><strong className="text-lg text-avocado-700">{currency(totalWithDelivery)}</strong></div>
      </div>
      <PaymentMethodPicker method={paymentMethod} onChange={onPaymentChange} total={totalWithDelivery} qrisImage={qrisImage} />
      <button disabled={busy || !cartItems.length || !customerId || !selectedLocation || cartHasOutOfStock} onClick={onCheckout} className="flex w-full items-center justify-center gap-2 rounded-xl bg-avocado-600 px-4 py-3 font-semibold text-white hover:bg-avocado-700 disabled:cursor-not-allowed disabled:opacity-50">{busy ? 'Memproses...' : cartHasOutOfStock ? 'Hapus Menu yang Habis' : 'Proses Transaksi'}<ArrowUpRight size={17} /></button>
    </aside>
  </div>;
}

function ProductImage({ product, imageOverrides, className = '', thumbnail = false }) {
  const source = getProductImage(product, imageOverrides);
  const defaultImage = getFruitDetails(product).image;
  const [imageSource, setImageSource] = useState(source);
  const [imageFailed, setImageFailed] = useState(false);
  useEffect(() => {
    setImageSource(source);
    setImageFailed(false);
  }, [source]);
  const isMenuPhoto = imageSource.startsWith('/menu/') && !imageOverrides?.[product.product_id];
  return <div className={`relative overflow-hidden rounded-2xl bg-avocado-50 shadow-card ${className}`}>
    {imageFailed ? <div className="flex h-full w-full items-center justify-center text-5xl" role="img" aria-label={`Ilustrasi ${product.juice_name}`}>🍹</div> : <img
      src={imageSource}
      alt={product.juice_name}
      onError={() => {
        if (imageSource !== defaultImage) setImageSource(defaultImage);
        else if (imageSource !== fallbackJuiceImage) setImageSource(fallbackJuiceImage);
        else setImageFailed(true);
      }}
      className={isMenuPhoto ? `product-menu-photo ${thumbnail ? 'object-cover' : ''}` : 'block h-full w-full object-cover'}
    />}
  </div>;
}

const columns = {
  products: [
    { key: 'juice_name', label: 'Menu', render: (row, imageOverrides) => <div className="flex min-w-48 items-center gap-3"><ProductImage product={row} imageOverrides={imageOverrides} className="h-12 w-14 shrink-0 rounded-lg" thumbnail /><span className="font-semibold text-stone-700">{row.juice_name}</span></div> },
    { key: 'packages', label: 'Pilihan kemasan', render: (row) => <div className="space-y-1 text-xs"><p className="m-0">Cup Reguler · <strong>{currency(getPackagePrice(row, 'regular'))}</strong></p><p className="m-0">Botol / Cup Besar · <strong>{currency(getPackagePrice(row, 'large'))}</strong></p></div> },
    { key: 'description', label: 'Kesegaran', render: (row) => <span className="block min-w-48 text-xs leading-5">{getFruitDetails(row).description}</span> }
  ],
  users: [{ key: 'full_name', label: 'Nama pelanggan' }, { key: 'phone_number', label: 'Nomor WhatsApp / HP' }, { key: 'address', label: 'Alamat' }],
  locations: [{ key: 'location_name', label: 'Nama lokasi' }, { key: 'location_type', label: 'Tipe', format: (value) => typeNames[value] || value }, { key: 'village', label: 'Kelurahan' }, { key: 'sub_district', label: 'Kecamatan' }, { key: 'distance_from_campus_km', label: 'Jarak outlet', render: (row) => `${locationDistanceFromOutlet(row).toFixed(2)} km` }]
};
const titles = { products: 'Data menu jus', users: 'Data pelanggan', locations: 'Titik lokasi geospasial' };

function CrudPage({ kind, data, imageOverrides, onEdit, onDelete, onAdd }) {
  const [filter, setFilter] = useState('');
  const filtered = data.filter((item) => Object.values(item).some((value) => String(value ?? '').toLowerCase().includes(filter.toLowerCase())));
  return <section className="rounded-2xl bg-white p-5 shadow-card sm:p-6">
    <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-center"><div><h2 className="m-0 text-2xl font-extrabold">{titles[kind]}</h2><p className="mb-0 mt-1 text-sm text-stone-500">Tambah, perbarui, dan kelola data FreshPoint Juice.</p></div><button onClick={onAdd} className="flex items-center justify-center gap-2 rounded-xl bg-avocado-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-avocado-700"><Plus size={17} />Tambah data</button></div>
    <div className="relative mb-4 max-w-sm"><Search className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" size={17} /><input value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Cari data..." className="w-full rounded-xl border border-stone-200 py-2.5 pl-10 pr-3 text-sm outline-none focus:border-avocado-500" /></div>
    <div className="overflow-x-auto"><table className="w-full min-w-[640px] border-collapse text-left text-sm"><thead><tr className="border-y border-stone-100 text-xs uppercase tracking-wide text-stone-400">{columns[kind].map((column) => <th className="px-3 py-3 font-semibold" key={column.key}>{column.label}</th>)}<th className="px-3 py-3 text-right font-semibold">Aksi</th></tr></thead>
      <tbody>{filtered.map((row) => <tr key={row[`${kind === 'products' ? 'product' : kind === 'users' ? 'user' : 'location'}_id`]} className="border-b border-stone-100 last:border-0 hover:bg-stone-50/60">{columns[kind].map((column) => <td className="px-3 py-4 text-stone-600" key={column.key}>{column.render ? column.render(row, imageOverrides) : column.format ? column.format(row[column.key]) : row[column.key] || '-'}</td>)}<td className="px-3 py-3"><div className="flex justify-end gap-2"><button onClick={() => onEdit(row)} title="Ubah" className="rounded-lg border border-stone-200 p-2 text-stone-500 hover:border-avocado-300 hover:text-avocado-700"><Edit3 size={15} /></button><button onClick={() => onDelete(row)} title="Hapus" className="rounded-lg border border-stone-200 p-2 text-stone-500 hover:border-red-200 hover:text-red-600"><Trash2 size={15} /></button></div></td></tr>)}</tbody>
    </table>{!filtered.length && <p className="py-10 text-center text-sm text-stone-400">Tidak ada data yang cocok.</p>}</div>
  </section>;
}

function RecordForm({ entity, record, imageOverrides, onClose, onSave }) {
  const [form, setForm] = useState(() => record ? {
    ...record,
    ...(entity === 'products' ? { image_url: imageOverrides?.[record.product_id] || '' } : {})
  } : entity === 'products'
    ? { juice_name: '', price: '' }
    : entity === 'users' ? { full_name: '', phone_number: '', address: '' }
      : { location_name: '', address: '', street_name: '', village: '', sub_district: '', district: 'Pangkalpinang', road_condition: '', distance_from_campus_km: '', latitude: '', longitude: '', location_type: 'POTENTIAL_CUSTOMER' });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [gpsBusy, setGpsBusy] = useState(false);
  function change(key, value) { setForm((current) => ({ ...current, [key]: value })); }
  function updateCoordinates({ latitude, longitude }) {
    setForm((current) => ({
      ...current,
      latitude: latitude.toFixed(6),
      longitude: longitude.toFixed(6),
      distance_from_campus_km: distanceToOutlet(latitude, longitude).toFixed(2)
    }));
  }
  async function useGps() {
    setGpsBusy(true);
    setFormError('');
    try {
      updateCoordinates(await getCurrentPosition());
    } catch (err) {
      setFormError(err.message);
    } finally {
      setGpsBusy(false);
    }
  }
  function readImageFile(event) {
    const [file] = event.target.files || [];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type)) {
      setFormError('Gunakan gambar PNG, JPEG, WebP, atau GIF.');
      return;
    }
    if (file.size > 1024 * 1024) {
      setFormError('Ukuran gambar maksimal 1 MB agar dapat disimpan di browser.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      change('image_url', String(reader.result));
      setFormError('');
    };
    reader.onerror = () => setFormError('File gambar gagal dibaca.');
    reader.readAsDataURL(file);
  }
  const isLocation = entity === 'locations';
  const fields = entity === 'products'
    ? [{ key: 'juice_name', label: 'Nama menu', required: true }, { key: 'price', label: 'Harga acuan (Rp 8.000–12.000)', type: 'number', min: 8000, max: 12000, step: 500, required: true }]
    : entity === 'users'
      ? [{ key: 'full_name', label: 'Nama lengkap', required: true }, { key: 'phone_number', label: 'Nomor WhatsApp / HP', maxLength: 15, required: true }, { key: 'address', label: 'Alamat', textarea: true }]
      : [
        { key: 'location_name', label: 'Nama lokasi', required: true }, { key: 'address', label: 'Alamat lengkap', textarea: true },
        { key: 'street_name', label: 'Nama jalan' }, { key: 'village', label: 'Desa / Kelurahan' },
        { key: 'sub_district', label: 'Kecamatan' }, { key: 'district', label: 'Kabupaten / Kota' },
        { key: 'road_condition', label: 'Kondisi jalan' }, { key: 'distance_from_campus_km', label: 'Jarak dari outlet (km)', type: 'number', min: 0, step: '0.01' },
        { key: 'latitude', label: 'Latitude', type: 'number', step: 'any', required: true },
        { key: 'longitude', label: 'Longitude', type: 'number', step: 'any', required: true }
      ];
  async function submit(event) {
    event.preventDefault();
    setSaving(true); setFormError('');
    try {
      if (entity === 'products' && form.image_url
        && !/^https?:\/\//i.test(form.image_url)
        && !/^data:image\/(?:png|jpe?g|webp|gif);base64,/i.test(form.image_url)) {
        throw new Error('Gunakan URL gambar http(s) atau unggah file gambar yang didukung.');
      }
      const body = isLocation ? { ...form, latitude: Number(form.latitude), longitude: Number(form.longitude) } : form;
      const id = record?.[entity === 'products' ? 'product_id' : entity === 'users' ? 'user_id' : 'location_id'];
      await onSave(entity, body, id);
    } catch (err) { setFormError(err.message); }
    finally { setSaving(false); }
  }
  return <Modal title={`${record ? 'Ubah' : 'Tambah'} ${entity === 'products' ? 'menu' : entity === 'users' ? 'pelanggan' : 'lokasi'}`} onClose={onClose}>
    <form onSubmit={submit} className="space-y-4">
      <div className={isLocation ? 'grid gap-4 sm:grid-cols-2' : 'space-y-4'}>
        {fields.map((field) => <label key={field.key} className={`block ${field.textarea ? 'sm:col-span-2' : ''}`}><span className="mb-1.5 block text-xs font-semibold text-stone-600">{field.label}{field.required && ' *'}</span>
          {field.textarea ? <textarea required={field.required} rows={2} value={form[field.key] || ''} onChange={(event) => change(field.key, event.target.value)} className="w-full rounded-xl border border-stone-200 px-3 py-2.5 text-sm outline-none focus:border-avocado-500" />
            : <input required={field.required} type={field.type || 'text'} min={field.min} max={field.max} maxLength={field.maxLength} step={field.step} value={form[field.key] ?? ''} onChange={(event) => change(field.key, event.target.value)} className="w-full rounded-xl border border-stone-200 px-3 py-2.5 text-sm outline-none focus:border-avocado-500" />}
        </label>)}
      </div>
      {entity === 'products' && <section className="space-y-3 rounded-xl border border-stone-100 bg-stone-50 p-4">
        <h3 className="m-0 text-sm font-bold">Gambar produk</h3>
        <label className="block"><span className="mb-1.5 block text-xs font-semibold text-stone-600">URL gambar (opsional)</span><input type="text" value={form.image_url || ''} onChange={(event) => change('image_url', event.target.value.trim())} placeholder="https://contoh.com/gambar-jus.jpg" className="w-full rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-avocado-500" /></label>
        <label className="block"><span className="mb-1.5 block text-xs font-semibold text-stone-600">Atau unggah dari perangkat (maks. 1 MB)</span><input type="file" accept="image/*" onChange={readImageFile} className="block w-full text-sm text-stone-600 file:mr-3 file:rounded-lg file:border-0 file:bg-avocado-50 file:px-3 file:py-2 file:font-semibold file:text-avocado-700" /></label>
        {form.image_url && <div><p className="mb-1.5 text-xs font-semibold text-stone-600">Pratinjau gambar</p><ProductImage product={{ product_id: record?.product_id || 'preview', juice_name: form.juice_name }} imageOverrides={{ [record?.product_id || 'preview']: form.image_url }} className="h-32 w-full rounded-lg" /> <button type="button" onClick={() => change('image_url', '')} className="mt-2 text-xs font-semibold text-red-600">Hapus gambar kustom</button></div>}
        <p className="m-0 text-[11px] leading-4 text-stone-500">Gambar disimpan per ID produk di localStorage browser ini; kosongkan untuk memakai gambar default.</p>
      </section>}
      {entity === 'products' && <p className="m-0 rounded-xl bg-avocado-50 px-4 py-3 text-xs leading-5 text-avocado-700">Harga checkout mengikuti pilihan Cup Reguler atau Botol / Cup Besar pada menu POS. Harga acuan disimpan pada tabel products yang sudah ada.</p>}
      {isLocation && <><label className="block"><span className="mb-1.5 block text-xs font-semibold text-stone-600">Tipe lokasi *</span><select required value={form.location_type} onChange={(event) => change('location_type', event.target.value)} className="w-full rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-avocado-500">{Object.entries(typeNames).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><button type="button" disabled={gpsBusy} onClick={useGps} className="inline-flex items-center gap-2 rounded-xl bg-avocado-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-avocado-700 disabled:opacity-50"><LocateFixed size={16} />{gpsBusy ? 'Mengambil lokasi...' : '📍 Gunakan Lokasi Saya'}</button><MapPicker value={form} onChange={updateCoordinates} onUseGps={useGps} gpsBusy={gpsBusy} /></>}
      {formError && <p className="m-0 rounded-lg bg-red-50 p-3 text-sm text-red-700">{formError}</p>}
      <div className="flex justify-end gap-2 border-t border-stone-100 pt-4"><button type="button" onClick={onClose} className="rounded-xl border border-stone-200 px-4 py-2.5 text-sm font-semibold text-stone-600">Batal</button><button disabled={saving} className="rounded-xl bg-avocado-600 px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{saving ? 'Menyimpan...' : 'Simpan data'}</button></div>
    </form>
  </Modal>;
}

function HistoryPage({ transactions, paymentRecords, paymentProofs, onViewProof, search, onSearch }) {
  return <section className="rounded-2xl bg-white p-5 shadow-card sm:p-6">
    <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-center"><div><h2 className="m-0 text-2xl font-extrabold">Riwayat transaksi</h2><p className="mb-0 mt-1 text-sm text-stone-500">Maksimal 500 transaksi terbaru dengan detail pelanggan, menu, dan lokasi.</p></div><span className="rounded-xl bg-avocado-50 px-3 py-2 text-xs font-semibold text-avocado-700">{transactions.length} transaksi</span></div>
    <div className="relative mb-4 max-w-sm"><Search className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" size={17} /><input value={search} onChange={(event) => onSearch(event.target.value)} placeholder="Cari ID, pelanggan, menu, lokasi..." className="w-full rounded-xl border border-stone-200 py-2.5 pl-10 pr-3 text-sm outline-none focus:border-avocado-500" /></div>
    <div className="overflow-x-auto"><table className="w-full min-w-[1100px] text-left text-sm"><thead><tr className="border-y border-stone-100 text-xs uppercase tracking-wide text-stone-400">{['ID / Waktu', 'Pelanggan', 'Menu', 'Lokasi', 'Jumlah', 'Total', 'Pembayaran', 'Bukti bayar'].map((head) => <th className="px-3 py-3 font-semibold" key={head}>{head}</th>)}</tr></thead><tbody>{transactions.map((item) => {
      const payment = paymentRecords[item.transaction_id];
      const paymentLabel = paymentMethods.find((method) => method.id === payment?.payment_method)?.label || 'Belum tercatat';
      const proof = getPaymentProofForTransaction(paymentProofs, String(item.transaction_id));
      return <tr key={item.transaction_id} className="border-b border-stone-100 last:border-0"><td className="px-3 py-4"><span className="font-bold text-avocado-700">#{item.transaction_id}</span><p className="m-0 mt-1 text-xs text-stone-400">{dateTime(item.transaction_time)}</p></td><td className="px-3 py-4">{item.full_name || 'Pelanggan dihapus'}</td><td className="px-3 py-4">{item.juice_name || 'Menu dihapus'}</td><td className="px-3 py-4">{item.location_name || 'Lokasi dihapus'}</td><td className="px-3 py-4">{item.quantity}</td><td className="px-3 py-4 font-bold">{currency(item.total_amount)}</td><td className="px-3 py-4"><span>{paymentLabel}</span><p className="m-0 mt-1 text-xs text-stone-500">{payment?.payment_status || 'Status lokal tidak tersedia'}</p></td><td className="px-3 py-4">{proof ? <button type="button" onClick={() => onViewProof(proof)} className="rounded-lg border border-emerald-200 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-50">Lihat Bukti Bayar</button> : <span className="text-xs text-stone-400">Tidak ada</span>}</td></tr>;
    })}</tbody></table>{!transactions.length && <p className="py-10 text-center text-sm text-stone-400">Tidak ada transaksi yang cocok.</p>}</div>
  </section>;
}

function PaymentProofModal({ image, onClose }) {
  return <Modal title="Bukti pembayaran pelanggan" onClose={onClose}>
    <img src={image} alt="Bukti pembayaran yang diunggah pelanggan" className="mx-auto max-h-[70vh] max-w-full rounded-xl border border-stone-200 object-contain" />
    <a href={image} download="bukti-pembayaran-freshpoint" className="mt-4 inline-flex rounded-xl bg-avocado-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-avocado-700">Download Bukti Bayar</a>
  </Modal>;
}

function Receipt({ receipt, onClose }) {
  const paymentLabel = paymentMethods.find((item) => item.id === receipt.payment_method)?.label || 'Belum dipilih';
  return <Modal title="Transaksi berhasil" onClose={onClose}>
    <div className="rounded-2xl bg-avocado-50 p-5">
      <div className="mb-4 flex items-center gap-3"><span className="flex h-11 w-11 items-center justify-center rounded-full bg-avocado-600 text-white"><Check size={23} /></span><div><h3 className="m-0 font-bold">Terima kasih!</h3><p className="m-0 mt-1 text-xs text-stone-500">Pesanan sudah tercatat di sistem.</p></div></div>
      <div className="space-y-2 border-t border-avocado-100 pt-4">{receipt.items.map((item, index) => <div key={`${item.product_id}:${item.size_option}:${index}`} className="flex justify-between gap-4 text-sm"><span>{item.juice_name} · {packageOptions[item.size_option]?.label || item.size_option} × {item.quantity}</span><span className="font-semibold">{currency(item.total_amount)}</span></div>)}</div>
      <div className="mt-4 flex justify-between border-t border-avocado-100 pt-4 text-base font-extrabold"><span>Total</span><span className="text-avocado-700">{currency(receipt.total_amount)}</span></div>
      <p className="mb-0 mt-3 text-sm"><strong>Metode pembayaran:</strong> {paymentLabel}</p>
      <p className="mb-0 mt-1 text-xs text-stone-600"><strong>Status:</strong> {receipt.payment_status}</p>
      <p className="mb-0 mt-3 text-xs text-stone-500">{receipt.customer} · {receipt.location}</p>
      <p className="mb-0 mt-1 text-xs text-stone-500">{dateTime(receipt.transaction_time)}</p>
    </div>
    <button onClick={onClose} className="mt-5 w-full rounded-xl bg-avocado-600 py-3 font-semibold text-white hover:bg-avocado-700">Selesai</button>
  </Modal>;
}

export default App;
