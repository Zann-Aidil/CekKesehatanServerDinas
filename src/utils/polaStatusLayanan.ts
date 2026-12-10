import type {
  EndpointServerBaris,
  EndpointServerTerpetakan,
  EvaluasiStatusLayanan,
  PrioritasLayanan,
  ProfilLayananDinas,
  TingkatKeparahan,
  ZonaAksesLayanan
} from '../types/serverDinas.ts';

interface DefinisiInstansi {
  instansiPemilik: string;
  prioritasDasar: PrioritasLayanan;
  unitPiket: string;
}

const KAMUS_INSTANSI: Record<string, DefinisiInstansi> = {
  PPID: {
    instansiPemilik: 'Pejabat Pengelola Informasi dan Dokumentasi',
    prioritasDasar: 'Tinggi',
    unitPiket: 'Tim Portal Publik Diskominfo'
  },
  DIK: {
    instansiPemilik: 'Dinas Pendidikan Daerah',
    prioritasDasar: 'Sedang',
    unitPiket: 'Admin Aplikasi Dinas Pendidikan'
  },
  DUK: {
    instansiPemilik: 'Dinas Kependudukan dan Pencatatan Sipil',
    prioritasDasar: 'Kritis',
    unitPiket: 'Tim Integrasi Data Kependudukan'
  },
  PJK: {
    instansiPemilik: 'Badan Pendapatan Daerah',
    prioritasDasar: 'Kritis',
    unitPiket: 'Tim Infrastruktur Pajak Daerah'
  },
  IZN: {
    instansiPemilik: 'Dinas Penanaman Modal dan PTSP',
    prioritasDasar: 'Tinggi',
    unitPiket: 'Tim Aplikasi Perizinan Daerah'
  }
};

const KAMUS_ZONA: Record<string, ZonaAksesLayanan> = {
  PUB: 'Publik',
  INT: 'Internal',
  API: 'Integrasi API'
};

const POLA_KODE_LAYANAN = /^SRV-([A-Z0-9]{2,6})-([A-Z0-9]{2,4})$/;

const BATAS_LAMBAT_DEFAULT_MS = 1000;
const BATAS_PERINGATAN_SERTIFIKAT_HARI = 14;

export function validasiUrlEndpoint(urlEndpoint: string): string {
  const teks = urlEndpoint.trim();
  let parsed: URL;
  try {
    parsed = new URL(teks);
  } catch {
    throw new RangeError(`Format URL endpoint tidak valid: ${urlEndpoint}`);
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new RangeError(`Protokol endpoint harus http atau https, diterima: ${parsed.protocol}`);
  }

  return parsed.toString();
}

export function validasiKodeLayanan(kodeLayanan: string): string {
  const bersih = kodeLayanan.trim().toUpperCase();
  if (!POLA_KODE_LAYANAN.test(bersih)) {
    throw new RangeError(
      `Format kode layanan harus SRV-<INSTANSI>-<ZONA>, diterima: ${kodeLayanan}`
    );
  }
  return bersih;
}

export function terjemahkanKodeLayanan(kodeLayanan: string): ProfilLayananDinas {
  const kodeBersih = validasiKodeLayanan(kodeLayanan);
  const cocok = POLA_KODE_LAYANAN.exec(kodeBersih);
  const segmenInstansi = cocok ? cocok[1] : 'UMUM';
  const segmenZona = cocok ? cocok[2] : 'UMUM';

  const definisi = KAMUS_INSTANSI[segmenInstansi];
  const zonaAkses: ZonaAksesLayanan = KAMUS_ZONA[segmenZona] ?? 'Umum';

  let prioritasLayanan: PrioritasLayanan = definisi ? definisi.prioritasDasar : 'Sedang';
  if (segmenZona === 'API' && prioritasLayanan === 'Sedang') {
    prioritasLayanan = 'Tinggi';
  }

  return {
    kodeLayanan: kodeBersih,
    instansiPemilik: definisi ? definisi.instansiPemilik : 'Instansi Daerah Terkait',
    zonaAkses,
    prioritasLayanan,
    unitPiket: definisi ? definisi.unitPiket : 'Tim IT Support Diskominfo'
  };
}

function klasifikasiKodeHttp(statusHttp: number | null): string {
  if (statusHttp === null) {
    return 'Tidak Terjangkau';
  }
  if (!Number.isInteger(statusHttp) || statusHttp < 100 || statusHttp > 599) {
    throw new RangeError(`Kode status HTTP harus 100 sampai 599, diterima: ${statusHttp}`);
  }
  if (statusHttp < 300) {
    return 'Sukses (2xx)';
  }
  if (statusHttp < 400) {
    return 'Pengalihan (3xx)';
  }
  if (statusHttp < 500) {
    return 'Kesalahan Klien (4xx)';
  }
  return 'Galat Server (5xx)';
}

