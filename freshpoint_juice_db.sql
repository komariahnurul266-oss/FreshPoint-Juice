-- phpMyAdmin SQL Dump
-- version 5.2.3
-- https://www.phpmyadmin.net/
--
-- Host: localhost:3306
-- Generation Time: Nov 03, 2026 at 12:22 PM
-- Server version: 8.4.3
-- PHP Version: 8.3.33

SET SQL_MODE = "NO_AUTO_VALUE_ON_ZERO";
START TRANSACTION;
SET time_zone = "+00:00";


/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!40101 SET NAMES utf8mb4 */;

--
-- Database: `freshpoint_juice_db`
--

-- --------------------------------------------------------

--
-- Table structure for table `geospatial_locations`
--

CREATE TABLE `geospatial_locations` (
  `location_id` int NOT NULL,
  `location_name` varchar(100) NOT NULL,
  `address` text,
  `street_name` varchar(100) DEFAULT NULL,
  `village` varchar(50) DEFAULT NULL,
  `sub_district` varchar(50) DEFAULT NULL,
  `district` varchar(50) DEFAULT NULL,
  `road_condition` varchar(50) DEFAULT NULL,
  `distance_from_campus_km` decimal(5,2) DEFAULT NULL,
  `coordinates` point NOT NULL SRID 4326,
  `location_type` enum('BUSINESS','CAMPUS','CUSTOMER','POTENTIAL_CUSTOMER') NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Dumping data for table `geospatial_locations`
--

INSERT INTO `geospatial_locations` (`location_id`, `location_name`, `address`, `street_name`, `village`, `sub_district`, `district`, `road_condition`, `distance_from_campus_km`, `coordinates`, `location_type`) VALUES
(1, 'FreshPoint Juice Utama', 'Jl. Kampus Utama No. 1', 'Jl. Kampus Utama', 'Kel. Air Itam', 'Bukit Intan', 'Pangkalpinang', 'Mulus', 0.20, 0xe61000000101000000ae9ffeb3e6875a4077f700dd971301c0, 'BUSINESS'),
(2, 'Kampus Universitas', 'Jl. Perguruan Tinggi', 'Jl. Perguruan Tinggi', 'Kel. Air Itam', 'Bukit Intan', 'Pangkalpinang', 'Mulus', 0.00, 0xe610000001010000000e2db29def875a4014ae47e17a1401c0, 'CAMPUS'),
(3, 'Rumah Budi (Pelanggan)', 'Jl. Merdeka No. 10', 'Jl. Merdeka', 'Kel. Rawa Bangun', 'Rangkui', 'Pangkalpinang', 'Sedang', 1.50, 0xe61000000101000000d06053e751885a401f85eb51b81e01c0, 'CUSTOMER');

-- --------------------------------------------------------

--
-- Table structure for table `products`
--

CREATE TABLE `products` (
  `product_id` int NOT NULL,
  `juice_name` varchar(100) NOT NULL,
  `price` decimal(10,2) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Dumping data for table `products`
--

INSERT INTO `products` (`product_id`, `juice_name`, `price`) VALUES
(1, 'Jus Mangga Harum Manis', 11000.00),
(2, 'Jus Alpukat Kocok', 12000.00),
(3, 'Jus Jeruk Peras', 9000.00),
(4, 'Jus Melon Madu', 10000.00),
(5, 'Jus Semangka Segar', 8000.00),
(6, 'Jus Mangga Harum Manis', 11000.00),
(7, 'Jus Alpukat Kocok', 12000.00),
(8, 'Jus Jeruk Peras', 9000.00),
(9, 'Jus Melon Madu', 10000.00),
(10, 'Jus Semangka Segar', 8000.00),
(11, 'Jus Mangga Harum Manis', 11000.00),
(12, 'Jus Alpukat Kocok', 12000.00),
(13, 'Jus Jeruk Peras', 9000.00),
(14, 'Jus Melon Madu', 10000.00),
(15, 'Jus Semangka Segar', 8000.00);

-- --------------------------------------------------------

--
-- Table structure for table `transactions`
--

CREATE TABLE `transactions` (
  `transaction_id` int NOT NULL,
  `user_id` int DEFAULT NULL,
  `product_id` int DEFAULT NULL,
  `location_id` int DEFAULT NULL,
  `quantity` int NOT NULL,
  `total_amount` decimal(10,2) NOT NULL,
  `transaction_time` timestamp NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- --------------------------------------------------------

--
-- Table structure for table `users`
--

CREATE TABLE `users` (
  `user_id` int NOT NULL,
  `full_name` varchar(100) NOT NULL,
  `phone_number` varchar(15) DEFAULT NULL,
  `address` text,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

--
-- Dumping data for table `users`
--

INSERT INTO `users` (`user_id`, `full_name`, `phone_number`, `address`, `created_at`) VALUES
(1, 'Budi Santoso', '081234567890', 'Jl. Merdeka No. 10, Dekat Kampus', '2026-11-03 12:11:50'),
(2, 'Siti Aminah', '085678901234', 'Jl. Melati No. 5, Komplek Asrama', '2026-11-03 12:11:50'),
(3, 'Budi Santoso', '081234567890', 'Jl. Merdeka No. 10, Dekat Kampus', '2026-11-03 12:12:54'),
(4, 'Siti Aminah', '085678901234', 'Jl. Melati No. 5, Komplek Asrama', '2026-11-03 12:12:54'),
(5, 'Budi Santoso', '081234567890', 'Jl. Merdeka No. 10, Dekat Kampus', '2026-11-03 12:15:09'),
(6, 'Siti Aminah', '085678901234', 'Jl. Melati No. 5, Komplek Asrama', '2026-11-03 12:15:09');

--
-- Indexes for dumped tables
--

--
-- Indexes for table `geospatial_locations`
--
ALTER TABLE `geospatial_locations`
  ADD PRIMARY KEY (`location_id`);

--
-- Indexes for table `products`
--
ALTER TABLE `products`
  ADD PRIMARY KEY (`product_id`);

--
-- Indexes for table `transactions`
--
ALTER TABLE `transactions`
  ADD PRIMARY KEY (`transaction_id`),
  ADD KEY `user_id` (`user_id`),
  ADD KEY `product_id` (`product_id`),
  ADD KEY `location_id` (`location_id`);

--
-- Indexes for table `users`
--
ALTER TABLE `users`
  ADD PRIMARY KEY (`user_id`);

--
-- AUTO_INCREMENT for dumped tables
--

--
-- AUTO_INCREMENT for table `geospatial_locations`
--
ALTER TABLE `geospatial_locations`
  MODIFY `location_id` int NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=4;

--
-- AUTO_INCREMENT for table `products`
--
ALTER TABLE `products`
  MODIFY `product_id` int NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=16;

--
-- AUTO_INCREMENT for table `transactions`
--
ALTER TABLE `transactions`
  MODIFY `transaction_id` int NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `users`
--
ALTER TABLE `users`
  MODIFY `user_id` int NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=7;

--
-- Constraints for dumped tables
--

--
-- Constraints for table `transactions`
--
ALTER TABLE `transactions`
  ADD CONSTRAINT `transactions_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`),
  ADD CONSTRAINT `transactions_ibfk_2` FOREIGN KEY (`product_id`) REFERENCES `products` (`product_id`),
  ADD CONSTRAINT `transactions_ibfk_3` FOREIGN KEY (`location_id`) REFERENCES `geospatial_locations` (`location_id`);
COMMIT;

/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
