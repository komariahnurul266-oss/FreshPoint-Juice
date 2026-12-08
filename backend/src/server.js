import express from 'express';
import cors from 'cors';
import 'dotenv/config';
import pool from './db.js';

const app = express();
const port = Number(process.env.PORT || 5000);
const frontendOrigins = ['http://localhost:5173', 'http://127.0.0.1:5173'];
const locationTypes = ['BUSINESS', 'CAMPUS', 'CUSTOMER', 'POTENTIAL_CUSTOMER'];
const ORIGIN_LAT = -2.1316;
const ORIGIN_LNG = 106.1169;
const outletCoordinates = { latitude: ORIGIN_LAT, longitude: ORIGIN_LNG };
const canonicalProducts = [
  { fruit: 'alpukat', juice_name: 'Jus Alpukat Kocok', price: 12000 },
  { fruit: 'jeruk', juice_name: 'Jus Jeruk Peras', price: 9000 },
  { fruit: 'mangga', juice_name: 'Jus Mangga Harum Manis', price: 11000 },
  { fruit: 'melon', juice_name: 'Jus Melon Madu', price: 10000 },
  { fruit: 'semangka', juice_name: 'Jus Semangka Segar', price: 8000 }
];

app.use(cors({ origin: frontendOrigins }));
app.use(express.json({ limit: '2mb' }));

async function synchronizeCanonicalProducts() {
  for (const product of canonicalProducts) {
    const pattern = `%${product.fruit}%`;
    const [existing] = await pool.execute(
      'SELECT product_id FROM products WHERE LOWER(juice_name) LIKE ? ORDER BY product_id',
      [pattern]
    );
    if (existing.length) {
      await pool.execute(
        'UPDATE products SET juice_name = ?, price = ? WHERE LOWER(juice_name) LIKE ?',
        [product.juice_name, product.price, pattern]
      );
    } else {
      await pool.execute(
        'INSERT INTO products (juice_name, price) VALUES (?, ?)',
        [product.juice_name, product.price]
      );
    }
  }
}

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function positiveId(value, label) {
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1) throw httpError(400, `${label} tidak valid.`);
  return id;
}

function distanceToOutlet(latitude, longitude) {
  if (!isValidCoordinate(latitude, longitude)) return 0;
  const radians = (degrees) => degrees * Math.PI / 180;
  const lat1 = radians(outletCoordinates.latitude);
  const lat2 = radians(latitude);
  const deltaLatitude = lat2 - lat1;
  const deltaLongitude = radians(longitude - outletCoordinates.longitude);
  const haversine = Math.sin(deltaLatitude / 2) ** 2
    + Math.cos(lat1) * Math.cos(lat2) * Math.sin(deltaLongitude / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
}

function isValidCoordinate(latitude, longitude) {
  return Number.isFinite(latitude) && Number.isFinite(longitude)
    && latitude >= -90 && latitude <= 90
    && longitude >= -180 && longitude <= 180
    && (latitude !== 0 || longitude !== 0);
}

function deliveryFeeForDistance(distance) {
  const numericDistance = Math.max(0, Number(distance) || 0);
  return Math.min(3000 + Math.ceil(numericDistance) * 2000, 15000);
}

function packagePrice(product, sizeOption) {
  const regular = Number(product.price) || 8000;
  return sizeOption === 'large' ? regular + 2000 : regular;
}

function parseLocation(body) {
  const latitude = Number(body.latitude);
  const longitude = Number(body.longitude);
  const distance = body.distance_from_campus_km === '' || body.distance_from_campus_km == null
    ? null : Number(body.distance_from_campus_km);
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
    throw httpError(400, 'Latitude harus berada di antara -90 dan 90.');
  }
  if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    throw httpError(400, 'Longitude harus berada di antara -180 dan 180.');
  }
  if (distance !== null && (!Number.isFinite(distance) || distance < 0 || distance > 999.99)) {
    throw httpError(400, 'Jarak dari outlet harus berupa angka antara 0 dan 999,99 km.');
  }
  if (!locationTypes.includes(body.location_type)) {
    throw httpError(400, 'Tipe lokasi tidak valid.');
  }
  return {
    location_name: String(body.location_name || '').trim(),
    address: body.address || null,
    street_name: body.street_name || null,
    village: body.village || null,
    sub_district: body.sub_district || null,
    district: body.district || null,
    road_condition: body.road_condition || null,
    distance_from_campus_km: distance,
    latitude,
    longitude,
    location_type: body.location_type
  };
}

function locationSelect() {
  return `SELECT location_id, location_name, address, street_name, village, sub_district,
    district, road_condition, distance_from_campus_km,
    ST_Y(coordinates) AS latitude, ST_X(coordinates) AS longitude, location_type
    FROM geospatial_locations`;
}

