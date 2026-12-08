CREATE DATABASE IF NOT EXISTS freshpoint_juice_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_0900_ai_ci;

USE freshpoint_juice_db;

CREATE TABLE IF NOT EXISTS users (
  user_id INT AUTO_INCREMENT PRIMARY KEY,
  full_name VARCHAR(100) NOT NULL,
  phone_number VARCHAR(15) NOT NULL,
  address TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS products (
  product_id INT AUTO_INCREMENT PRIMARY KEY,
  juice_name VARCHAR(100) NOT NULL,
  price DECIMAL(10,2) NOT NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS geospatial_locations (
  location_id INT AUTO_INCREMENT PRIMARY KEY,
  location_name VARCHAR(100) NOT NULL,
  address TEXT,
  street_name VARCHAR(100),
  village VARCHAR(50),
  sub_district VARCHAR(50),
  district VARCHAR(50),
  road_condition VARCHAR(50),
  distance_from_campus_km DECIMAL(5,2),
  coordinates POINT NOT NULL SRID 4326,
  location_type ENUM('BUSINESS', 'CAMPUS', 'CUSTOMER', 'POTENTIAL_CUSTOMER') NOT NULL,
  SPATIAL INDEX (coordinates)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS transactions (
  transaction_id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT,
  product_id INT,
  location_id INT,
  quantity INT NOT NULL,
  total_amount DECIMAL(10,2) NOT NULL,
  transaction_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_transactions_time (transaction_time),
  CONSTRAINT fk_transactions_user FOREIGN KEY (user_id) REFERENCES users(user_id)
    ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT fk_transactions_product FOREIGN KEY (product_id) REFERENCES products(product_id)
    ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT fk_transactions_location FOREIGN KEY (location_id) REFERENCES geospatial_locations(location_id)
    ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB;

INSERT IGNORE INTO users (user_id, full_name, phone_number, address) VALUES
  (1, 'Budi Santoso', '081234567890', 'Jl. Merdeka, Rangkui, Pangkalpinang'),
  (2, 'Siti Aminah', '085678901234', 'Air Itam, Bukit Intan, Pangkalpinang'),
  (3, 'Rizky Pratama', '082177665544', 'Jl. Depati Hamzah, Pangkalpinang');

INSERT IGNORE INTO products (product_id, juice_name, price) VALUES
  (1, 'Jus Mangga Harum Manis', 11000.00),
  (2, 'Jus Alpukat Kocok', 12000.00),
  (3, 'Jus Jeruk Peras', 9000.00),
  (4, 'Jus Melon Madu', 10000.00),
  (5, 'Jus Semangka Segar', 8000.00);

INSERT IGNORE INTO geospatial_locations
  (location_id, location_name, address, street_name, village, sub_district, district,
   road_condition, distance_from_campus_km, coordinates, location_type)
VALUES
  (1, 'FreshPoint Juice - Outlet Air Itam', 'Jl. Kampus Terpadu, Air Itam, Pangkalpinang',
   'Jl. Kampus Terpadu', 'Air Itam', 'Bukit Intan', 'Pangkalpinang', 'Baik', 0.25,
   ST_GeomFromText('POINT(106.1234 -2.1346)', 4326, 'axis-order=long-lat'), 'BUSINESS'),
  (2, 'Universitas Bangka Belitung', 'Balun Ijuk, Merawang, Bangka',
   'Jl. Kampus Terpadu', 'Balun Ijuk', 'Merawang', 'Bangka', 'Baik', 0.00,
   ST_GeomFromText('POINT(106.0758 -2.0712)', 4326, 'axis-order=long-lat'), 'CAMPUS'),
  (3, 'Rumah Budi Santoso', 'Jl. Merdeka, Rangkui, Pangkalpinang',
   'Jl. Merdeka', 'Rawa Bangun', 'Rangkui', 'Pangkalpinang', 'Sedang', 3.40,
   ST_GeomFromText('POINT(106.1097 -2.1310)', 4326, 'axis-order=long-lat'), 'CUSTOMER'),
  (4, 'Area kos mahasiswa Air Itam', 'Kawasan kos sekitar Air Itam, Pangkalpinang',
   'Jl. Depati Hamzah', 'Air Itam', 'Bukit Intan', 'Pangkalpinang', 'Baik', 1.10,
   ST_GeomFromText('POINT(106.1305 -2.1455)', 4326, 'axis-order=long-lat'), 'POTENTIAL_CUSTOMER');

INSERT IGNORE INTO transactions (transaction_id, user_id, product_id, location_id, quantity, total_amount, transaction_time)
VALUES
  (1, 1, 1, 3, 2, 20000.00, CURRENT_TIMESTAMP - INTERVAL 2 HOUR),
  (2, 2, 3, 1, 1, 8000.00, CURRENT_TIMESTAMP - INTERVAL 1 HOUR),
  (3, 3, 2, 4, 1, 12000.00, CURRENT_TIMESTAMP - INTERVAL 30 MINUTE);
