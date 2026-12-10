import { pathToFileURL } from 'node:url';
import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import { ServerRepository } from './repositories/serverRepository.ts';
import { ujiBanyakEndpointHttp, ujiEndpointHttp } from './services/httpProbeService.ts';
import { evaluasiStatusLayanan } from './utils/polaStatusLayanan.ts';

const PORT_APP = Number(process.env.PORT || 3090);

export function buatAplikasi(repositori: ServerRepository) {
  const app = express();
  app.use(express.json());

  app.get('/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      layanan: 'cek-kesehatan-server-dinas',
      penyimpanan: repositori.dapatkanModePenyimpanan()
    });
  });

  app.get('/api/endpoints', async (_req: Request, res: Response) => {
    try {
      const daftar = await repositori.daftarSemuaEndpoint();
      res.json({ jumlah: daftar.length, data: daftar });
    } catch (err) {
      res.status(500).json({ pesan: (err as Error).message });
    }
  });

  app.get('/api/endpoints/:id', async (req: Request, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ pesan: 'Parameter id endpoint tidak valid' });
      return;
    }

    const endpoint = await repositori.cariEndpointById(id);
    if (!endpoint) {
      res.status(404).json({ pesan: `Endpoint dengan id ${id} tidak ditemukan` });
      return;
    }
    res.json({ data: endpoint });
  });

  app.post('/api/endpoints', async (req: Request, res: Response) => {
    const { namaAplikasi, kodeLayanan, urlEndpoint, batasWaktuMs, batasLambatMs, aktif } =
      req.body ?? {};
    if (!namaAplikasi || !kodeLayanan || !urlEndpoint) {
      res.status(400).json({
        pesan: 'Bidang namaAplikasi, kodeLayanan, dan urlEndpoint wajib diisi'
      });
      return;
    }

    try {
      const tersimpan = await repositori.tambahEndpoint({
        namaAplikasi: String(namaAplikasi),
        kodeLayanan: String(kodeLayanan),
        urlEndpoint: String(urlEndpoint),
        batasWaktuMs: batasWaktuMs !== undefined ? Number(batasWaktuMs) : undefined,
        batasLambatMs: batasLambatMs !== undefined ? Number(batasLambatMs) : undefined,
        aktif: aktif !== undefined ? Boolean(aktif) : undefined
      });
      res.status(201).json({ data: tersimpan });
    } catch (err) {
      const status = err instanceof RangeError ? 400 : 409;
      res.status(status).json({ pesan: (err as Error).message });
    }
  });

  app.put('/api/endpoints/:id', async (req: Request, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ pesan: 'Parameter id endpoint tidak valid' });
      return;
    }

    try {
      const diperbarui = await repositori.perbaruiEndpoint(id, req.body ?? {});
      if (!diperbarui) {
        res.status(404).json({ pesan: `Endpoint dengan id ${id} tidak ditemukan` });
        return;
      }
      res.json({ data: diperbarui });
    } catch (err) {
      res.status(400).json({ pesan: (err as Error).message });
    }
  });

  app.delete('/api/endpoints/:id', async (req: Request, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ pesan: 'Parameter id endpoint tidak valid' });
      return;
    }

    const terhapus = await repositori.hapusEndpoint(id);
    if (!terhapus) {
      res.status(404).json({ pesan: `Endpoint dengan id ${id} tidak ditemukan` });
      return;
    }
    res.json({ pesan: 'Endpoint server berhasil dihapus', id });
  });

  app.post('/api/endpoints/:id/probe', async (req: Request, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ pesan: 'Parameter id endpoint tidak valid' });
      return;
    }

    const endpoint = await repositori.cariEndpointById(id);
    if (!endpoint) {
      res.status(404).json({ pesan: `Endpoint dengan id ${id} tidak ditemukan` });
      return;
    }

    const hasil = await ujiEndpointHttp(endpoint.id, endpoint.urlEndpoint, endpoint.batasWaktuMs);
    const riwayat = await repositori.simpanHasilProbe(endpoint, hasil);
    res.json({ endpoint, riwayat });
  });

  app.post('/api/probe-batch', async (_req: Request, res: Response) => {
    const daftar = await repositori.daftarSemuaEndpoint();
    const aktif = daftar.filter((item) => item.aktif);
    const hasilBanyak = await ujiBanyakEndpointHttp(aktif);

    const daftarCatatan = [];
    for (let i = 0; i < aktif.length; i += 1) {
      const catatan = await repositori.simpanHasilProbe(aktif[i], hasilBanyak[i]);
      daftarCatatan.push(catatan);
    }

    res.json({
      jumlahDiuji: daftarCatatan.length,
      data: daftarCatatan
    });
  });

  app.get('/api/evaluasi', (req: Request, res: Response) => {
    const kodeLayanan = String(req.query.kode || 'SRV-PPID-PUB');
    const statusParam = req.query.statusHttp !== undefined ? Number(req.query.statusHttp) : 200;
    const latensiParam = req.query.latensiMs !== undefined ? Number(req.query.latensiMs) : 120;
    const sertifikatParam =
      req.query.sisaHariSertifikat !== undefined ? Number(req.query.sisaHariSertifikat) : null;

    try {
      const evaluasi = evaluasiStatusLayanan({
        kodeLayanan,
        statusHttp: Number.isNaN(statusParam) ? null : statusParam,
        latensiMs: Number.isNaN(latensiParam) ? null : latensiParam,
        sisaHariSertifikat:
          sertifikatParam !== null && !Number.isNaN(sertifikatParam) ? sertifikatParam : null
      });
      res.json({ data: evaluasi });
    } catch (err) {
      res.status(400).json({ pesan: (err as Error).message });
    }
  });

  app.get('/api/ringkasan-gangguan', async (_req: Request, res: Response) => {
    const [ringkasan, riwayatTerbaru] = await Promise.all([
      repositori.ringkasanGangguan(),
      repositori.daftarRiwayatProbe(25)
    ]);
    res.json({ ringkasan, riwayatTerbaru });
  });

  return app;
}

async function jalankanServer(): Promise<void> {
  const repositori = new ServerRepository();
  const mode = await repositori.inisialisasi();
  const app = buatAplikasi(repositori);

  app.listen(PORT_APP, () => {
    console.log(`Server CekKesehatanServerDinas berjalan pada port ${PORT_APP} (mode: ${mode})`);
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  jalankanServer().catch((err) => {
    console.error('Gagal menjalankan server:', err);
    process.exit(1);
  });
}
