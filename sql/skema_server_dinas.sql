CREATE DATABASE IF NOT EXISTS db_server_dinas
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE db_server_dinas;

CREATE TABLE IF NOT EXISTS endpoint_server (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  nama_aplikasi VARCHAR(120) NOT NULL,
  kode_layanan VARCHAR(32) NOT NULL,
  url_endpoint VARCHAR(255) NOT NULL,
  batas_waktu_ms INT UNSIGNED NOT NULL DEFAULT 3000,
  batas_lambat_ms INT UNSIGNED NOT NULL DEFAULT 1000,
  aktif TINYINT(1) NOT NULL DEFAULT 1,
  dibuat_pada TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  diperbarui_pada TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_url_endpoint (url_endpoint),
  KEY idx_kode_layanan (kode_layanan)
);

CREATE TABLE IF NOT EXISTS riwayat_probe_http (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  endpoint_id INT UNSIGNED NOT NULL,
  status_http SMALLINT UNSIGNED NULL,
  latensi_ms INT UNSIGNED NULL,
  sisa_hari_sertifikat INT NULL,
  tingkat_keparahan ENUM('Normal', 'Waspada Lambat', 'Gangguan Kritis') NOT NULL,
  pesan_galat VARCHAR(255) NULL,
  diperiksa_pada TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_endpoint_waktu (endpoint_id, diperiksa_pada),
  CONSTRAINT fk_probe_endpoint
    FOREIGN KEY (endpoint_id) REFERENCES endpoint_server (id)
    ON DELETE CASCADE
);

INSERT INTO endpoint_server (nama_aplikasi, kode_layanan, url_endpoint, batas_waktu_ms, batas_lambat_ms, aktif)
VALUES
  ('Portal PPID Kota', 'SRV-PPID-PUB', 'https://ppid.pemda.internal/api/status', 3000, 1000, 1),
  ('Portal Informasi Layanan Publik', 'SRV-PPID-PUB', 'https://informasi.pemda.internal/health', 3000, 1000, 1),
  ('SIAKAD Dinas Pendidikan', 'SRV-DIK-INT', 'http://10.20.12.15:8080/healthz', 2500, 900, 1),
  ('Portal Dapodik Daerah', 'SRV-DIK-INT', 'https://dapodik.diknas.internal/ping', 3000, 1200, 1),
  ('API Layanan Kependudukan', 'SRV-DUK-API', 'https://dukcapil-api.pemda.internal/v1/health', 2500, 800, 1),
  ('API Verifikasi NIK OPD', 'SRV-DUK-API', 'http://10.20.18.40:8090/status', 2000, 800, 1),
  ('API Pajak Daerah', 'SRV-PJK-API', 'https://pajak-api.pemda.internal/health', 2500, 850, 1),
  ('Portal Perizinan Terpadu', 'SRV-IZN-PUB', 'https://perizinan.pemda.internal/status', 3000, 1100, 1);
