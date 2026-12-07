import { useEffect, useState } from 'react';
import { apiGet } from '../services/ApiClient';

type Summary = { id: number; numero: string; cliente: string; formato: string; medida: string; serie: string; fecha: string; empresa: string };
type Detail = Summary & { codigoCliente: string; contacto: string; direccionCliente: string; copias: number; copiasOV: number; planchuela: string; coloresTira: string; coloresRetira: string; cortesH: number; cortesV: number; papelBond: string; desglose: string; tipoDesglose: string; ordenTrabajo: string; numeroDel: string; numeroAl: string; cantidad: number; fechaImpresion: string; fechaReposicion: string; fechaEntrega: string; direccionEntrega: string; observacionesDetalle: string; observaciones: string; observacion8: string; pieImprenta: string; pieImprentaSiNo: string; tipoCopias: string; servicio: string; embalaje: string; valorUnitario: number; total: number; cotizacion: string; formaPago: string; tipoFormato: string; tipoNumeracion: string; estiloNumeracion: string; autocopiativo: string; observacionGeneral: string; otrosColores: string; numeracionSiNo: string; colorNumeracion?: string; datosPendientes: boolean; copiasDetalle?: Array<{ destino: string; ley: string; papel: string; tira: number; retira: number }> };
type PrintRotation = 0 | 90 | 180 | 270;
type Settings = { width: number; height: number; offsetX: number; offsetY: number; fontSize: number; printRotation: PrintRotation };
type FieldPosition = { x: number; y: number; width: number };
type FieldTypography = { fontSize?: number; bold?: boolean };
type DragState = { key: string; startX: number; startY: number; fieldX: number; fieldY: number; fieldWidth: number; mmPerPixelX: number; mmPerPixelY: number };
const OV_WIDTH_MM = 241.3; // 9.5 pulgadas
const OV_HEIGHT_MM = 152.4; // 6 pulgadas
const OLD_WIDTH_MM = 279.4;
const OLD_HEIGHT_MM = 250.8;
const SIZE_MIGRATION_KEY = 'ov-paper-size-9_5x6-v1';
const TYPOGRAPHY_MIGRATION_KEY = 'ov-print-typography-v2';
const defaultSettings: Settings = { width: OV_WIDTH_MM, height: OV_HEIGHT_MM, offsetX: 0, offsetY: 0, fontSize: 13, printRotation: 90 };

function getPrintLayout(rotation: PrintRotation) {
  switch (rotation) {
    case 90:
      return { pageWidth: OV_HEIGHT_MM, pageHeight: OV_WIDTH_MM, transform: 'rotate(90deg) translateY(-100%)' };
    case 180:
      return { pageWidth: OV_WIDTH_MM, pageHeight: OV_HEIGHT_MM, transform: 'rotate(180deg) translate(-100%, -100%)' };
    case 270:
      return { pageWidth: OV_HEIGHT_MM, pageHeight: OV_WIDTH_MM, transform: 'rotate(-90deg) translateX(-100%)' };
    default:
      return { pageWidth: OV_WIDTH_MM, pageHeight: OV_HEIGHT_MM, transform: 'none' };
  }
}
const formatDate = (value?: string) => {
  const match = value?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? `${Number(match[3])}/${Number(match[2])}/${match[1]}` : '';
};
const formatDateTime = (value?: string) => {
  const match = value?.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  return match ? `${Number(match[3])}/${Number(match[2])}/${match[1]} ${match[4]}:${match[5]}` : formatDate(value);
};
const text = (value: unknown) => value == null ? '' : String(value);

