import { Router } from 'express';
import type { ConnectionPool } from 'mssql';
import type { AppConfig } from '../config/env.js';
import { createYchiPool, sql } from '../integrations/bizlinksSql.js';

type EmpresaFilter = 'Y' | 'P' | 'YP';

const HEADER_VIEWS: Record<EmpresaFilter, string> = {
  Y: 'dbo.VW_ORDENCOMPRA_Y',
  P: 'dbo.VW_ORDENCOMPRA_P',
  YP: 'dbo.VW_ORDENCOMPRA_YP'
};

function normalizeEmpresa(raw: unknown): EmpresaFilter {
  const value = String(raw ?? 'YP').trim().toUpperCase();
  return value === 'Y' || value === 'P' ? value : 'YP';
}

function normalizeOcSearch(raw: unknown) {
  return String(raw ?? '')
    .trim()
    .replace(/^OC0?/i, '');
}

interface OrdenCompraImporteItemInput {
  idDet: number;
  cantidad: number;
  valorUnitario: number;
  descripcion?: string;
  observacion?: string;
}

interface OrdenCompraHeaderInput {
  fechaEmision?: Date;
  fechaEntrega?: Date;
  observaciones?: string;
  correo?: string;
  encargado?: string;
  includeIgv?: boolean;
}

function parseDeletedItemIds(raw: unknown): number[] {
  if (!raw || typeof raw !== 'object' || !('deletedItemIds' in raw)) return [];
  const value = (raw as Record<string, unknown>).deletedItemIds;
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    throw new Error('La lista de items eliminados es invalida.');
  }

  const ids = value.map((item, index) => {
    const id = Number(item);
    if (!Number.isInteger(id) || id <= 0) {
      throw new Error(`Item eliminado ${index + 1}: idDet invalido.`);
    }
    return id;
  });

  return [...new Set(ids)];
}

function normalizeOptionalString(raw: unknown, maxLength: number, fieldName: string) {
  if (raw === undefined) return undefined;
  const value = String(raw ?? '').trim();
  if (value.length > maxLength) {
    throw new Error(`${fieldName} no puede exceder ${maxLength} caracteres.`);
  }
  return value;
}

function parseOptionalDate(raw: unknown, fieldName: string) {
  if (raw === undefined || raw === null || raw === '') return undefined;
  const value = String(raw).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error(`${fieldName} invalida.`);
  }
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day, 12, 0, 0, 0);
}

function parseOptionalBoolean(raw: unknown, fieldName: string) {
  if (raw === undefined || raw === null || raw === '') return undefined;
  if (typeof raw === 'boolean') return raw;
  if (typeof raw === 'number') return raw !== 0;

  const value = String(raw).trim().toLowerCase();
  if (['true', '1', 'si', 's', 'yes', 'y'].includes(value)) return true;
  if (['false', '0', 'no', 'n'].includes(value)) return false;

  throw new Error(`${fieldName} invalido.`);
}

function parseHeaderInput(raw: unknown): OrdenCompraHeaderInput {
  if (!raw || typeof raw !== 'object' || !('header' in raw) || !raw.header || typeof raw.header !== 'object') {
    return {};
  }

  const header = raw.header as Record<string, unknown>;
  return {
    fechaEmision: parseOptionalDate(header.fechaEmision, 'Fecha de emision'),
    fechaEntrega: parseOptionalDate(header.fechaEntrega, 'Fecha de entrega'),
    observaciones: normalizeOptionalString(header.observaciones, 750, 'Referencia/observaciones'),
    correo: normalizeOptionalString(header.email ?? header.correo, 50, 'Correo'),
    encargado: normalizeOptionalString(header.encargado, 100, 'Encargado'),
    includeIgv: parseOptionalBoolean(header.includeIgv, 'IGV')
  };
}

