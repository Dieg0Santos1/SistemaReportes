import { Router } from 'express';
import type { AppConfig } from '../config/env.js';
import { createYchiPool, sql } from '../integrations/bizlinksSql.js';

// Una OV puede contener varios ítems; el número visible incluye el ítem.
const baseFrom = `
  FROM dbo.tbDetOrdenVenta det
  JOIN dbo.tbOrdenVenta ov ON ov.idOrdenVenta = det.idOrdenVenta
  JOIN dbo.tbDetSoliCant cant ON cant.idDetSoliCant = det.idDetSoliCant
  JOIN dbo.tbDetSoliProf prof ON prof.idDetSoliProf = cant.idDetSoliProf
  JOIN dbo.tbDocumentos doc ON doc.idDocumento = prof.idDocumento
  JOIN dbo.tbClieProv cliente ON cliente.idClieProv = doc.idClieProv
  LEFT JOIN dbo.tbFormatos formato ON formato.idFormatos = prof.idFormato
  LEFT JOIN dbo.tbMedidas medida ON medida.idMedida = prof.idMedida
  LEFT JOIN dbo.tbPropiedades servicio ON servicio.idPropiedades = det.idFPE
  LEFT JOIN dbo.tbPropiedades embalaje ON embalaje.idPropiedades = det.idEMB
  LEFT JOIN dbo.tbPropiedades desglose ON desglose.idPropiedades = ov.idTDESG
  LEFT JOIN dbo.tbPropiedades desgloseProf ON desgloseProf.idPropiedades = prof.idDES
  LEFT JOIN dbo.tbPropiedades papel ON papel.idPropiedades = prof.idPapelBond
  LEFT JOIN dbo.tbPropiedades pago ON pago.idPropiedades = doc.formaPago
  LEFT JOIN dbo.tbPropiedades tipoFormato ON tipoFormato.idPropiedades = prof.idTDP
  LEFT JOIN dbo.tbPropiedades tipoNumeracion ON tipoNumeracion.idPropiedades = prof.idNUM
  LEFT JOIN dbo.tbPropiedades estiloNumeracion ON estiloNumeracion.idPropiedades = prof.idCNUM
  LEFT JOIN dbo.tbPropiedades autocopiativo ON autocopiativo.idPropiedades = prof.idAUT
`;

const numeroExpr = "CONCAT(ov.origen, ov.Numero, '-', det.item)";

