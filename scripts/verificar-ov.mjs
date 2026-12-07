import { createApp } from '../dist/src/app.js';

const server = createApp().listen(0, '127.0.0.1');
try {
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const search = await fetch(`${base}/api/ordenes-venta/search?empresa=YP&orden=desc`);
  const list = await search.json();
  if (!search.ok || !Array.isArray(list.ordenes) || !list.ordenes.length) throw new Error(JSON.stringify(list));
  const detail = await fetch(`${base}/api/ordenes-venta/${list.ordenes[0].id}`);
  const item = await detail.json();
  if (!detail.ok || item.orden?.id !== list.ordenes[0].id) throw new Error(JSON.stringify(item));
  const older = await fetch(`${base}/api/ordenes-venta/search?empresa=YP&orden=asc`);
  const olderList = await older.json();
  if (!older.ok || !Array.isArray(olderList.ordenes) || !olderList.ordenes.length) throw new Error(JSON.stringify(olderList));
  if (new Date(list.ordenes[0].fecha) < new Date(olderList.ordenes[0].fecha)) throw new Error('Orden de fechas incorrecto.');
  const invalid = await fetch(`${base}/api/ordenes-venta/search?orden=DROP`);
  if (invalid.status !== 400) throw new Error('El orden inválido no fue rechazado.');
  console.log(`OV: búsqueda y detalle correctos (${list.ordenes.length} resultados).`);
} finally {
  await new Promise((resolve) => server.close(resolve));
}