function parseImporteItems(raw: unknown): OrdenCompraImporteItemInput[] {
  if (!raw || typeof raw !== 'object' || !('items' in raw) || !Array.isArray(raw.items)) {
    throw new Error('Debe enviar una lista de items para guardar.');
  }

  return raw.items.map((item, index) => {
    if (!item || typeof item !== 'object') {
      throw new Error(`Item ${index + 1} inválido.`);
    }

    const candidate = item as Partial<OrdenCompraImporteItemInput>;
    const idDet = Number(candidate.idDet);
    const cantidad = Number(candidate.cantidad);
    const valorUnitario = Number(candidate.valorUnitario);
    const descripcion = normalizeOptionalString(candidate.descripcion, 400, `Item ${index + 1}: descripcion`);
    const observacion = normalizeOptionalString(candidate.observacion, 100, `Item ${index + 1}: observacion`);

    if (!Number.isInteger(idDet) || idDet <= 0) {
      throw new Error(`Item ${index + 1}: idDet inválido.`);
    }
    if (!Number.isFinite(cantidad) || cantidad < 0) {
      throw new Error(`Item ${index + 1}: cantidad inválida.`);
    }
    if (!Number.isFinite(valorUnitario) || valorUnitario < 0) {
      throw new Error(`Item ${index + 1}: precio unitario inválido.`);
    }

    return {
      idDet,
      cantidad: Math.round((cantidad + Number.EPSILON) * 100) / 100,
      valorUnitario: Math.round((valorUnitario + Number.EPSILON) * 10000) / 10000,
      descripcion,
      observacion
    };
  });
}

async function fetchOrdenCompra(pool: ConnectionPool, id: number) {
  const headerRequest = pool.request();
  headerRequest.input('id', sql.Int, id);
  const headerResult = await headerRequest.query(`
    SELECT TOP 1
      oc.NUMERO AS numero,
      oc.RAZON AS razon,
      oc.ATENCION AS atencion,
      oc.Direccion AS direccion,
      oc.RUC AS ruc,
      oc.telefono1 AS telefono,
      oc.fax,
      oc.FechaEmision AS fechaEmision,
      oc.FECHAENTREGA AS fechaEntrega,
      oc.FORMAPAGO AS formaPago,
      oc.Observaciones AS observaciones,
      oc.Moneda AS moneda,
      oc.ID AS id,
      oc.Igv AS igv,
      oc.Total AS total,
      oc.Encargado AS encargado,
      oc.origen,
      d.Estado AS estado,
      COALESCE(NULLIF(d.CORREO, ''), c.email, '') AS email
    FROM dbo.VW_ORDENCOMPRA_YP oc
    INNER JOIN dbo.tbDocumentos d ON d.idDocumento = oc.ID
    INNER JOIN dbo.tbClieProv c ON c.idClieProv = d.idClieProv
    WHERE oc.ID = @id
  `);

  if (headerResult.recordset.length === 0) {
    return null;
  }

  const detailRequest = pool.request();
  detailRequest.input('id', sql.Int, id);
  const detailResult = await detailRequest.query(`
    SELECT
      CODIGO AS codigo,
      Descripcion AS descripcion,
      UNIDAD AS unidad,
      Cantidad AS cantidad,
      ValorUnitario AS valorUnitario,
      Total AS total,
      ID AS id,
      OBSERVACION AS observacion,
      IDDET AS idDet
    FROM dbo.VW_DETORDENCOMPRA
    WHERE ID = @id
    ORDER BY IDDET ASC
  `);

  return {
    ...headerResult.recordset[0],
    items: detailResult.recordset
  };
}