export interface ParameterEvaluasiStatus {
  kodeLayanan: string;
  statusHttp: number | null;
  latensiMs: number | null;
  sisaHariSertifikat: number | null;
  batasLambatMs?: number;
  pesanGalat?: string | null;
}

export function evaluasiStatusLayanan(param: ParameterEvaluasiStatus): EvaluasiStatusLayanan {
  const profil = terjemahkanKodeLayanan(param.kodeLayanan);
  const kategoriHttp = klasifikasiKodeHttp(param.statusHttp);
  const batasLambat = param.batasLambatMs ?? BATAS_LAMBAT_DEFAULT_MS;

  const sertifikatKedaluwarsa =
    param.sisaHariSertifikat !== null && param.sisaHariSertifikat <= 0;
  const sertifikatHampirHabis =
    param.sisaHariSertifikat !== null &&
    param.sisaHariSertifikat > 0 &&
    param.sisaHariSertifikat <= BATAS_PERINGATAN_SERTIFIKAT_HARI;
  const latensiMelewatiBatas = param.latensiMs !== null && param.latensiMs > batasLambat;

  let tingkatKeparahan: TingkatKeparahan = 'Normal';
  let prosedurEskalasi = `Tidak perlu eskalasi, catat hasil pemantauan rutin untuk ${profil.unitPiket}`;

  if (param.statusHttp === null) {
    tingkatKeparahan = 'Gangguan Kritis';
    const detailGalat = param.pesanGalat ? ` (${param.pesanGalat})` : '';
    prosedurEskalasi = `Eskalasi segera ke ${profil.unitPiket} dalam 15 menit karena endpoint tidak merespons${detailGalat}`;
  } else if (sertifikatKedaluwarsa) {
    tingkatKeparahan = 'Gangguan Kritis';
    prosedurEskalasi = `Eskalasi segera ke ${profil.unitPiket} karena sertifikat TLS sudah kedaluwarsa (${param.sisaHariSertifikat} hari)`;
  } else if (param.statusHttp >= 500) {
    tingkatKeparahan = 'Gangguan Kritis';
    prosedurEskalasi = `Eskalasi segera ke ${profil.unitPiket} untuk restart atau cek log aplikasi akibat HTTP ${param.statusHttp}`;
  } else if (
    param.statusHttp === 404 ||
    (param.statusHttp >= 400 && profil.prioritasLayanan === 'Kritis')
  ) {
    tingkatKeparahan = 'Gangguan Kritis';
    prosedurEskalasi = `Eskalasi segera ke ${profil.unitPiket} karena layanan prioritas ${profil.prioritasLayanan} mengembalikan HTTP ${param.statusHttp}`;
  } else if (param.statusHttp >= 400) {
    tingkatKeparahan = 'Waspada Lambat';
    prosedurEskalasi = `Buat tiket verifikasi rute atau otorisasi untuk ${profil.unitPiket} akibat HTTP ${param.statusHttp}`;
  } else if (latensiMelewatiBatas) {
    tingkatKeparahan = 'Waspada Lambat';
    prosedurEskalasi = `Pantau beban prosesor dan kueri basis data bersama ${profil.unitPiket} karena latensi ${param.latensiMs} ms melampaui batas ${batasLambat} ms`;
  } else if (sertifikatHampirHabis) {
    tingkatKeparahan = 'Waspada Lambat';
    prosedurEskalasi = `Jadwalkan pembaruan sertifikat TLS bersama ${profil.unitPiket} sebelum masa berlaku habis dalam ${param.sisaHariSertifikat} hari`;
  }

  return {
    kodeLayanan: profil.kodeLayanan,
    instansiPemilik: profil.instansiPemilik,
    zonaAkses: profil.zonaAkses,
    prioritasLayanan: profil.prioritasLayanan,
    statusHttp: param.statusHttp,
    kategoriHttp,
    latensiMs: param.latensiMs,
    sisaHariSertifikat: param.sisaHariSertifikat,
    tingkatKeparahan,
    prosedurEskalasi
  };
}

export function petakanEndpointDatabase(baris: EndpointServerBaris): EndpointServerTerpetakan {
  return {
    ...baris,
    profil: terjemahkanKodeLayanan(baris.kodeLayanan)
  };
}