app.get('/api/health', async (_req, res, next) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', database: 'connected' });
  } catch (error) {
    next(error);
  }
});

app.get('/api/products', async (_req, res, next) => {
  try {
    await synchronizeCanonicalProducts();
    const [rows] = await pool.query('SELECT product_id, juice_name, price FROM products ORDER BY product_id');
    const seenFruits = new Set();
    const products = rows.filter((product) => {
      const fruit = canonicalProducts.find((item) => product.juice_name.toLocaleLowerCase('id-ID').includes(item.fruit))?.fruit;
      if (!fruit) return true;
      if (seenFruits.has(fruit)) return false;
      seenFruits.add(fruit);
      return true;
    }).sort((left, right) => {
      const leftIndex = canonicalProducts.findIndex((item) => left.juice_name.toLocaleLowerCase('id-ID').includes(item.fruit));
      const rightIndex = canonicalProducts.findIndex((item) => right.juice_name.toLocaleLowerCase('id-ID').includes(item.fruit));
      if (leftIndex < 0 || rightIndex < 0) return leftIndex < 0 ? 1 : -1;
      return leftIndex - rightIndex;
    });
    res.json(products);
  } catch (error) { next(error); }
});

app.post('/api/products', async (req, res, next) => {
  try {
    const name = String(req.body.juice_name || '').trim();
    const price = Number(req.body.price);
    if (!name || !Number.isFinite(price) || price < 8000 || price > 12000) {
      throw httpError(400, 'Nama menu wajib diisi dan harga harus berada di antara Rp 8.000 dan Rp 12.000.');
    }
    const [result] = await pool.execute('INSERT INTO products (juice_name, price) VALUES (?, ?)', [name, price]);
    res.status(201).json({ product_id: result.insertId, juice_name: name, price });
  } catch (error) { next(error); }
});

app.put('/api/products/:id', async (req, res, next) => {
  try {
    const id = positiveId(req.params.id, 'ID menu');
    const name = String(req.body.juice_name || '').trim();
    const price = Number(req.body.price);
    if (!name || !Number.isFinite(price) || price < 8000 || price > 12000) {
      throw httpError(400, 'Nama menu wajib diisi dan harga harus berada di antara Rp 8.000 dan Rp 12.000.');
    }
    const [result] = await pool.execute('UPDATE products SET juice_name = ?, price = ? WHERE product_id = ?', [name, price, id]);
    if (!result.affectedRows) {
      const [[existing]] = await pool.execute('SELECT product_id FROM products WHERE product_id = ?', [id]);
      if (!existing) throw httpError(404, 'Menu tidak ditemukan.');
    }
    res.json({ product_id: id, juice_name: name, price });
  } catch (error) { next(error); }
});

app.delete('/api/products/:id', async (req, res, next) => {
  try {
    const id = positiveId(req.params.id, 'ID menu');
    const [result] = await pool.execute('DELETE FROM products WHERE product_id = ?', [id]);
    if (!result.affectedRows) throw httpError(404, 'Menu tidak ditemukan.');
    res.status(204).end();
  } catch (error) { next(error); }
});

app.get('/api/users', async (_req, res, next) => {
  try {
    const [rows] = await pool.query('SELECT user_id, full_name, phone_number, address, created_at FROM users ORDER BY full_name');
    res.json(rows);
  } catch (error) { next(error); }
});

app.post('/api/users', async (req, res, next) => {
  try {
    const name = String(req.body.full_name || '').trim();
    const phone = String(req.body.phone_number || '').trim();
    if (!name || !phone || phone.length > 15) throw httpError(400, 'Nama dan nomor telepon (maks. 15 karakter) wajib diisi.');
    const [result] = await pool.execute('INSERT INTO users (full_name, phone_number, address) VALUES (?, ?, ?)', [name, phone, req.body.address || null]);
    res.status(201).json({ user_id: result.insertId, full_name: name, phone_number: phone, address: req.body.address || null });
  } catch (error) { next(error); }
});

app.put('/api/users/:id', async (req, res, next) => {
  try {
    const id = positiveId(req.params.id, 'ID pelanggan');
    const name = String(req.body.full_name || '').trim();
    const phone = String(req.body.phone_number || '').trim();
    if (!name || !phone || phone.length > 15) throw httpError(400, 'Nama dan nomor telepon (maks. 15 karakter) wajib diisi.');
    const [result] = await pool.execute('UPDATE users SET full_name = ?, phone_number = ?, address = ? WHERE user_id = ?', [name, phone, req.body.address || null, id]);
    if (!result.affectedRows) {
      const [[existing]] = await pool.execute('SELECT user_id FROM users WHERE user_id = ?', [id]);
      if (!existing) throw httpError(404, 'Pelanggan tidak ditemukan.');
    }
    res.json({ user_id: id, full_name: name, phone_number: phone, address: req.body.address || null });
  } catch (error) { next(error); }
});

