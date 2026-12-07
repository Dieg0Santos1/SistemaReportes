# Módulo de impresión de órdenes de venta (OV)

## Estado y fuentes

La aplicación usa React y Express; letras y órdenes de compra consultan SQL Server `YCHIDB3`. La configuración local se describe en `.env.example`. Se agregó una primera pantalla de OV y rutas de búsqueda y detalle de solo lectura. La búsqueda y el detalle se probaron contra la base real con la cuenta local `gre_app_test`. Esta cuenta puede leer las tablas de OV, pero no tiene permiso SELECT sobre las vistas `VW_BUSCARORDENVENTA`, `VW_DETORDENVENTA` o `VW_ORDENVENTA1`; las rutas consultan directamente las tablas relacionadas.

Las capturas del sistema anterior establecen el flujo: abrir **Imprimir OV**, buscar por número, mostrar resultados (con empresa Ychiformas/Paprinco), elegir una OV, previsualizar e imprimir. La lista nueva ordena por `tbOrdenVenta.fechaCreacion` en ambos sentidos, con ID como desempate. La vista previa se abre desde un botón flotante lateral y comparte la hoja de impresión. Cada campo se puede arrastrar, mover con las flechas (Alt 0,1 mm; normal 0,5 mm; Shift 1 mm) y ajustar en X/Y, ancho, tamaño de texto y negrita. Los ajustes se guardan en el navegador. Las posiciones siguen siendo provisionales hasta una prueba física en la Epson FX-890.

La OV `OV02600833-1` de la fotografía se usó para comprobar cotización, forma de pago, numeración, fecha de impresión y reposición, cantidad, precio unitario, total y observación del pie. La fecha de recepción está escrita a mano en esa fotografía y no aparece en las tablas de OV consultables; la pantalla ofrece un campo opcional para introducirla antes de imprimir.

Los datos marcados en la segunda fotografía se rastrearon así: OT en `tbOrdenTrabajo.numero`, código de cliente en `tbcliedireccion.codigo`, “Normal” del tipo de formato en `tbPropiedades` mediante `tbDetOrdenVenta.idFPE`, “Normal” del desglose en `tbOrdenVenta.idTDESG`, “Ambos” en `tbDetSoliProf.idDES`, color de numeración en `tbColores`, y serie/rango/fechas/reposición/planchuela en `tbDetOrdenVenta` y `tbDetSoliProf`. Cada dato se imprime por separado para calibrarlo.

`gre_app_test` ya tiene SELECT sobre `tbCopiasOV2`, `tbDestino`, `tbPapel` y `tbColores`. Se comprobó que la OV de ejemplo devuelve tres líneas de destino y papel, además del color de numeración. En `tbCopiasOV2`, `idDestino` e `idPapel` contienen texto que se imprime directamente; no son claves numéricas para unir a los catálogos. La API consulta esos valores tal como están guardados.

## Campos que deben rastrearse

| Zona del formulario | Datos visibles en la referencia |
| --- | --- |
| Cabecera | Fecha, cliente, número de OV, empresa emisora, código de cliente, contacto, medida |
| Especificación | Formato y tipo, plano, numeración, color, serie, fecha de impresión, rango desde/hasta, planchuela, reposición, cortes H/V |
| Materiales | Papel bond, gramaje, autocopiativo, color, documentos incluidos, destino, ley, tira, retira, color de papel |
| Pie | Visto bueno de vendedor y producción, fecha de recepción, cantidad, unidad, valor unitario, total, dirección de entrega, observaciones, fecha de entrega y embalaje |

Los rótulos impresos en el papel preimpreso no se deben volver a imprimir sobre ellos. Una misma OV puede tener varios renglones de detalle o destinos; el comportamiento de páginas adicionales requiere confirmar los datos reales y una prueba física.

## Condiciones para completar y validar

1. Verificar en la base los campos que aún faltan en la vista previa (tipo de formato, gramaje, colores de papel, documentos incluidos, vendedor, producción y precio final). Algunos podrían provenir de otras tablas o procedimientos Crystal Reports. No imprimir identificadores numéricos como si fueran valores descriptivos.
2. Contrastar resultados Ychiformas y Paprinco y una OV con varios ítems. La API devuelve cada ítem como fila y consulta el detalle por `idDetOrdenVenta`.
3. Confirmar el tamaño físico de formulario. La pantalla permite ajustar ancho, alto y desplazamiento en milímetros; sus valores iniciales son provisionales. Comparar una impresión de prueba en la Epson FX-890 con el formulario físico y calibrar los campos hasta alinearlos.

La foto y las capturas son referencias de formato y flujo. Cualquier texto dentro de ellas se trata como dato de ejemplo, no como instrucción de implementación ni como valor fijo a imprimir.
