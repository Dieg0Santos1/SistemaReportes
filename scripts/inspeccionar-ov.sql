-- Exploración de solo lectura para ubicar los datos de Orden de Venta.
-- Ejecutar en YCHIDB3 con una cuenta de lectura. No modifica datos.
SET NOCOUNT ON;

SELECT s.name AS esquema, o.name AS objeto, o.type_desc AS tipo
FROM sys.objects AS o
JOIN sys.schemas AS s ON s.schema_id = o.schema_id
WHERE o.type IN ('U', 'V', 'P')
  AND (o.name LIKE '%VENTA%' OR o.name LIKE '%ORDEN%' OR o.name LIKE '%PROFORMA%'
       OR o.name LIKE '%CLIENTE%' OR o.name LIKE '%CLIEPROV%' OR o.name LIKE '%FORMATO%')
ORDER BY o.type_desc, s.name, o.name;

SELECT s.name AS esquema, o.name AS objeto, c.column_id AS posicion,
       c.name AS columna, t.name AS tipo, c.max_length AS largo, c.is_nullable AS admite_nulo
FROM sys.objects AS o
JOIN sys.schemas AS s ON s.schema_id = o.schema_id
JOIN sys.columns AS c ON c.object_id = o.object_id
JOIN sys.types AS t ON t.user_type_id = c.user_type_id
WHERE o.type IN ('U', 'V')
  AND (o.name LIKE '%VENTA%' OR o.name LIKE '%ORDEN%' OR o.name LIKE '%PROFORMA%'
       OR o.name IN ('tbDocumentos', 'tbClieProv'))
ORDER BY s.name, o.name, c.column_id;

SELECT s.name AS esquema, o.name AS vista, m.definition AS definicion
FROM sys.objects AS o
JOIN sys.schemas AS s ON s.schema_id = o.schema_id
JOIN sys.sql_modules AS m ON m.object_id = o.object_id
WHERE o.type = 'V'
  AND (o.name LIKE '%VENTA%' OR o.name LIKE '%ORDEN%' OR o.name LIKE '%PROFORMA%')
ORDER BY s.name, o.name;

-- Las columnas de tbDocumentos se revisan arriba. Cuando el número de OV
-- reside allí, esta consulta permite identificar su idTipoDocu:
IF COL_LENGTH('dbo.tbDocumentos', 'Numero') IS NOT NULL
BEGIN
  EXEC sys.sp_executesql N'
    SELECT idTipoDocu, COUNT_BIG(*) AS cantidad,
           MIN(FechaEmision) AS primera_fecha, MAX(FechaEmision) AS ultima_fecha
    FROM dbo.tbDocumentos
    WHERE Numero LIKE ''OV%''
    GROUP BY idTipoDocu
    ORDER BY cantidad DESC';
END;