app.delete('/api/users/:id', async (req, res, next) => {
  try {
    const id = positiveId(req.params.id, 'ID pelanggan');
    const [result] = await pool.execute('DELETE FROM users WHERE user_id = ?', [id]);
    if (!result.affectedRows) throw httpError(404, 'Pelanggan tidak ditemukan.');
    res.status(204).end();
  } catch (error) { next(error); }
});

app.get('/api/locations', async (_req, res, next) => {
  try {
    const [rows] = await pool.query(`${locationSelect()} ORDER BY location_name`);
    res.json(rows);
  } catch (error) { next(error); }
});

app.post('/api/locations', async (req, res, next) => {
  try {
    const location = parseLocation(req.body);
    if (!location.location_name) throw httpError(400, 'Nama lokasi wajib diisi.');
    const [result] = await pool.execute(
      `INSERT INTO geospatial_locations
       (location_name, address, street_name, village, sub_district, district, road_condition,
        distance_from_campus_km, coordinates, location_type)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ST_GeomFromText(?, 4326, 'axis-order=long-lat'), ?)`,
      [location.location_name, location.address, location.street_name, location.village, location.sub_district,
        location.district, location.road_condition, location.distance_from_campus_km,
        `POINT(${location.longitude} ${location.latitude})`, location.location_type]
    );
    res.status(201).json({ location_id: result.insertId, ...location });
  } catch (error) { next(error); }
});

app.put('/api/locations/:id', async (req, res, next) => {
  try {
    const id = positiveId(req.params.id, 'ID lokasi');
    const location = parseLocation(req.body);
    if (!location.location_name) throw httpError(400, 'Nama lokasi wajib diisi.');
    const [result] = await pool.execute(
      `UPDATE geospatial_locations SET location_name = ?, address = ?, street_name = ?, village = ?,
       sub_district = ?, district = ?, road_condition = ?, distance_from_campus_km = ?,
       coordinates = ST_GeomFromText(?, 4326, 'axis-order=long-lat'), location_type = ?
       WHERE location_id = ?`,
      [location.location_name, location.address, location.street_name, location.village, location.sub_district,
        location.district, location.road_condition, location.distance_from_campus_km,
        `POINT(${location.longitude} ${location.latitude})`, location.location_type, id]
    );
    if (!result.affectedRows) {
      const [[existing]] = await pool.execute('SELECT location_id FROM geospatial_locations WHERE location_id = ?', [id]);
      if (!existing) throw httpError(404, 'Lokasi tidak ditemukan.');
    }
    res.json({ location_id: id, ...location });
  } catch (error) { next(error); }
});

app.delete('/api/locations/:id', async (req, res, next) => {
  try {
    const id = positiveId(req.params.id, 'ID lokasi');
    const [result] = await pool.execute('DELETE FROM geospatial_locations WHERE location_id = ?', [id]);
    if (!result.affectedRows) throw httpError(404, 'Lokasi tidak ditemukan.');
    res.status(204).end();
  } catch (error) { next(error); }
});

const transactionQuery = `SELECT t.transaction_id, t.user_id, t.product_id, t.location_id,
  t.quantity, t.total_amount, t.transaction_time, u.full_name, p.juice_name,
  g.location_name
  FROM transactions t
  LEFT JOIN users u ON u.user_id = t.user_id
  LEFT JOIN products p ON p.product_id = t.product_id
  LEFT JOIN geospatial_locations g ON g.location_id = t.location_id`;

app.get('/api/transactions', async (req, res, next) => {
  try {
    const search = String(req.query.search || '').trim();
    const userIdValue = String(req.query.user_id || '').trim();
    const filters = [];
    const params = [];
    if (userIdValue) {
      filters.push('t.user_id = ?');
      params.push(positiveId(userIdValue, 'ID pelanggan'));
    }
    if (search) {
      filters.push(`(u.full_name LIKE ? OR p.juice_name LIKE ? OR g.location_name LIKE ?
        OR CAST(t.transaction_id AS CHAR) LIKE ?)`);
      params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
    }
    const resultLimit = userIdValue ? '' : 'LIMIT 500';
    const [rows] = await pool.execute(
      `${transactionQuery}
       ${filters.length ? `WHERE ${filters.join(' AND ')}` : ''}
       ORDER BY t.transaction_time DESC ${resultLimit}`,
      params
    );
    res.json(rows);
  } catch (error) { next(error); }
});

