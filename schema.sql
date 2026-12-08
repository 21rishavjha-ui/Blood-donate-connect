-- Blood Donate Connect — Normalized MySQL Schema & Seed Data
CREATE DATABASE IF NOT EXISTS blood_donate_connect
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE blood_donate_connect;

-- 1. Donors Table
CREATE TABLE IF NOT EXISTS donors (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  age INT NOT NULL DEFAULT 25,
  blood_group ENUM('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-') NOT NULL,
  locality VARCHAR(100) NOT NULL,
  phone VARCHAR(25) NOT NULL,
  verified BOOLEAN NOT NULL DEFAULT TRUE,
  last_donation_date DATE NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 2. Blood Banks Table
CREATE TABLE IF NOT EXISTS blood_banks (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  address VARCHAR(255) NOT NULL,
  contact VARCHAR(30) NOT NULL,
  last_updated VARCHAR(40) NOT NULL DEFAULT 'Just now',
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- 3. Normalized Blood Inventory Table (1 row per bank + blood_group)
CREATE TABLE IF NOT EXISTS blood_inventory (
  id INT AUTO_INCREMENT PRIMARY KEY,
  bank_id INT NOT NULL,
  blood_group ENUM('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-') NOT NULL,
  units INT NOT NULL DEFAULT 0,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_bank_blood_group (bank_id, blood_group),
  CONSTRAINT fk_inventory_bank
    FOREIGN KEY (bank_id) REFERENCES blood_banks(id)
    ON DELETE CASCADE
);

-- 4. Emergency SOS Requests Table
CREATE TABLE IF NOT EXISTS emergency_requests (
  id INT AUTO_INCREMENT PRIMARY KEY,
  patient_name VARCHAR(120) NOT NULL,
  blood_group ENUM('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-') NOT NULL,
  units INT NOT NULL,
  hospital VARCHAR(200) NOT NULL,
  urgency VARCHAR(60) NOT NULL,
  contact VARCHAR(30) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 5. Per-Hospital Admin Accounts Table
CREATE TABLE IF NOT EXISTS hospital_admins (
  id INT AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(160) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  hospital_id INT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_admin_hospital
    FOREIGN KEY (hospital_id) REFERENCES blood_banks(id)
    ON DELETE CASCADE
);

-- ============================================================
-- SEED DATA
-- ============================================================

INSERT INTO donors (name, age, blood_group, locality, phone, verified, last_donation_date) VALUES
  ('Aarav Sharma', 28, 'O-', 'KR Puram', '+91 98450 11223', TRUE, '2026-08-10'),
  ('Priya Nair', 24, 'A+', 'Whitefield', '+91 98451 22334', TRUE, NULL),
  ('Rohan Deshmukh', 31, 'B+', 'Indiranagar', '+91 98452 33445', TRUE, '2026-11-20'),
  ('Sneha Kulkarni', 27, 'O+', 'Marathahalli', '+91 98453 44556', TRUE, '2026-07-22'),
  ('Vikramaditya Rao', 35, 'AB+', 'Hebbal', '+91 98454 55667', FALSE, '2026-06-15'),
  ('Meera Krishnan', 29, 'A-', 'Electronic City', '+91 98455 66778', TRUE, '2026-10-15'),
  ('Karthik Reddy', 23, 'O-', 'Whitefield', '+91 98456 77889', TRUE, NULL),
  ('Ananya Chatterjee', 30, 'B-', 'KR Puram', '+91 98457 88990', TRUE, '2026-09-01'),
  ('Siddharth Menon', 33, 'AB-', 'Indiranagar', '+91 98458 99001', TRUE, '2026-11-02'),
  ('Divya Hegde', 26, 'O+', 'Hebbal', '+91 98459 10112', FALSE, '2026-05-19'),
  ('Arjun Malhotra', 34, 'A+', 'Marathahalli', '+91 98460 21223', TRUE, '2026-10-28'),
  ('Nandini Iyer', 25, 'B+', 'Electronic City', '+91 98461 32334', TRUE, '2026-08-28'),
  ('Kabir Verma', 29, 'O-', 'Indiranagar', '+91 98462 43445', TRUE, '2026-04-03'),
  ('Pooja Bhatia', 22, 'A-', 'KR Puram', '+91 98463 54556', TRUE, NULL);

INSERT INTO blood_banks (id, name, address, contact, last_updated) VALUES
  (1, 'Manipal Hospital Blood Bank - KR Puram', 'Old Madras Rd, KR Puram, Bengaluru 560016', '+91 80 2502 4444', 'Today, 12:05 AM'),
  (2, 'Sri Sathya Sai Blood Center - Whitefield', 'EPIP Area, Whitefield, Bengaluru 560066', '+91 80 2841 1500', 'Today, 11:48 PM'),
  (3, 'Lions Blood Bank - Indiranagar', '100 Feet Rd, HAL 2nd Stage, Indiranagar, Bengaluru 560038', '+91 80 2528 7766', 'Today, 11:30 PM'),
  (4, 'Kempegowda Community Blood Bank - Hebbal', 'Bellary Rd, Hebbal Kempapura, Bengaluru 560024', '+91 80 2362 9100', 'Today, 11:15 PM');

INSERT INTO blood_inventory (bank_id, blood_group, units) VALUES
  -- Bank 1: Manipal Hospital Blood Bank - KR Puram
  (1, 'A+', 9), (1, 'A-', 3), (1, 'B+', 12), (1, 'B-', 2), (1, 'AB+', 6), (1, 'AB-', 1), (1, 'O+', 8), (1, 'O-', 0),
  -- Bank 2: Sri Sathya Sai Blood Center - Whitefield
  (2, 'A+', 14), (2, 'A-', 6), (2, 'B+', 7), (2, 'B-', 4), (2, 'AB+', 5), (2, 'AB-', 2), (2, 'O+', 11), (2, 'O-', 3),
  -- Bank 3: Lions Blood Bank - Indiranagar
  (3, 'A+', 5), (3, 'A-', 1), (3, 'B+', 9), (3, 'B-', 3), (3, 'AB+', 4), (3, 'AB-', 0), (3, 'O+', 6), (3, 'O-', 2),
  -- Bank 4: Kempegowda Community Blood Bank - Hebbal
  (4, 'A+', 7), (4, 'A-', 2), (4, 'B+', 4), (4, 'B-', 1), (4, 'AB+', 8), (4, 'AB-', 3), (4, 'O+', 10), (4, 'O-', 1);

INSERT INTO emergency_requests (patient_name, blood_group, units, hospital, urgency, contact, is_active) VALUES
  ('Emergency ICU Case', 'O-', 2, 'Manipal Hospital, KR Puram', 'Critical - Within 2 Hours', '+91 80 2502 4444', TRUE);
