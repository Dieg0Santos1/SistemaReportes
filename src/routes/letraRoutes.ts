import { Router } from 'express';
import type { AppConfig } from '../config/env.js';
import { createYchiPool, sql } from '../integrations/bizlinksSql.js';

export function letraRoutes(config: AppConfig) {
  const router = Router();

  /**
   * Directly queries the underlying tables of Ychiscom database.
   * By querying dbo.tbDocumentos, dbo.tbClieProv, and dbo.tbDistrito directly,
   * we bypass the slow view VW_LETRA and can execute highly optimized correlated subqueries
   * on indexes.
   *
   * For each Letra de Cambio (idTipoDocu=20), refGirador is obtained from tbCtaCte,
   * which is the document relationship used by the legacy letter-detail view.
   */
  router.get('/api/letras/search', async (req, res, next) => {
    try {
      const rawNumeros = String(req.query.numeros ?? '').trim();

      const pool = createYchiPool(config);
      await pool.connect();

      try {
        const request = pool.request();

        // Base SELECT fields
        const selectFields = `
          'LET' + d.NumeDocu AS numero,
          'LIMA' AS lugar,
          CONVERT(char(10), d.FechaEmision, 23) AS fechaGiro,
          CONVERT(char(10), d.FechaVencimiento, 23) AS fechaVencimiento,
          CASE d.tica WHEN '1.000' THEN 'S/' ELSE '$' END AS moneda,
          d.Total AS importe,
          d.Observaciones AS monto,
          d.DescClieProv AS cliente,
          c.Direccion AS direccion,
          dist.nombre AS departamento,
          c.RUC AS ruc,
          c.telefono1 AS telefono,
          ISNULL(
            (SELECT TOP 1
               ISNULL(f.SeriDocu, '') + ISNULL(f.NumeDocu, '')
             FROM dbo.tbCtaCte cc
             INNER JOIN dbo.tbDocumentos f ON f.idDocumento = cc.idDocAfectado
             WHERE cc.idDocumento = d.idDocumento
               AND f.idTipoDocu IN (1, 2)
             ORDER BY cc.idDocAfectado ASC
            ), ''
          ) AS refGirador
        `;

        if (!rawNumeros) {
          // Return 100 most recent letters with refGirador (fast now due to table index lookup)
          const query = `
            SELECT DISTINCT TOP 100
              ${selectFields}
            FROM dbo.tbDocumentos d
            INNER JOIN dbo.tbClieProv c ON d.idClieProv = c.idClieProv
            INNER JOIN dbo.tbDistrito dist ON dist.idDistrito = c.IdDistrito
            WHERE d.idTipoDocu = 20
            ORDER BY fechaGiro DESC, numero DESC
          `;

          const result = await request.query(query);

          res.status(200).json({
            ok: true,
            letras: result.recordset
          });
          return;
        }

        // Split search input by whitespace, commas, slashes, or semicolons
        // Strip the optional 'LET' prefix to look up NumeDocu directly on index
        const searchTerms = rawNumeros
          .split(/[\s,/;]+/)
          .map((term) => term.trim().replace(/^LET/i, ''))
          .filter(Boolean);

        if (searchTerms.length === 0) {
          res.status(200).json({
            ok: true,
            letras: []
          });
          return;
        }
        
        // Build dynamic OR queries for partial matches on d.NumeDocu (fast indexed lookup)
        const paramConditions = searchTerms.map((term, index) => {
          const name = `term${index}`;
          request.input(name, sql.VarChar(50), `%${term}%`);
          return `d.NumeDocu LIKE @${name}`;
        });

        const query = `
          SELECT DISTINCT
            ${selectFields}
          FROM dbo.tbDocumentos d
          INNER JOIN dbo.tbClieProv c ON d.idClieProv = c.idClieProv
          INNER JOIN dbo.tbDistrito dist ON dist.idDistrito = c.IdDistrito
          WHERE d.idTipoDocu = 20
            AND (${paramConditions.join(' OR ')})
          ORDER BY numero DESC
        `;

        const result = await request.query(query);

        res.status(200).json({
          ok: true,
          letras: result.recordset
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
