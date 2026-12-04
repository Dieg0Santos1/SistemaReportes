import { apiGet, apiPut } from './ApiClient';

export type OrdenCompraEmpresa = 'Y' | 'P' | 'YP';

export interface OrdenCompraSummary {
  id: number;
  numero: string;
  razon: string;
  direccion: string;
  ruc: string;
  telefono: string;
  fax: string;
  fechaEmision: string;
  fechaEntrega: string;
  formaPago: string;
  observaciones: string;
  moneda: string;
  igv: number;
  total: number;
  encargado: string;
  origen: 'Y' | 'P';
  estado: string;
}

export interface OrdenCompraItem {
  id: number;
  idDet: number;
  codigo: number;
  descripcion: string;
  unidad: string;
  cantidad: number;
  valorUnitario: number;
  total: number;
  observacion: string;
}

export interface OrdenCompra extends OrdenCompraSummary {
  atencion: string;
  email: string;
  items: OrdenCompraItem[];
}

interface OrdenCompraSearchResult {
  ok: boolean;
  ordenes: OrdenCompraSummary[];
}

interface OrdenCompraDetailResult {
  ok: boolean;
  orden: OrdenCompra;
  alreadyAnulada?: boolean;
}

export interface OrdenCompraSavePayload {
  header: Pick<OrdenCompra, 'fechaEmision' | 'fechaEntrega' | 'observaciones' | 'email' | 'encargado'> & {
    includeIgv: boolean;
  };
  items: Array<Pick<OrdenCompraItem, 'idDet' | 'cantidad' | 'valorUnitario' | 'descripcion' | 'observacion'>>;
  deletedItemIds?: number[];
}

export interface OrdenCompraService {
  search(query: string, empresa: OrdenCompraEmpresa): Promise<OrdenCompraSummary[]>;
  getById(id: number): Promise<OrdenCompra>;
  saveImportes(id: number, payload: OrdenCompraSavePayload): Promise<OrdenCompra>;
  anular(id: number): Promise<OrdenCompra>;
}

export const ordenCompraService: OrdenCompraService = {
  async search(query, empresa) {
    const params = new URLSearchParams({
      q: query.trim(),
      empresa
    });
    const response = await apiGet<OrdenCompraSearchResult>(`/api/ordenes-compra/search?${params.toString()}`);
    return response.ordenes ?? [];
  },

  async getById(id) {
    const response = await apiGet<OrdenCompraDetailResult>(`/api/ordenes-compra/${id}`);
    return response.orden;
  },

  async saveImportes(id, payload) {
    const response = await apiPut<OrdenCompraDetailResult>(`/api/ordenes-compra/${id}/importes`, payload);
    return response.orden;
  },

  async anular(id) {
    const response = await apiPut<OrdenCompraDetailResult>(`/api/ordenes-compra/${id}/anular`, {});
    return response.orden;
  }
};
