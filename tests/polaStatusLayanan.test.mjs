import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {
  evaluasiStatusLayanan,
  petakanEndpointDatabase,
  terjemahkanKodeLayanan,
  validasiKodeLayanan,
  validasiUrlEndpoint
} from '../src/utils/polaStatusLayanan.ts';
import { ujiEndpointHttp } from '../src/services/httpProbeService.ts';
import { ServerRepository } from '../src/repositories/serverRepository.ts';

describe('Penerjemahan kode layanan dan status HTTP server dinas', () => {
  it('1. memetakan kode SRV-PPID-PUB dengan HTTP 200 cepat menjadi Normal', () => {
    const hasil = evaluasiStatusLayanan({
      kodeLayanan: 'srv-ppid-pub',
      statusHttp: 200,
      latensiMs: 145,
      sisaHariSertifikat: 120
    });

    assert.equal(hasil.kodeLayanan, 'SRV-PPID-PUB');
    assert.equal(hasil.zonaAkses, 'Publik');
    assert.equal(hasil.kategoriHttp, 'Sukses (2xx)');
    assert.equal(hasil.tingkatKeparahan, 'Normal');
  });

  it('2. menandai layanan SRV-DIK-INT yang melampaui ambang latensi sebagai Waspada Lambat', () => {
    const hasil = evaluasiStatusLayanan({
      kodeLayanan: 'SRV-DIK-INT',
      statusHttp: 200,
      latensiMs: 1650,
      sisaHariSertifikat: null,
      batasLambatMs: 900
    });

    assert.equal(hasil.zonaAkses, 'Internal');
    assert.equal(hasil.tingkatKeparahan, 'Waspada Lambat');
    assert.match(hasil.prosedurEskalasi, /Admin Aplikasi Dinas Pendidikan/);
  });

  it('3. menandai sertifikat TLS yang tersisa 10 hari sebagai Waspada Lambat', () => {
    const hasil = evaluasiStatusLayanan({
      kodeLayanan: 'SRV-PPID-PUB',
      statusHttp: 200,
      latensiMs: 180,
      sisaHariSertifikat: 10
    });

    assert.equal(hasil.tingkatKeparahan, 'Waspada Lambat');
    assert.match(hasil.prosedurEskalasi, /sertifikat TLS/);
  });

  it('4. memetakan HTTP 503 pada SRV-DUK-API menjadi Gangguan Kritis', () => {
    const hasil = evaluasiStatusLayanan({
      kodeLayanan: 'SRV-DUK-API',
      statusHttp: 503,
      latensiMs: 210,
      sisaHariSertifikat: 60
    });

    assert.equal(hasil.prioritasLayanan, 'Kritis');
    assert.equal(hasil.kategoriHttp, 'Galat Server (5xx)');
    assert.equal(hasil.tingkatKeparahan, 'Gangguan Kritis');
    assert.match(hasil.prosedurEskalasi, /Tim Integrasi Data Kependudukan/);
  });

  it('5. menandai endpoint tidak terjangkau atau sertifikat kedaluwarsa sebagai Gangguan Kritis', () => {
    const gagalKoneksi = evaluasiStatusLayanan({
      kodeLayanan: 'SRV-PJK-API',
      statusHttp: null,
      latensiMs: null,
      sisaHariSertifikat: null,
      pesanGalat: 'ECONNREFUSED'
    });
    assert.equal(gagalKoneksi.tingkatKeparahan, 'Gangguan Kritis');

    const certHabis = evaluasiStatusLayanan({
      kodeLayanan: 'SRV-DIK-INT',
      statusHttp: 200,
      latensiMs: 110,
      sisaHariSertifikat: 0
    });
    assert.equal(certHabis.tingkatKeparahan, 'Gangguan Kritis');
  });

  it('6. menolak URL non-HTTP, kode layanan tidak baku, dan status HTTP di luar rentang', () => {
    assert.throws(() => validasiUrlEndpoint('ftp://10.20.1.5/file'), RangeError);
    assert.throws(() => validasiKodeLayanan('LAYANAN-UMUM'), RangeError);
    assert.throws(
      () =>
        evaluasiStatusLayanan({
          kodeLayanan: 'SRV-PPID-PUB',
          statusHttp: 999,
          latensiMs: 100,
          sisaHariSertifikat: null
        }),
      RangeError
    );
  });

  it('7. menguji HTTP probe nyata ke peladen lokal dan menyimpan riwayat ke repositori memori', async () => {
    let statusBalasan = 200;
    const peladenUji = http.createServer((_req, res) => {
      res.writeHead(statusBalasan, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: statusBalasan === 200 }));
    });

    await new Promise((resolve) => peladenUji.listen(0, '127.0.0.1', resolve));
    const alamat = peladenUji.address();
    assert.ok(alamat && typeof alamat === 'object');
    const urlLokal = `http://127.0.0.1:${alamat.port}/health`;

    try {
      const repositori = new ServerRepository();
      assert.equal(repositori.dapatkanModePenyimpanan(), 'memori');

      const baru = await repositori.tambahEndpoint({
        namaAplikasi: 'Layanan Uji Lokal',
        kodeLayanan: 'SRV-DUK-API',
        urlEndpoint: urlLokal,
        batasWaktuMs: 1500,
        batasLambatMs: 800
      });
      assert.equal(baru.profil.prioritasLayanan, 'Kritis');

      const hasilOk = await ujiEndpointHttp(baru.id, baru.urlEndpoint, baru.batasWaktuMs);
      assert.equal(hasilOk.statusHttp, 200);
      assert.equal(hasilOk.pesanGalat, null);
      const catatanOk = await repositori.simpanHasilProbe(baru, hasilOk);
      assert.equal(catatanOk.tingkatKeparahan, 'Normal');

      statusBalasan = 503;
      const hasilGagal = await ujiEndpointHttp(baru.id, baru.urlEndpoint, baru.batasWaktuMs);
      assert.equal(hasilGagal.statusHttp, 503);
      const catatanGagal = await repositori.simpanHasilProbe(baru, hasilGagal);
      assert.equal(catatanGagal.tingkatKeparahan, 'Gangguan Kritis');

      const ringkasan = await repositori.ringkasanGangguan();
      assert.equal(ringkasan.totalEndpoint, 9);
      assert.equal(ringkasan.jumlahGangguanKritis, 1);
      assert.equal(ringkasan.totalRiwayatProbe, 2);
    } finally {
      await new Promise((resolve) => peladenUji.close(resolve));
    }
  });

  it('8. memperkaya baris endpoint database dengan profil instansi pemda', () => {
    const terpetakan = petakanEndpointDatabase({
      id: 4,
      namaAplikasi: 'Portal Dapodik Daerah',
      kodeLayanan: 'SRV-DIK-INT',
      urlEndpoint: 'https://dapodik.diknas.internal/ping',
      batasWaktuMs: 3000,
      batasLambatMs: 1200,
      aktif: true,
      dibuatPada: '2026-12-01T00:00:00.000Z',
      diperbaruiPada: '2026-12-01T00:00:00.000Z'
    });

    const profilLangsung = terjemahkanKodeLayanan('SRV-DIK-INT');
    assert.deepEqual(terpetakan.profil, profilLangsung);
  });

  it('9. menandai status Waspada Lambat saat latensi melampaui batas wajar namun HTTP 200', () => {
    const lambat = evaluasiStatusLayanan({
      kodeLayanan: 'SRV-PPID-PUB',
      statusHttp: 200,
      latensiMs: 1850,
      batasLambatMs: 1000,
      sisaHariSertifikat: 45
    });
    assert.equal(lambat.tingkatKeparahan, 'Waspada Lambat');
  });
});