export function ordenCompraRoutes(config: AppConfig) {
  const router = Router();

  router.get('/api/ordenes-compra/search', async (req, res, next) => {
    try {
      const empresa = normalizeEmpresa(req.query.empresa);
      const viewName = HEADER_VIEWS[empresa];
      const queryText = normalizeOcSearch(req.query.q ?? req.query.numero);

      const pool = createYchiPool(config);
      await pool.connect();

      try {
        const request = pool.request();
        const whereParts: string[] = [];

        if (queryText) {
          request.input('query', sql.VarChar(120), `%${queryText}%`);
          request.input('queryName', sql.VarChar(120), `%${String(req.query.q ?? req.query.numero).trim()}%`);
          whereParts.push('(oc.NUMERO LIKE @query OR oc.NUMERO LIKE @queryName OR oc.RAZON LIKE @queryName)');
        }

        const result = await request.query(`
          SELECT TOP 100
            oc.NUMERO AS numero,
            oc.RAZON AS razon,
            oc.Direccion AS direccion,
            oc.RUC AS ruc,
            oc.telefono1 AS telefono,
            oc.fax,
            oc.FechaEmision AS fechaEmision,
            oc.FECHAENTREGA AS fechaEntrega,
            oc.FORMAPAGO AS formaPago,
            oc.Observaciones AS observaciones,
            oc.Moneda AS moneda,
            oc.ID AS id,
            oc.Igv AS igv,
            oc.Total AS total,
            oc.Encargado AS encargado,
            ${empresa === 'Y' ? "'Y'" : empresa === 'P' ? "'P'" : 'oc.origen'} AS origen,
            d.Estado AS estado
          FROM ${viewName} oc
          INNER JOIN dbo.tbDocumentos d ON d.idDocumento = oc.ID
          ${whereParts.length ? `WHERE ${whereParts.join(' AND ')}` : ''}
          ORDER BY oc.FechaEmision DESC, oc.ID DESC
        `);

        res.status(200).json({
          ok: true,
          ordenes: result.recordset
        });
      } finally {
        await pool.close();
      }
    } catch (error) {
      next(error);
    }
  });

  router.get('/api/ordenes-compra/:id', async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({
          ok: false,
          message: 'ID de orden de compra inválido.'
        });
        return;
      }

      const pool = createYchiPool(config);
      await pool.connect();

      try {
        const orden = await fetchOrdenCompra(pool, id);

        if (!orden) {
          res.status(404).json({
            ok: false,
            message: 'Orden de compra no encontrada.'
          });
          return;
        }

        res.status(200).json({
          ok: true,
          orden
        });
      } finally {
        await pool.close();
      }
    } catch (error) {
      next(error);
    }
  });

  router.put('/api/ordenes-compra/:id/importes', async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({
          ok: false,
          message: 'ID de orden de compra inválido.'
        });
        return;
      }

      let items: OrdenCompraImporteItemInput[];
      let header: OrdenCompraHeaderInput;
      let deletedItemIds: number[];
      try {
        header = parseHeaderInput(req.body);
        items = parseImporteItems(req.body);
        deletedItemIds = parseDeletedItemIds(req.body);
      } catch (error) {
        res.status(400).json({
          ok: false,
          message: error instanceof Error ? error.message : 'Datos de importes inválidos.'
        });
        return;
      }

      if (items.length === 0) {
        res.status(400).json({
          ok: false,
          message: 'La orden de compra debe conservar al menos un item.'
        });
        return;
      }

      const pool = createYchiPool(config);
      await pool.connect();

      const transaction = new sql.Transaction(pool);
      let transactionStarted = false;

      try {
        await transaction.begin();
        transactionStarted = true;

        const existsRequest = new sql.Request(transaction);
        existsRequest.input('id', sql.Int, id);
        const existsResult = await existsRequest.query(`
          SELECT COUNT(1) AS count
          FROM dbo.tbDocumentos
          WHERE idDocumento = @id
            AND idTipoDocu = 16
        `);

        if (Number(existsResult.recordset[0]?.count ?? 0) === 0) {
          await transaction.rollback();
          transactionStarted = false;
          res.status(404).json({
            ok: false,
            message: 'Orden de compra no encontrada.'
          });
          return;
        }

        const allDetailIds = [...new Set([...items.map((item) => item.idDet), ...deletedItemIds])];
        const idParamNames = allDetailIds.map((_, index) => `@idDet${index}`);
        const detailRequest = new sql.Request(transaction);
        detailRequest.input('id', sql.Int, id);
        allDetailIds.forEach((idDet, index) => {
          detailRequest.input(`idDet${index}`, sql.Int, idDet);
        });

        const detailResult = await detailRequest.query(`
          SELECT idDetOrdenCompra
          FROM dbo.tbDetOrdenCompra
          WHERE idDocumento = @id
            AND idDetOrdenCompra IN (${idParamNames.join(', ')})
        `);
        const validDetailIds = new Set<number>(
          detailResult.recordset.map((row) => Number(row.idDetOrdenCompra))
        );
        const invalidItem = allDetailIds.find((idDet) => !validDetailIds.has(idDet));

        if (invalidItem || validDetailIds.size !== allDetailIds.length) {
          await transaction.rollback();
          transactionStarted = false;
          res.status(400).json({
            ok: false,
            message: 'Uno o más items no pertenecen a la orden de compra seleccionada.'
          });
          return;
        }

        for (const idDet of deletedItemIds) {
          const deleteDetailRequest = new sql.Request(transaction);
          deleteDetailRequest.input('id', sql.Int, id);
          deleteDetailRequest.input('idDet', sql.Int, idDet);
          await deleteDetailRequest.query(`
            DELETE FROM dbo.tbDetOrdenCompra
            WHERE idDocumento = @id
              AND idDetOrdenCompra = @idDet
          `);
        }

        let subtotal = 0;
        for (const item of items) {
          const itemTotal = Math.round((item.cantidad * item.valorUnitario + Number.EPSILON) * 10000) / 10000;
          subtotal += itemTotal;

          const updateDetailRequest = new sql.Request(transaction);
          updateDetailRequest.input('id', sql.Int, id);
          updateDetailRequest.input('idDet', sql.Int, item.idDet);
          updateDetailRequest.input('cantidad', sql.Decimal(18, 2), item.cantidad);
          updateDetailRequest.input('valorUnitario', sql.Decimal(18, 4), item.valorUnitario);
          updateDetailRequest.input('total', sql.Decimal(18, 4), itemTotal);
          updateDetailRequest.input('descripcion', sql.VarChar(400), item.descripcion ?? null);
          updateDetailRequest.input('observacion', sql.VarChar(100), item.observacion ?? null);
          await updateDetailRequest.query(`
            UPDATE dbo.tbDetOrdenCompra
            SET Cantidad = @cantidad,
                ValorUnitario = @valorUnitario,
                Total = @total,
                Descripcion = COALESCE(@descripcion, Descripcion),
                OBSERVACION = COALESCE(@observacion, OBSERVACION)
            WHERE idDocumento = @id
              AND idDetOrdenCompra = @idDet
          `);
        }

        subtotal = Math.round((subtotal + Number.EPSILON) * 10000) / 10000;
        const includeIgv = header.includeIgv ?? true;
        const igv = includeIgv ? Math.round((subtotal * 0.18 + Number.EPSILON) * 10000) / 10000 : 0;
        const total = Math.round((subtotal + igv + Number.EPSILON) * 10000) / 10000;

        const updateHeaderRequest = new sql.Request(transaction);
        updateHeaderRequest.input('id', sql.Int, id);
        updateHeaderRequest.input('igv', sql.Money, igv);
        updateHeaderRequest.input('total', sql.Money, total);
        updateHeaderRequest.input('fechaEmision', sql.DateTime, header.fechaEmision ?? null);
        updateHeaderRequest.input('fechaEntrega', sql.DateTime, header.fechaEntrega ?? null);
        updateHeaderRequest.input('observaciones', sql.VarChar(750), header.observaciones ?? null);
        updateHeaderRequest.input('correo', sql.VarChar(50), header.correo ?? null);
        updateHeaderRequest.input('encargado', sql.VarChar(100), header.encargado ?? null);
        await updateHeaderRequest.query(`
          UPDATE dbo.tbDocumentos
          SET Igv = @igv,
              Total = @total,
              FechaEmision = COALESCE(@fechaEmision, FechaEmision),
              FechaVencimiento = COALESCE(@fechaEntrega, FechaVencimiento),
              Observaciones = COALESCE(@observaciones, Observaciones),
              CORREO = COALESCE(@correo, CORREO),
              Encargado = COALESCE(@encargado, Encargado)
          WHERE idDocumento = @id
            AND idTipoDocu = 16
        `);

        await transaction.commit();
        transactionStarted = false;

        const orden = await fetchOrdenCompra(pool, id);
        res.status(200).json({
          ok: true,
          orden
        });
      } catch (error) {
        if (transactionStarted) {
          await transaction.rollback().catch(() => undefined);
        }
        throw error;
      } finally {
        await pool.close();
      }
    } catch (error) {
      next(error);
    }
  });

  router.put('/api/ordenes-compra/:id/anular', async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({
          ok: false,
          message: 'ID de orden de compra inválido.'
        });
        return;
      }

      const pool = createYchiPool(config);
      await pool.connect();

      try {
        const existsRequest = pool.request();
        existsRequest.input('id', sql.Int, id);
        const existsResult = await existsRequest.query(`
          SELECT TOP 1 Estado AS estado
          FROM dbo.tbDocumentos
          WHERE idDocumento = @id
            AND idTipoDocu = 16
        `);

        if (existsResult.recordset.length === 0) {
          res.status(404).json({
            ok: false,
            message: 'Orden de compra no encontrada.'
          });
          return;
        }

        if (String(existsResult.recordset[0].estado).trim() === 'E') {
          const orden = await fetchOrdenCompra(pool, id);
          res.status(200).json({
            ok: true,
            alreadyAnulada: true,
            orden
          });
          return;
        }

        const anularRequest = pool.request();
        anularRequest.input('id', sql.Int, id);
        await anularRequest.query('EXEC dbo.ANULAR_DOCUMENTO @IDDOCUMENTO = @id');

        const orden = await fetchOrdenCompra(pool, id);
        res.status(200).json({
          ok: true,
          alreadyAnulada: false,
          orden
        });
      } finally {
        await pool.close();
      }
    } catch (error) {
      next(error);
    }
  });

  return router;
}