export function OrdenVentaPage() {
  const [query, setQuery] = useState('');
  const [empresa, setEmpresa] = useState('YP');
  const [ordenFecha, setOrdenFecha] = useState('desc');
  const [results, setResults] = useState<Summary[]>([]);
  const [selected, setSelected] = useState<Detail | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [settings, setSettings] = useState<Settings>(() => {
    try { return { ...defaultSettings, ...JSON.parse(localStorage.getItem('ov-print-settings') || '{}') }; }
    catch { return defaultSettings; }
  });
  const [showSettings, setShowSettings] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [fechaRecepcion, setFechaRecepcion] = useState('');
  const [selectedField, setSelectedField] = useState('');
  const [fieldPositions, setFieldPositions] = useState<Record<string, FieldPosition>>(() => {
    try { return JSON.parse(localStorage.getItem('ov-field-positions') || '{}'); }
    catch { return {}; }
  });
  const [fieldTypography, setFieldTypography] = useState<Record<string, FieldTypography>>(() => {
    try { return JSON.parse(localStorage.getItem('ov-field-typography') || '{}'); }
    catch { return {}; }
  });
  const [drag, setDrag] = useState<DragState | null>(null);
  useEffect(() => {
    if (localStorage.getItem(SIZE_MIGRATION_KEY)) return;
    const previousWidth = settings.width || OLD_WIDTH_MM;
    const previousHeight = settings.height || OLD_HEIGHT_MM;
    setFieldPositions(previous => Object.fromEntries(Object.entries(previous).map(([key, position]) => [key, {
      x: Math.round(position.x * OV_WIDTH_MM / previousWidth * 10) / 10,
      y: Math.round(position.y * OV_HEIGHT_MM / previousHeight * 10) / 10,
      width: Math.round(position.width * OV_WIDTH_MM / previousWidth * 10) / 10
    }])));
    setSettings(previous => ({ ...previous, width: OV_WIDTH_MM, height: OV_HEIGHT_MM }));
    localStorage.setItem(SIZE_MIGRATION_KEY, '1');
  }, []);
  useEffect(() => {
    if (localStorage.getItem(TYPOGRAPHY_MIGRATION_KEY)) return;
    setSettings(previous => ({ ...previous, fontSize: defaultSettings.fontSize }));
    localStorage.setItem(TYPOGRAPHY_MIGRATION_KEY, '1');
  }, []);
  useEffect(() => { localStorage.setItem('ov-print-settings', JSON.stringify(settings)); }, [settings]);
  useEffect(() => { localStorage.setItem('ov-field-positions', JSON.stringify(fieldPositions)); }, [fieldPositions]);
  useEffect(() => { localStorage.setItem('ov-field-typography', JSON.stringify(fieldTypography)); }, [fieldTypography]);
  useEffect(() => {
    if (!drag) return;
    const move = (event: MouseEvent) => {
      setFieldPositions(previous => {
        return { ...previous, [drag.key]: {
          x: Math.round((drag.fieldX + (event.clientX - drag.startX) * drag.mmPerPixelX) * 10) / 10,
          y: Math.round((drag.fieldY + (event.clientY - drag.startY) * drag.mmPerPixelY) * 10) / 10,
          width: drag.fieldWidth
        } };
      });
    };
    const end = () => setDrag(null);
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', end);
    return () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', end); };
  }, [drag]);
  useEffect(() => {
    if (!showPreview || !selectedField) return;
    const nudge = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target.tagName)) return;
      const directions: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      const direction = directions[event.key];
      if (!direction) return;
      const field = fields.find(([key]) => key === selectedField);
      if (!field) return;
      event.preventDefault();
      const step = event.altKey ? 0.1 : event.shiftKey ? 1 : 0.5;
      setFieldPositions(previous => {
        const current = previous[selectedField] || { x: field[2], y: field[3], width: field[4] };
        return { ...previous, [selectedField]: {
          ...current,
          x: Math.round((current.x + direction[0] * step) * 10) / 10,
          y: Math.round((current.y + direction[1] * step) * 10) / 10
        } };
      });
    };
    window.addEventListener('keydown', nudge);
    return () => window.removeEventListener('keydown', nudge);
  }, [showPreview, selectedField, selected]);

  async function search() {
    setBusy(true); setError(''); setSelected(null);
    try {
      const params = new URLSearchParams({ q: query, empresa, orden: ordenFecha });
      const response = await apiGet<{ ordenes: Summary[] }>(`/api/ordenes-venta/search?${params}`);
      setResults(response.ordenes);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo buscar.'); }
    finally { setBusy(false); }
  }
  async function select(id: number) {
    setBusy(true); setError('');
    try {
      const response = await apiGet<{ orden: Detail }>(`/api/ordenes-venta/${id}`);
      setSelected(response.orden);
      setFechaRecepcion('');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo cargar la OV.'); }
    finally { setBusy(false); }
  }
  function changeSetting(key: keyof Settings, value: number) {
    if (!Number.isFinite(value)) return;
    setSettings({ ...settings, [key]: key === 'printRotation' ? value as PrintRotation : value } as Settings);
  }
  function changeFieldPosition(key: string, axis: keyof FieldPosition, value: number) {
    if (!Number.isFinite(value)) return;
    const field = fields.find(([name]) => name === key);
    if (!field) return;
    const current = fieldPositions[key] || { x: field[2], y: field[3], width: field[4] };
    setFieldPositions({ ...fieldPositions, [key]: { ...current, [axis]: value } });
  }
  function changeFieldTypography(key: string, next: FieldTypography) {
    setFieldTypography(previous => ({ ...previous, [key]: { ...previous[key], ...next } }));
  }
  const money = (value: number) => Number(value ?? 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const originalFields: Array<[string, string, number, number, number]> = selected ? [
    ['fecha', formatDate(selected.fecha), 8, 11, 26],
    ['fechaHora', formatDateTime(selected.fecha), 218, 5, 58],
    ['formaPago', selected.formaPago, 59, 11, 54],
    ['cliente', selected.cliente, 8, 19, 105],
    ['cotizacion', `CT0${text(selected.cotizacion)}`, 116, 11, 52],
    ['empresa', selected.empresa === 'P' ? 'PAPRINCO' : 'YCHIFORMAS', 185, 5, 50],
    ['numero', selected.numero, 185, 12, 55],
    ['ordenTrabajo', selected.ordenTrabajo || '', 235, 21, 40],
    ['codigo', selected.codigoCliente ? `CO${selected.codigoCliente}` : '', 150, 20, 43],
    ['contacto', selected.contacto, 185, 28, 58],
    ['formato', selected.formato, 8, 37, 78],
    ['medida', `${selected.medida} X ${text(selected.copias)}`, 185, 38, 85],
    ['formaPedido', selected.servicio, 8, 45, 48],
    ['tipoFormato', selected.tipoFormato, 8, 53, 48],
    ['tipoCopias', selected.tipoCopias, 59, 53, 42],
    ['tipoDesglose', selected.tipoDesglose, 8, 62, 60],
    ['desglose', selected.desglose, 8, 69, 60],
    ['numeracionSiNo', text(selected.numeracionSiNo), 117, 47, 22],
    ['tipoNumeracion', text(selected.tipoNumeracion), 142, 47, 42],
    ['estiloNumeracion', text(selected.estiloNumeracion), 187, 47, 43],
    ['etiquetaColor', 'Color:', 100, 58, 20],
    ['colorNumeracion', selected.colorNumeracion || '', 121, 58, 54],
    ['etiquetaFechaImpresion', 'Fech. imp.:', 100, 66, 26],
    ['fechaImpresion', formatDate(selected.fechaImpresion), 127, 66, 39],
    ['etiquetaSerie', 'Serie:', 168, 66, 18],
    ['serie', text(selected.serie), 187, 66, 18],
    ['etiquetaDel', 'DEL:', 100, 73, 18],
    ['del', text(selected.numeroDel), 120, 73, 40],
    ['etiquetaAl', 'AL:', 168, 73, 15],
    ['al', text(selected.numeroAl), 184, 73, 34],
    ['etiquetaReposicion', 'F. Reposición:', 190, 80, 37],
    ['reposicion', formatDate(selected.fechaReposicion), 228, 80, 44],
    ['planchuela', selected.planchuela === 'N' ? 'SIN PLANCHUELA' : selected.planchuela, 185, 59, 55],
    ['pieImprenta', selected.pieImprentaSiNo === 'N' ? 'NO' : selected.pieImprenta, 185, 47, 55],
    ['cortesH', text(selected.cortesH), 28, 78, 20],
    ['cortesV', text(selected.cortesV), 28, 87, 20],
    ['papel', selected.papelBond, 112, 78, 57],
    ['autocopiativo', selected.autocopiativo?.toLowerCase().includes('autocopiativo') ? 'X' : '', 203, 80, 7],
    ['tiraCantidad', text(selected.coloresTira), 141, 109, 16],
    ['retiraCantidad', text(selected.coloresRetira), 190, 109, 16],
    ['direccion', selected.direccionEntrega || selected.direccionCliente, 8, 212, 165],
    ['cantidad', Number(selected.cantidad).toLocaleString('es-PE', { minimumFractionDigits: 3 }), 181, 202, 25],
    ['unidad', 'MILL', 202, 202, 25],
    ['valor', `S/ ${money(selected.valorUnitario)}`, 220, 202, 28],
    ['total', `S/ ${money(selected.total)}`, 248, 202, 30],
    ['observaciones', selected.observacion8 || selected.observacionesDetalle || selected.observacionGeneral || '', 8, 224, 170],
    ['fechaRecepcion', fechaRecepcion ? formatDate(`${fechaRecepcion}T12:00:00`) : '', 155, 202, 25],
    ['entrega', formatDate(selected.fechaEntrega), 202, 218, 55],
    ['embalaje', selected.embalaje, 197, 229, 58],
    ...(selected.copiasDetalle || []).flatMap((line, index): Array<[string,string,number,number,number]> => [
      [`destino${index}`, line.destino, 8, 115 + index * 6, 64],
      [`ley${index}`, line.ley, 73, 115 + index * 6, 20],
      [`tira${index}`, text(line.tira), 141, 115 + index * 6, 25],
      [`retira${index}`, text(line.retira), 190, 115 + index * 6, 25],
      [`papel${index}`, line.papel, 218, 115 + index * 6, 58]
    ])
  ] : [];
  const fields: Array<[string, string, number, number, number]> = originalFields.map(([key, value, x, y, width]) => [
    key, value,
    Math.round(x * OV_WIDTH_MM / OLD_WIDTH_MM * 10) / 10,
    Math.round(y * OV_HEIGHT_MM / OLD_HEIGHT_MM * 10) / 10,
    Math.round(width * OV_WIDTH_MM / OLD_WIDTH_MM * 10) / 10
  ]);
  const printLayout = getPrintLayout(settings.printRotation);
  const paper = <div className="ov-paper" style={{ width: `${settings.width}mm`, height: `${settings.height}mm` }}>
    {fields.map(([key,value,x,y,width]) => {
      const position = fieldPositions[key] || { x, y, width };
      const typography = fieldTypography[key] || {};
      return <span key={key} className={`ov-field ${selectedField === key ? 'ov-field-selected' : ''}`} title={`${key}: ${value}`} onMouseDown={event => {
        if (!showPreview || event.button !== 0) return;
        const rect = event.currentTarget.parentElement?.getBoundingClientRect();
        if (!rect) return;
        event.preventDefault();
        setSelectedField(key);
        setShowSettings(true);
        setDrag({ key, startX: event.clientX, startY: event.clientY, fieldX: position.x, fieldY: position.y, fieldWidth: position.width,
          mmPerPixelX: settings.width / rect.width, mmPerPixelY: settings.height / rect.height });
      }} style={{ left: `${position.x + settings.offsetX}mm`, top: `${position.y + settings.offsetY}mm`, width: `${position.width}mm`, fontSize: `${typography.fontSize ?? settings.fontSize}px`, fontWeight: typography.bold ? 700 : 400 }}>{value}</span>;
    })}
  </div>;

  return <section className="ov-page">
    <h1>Imprimir orden de venta</h1>
    <div className="ov-toolbar no-print">
      <label>N.º OV o cliente<input value={query} onChange={e => setQuery(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void search(); }} /></label>
      <label>Empresa<select value={empresa} onChange={e => setEmpresa(e.target.value)}><option value="YP">Ambas</option><option value="Y">Ychiformas</option><option value="P">Paprinco</option></select></label>
      <label>Fecha<select value={ordenFecha} onChange={e => setOrdenFecha(e.target.value)}><option value="desc">Reciente a antigua</option><option value="asc">Antigua a reciente</option></select></label>
      <button onClick={() => void search()} disabled={busy}>Buscar</button>
      <button onClick={() => setShowSettings(!showSettings)}>Calibrar OV</button>
      <button onClick={() => window.print()} disabled={!selected || selected.datosPendientes} title={selected?.datosPendientes ? 'Faltan permisos para recuperar líneas de papel y color.' : undefined}>Imprimir</button>
      <label>Fecha recepción (si corresponde)<input type="date" value={fechaRecepcion} onChange={e => setFechaRecepcion(e.target.value)} /></label>
    </div>
    {error && <p role="alert" className="ov-error">{error}</p>}
    {selected?.datosPendientes && <p role="alert" className="ov-error no-print">Faltan datos de copias, papel y color por permisos de lectura. La impresión está bloqueada hasta completar la OV.</p>}
    {showSettings && <div className="ov-settings no-print">
      {([['width','Ancho (mm)'],['height','Alto (mm)'],['offsetX','Desplazamiento X (mm)'],['offsetY','Desplazamiento Y (mm)'],['fontSize','Fuente (px)']] as Array<[Exclude<keyof Settings, 'printRotation'>,string]>).map(([key,label]) => <label key={key}>{label}<input type="number" step="0.1" value={settings[key]} onChange={e => changeSetting(key, Number(e.target.value))} /></label>)}
      <label>Giro de impresión<select value={settings.printRotation} onChange={e => changeSetting('printRotation', Number(e.target.value))}><option value={0}>0° sin compensación</option><option value={90}>90° para Epson FX-890</option><option value={180}>180°</option><option value={270}>270°</option></select></label>
      {selectedField && (() => { const field = fields.find(([key]) => key === selectedField); if (!field) return null; const position = fieldPositions[selectedField] || { x: field[2], y: field[3], width: field[4] }; const typography = fieldTypography[selectedField] || {}; return <div className="ov-field-controls"><strong>Campo: {selectedField}</strong>{([['x','X (mm)'],['y','Y (mm)'],['width','Ancho (mm)']] as Array<[keyof FieldPosition,string]>).map(([axis,label]) => <label key={axis}>{label}<input type="number" step="0.1" value={position[axis]} onChange={e => changeFieldPosition(selectedField, axis, Number(e.target.value))} /></label>)}<label>Texto (px)<input type="number" min="6" max="72" value={typography.fontSize ?? settings.fontSize} onChange={e => changeFieldTypography(selectedField, { fontSize: Number(e.target.value) })} /></label><label className="ov-bold-label"><input type="checkbox" checked={typography.bold ?? false} onChange={e => changeFieldTypography(selectedField, { bold: e.target.checked })} />Negrita</label><button onClick={() => { const updated = { ...fieldPositions }; delete updated[selectedField]; setFieldPositions(updated); const fonts = { ...fieldTypography }; delete fonts[selectedField]; setFieldTypography(fonts); }}>Restaurar campo</button></div>; })()}
      <p>Estos valores se guardan en este navegador. Confirma el tamaño del papel en el controlador de la FX-890 antes de imprimir.</p>
    </div>}
    <div className="ov-results no-print"><table><thead><tr><th>N.º OV</th><th>Fecha</th><th>Cliente</th><th>Formato</th><th>Medida</th><th>Empresa</th></tr></thead><tbody>
      {results.map(row => <tr key={row.id} onClick={() => void select(row.id)} className={selected?.id === row.id ? 'selected' : ''}><td>{row.numero}</td><td>{formatDate(row.fecha)}</td><td>{row.cliente}</td><td>{row.formato}</td><td>{row.medida}</td><td>{row.empresa}</td></tr>)}
    </tbody></table></div>
    <button className="ov-preview-toggle no-print" onClick={() => setShowPreview(true)}>Vista previa OV</button>
    {showPreview && <div className="ov-preview-backdrop no-print" onMouseDown={() => setShowPreview(false)}><div className="ov-preview-drawer" onMouseDown={e => e.stopPropagation()}><div className="ov-preview-header"><strong>Vista previa OV {selected?.numero || ''}</strong><button onClick={() => setShowPreview(false)}>Cerrar</button></div><div className="ov-preview-calibration">{selectedField ? (() => { const field = fields.find(([key]) => key === selectedField); if (!field) return null; const position = fieldPositions[selectedField] || { x: field[2], y: field[3], width: field[4] }; const typography = fieldTypography[selectedField] || {}; return <><strong>{selectedField}</strong>{([['x','X mm'],['y','Y mm'],['width','Ancho mm']] as Array<[keyof FieldPosition,string]>).map(([axis,label]) => <label key={axis}>{label}<input type="number" step="0.1" value={position[axis]} onChange={e => changeFieldPosition(selectedField, axis, Number(e.target.value))} /></label>)}<label>Tamaño px<input type="number" min="6" max="72" value={typography.fontSize ?? settings.fontSize} onChange={e => changeFieldTypography(selectedField, { fontSize: Number(e.target.value) })} /></label><label className="ov-bold-label"><input type="checkbox" checked={typography.bold ?? false} onChange={e => changeFieldTypography(selectedField, { bold: e.target.checked })} />Negrita</label><span>Flechas: 0,5 mm · Alt: 0,1 mm · Shift: 1 mm</span></>; })() : <span>Haz clic en un dato para moverlo con el mouse o las flechas.</span>}</div><div className="ov-preview-scroll">{selected ? paper : <p>Selecciona una OV para previsualizarla.</p>}</div></div></div>}
    <div className="ov-print-only">{selected && paper}</div>
    <style>{`@media print { @page { size: ${printLayout.pageWidth}mm ${printLayout.pageHeight}mm; margin: 0; } .topbar, .ov-page .no-print, .ov-page h1, .ov-page h2 { display: none !important; } body, html, .app-shell, main, .page, .screen-panel, .ov-page { background: #fff !important; border: none !important; display: block !important; height: auto !important; margin: 0 !important; min-height: 0 !important; overflow: visible !important; padding: 0 !important; position: static !important; } .ov-print-only { display: block !important; position: relative !important; width: ${printLayout.pageWidth}mm !important; height: ${printLayout.pageHeight}mm !important; overflow: hidden !important; } .ov-print-only .ov-paper { box-shadow: none !important; border: none !important; width: ${OV_WIDTH_MM}mm !important; height: ${OV_HEIGHT_MM}mm !important; transform: ${printLayout.transform} !important; transform-origin: top left !important; } .ov-paper * { font-synthesis: none; text-rendering: geometricPrecision; -webkit-font-smoothing: antialiased; } }`}</style>
  </section>;
}
