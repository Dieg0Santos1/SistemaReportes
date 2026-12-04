import { apiGet } from './ApiClient';

export interface Letra {
  numero: string;
  lugar: string;
  fechaGiro: string;
  fechaVencimiento: string;
  moneda: string;
  importe: number;
  monto: string;
  cliente: string;
  direccion: string;
  departamento: string;
  ruc: string;
  telefono: string;
  refGirador: string;
}

export interface LetraSearchResult {
  ok: boolean;
  letras: Letra[];
}

export interface LetraService {
  search(numeros: string): Promise<Letra[]>;
}

export const letraService: LetraService = {
  async search(numeros) {
    const normalized = numeros.trim();
    const response = await apiGet<LetraSearchResult | null>(
      `/api/letras/search?numeros=${encodeURIComponent(normalized)}`
    );

    return response && response.letras ? response.letras : [];
  }
};
