import http from 'node:http';
import https from 'node:https';
import type { TLSSocket } from 'node:tls';
import type { HasilProbeHttp } from '../types/serverDinas.ts';

const BATAS_TIMEOUT_MIN_MS = 200;
const BATAS_TIMEOUT_MAKS_MS = 15000;
const MILIDETIK_PER_HARI = 86_400_000;

function normalisasiBatasWaktu(batasWaktuMs: number): number {
  if (!Number.isFinite(batasWaktuMs)) {
    return 3000;
  }
  return Math.min(BATAS_TIMEOUT_MAKS_MS, Math.max(BATAS_TIMEOUT_MIN_MS, Math.round(batasWaktuMs)));
}

function bacaMasaBerlakuSertifikat(socket: unknown): {
  sisaHariSertifikat: number | null;
  kedaluwarsaSertifikatPada: string | null;
} {
  const tlsSocket = socket as Partial<TLSSocket> | undefined;
  if (!tlsSocket || typeof tlsSocket.getPeerCertificate !== 'function') {
    return { sisaHariSertifikat: null, kedaluwarsaSertifikatPada: null };
  }

  const cert = tlsSocket.getPeerCertificate();
  if (!cert || !cert.valid_to) {
    return { sisaHariSertifikat: null, kedaluwarsaSertifikatPada: null };
  }

  const waktuKedaluwarsaMs = Date.parse(cert.valid_to);
  if (Number.isNaN(waktuKedaluwarsaMs)) {
    return { sisaHariSertifikat: null, kedaluwarsaSertifikatPada: null };
  }

  const sisaHari = Math.floor((waktuKedaluwarsaMs - Date.now()) / MILIDETIK_PER_HARI);
  return {
    sisaHariSertifikat: sisaHari,
    kedaluwarsaSertifikatPada: new Date(waktuKedaluwarsaMs).toISOString()
  };
}

export function ujiEndpointHttp(
  endpointId: number,
  urlEndpoint: string,
  batasWaktuMs = 3000
): Promise<HasilProbeHttp> {
  const waktuTunggu = normalisasiBatasWaktu(batasWaktuMs);

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(urlEndpoint);
  } catch {
    return Promise.resolve({
      endpointId,
      urlEndpoint,
      statusHttp: null,
      latensiMs: null,
      sisaHariSertifikat: null,
      kedaluwarsaSertifikatPada: null,
      pesanGalat: `URL endpoint tidak valid: ${urlEndpoint}`,
      diperiksaPada: new Date().toISOString()
    });
  }

  const transport = parsedUrl.protocol === 'https:' ? https : http;

  return new Promise((resolve) => {
    const waktuMulai = process.hrtime.bigint();
    let selesai = false;

    const selesaikan = (hasil: Omit<HasilProbeHttp, 'endpointId' | 'urlEndpoint' | 'diperiksaPada'>): void => {
      if (selesai) {
        return;
      }
      selesai = true;
      resolve({
        endpointId,
        urlEndpoint,
        ...hasil,
        diperiksaPada: new Date().toISOString()
      });
    };

    const req = transport.request(
      parsedUrl,
      {
        method: 'GET',
        timeout: waktuTunggu,
        headers: {
          'User-Agent': 'CekKesehatanServerDinas/1.0'
        }
      },
      (res) => {
        const selisihMs = Number(process.hrtime.bigint() - waktuMulai) / 1_000_000;
        const infoSertifikat =
          parsedUrl.protocol === 'https:'
            ? bacaMasaBerlakuSertifikat(res.socket)
            : { sisaHariSertifikat: null, kedaluwarsaSertifikatPada: null };

        // Habiskan stream respons agar koneksi soket langsung bebas dan tidak menahan event loop.
        res.resume();

        selesaikan({
          statusHttp: res.statusCode ?? null,
          latensiMs: Math.max(1, Math.round(selisihMs)),
          sisaHariSertifikat: infoSertifikat.sisaHariSertifikat,
          kedaluwarsaSertifikatPada: infoSertifikat.kedaluwarsaSertifikatPada,
          pesanGalat: null
        });
      }
    );

    req.on('timeout', () => {
      req.destroy();
      selesaikan({
        statusHttp: null,
        latensiMs: null,
        sisaHariSertifikat: null,
        kedaluwarsaSertifikatPada: null,
        pesanGalat: `Batas waktu permintaan ${waktuTunggu} ms terlewati`
      });
    });

    req.on('error', (err: NodeJS.ErrnoException) => {
      const pesan = err.code ? `${err.code}: ${err.message}` : err.message;
      selesaikan({
        statusHttp: null,
        latensiMs: null,
        sisaHariSertifikat: null,
        kedaluwarsaSertifikatPada: null,
        pesanGalat: pesan
      });
    });

    req.end();
  });
}

export async function ujiBanyakEndpointHttp(
  daftarEndpoint: Array<{ id: number; urlEndpoint: string; batasWaktuMs: number }>
): Promise<HasilProbeHttp[]> {
  return Promise.all(
    daftarEndpoint.map((item) => ujiEndpointHttp(item.id, item.urlEndpoint, item.batasWaktuMs))
  );
}
