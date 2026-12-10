export type TingkatKeparahan = 'Normal' | 'Waspada Lambat' | 'Gangguan Kritis';

export type PrioritasLayanan = 'Kritis' | 'Tinggi' | 'Sedang';

export type ZonaAksesLayanan = 'Publik' | 'Internal' | 'Integrasi API' | 'Umum';

export interface EndpointServerBaris {
  id: number;
  namaAplikasi: string;
  kodeLayanan: string;
  urlEndpoint: string;
  batasWaktuMs: number;
  batasLambatMs: number;
  aktif: boolean;
  dibuatPada: string;
  diperbaruiPada: string;
}

export interface MasukanEndpointServer {
  namaAplikasi: string;
  kodeLayanan: string;
  urlEndpoint: string;
  batasWaktuMs?: number;
  batasLambatMs?: number;
  aktif?: boolean;
}

export interface ProfilLayananDinas {
  kodeLayanan: string;
  instansiPemilik: string;
  zonaAkses: ZonaAksesLayanan;
  prioritasLayanan: PrioritasLayanan;
  unitPiket: string;
}

export interface EvaluasiStatusLayanan {
  kodeLayanan: string;
  instansiPemilik: string;
  zonaAkses: ZonaAksesLayanan;
  prioritasLayanan: PrioritasLayanan;
  statusHttp: number | null;
  kategoriHttp: string;
  latensiMs: number | null;
  sisaHariSertifikat: number | null;
  tingkatKeparahan: TingkatKeparahan;
  prosedurEskalasi: string;
}

export interface HasilProbeHttp {
  endpointId: number;
  urlEndpoint: string;
  statusHttp: number | null;
  latensiMs: number | null;
  sisaHariSertifikat: number | null;
  kedaluwarsaSertifikatPada: string | null;
  pesanGalat: string | null;
  diperiksaPada: string;
}

export interface EndpointServerTerpetakan extends EndpointServerBaris {
  profil: ProfilLayananDinas;
}

export interface CatatanRiwayatProbe extends HasilProbeHttp {
  id: number;
  tingkatKeparahan: TingkatKeparahan;
  prosedurEskalasi: string;
}

export interface RingkasanGangguanDinas {
  totalEndpoint: number;
  endpointAktif: number;
  jumlahNormal: number;
  jumlahWaspadaLambat: number;
  jumlahGangguanKritis: number;
  totalRiwayatProbe: number;
}