app.post('/api/transactions', async (req, res, next) => {
  let connection;
  let transactionStarted = false;
  try {
    connection = await pool.getConnection();
    const userId = positiveId(req.body.user_id, 'Pelanggan');
    const locationId = positiveId(req.body.location_id, 'Lokasi');
    const items = req.body.items;
    if (!Array.isArray(items) || items.length === 0) throw httpError(400, 'Keranjang masih kosong.');
    const normalized = items.map((item) => ({
      productId: positiveId(item.product_id, 'Menu'),
      quantity: Number(item.quantity),
      sizeOption: item.size_option || 'regular'
    }));
    if (normalized.some((item) => !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 1000)) {
      throw httpError(400, 'Jumlah menu harus berupa bilangan bulat antara 1 dan 1000.');
    }
    if (normalized.some((item) => !['regular', 'large'].includes(item.sizeOption))) {
      throw httpError(400, 'Ukuran kemasan tidak valid.');
    }
    await connection.beginTransaction();
    transactionStarted = true;
    const [[user]] = await connection.execute('SELECT user_id, full_name FROM users WHERE user_id = ?', [userId]);
    const [[location]] = await connection.execute(
      'SELECT location_id, location_name, distance_from_campus_km, ST_Y(coordinates) AS latitude, ST_X(coordinates) AS longitude FROM geospatial_locations WHERE location_id = ?',
      [locationId]
    );
    if (!user || !location) throw httpError(400, 'Pelanggan atau lokasi tidak ditemukan.');
    const latitude = Number(location.latitude);
    const longitude = Number(location.longitude);
    const storedDistance = Math.max(0, Number(location.distance_from_campus_km) || 0);
    const distance = isValidCoordinate(latitude, longitude)
      ? distanceToOutlet(latitude, longitude) : storedDistance;
    const deliveryRequested = req.body.include_delivery_fee === true;
    const deliveryFee = deliveryRequested ? deliveryFeeForDistance(distance) : 0;

    const productIds = [...new Set(normalized.map((item) => item.productId))];
    const [products] = await connection.query('SELECT product_id, juice_name, price FROM products WHERE product_id IN (?)', [productIds]);
    const productMap = new Map(products.map((product) => [product.product_id, product]));
    if (productMap.size !== productIds.length) throw httpError(400, 'Satu atau lebih menu tidak ditemukan.');

    const receiptItems = [];
    let totalAmount = 0;
    for (const item of normalized) {
      const product = productMap.get(item.productId);
      const unitPrice = packagePrice(product, item.sizeOption);
      const lineTotal = Number((unitPrice * item.quantity).toFixed(2));
      receiptItems.push({ transaction_id: null, product_id: item.productId, juice_name: product.juice_name, size_option: item.sizeOption, price: unitPrice, quantity: item.quantity, total_amount: lineTotal });
      totalAmount += lineTotal;
    }
    for (let index = 0; index < normalized.length; index += 1) {
      const item = normalized[index];
      const receiptItem = receiptItems[index];
      const lineAmountWithDelivery = Number((
        receiptItem.total_amount
        + (index === 0 ? deliveryFee : 0)
      ).toFixed(2));
      const [insertResult] = await connection.execute(
        'INSERT INTO transactions (user_id, product_id, location_id, quantity, total_amount) VALUES (?, ?, ?, ?, ?)',
        [userId, item.productId, locationId, item.quantity, lineAmountWithDelivery]
      );
      receiptItem.transaction_id = insertResult.insertId;
    }
    await connection.commit();
    transactionStarted = false;
    res.status(201).json({
      message: 'Transaksi berhasil disimpan.',
      customer: user.full_name,
      location: location.location_name,
      items: receiptItems,
      subtotal_amount: Number(totalAmount.toFixed(2)),
      delivery_fee: deliveryFee,
      total_amount: Number((totalAmount + deliveryFee).toFixed(2)),
      transaction_time: new Date().toISOString()
    });
  } catch (error) {
    if (connection && transactionStarted) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        next(rollbackError);
        return;
      }
    }
    next(error);
  } finally {
    if (connection) connection.release();
  }
});

app.get('/api/dashboard', async (_req, res, next) => {
  try {
    const [[stats]] = await pool.query(`SELECT
      COALESCE((SELECT SUM(total_amount) FROM transactions), 0) AS total_revenue,
      (SELECT COUNT(*) FROM transactions) AS total_transactions,
      (SELECT COUNT(*) FROM users) AS total_customers,
      (SELECT COUNT(*) FROM geospatial_locations) AS total_locations`);
    const [recent] = await pool.query(`${transactionQuery} ORDER BY t.transaction_time DESC LIMIT 8`);
    const [locations] = await pool.query(`${locationSelect()} ORDER BY location_name`);
    res.json({ stats, recent, locations });
  } catch (error) { next(error); }
});

app.use((error, _req, res, _next) => {
  const status = error.status || (error.code === 'ER_DUP_ENTRY' ? 409 : 500);
  if (status >= 500) console.error(error);
  res.status(status).json({ error: status === 500 ? 'Terjadi kesalahan pada server.' : error.message });
});

app.listen(port, () => {
  console.log(`FreshPoint Juice API berjalan di http://localhost:${port}`);
});