export function ordenVentaRoutes(config: AppConfig) {
  const router = Router();

  router.get('/api/ordenes-venta/search', async (req, res, next) => {
    try {
      const q = String(req.query.q ?? '').trim();
      const empresa = String(req.query.empresa ?? 'YP').toUpperCase();
      const orden = String(req.query.orden ?? 'desc').toLowerCase();
      if (q.length > 100 || !['Y', 'P', 'YP'].includes(empresa) || !['asc', 'desc'].includes(orden)) {
        res.status(400).json({ ok: false, message: 'Filtros de búsqueda inválidos.' });
        return;
      }
      const pool = createYchiPool(config);
      await pool.connect();
      try {
        const request = pool.request()
          .input('q', sql.VarChar(120), `%${q}%`)
          .input('empresa', sql.VarChar(2), empresa);
        const result = await request.query(`
          SELECT TOP (100) det.idDetOrdenVenta AS id, ov.idOrdenVenta AS idOrdenVenta,
            ${numeroExpr} AS numero, cliente.Nombre AS cliente,
            formato.Nombre AS formato, medida.nombre AS medida,
            det.Serie AS serie, det.Cantidad AS cantidad,
            ov.fechaCreacion AS fecha, doc.origen AS empresa
          ${baseFrom}
          WHERE (@empresa = 'YP' OR doc.origen = @empresa)
            AND (@q = '%%' OR ${numeroExpr} LIKE @q OR cliente.Nombre LIKE @q OR ov.Numero LIKE @q)
          ORDER BY ov.fechaCreacion ${orden.toUpperCase()}, ov.idOrdenVenta ${orden.toUpperCase()}, det.item ASC
        `);
        res.json({ ok: true, ordenes: result.recordset });
      } finally { await pool.close(); }
    } catch (error) { next(error); }
  });

  router.get('/api/ordenes-venta/:id', async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isSafeInteger(id) || id <= 0) {
        res.status(400).json({ ok: false, message: 'ID de ítem OV inválido.' });
        return;
      }
      const pool = createYchiPool(config);
      await pool.connect();
      try {
        const result = await pool.request().input('id', sql.Int, id).query(`
          SELECT det.idDetOrdenVenta AS id, ov.idOrdenVenta AS idOrdenVenta,
            ${numeroExpr} AS numero, ov.fechaCreacion AS fecha, doc.origen AS empresa,
            cliente.Nombre AS cliente,
            (SELECT TOP (1) direccion.codigo FROM dbo.tbcliedireccion direccion
             WHERE direccion.idclieprov = cliente.idClieProv AND direccion.codigo IS NOT NULL
             ORDER BY direccion.idcliedireccion) AS codigoCliente,
            cliente.Contacto AS contacto, cliente.Direccion2 AS direccionCliente,
            formato.Nombre AS formato, medida.nombre AS medida,
            prof.cantidadCopias AS copias, ov.numCopias AS copiasOV,
            tipoFormato.Nombre AS tipoFormato, tipoNumeracion.Nombre AS tipoNumeracion,
            estiloNumeracion.Nombre AS estiloNumeracion,
            autocopiativo.Nombre AS autocopiativo,
            pago.Valor AS formaPago,
            prof.Planchuela AS planchuela, prof.coloresTira, prof.coloresRetira,
            prof.cantCorHorizontal AS cortesH, prof.cantCorVertical AS cortesV,
            CASE WHEN papel.Nombre LIKE '%Bond%' THEN papel.Valor ELSE '' END AS papelBond,
            desgloseProf.Nombre AS desglose, desglose.Valor AS tipoDesglose,
            (SELECT TOP (1) ot.numero FROM dbo.tbOrdenTrabajo ot
             WHERE ot.idDetOrdenVenta = det.idDetOrdenVenta
             ORDER BY ot.idOrdenTrabajo DESC) AS ordenTrabajo,
            det.Serie AS serie, det.NumeroDel AS numeroDel, det.NumeroAl AS numeroAl,
            det.Cantidad AS cantidad, det.FechaImpresion AS fechaImpresion,
            det.FechaReposicion AS fechaReposicion, det.FechaEntrega AS fechaEntrega,
            det.DireccionEntrega AS direccionEntrega,
            det.Observaciones AS observacionesDetalle, ov.Observaciones AS observaciones,
            det.ObsPieImprenta AS pieImprenta, det.PieImprenta AS pieImprentaSiNo,
            det.observacion1 AS tipoCopias,
            det.observacion8 AS observacion8,
            servicio.Valor AS servicio, embalaje.Valor AS embalaje,
            cant.precio AS valorUnitario, cant.Total AS total,
            doc.NumeDocu AS cotizacion,
            ov.obsg AS observacionGeneral, ov.otros AS otrosColores,
            prof.numeracion AS numeracionSiNo
          ${baseFrom}
          WHERE det.idDetOrdenVenta = @id
        `);
        if (!result.recordset.length) {
          res.status(404).json({ ok: false, message: 'OV no encontrada.' });
          return;
        }
        const orden = result.recordset[0];
        const permission = await pool.request().query(`
          SELECT HAS_PERMS_BY_NAME('dbo.tbCopiasOV2','OBJECT','SELECT') AS copias,
            HAS_PERMS_BY_NAME('dbo.tbDestino','OBJECT','SELECT') AS destinos,
            HAS_PERMS_BY_NAME('dbo.tbPapel','OBJECT','SELECT') AS papeles,
            HAS_PERMS_BY_NAME('dbo.tbColores','OBJECT','SELECT') AS colores
        `);
        const access = permission.recordset[0];
        let copiasDetalle: unknown[] = [];
        let colorNumeracion = '';
        if (access.copias) {
          const copies = await pool.request().input('idOrdenVenta', sql.Int, orden.idOrdenVenta).query(`
            SELECT copia.idDestino AS destino, copia.ley, copia.idPapel AS papel,
              copia.Tira AS tira, copia.Retira AS retira
            FROM dbo.tbCopiasOV2 copia
            WHERE copia.idOrdenVenta = @idOrdenVenta
            ORDER BY copia.idCopiasOV
          `);
          copiasDetalle = copies.recordset;
        }
        if (access.colores) {
          const color = await pool.request().input('id', sql.Int, id).query(`
            SELECT color.nombre AS colorNumeracion
            FROM dbo.tbDetOrdenVenta det
            LEFT JOIN dbo.tbColores color ON color.idColor = det.idColorNumeracion
            WHERE det.idDetOrdenVenta = @id
          `);
          colorNumeracion = color.recordset[0]?.colorNumeracion ?? '';
        }
        res.json({ ok: true, orden: { ...orden, copiasDetalle, colorNumeracion,
          datosPendientes: !(access.copias && access.colores) } });
      } finally { await pool.close(); }
    } catch (error) { next(error); }
  });
  return router;
}
