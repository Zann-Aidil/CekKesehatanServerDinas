import type { Pool, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import type {
  CatatanRiwayatProbe,
  EndpointServerBaris,
  EndpointServerTerpetakan,
  HasilProbeHttp,
  MasukanEndpointServer,
  RingkasanGangguanDinas,
  TingkatKeparahan
} from '../types/serverDinas.ts';
import {
  evaluasiStatusLayanan,
  petakanEndpointDatabase,
  validasiKodeLayanan,
  validasiUrlEndpoint
} from '../utils/polaStatusLayanan.ts';

interface BarisMysqlEndpoint extends RowDataPacket {
  id: number;
  nama_aplikasi: string;
  kode_layanan: string;
  url_endpoint: string;
  batas_waktu_ms: number;
  batas_lambat_ms: number;
  aktif: number;
  dibuat_pada: Date | string;
  diperbarui_pada: Date | string;
}

interface BarisMysqlRiwayat extends RowDataPacket {
  id: number;
  endpoint_id: number;
  status_http: number | null;
  latensi_ms: number | null;
  sisa_hari_sertifikat: number | null;
  tingkat_keparahan: TingkatKeparahan;
  pesan_galat: string | null;
  diperiksa_pada: Date | string;
}

const DATA_AWAL_MEMORI: Array<Omit<EndpointServerBaris, 'id' | 'dibuatPada' | 'diperbaruiPada'>> = [
  {
    namaAplikasi: 'Portal PPID Kota',
    kodeLayanan: 'SRV-PPID-PUB',
    urlEndpoint: 'https://ppid.pemda.internal/api/status',
    batasWaktuMs: 3000,
    batasLambatMs: 1000,
    aktif: true
  },
  {
    namaAplikasi: 'Portal Informasi Layanan Publik',
    kodeLayanan: 'SRV-PPID-PUB',
    urlEndpoint: 'https://informasi.pemda.internal/health',
    batasWaktuMs: 3000,
    batasLambatMs: 1000,
    aktif: true
  },
  {
    namaAplikasi: 'SIAKAD Dinas Pendidikan',
    kodeLayanan: 'SRV-DIK-INT',
    urlEndpoint: 'http://10.20.12.15:8080/healthz',
    batasWaktuMs: 2500,
    batasLambatMs: 900,
    aktif: true
  },
  {
    namaAplikasi: 'Portal Dapodik Daerah',
    kodeLayanan: 'SRV-DIK-INT',
    urlEndpoint: 'https://dapodik.diknas.internal/ping',
    batasWaktuMs: 3000,
    batasLambatMs: 1200,
    aktif: true
  },
  {
    namaAplikasi: 'API Layanan Kependudukan',
    kodeLayanan: 'SRV-DUK-API',
    urlEndpoint: 'https://dukcapil-api.pemda.internal/v1/health',
    batasWaktuMs: 2500,
    batasLambatMs: 800,
    aktif: true
  },
  {
    namaAplikasi: 'API Verifikasi NIK OPD',
    kodeLayanan: 'SRV-DUK-API',
    urlEndpoint: 'http://10.20.18.40:8090/status',
    batasWaktuMs: 2000,
    batasLambatMs: 800,
    aktif: true
  },
  {
    namaAplikasi: 'API Pajak Daerah',
    kodeLayanan: 'SRV-PJK-API',
    urlEndpoint: 'https://pajak-api.pemda.internal/health',
    batasWaktuMs: 2500,
    batasLambatMs: 850,
    aktif: true
  },
  {
    namaAplikasi: 'Portal Perizinan Terpadu',
    kodeLayanan: 'SRV-IZN-PUB',
    urlEndpoint: 'https://perizinan.pemda.internal/status',
    batasWaktuMs: 3000,
    batasLambatMs: 1100,
    aktif: true
  }
];

function konversiBarisMysql(row: BarisMysqlEndpoint): EndpointServerBaris {
  return {
    id: Number(row.id),
    namaAplikasi: row.nama_aplikasi,
    kodeLayanan: row.kode_layanan,
    urlEndpoint: row.url_endpoint,
    batasWaktuMs: Number(row.batas_waktu_ms),
    batasLambatMs: Number(row.batas_lambat_ms),
    aktif: Boolean(row.aktif),
    dibuatPada: new Date(row.dibuat_pada).toISOString(),
    diperbaruiPada: new Date(row.diperbarui_pada).toISOString()
  };
}

export class ServerRepository {
  private pool: Pool | null = null;
  private modeMemori = true;
  private memoriEndpoint: EndpointServerBaris[] = [];
  private memoriRiwayat: CatatanRiwayatProbe[] = [];
  private urutanEndpointId = 1;
  private urutanRiwayatId = 1;

  constructor() {
    this.isiBenihMemori();
  }

  private isiBenihMemori(): void {
    const waktu = new Date().toISOString();
    this.memoriEndpoint = DATA_AWAL_MEMORI.map((item) => ({
      ...item,
      id: this.urutanEndpointId++,
      dibuatPada: waktu,
      diperbaruiPada: waktu
    }));
  }

  async inisialisasi(): Promise<'mysql' | 'memori'> {
    const host = process.env.MYSQL_HOST || '127.0.0.1';
    const port = Number(process.env.MYSQL_PORT || 3306);
    const user = process.env.MYSQL_USER || 'root';
    const password = process.env.MYSQL_PASSWORD || '';
    const database = process.env.MYSQL_DATABASE || 'db_server_dinas';

    try {
      const mysql = await import('mysql2/promise');
      this.pool = mysql.createPool({
        host,
        port,
        user,
        password,
        database,
        waitForConnections: true,
        connectionLimit: 5,
        connectTimeout: 2000
      });
      await this.pool.query('SELECT 1');
      this.modeMemori = false;
      return 'mysql';
    } catch {
      // Layanan tetap aktif memakai cadangan memori saat MySQL belum berjalan atau paket belum terpasang.
      if (this.pool) {
        await this.pool.end().catch(() => undefined);
        this.pool = null;
      }
      this.modeMemori = true;
      return 'memori';
    }
  }

  dapatkanModePenyimpanan(): 'mysql' | 'memori' {
    return this.modeMemori || !this.pool ? 'memori' : 'mysql';
  }

  async daftarSemuaEndpoint(): Promise<EndpointServerTerpetakan[]> {
    if (this.dapatkanModePenyimpanan() === 'memori') {
      return this.memoriEndpoint.map(petakanEndpointDatabase);
    }

    const [rows] = await this.pool!.query<BarisMysqlEndpoint[]>(
      'SELECT * FROM endpoint_server ORDER BY id ASC'
    );
    return rows.map((row) => petakanEndpointDatabase(konversiBarisMysql(row)));
  }

  async cariEndpointById(id: number): Promise<EndpointServerTerpetakan | null> {
    if (this.dapatkanModePenyimpanan() === 'memori') {
      const ditemukan = this.memoriEndpoint.find((item) => item.id === id);
      return ditemukan ? petakanEndpointDatabase(ditemukan) : null;
    }

    const [rows] = await this.pool!.query<BarisMysqlEndpoint[]>(
      'SELECT * FROM endpoint_server WHERE id = ?',
      [id]
    );
    if (rows.length === 0) {
      return null;
    }
    return petakanEndpointDatabase(konversiBarisMysql(rows[0]));
  }

  async tambahEndpoint(masukan: MasukanEndpointServer): Promise<EndpointServerTerpetakan> {
    const kodeLayanan = validasiKodeLayanan(masukan.kodeLayanan);
    const urlEndpoint = validasiUrlEndpoint(masukan.urlEndpoint);
    const batasWaktuMs = masukan.batasWaktuMs ?? 3000;
    const batasLambatMs = masukan.batasLambatMs ?? 1000;
    const aktif = masukan.aktif ?? true;

    if (this.dapatkanModePenyimpanan() === 'memori') {
      const duplikat = this.memoriEndpoint.some((item) => item.urlEndpoint === urlEndpoint);
      if (duplikat) {
        throw new Error(`Endpoint ${urlEndpoint} sudah terdaftar`);
      }

      const sekarang = new Date().toISOString();
      const baru: EndpointServerBaris = {
        id: this.urutanEndpointId++,
        namaAplikasi: masukan.namaAplikasi.trim(),
        kodeLayanan,
        urlEndpoint,
        batasWaktuMs,
        batasLambatMs,
        aktif,
        dibuatPada: sekarang,
        diperbaruiPada: sekarang
      };
      this.memoriEndpoint.push(baru);
      return petakanEndpointDatabase(baru);
    }

    const [hasil] = await this.pool!.query<ResultSetHeader>(
      `INSERT INTO endpoint_server
        (nama_aplikasi, kode_layanan, url_endpoint, batas_waktu_ms, batas_lambat_ms, aktif)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        masukan.namaAplikasi.trim(),
        kodeLayanan,
        urlEndpoint,
        batasWaktuMs,
        batasLambatMs,
        aktif ? 1 : 0
      ]
    );

    const tersimpan = await this.cariEndpointById(hasil.insertId);
    if (!tersimpan) {
      throw new Error('Gagal membaca data endpoint yang baru disimpan');
    }
    return tersimpan;
  }

  async perbaruiEndpoint(
    id: number,
    pembaruan: Partial<MasukanEndpointServer>
  ): Promise<EndpointServerTerpetakan | null> {
    const ada = await this.cariEndpointById(id);
    if (!ada) {
      return null;
    }

    const namaAplikasi = pembaruan.namaAplikasi ? pembaruan.namaAplikasi.trim() : ada.namaAplikasi;
    const kodeLayanan = pembaruan.kodeLayanan
      ? validasiKodeLayanan(pembaruan.kodeLayanan)
      : ada.kodeLayanan;
    const urlEndpoint = pembaruan.urlEndpoint
      ? validasiUrlEndpoint(pembaruan.urlEndpoint)
      : ada.urlEndpoint;
    const batasWaktuMs = pembaruan.batasWaktuMs ?? ada.batasWaktuMs;
    const batasLambatMs = pembaruan.batasLambatMs ?? ada.batasLambatMs;
    const aktif = pembaruan.aktif !== undefined ? pembaruan.aktif : ada.aktif;

    if (this.dapatkanModePenyimpanan() === 'memori') {
      const indeks = this.memoriEndpoint.findIndex((item) => item.id === id);
      const barisBaru: EndpointServerBaris = {
        ...this.memoriEndpoint[indeks],
        namaAplikasi,
        kodeLayanan,
        urlEndpoint,
        batasWaktuMs,
        batasLambatMs,
        aktif,
        diperbaruiPada: new Date().toISOString()
      };
      this.memoriEndpoint[indeks] = barisBaru;
      return petakanEndpointDatabase(barisBaru);
    }

    await this.pool!.query(
      `UPDATE endpoint_server
       SET nama_aplikasi = ?, kode_layanan = ?, url_endpoint = ?,
           batas_waktu_ms = ?, batas_lambat_ms = ?, aktif = ?
       WHERE id = ?`,
      [namaAplikasi, kodeLayanan, urlEndpoint, batasWaktuMs, batasLambatMs, aktif ? 1 : 0, id]
    );
    return this.cariEndpointById(id);
  }

  async hapusEndpoint(id: number): Promise<boolean> {
    if (this.dapatkanModePenyimpanan() === 'memori') {
      const sebelum = this.memoriEndpoint.length;
      this.memoriEndpoint = this.memoriEndpoint.filter((item) => item.id !== id);
      this.memoriRiwayat = this.memoriRiwayat.filter((item) => item.endpointId !== id);
      return this.memoriEndpoint.length < sebelum;
    }

    const [hasil] = await this.pool!.query<ResultSetHeader>(
      'DELETE FROM endpoint_server WHERE id = ?',
      [id]
    );
    return hasil.affectedRows > 0;
  }

  async simpanHasilProbe(
    target: EndpointServerTerpetakan,
    hasil: HasilProbeHttp
  ): Promise<CatatanRiwayatProbe> {
    const evaluasi = evaluasiStatusLayanan({
      kodeLayanan: target.kodeLayanan,
      statusHttp: hasil.statusHttp,
      latensiMs: hasil.latensiMs,
      sisaHariSertifikat: hasil.sisaHariSertifikat,
      batasLambatMs: target.batasLambatMs,
      pesanGalat: hasil.pesanGalat
    });

    if (this.dapatkanModePenyimpanan() === 'memori') {
      const catatan: CatatanRiwayatProbe = {
        ...hasil,
        id: this.urutanRiwayatId++,
        tingkatKeparahan: evaluasi.tingkatKeparahan,
        prosedurEskalasi: evaluasi.prosedurEskalasi
      };
      this.memoriRiwayat.unshift(catatan);
      return catatan;
    }

    const [insert] = await this.pool!.query<ResultSetHeader>(
      `INSERT INTO riwayat_probe_http
        (endpoint_id, status_http, latensi_ms, sisa_hari_sertifikat, tingkat_keparahan, pesan_galat)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        hasil.endpointId,
        hasil.statusHttp,
        hasil.latensiMs,
        hasil.sisaHariSertifikat,
        evaluasi.tingkatKeparahan,
        hasil.pesanGalat
      ]
    );

    return {
      ...hasil,
      id: insert.insertId,
      tingkatKeparahan: evaluasi.tingkatKeparahan,
      prosedurEskalasi: evaluasi.prosedurEskalasi
    };
  }

  async daftarRiwayatProbe(batas = 25): Promise<CatatanRiwayatProbe[]> {
    if (this.dapatkanModePenyimpanan() === 'memori') {
      return this.memoriRiwayat.slice(0, batas);
    }

    const [rows] = await this.pool!.query<BarisMysqlRiwayat[]>(
      `SELECT r.*, e.url_endpoint, e.kode_layanan, e.batas_lambat_ms
       FROM riwayat_probe_http r
       JOIN endpoint_server e ON e.id = r.endpoint_id
       ORDER BY r.id DESC
       LIMIT ?`,
      [batas]
    );

    return rows.map((row) => {
      const kodeLayanan = String(row.kode_layanan || 'SRV-PPID-PUB');
      const batasLambatMs = Number(row.batas_lambat_ms || 1000);
      const evaluasi = evaluasiStatusLayanan({
        kodeLayanan,
        statusHttp: row.status_http !== null ? Number(row.status_http) : null,
        latensiMs: row.latensi_ms !== null ? Number(row.latensi_ms) : null,
        sisaHariSertifikat: row.sisa_hari_sertifikat !== null ? Number(row.sisa_hari_sertifikat) : null,
        batasLambatMs,
        pesanGalat: row.pesan_galat
      });
      return {
        id: Number(row.id),
        endpointId: Number(row.endpoint_id),
        urlEndpoint: String(row.url_endpoint || ''),
        statusHttp: row.status_http !== null ? Number(row.status_http) : null,
        latensiMs: row.latensi_ms !== null ? Number(row.latensi_ms) : null,
        sisaHariSertifikat: row.sisa_hari_sertifikat !== null ? Number(row.sisa_hari_sertifikat) : null,
        kedaluwarsaSertifikatPada: null,
        pesanGalat: row.pesan_galat,
        diperiksaPada: new Date(row.diperiksa_pada).toISOString(),
        tingkatKeparahan: row.tingkat_keparahan,
        prosedurEskalasi: evaluasi.prosedurEskalasi
      };
    });
  }

  async ringkasanGangguan(): Promise<RingkasanGangguanDinas> {
    const daftarEndpoint = await this.daftarSemuaEndpoint();
    const riwayat = await this.daftarRiwayatProbe(200);

    const statusTerbaruPerEndpoint = new Map<number, TingkatKeparahan>();
    for (const item of riwayat) {
      if (!statusTerbaruPerEndpoint.has(item.endpointId)) {
        statusTerbaruPerEndpoint.set(item.endpointId, item.tingkatKeparahan);
      }
    }

    let jumlahNormal = 0;
    let jumlahWaspadaLambat = 0;
    let jumlahGangguanKritis = 0;

    for (const keparahan of statusTerbaruPerEndpoint.values()) {
      if (keparahan === 'Normal') {
        jumlahNormal += 1;
      } else if (keparahan === 'Waspada Lambat') {
        jumlahWaspadaLambat += 1;
      } else {
        jumlahGangguanKritis += 1;
      }
    }

    return {
      totalEndpoint: daftarEndpoint.length,
      endpointAktif: daftarEndpoint.filter((item) => item.aktif).length,
      jumlahNormal,
      jumlahWaspadaLambat,
      jumlahGangguanKritis,
      totalRiwayatProbe: riwayat.length
    };
  }
}
