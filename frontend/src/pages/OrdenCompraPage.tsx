import { useEffect, useMemo, useState, type CSSProperties, type FormEvent, type MouseEvent, type ReactNode } from 'react';
import { Ban, CheckSquare, ChevronLeft, FileText, Printer, RefreshCw, Save, Search, Sliders, Square, Trash2, X } from 'lucide-react';
import {
  ordenCompraService,
  type OrdenCompra,
  type OrdenCompraEmpresa,
  type OrdenCompraSummary
} from '../services/OrdenCompraService';

interface OcCalibrationSettings {
  offsetX: number;
  offsetY: number;
  pageWidth: number;
  fontSize: number;
  fontFamily: string;
  bold: boolean;
  itemStartY: number;
  itemRowGap: number;
}

type OcFieldKey =
  | 'numero'
  | 'email'
  | 'pagina'
  | 'razon'
  | 'encargado'
  | 'direccion'
  | 'ruc'
  | 'telefono'
  | 'fax'
  | 'fechaEmision'
  | 'fechaEntrega'
  | 'formaPago'
  | 'itemNumero'
  | 'itemCodigo'
  | 'itemDescripcion'
  | 'itemFecha'
  | 'itemUnidad'
  | 'itemCantidad'
  | 'itemPrecioSimbolo'
  | 'itemPrecio'
  | 'itemTotalSimbolo'
  | 'itemTotal'
  | 'itemObservacion'
  | 'comprobantesMensaje'
  | 'observaciones'
  | 'subtotalSimbolo'
  | 'subtotal'
  | 'igvSimbolo'
  | 'igv'
  | 'totalSimbolo'
  | 'total';

interface OcFieldPosition {
  top: number;
  left: number;
  width: string;
  textAlign?: CSSProperties['textAlign'];
  whiteSpace?: CSSProperties['whiteSpace'];
  extraFontSize?: number;
}

interface SelectedOcField {
  key: string;
  baseKey: OcFieldKey;
  baseTop: number;
}

const PAGE_HEIGHT_MM = 279.4;
const OC_ITEMS_BOTTOM_Y_MM = 156.5;
const OC_TYPOGRAPHY_MIGRATION_KEY = 'orden_compra_print_typography_v15';
const DEFAULT_OC_CALIBRATION: OcCalibrationSettings = {
  offsetX: 0,
  offsetY: 0,
  pageWidth: 225.9,
  fontSize: 13,
  fontFamily: 'Arial',
  bold: false,
  itemStartY: 66,
  itemRowGap: 19.5
};
const MAX_ITEMS_PER_OC_PRINT_PAGE = 7;

function parseMmValue(value: string | undefined, fallback: number) {
  const parsed = parseFloat(value ?? '');
  return Number.isFinite(parsed) ? parsed : fallback;
}

function getWrappedTextLines(text: string, maxLineChars: number): number {
  const normalizedMaxLineChars = Math.max(1, maxLineChars);
  if (!text) return 1;
  const paragraphs = text.replace(/\r/g, '').split('\n');
  let lines = 1;

  paragraphs.forEach((paragraph, paragraphIndex) => {
    if (paragraphIndex > 0) lines++;
    const words = paragraph.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) return;

    let currentLineLen = 0;
    words.forEach((word) => {
      const wordLines = Math.ceil(word.length / normalizedMaxLineChars);

      if (word.length > normalizedMaxLineChars) {
        if (currentLineLen > 0) {
          lines++;
          currentLineLen = 0;
        }
        lines += Math.max(0, wordLines - 1);
        currentLineLen = word.length % normalizedMaxLineChars;
        return;
      }

      const nextLen = currentLineLen === 0 ? word.length : currentLineLen + 1 + word.length;
      if (nextLen > normalizedMaxLineChars) {
        lines++;
        currentLineLen = word.length;
      } else {
        currentLineLen = nextLen;
      }
    });
  });

  return Math.max(1, lines);
}

function getItemDescriptionLines(text: string, maxLineChars: number): number {
  return getWrappedTextLines(text, maxLineChars);
}

function getMaxLineChars(widthMm: number, fontSizePx: number) {
  const fontSizeMm = fontSizePx * 0.264583;
  const estimatedCharWidthMm = Math.max(1.55, fontSizeMm * 0.62);
  return Math.max(18, Math.floor(widthMm / estimatedCharWidthMm));
}

function getItemLayoutMetrics(fontSizePx: number, descriptionWidthMm = 80) {
  return {
    lineHeightMm: Math.max(3.2, fontSizePx * 0.264583 * 1.16),
    obsGapMm: 0.25,
    itemGapMm: 2.2,
    maxLineChars: getMaxLineChars(descriptionWidthMm, fontSizePx)
  };
}

function getItemBlockHeight(
  item: OrdenCompraItem,
  fontSizePx: number,
  descriptionWidthMm = 80
) {
  const { lineHeightMm, obsGapMm, maxLineChars } = getItemLayoutMetrics(fontSizePx, descriptionWidthMm);
  const descLines = getItemDescriptionLines(item.descripcion, maxLineChars);
  const hasObs = Boolean(item.observacion?.trim());
  return descLines * lineHeightMm + (hasObs ? obsGapMm + lineHeightMm : 0);
}

interface ItemPrintPageEntry {
  item: OrdenCompraItem;
  layout: ItemLayoutInfo;
  originalIndex: number;
}

function paginateItemsByLayout(
  items: OrdenCompraItem[],
  startY: number,
  fontSizePx: number,
  descriptionWidthMm = 80,
  bottomY = OC_ITEMS_BOTTOM_Y_MM
): ItemPrintPageEntry[][] {
  const pages: ItemPrintPageEntry[][] = [];
  let currentPage: ItemPrintPageEntry[] = [];
  let currentY = startY;
  const { lineHeightMm, obsGapMm, itemGapMm, maxLineChars } = getItemLayoutMetrics(fontSizePx, descriptionWidthMm);

  items.forEach((item, originalIndex) => {
    const descLines = getItemDescriptionLines(item.descripcion, maxLineChars);
    const hasObs = Boolean(item.observacion?.trim());
    const blockHeight = getItemBlockHeight(item, fontSizePx, descriptionWidthMm);

    if (currentPage.length > 0 && currentY + blockHeight > bottomY) {
      pages.push(currentPage);
      currentPage = [];
      currentY = startY;
    }

    const top = currentY;
    const obsTop = top + descLines * lineHeightMm + obsGapMm;
    currentPage.push({
      item,
      layout: { top, obsTop, descLines },
      originalIndex
    });
    currentY += blockHeight + itemGapMm;
  });

  if (currentPage.length > 0) pages.push(currentPage);
  return pages.length > 0 ? pages : [[]];
}

type OrdenCompraItem = OrdenCompra['items'][number];

interface ItemLayoutInfo {
  top: number;
  obsTop: number;
  descLines: number;
}

function calculateItemLayout(
  items: OrdenCompraItem[],
  startY: number,
  fontSizePx: number,
  descriptionWidthMm = 80
): ItemLayoutInfo[] {
  let currentY = startY;
  const { lineHeightMm, obsGapMm, itemGapMm, maxLineChars } = getItemLayoutMetrics(fontSizePx, descriptionWidthMm);

  return items.map((item) => {
    const top = currentY;
    const descLines = getItemDescriptionLines(item.descripcion, maxLineChars);
    const hasObs = Boolean(item.observacion?.trim());
    const obsTop = top + descLines * lineHeightMm + obsGapMm;
    const blockHeight = descLines * lineHeightMm + (hasObs ? obsGapMm + lineHeightMm : 0);
    currentY += blockHeight + itemGapMm;
    return { top, obsTop, descLines };
  });
}

function chunkItems<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks.length > 0 ? chunks : [[]];
}

const OC_CALIBRATION_STORAGE_KEY = 'orden_compra_print_calibration_v14';
const OC_FIELD_POSITIONS_STORAGE_KEY = 'orden_compra_field_positions_v14';
const STALE_OC_STORAGE_KEYS = [
  'orden_compra_print_calibration_v11',
  'orden_compra_field_positions_v11',
  'orden_compra_print_calibration_v12',
  'orden_compra_field_positions_v12',
  'orden_compra_print_calibration_v13',
  'orden_compra_field_positions_v13'
];
const DEFAULT_OC_FIELD_POSITIONS: Record<OcFieldKey, OcFieldPosition> = {
  numero: { top: 8.5, left: 167.5, width: '42mm', extraFontSize: 4 },
  email: { top: 29.5, left: 20.5, width: '85mm' },
  pagina: { top: 29.23, left: 171.22, width: '28mm', textAlign: 'right' },
  razon: { top: 36.5, left: 24.5, width: '80mm' },
  encargado: { top: 40.47, left: 24.24, width: '62mm' },
  direccion: { top: 45, left: 24.5, width: '120mm' },
  ruc: { top: 49.5, left: 25, width: '30mm' },
  telefono: { top: 49, left: 64.26, width: '34mm' },
  fax: { top: 49, left: 118, width: '28mm' },
  fechaEmision: { top: 35.94, left: 176.61, width: '25mm' },
  fechaEntrega: { top: 40.5, left: 176.5, width: '25mm' },
  formaPago: { top: 49, left: 147, width: '50mm' },
  observaciones: { top: 163, left: 32, width: '95mm' },
  subtotalSimbolo: { top: 168, left: 170, width: '6mm' },
  subtotal: { top: 168, left: 172.5, width: '22mm', textAlign: 'right' },
  igvSimbolo: { top: 172.5, left: 170, width: '6mm' },
  igv: { top: 172.5, left: 172.74, width: '22mm', textAlign: 'right' },
  totalSimbolo: { top: 177, left: 170, width: '6mm' },
  total: { top: 177, left: 172.5, width: '22mm', textAlign: 'right' },
  itemNumero: { top: 0, left: 6, width: '8mm', textAlign: 'center' },
  itemCodigo: { top: 0, left: 16.74, width: '12mm' },
  itemDescripcion: { top: 0, left: 31.09, width: '80mm', whiteSpace: 'normal' },
  itemFecha: { top: 0, left: 117, width: '18mm' },
  itemUnidad: { top: 0, left: 141, width: '11mm' },
  itemCantidad: { top: 0, left: 152, width: '12mm', textAlign: 'right' },
  itemPrecioSimbolo: { top: 0, left: 168.5, width: '4mm' },
  itemPrecio: { top: 0, left: 168.5, width: '13mm', textAlign: 'right' },
  itemTotalSimbolo: { top: 0, left: 185.5, width: '4mm' },
  itemTotal: { top: 0, left: 187.5, width: '17mm', textAlign: 'right' },
  itemObservacion: { top: 0, left: 6, width: '110mm' },
  comprobantesMensaje: { top: 158.5, left: 8, width: '190mm' }
};

function normalizeCalibration(settings: Partial<OcCalibrationSettings>): OcCalibrationSettings {
  return { ...DEFAULT_OC_CALIBRATION, ...settings };
}

function normalizeFieldPositions(settings: Partial<Record<string, Partial<OcFieldPosition>>> = {}) {
  const normalized: Record<string, OcFieldPosition> = { ...DEFAULT_OC_FIELD_POSITIONS };

  (Object.keys(DEFAULT_OC_FIELD_POSITIONS) as OcFieldKey[]).forEach((key) => {
    normalized[key] = {
      ...DEFAULT_OC_FIELD_POSITIONS[key],
      ...(settings[key] ?? {})
    };
  });

  Object.entries(settings).forEach(([key, value]) => {
    if (!value || key in DEFAULT_OC_FIELD_POSITIONS) return;
    const basePosition = DEFAULT_OC_FIELD_POSITIONS[key.split(':')[0] as OcFieldKey];
    if (!basePosition) return;
    normalized[key] = {
      ...basePosition,
      ...value
    };
  });

  return normalized;
}

function roundMoney(value: number) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function calculateOrderSubtotal(orden: Pick<OrdenCompra, 'items'>) {
  return roundMoney(orden.items.reduce((sum, item) => sum + Number(item.total ?? 0), 0));
}

function orderHasIgv(orden: Pick<OrdenCompra, 'igv'>) {
  return Number(orden.igv ?? 0) > 0;
}

function recalculateOrder(orden: OrdenCompra, includeIgv = orderHasIgv(orden)): OrdenCompra {
  const items = orden.items.map((item) => ({
    ...item,
    total: roundMoney(Number(item.cantidad ?? 0) * Number(item.valorUnitario ?? 0))
  }));
  const subtotal = calculateOrderSubtotal({ items });
  const igv = includeIgv ? roundMoney(subtotal * 0.18) : 0;

  return {
    ...orden,
    items,
    igv,
    total: roundMoney(subtotal + igv)
  };
}

function formatDate(value: string | null | undefined) {
  if (!value) return '';
  const dateText = String(value);
  const match = dateText.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    return `${Number(match[3])}/${Number(match[2])}/${match[1]}`;
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('es-PE');
}

function formatDateInput(value: string | null | undefined) {
  if (!value) return '';
  const dateText = String(value);
  if (/^\d{4}-\d{2}-\d{2}/.test(dateText)) return dateText.slice(0, 10);
  const date = new Date(dateText);
  if (Number.isNaN(date.getTime())) return '';
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatMoney(value: number | null | undefined) {
  return Number(value ?? 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

function companyLabel(origen: string) {
  return origen === 'P' ? 'Paprinco' : 'Ychiformas';
}

function loadImageDataUrl(url: string): Promise<string> {
  return fetch(url)
    .then((response) => {
      if (!response.ok) throw new Error(`No se pudo cargar la imagen: ${url}`);
      return response.blob();
    })
    .then((blob) => new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    }));
}

function isOrdenAnulada(orden: Pick<OrdenCompraSummary, 'estado'>) {
  return String(orden.estado ?? '').trim().toUpperCase() === 'E';
}

interface NumericInputProps {
  value: number;
  onChange: (val: number) => void;
  className?: string;
  disabled?: boolean;
  style?: CSSProperties;
}

function NumericInput({
  value,
  onChange,
  className,
  disabled = false,
  style
}: NumericInputProps) {
  const [text, setText] = useState<string>(() => (value !== undefined && value !== null ? String(value) : ''));

  useEffect(() => {
    setText(value !== undefined && value !== null ? String(value) : '');
  }, [value]);

  return (
    <input
      type="text"
      inputMode="decimal"
      value={text}
      className={className ?? 'oc-numeric-input'}
      disabled={disabled}
      style={style}
      onChange={(event) => {
        const val = event.target.value;
        setText(val);
        const parsed = parseFloat(val);
        if (!isNaN(parsed)) {
          onChange(parsed);
        } else if (val.trim() === '') {
          onChange(0);
        }
      }}
      onBlur={() => {
        const parsed = parseFloat(text);
        if (isNaN(parsed)) {
          setText(String(value ?? 0));
        } else {
          setText(String(parsed));
        }
      }}
    />
  );
}

export function OrdenCompraPage() {
  const [query, setQuery] = useState('');
  const [empresa, setEmpresa] = useState<OrdenCompraEmpresa>('YP');
  const [ordenes, setOrdenes] = useState<OrdenCompraSummary[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [detailsById, setDetailsById] = useState<Map<number, OrdenCompra>>(new Map());
  const [printIds, setPrintIds] = useState<number[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [savingOrderIds, setSavingOrderIds] = useState<Set<number>>(new Set());
  const [cancelingOrderIds, setCancelingOrderIds] = useState<Set<number>>(new Set());
  const [pdfGeneratingIds, setPdfGeneratingIds] = useState<Set<number>>(new Set());
  const [dirtyOrderIds, setDirtyOrderIds] = useState<Set<number>>(new Set());
  const [deletedItemIdsByOrder, setDeletedItemIdsByOrder] = useState<Map<number, number[]>>(new Map());
  const [message, setMessage] = useState('');
  const [modalMessage, setModalMessage] = useState('');
  const [showSettings, setShowSettings] = useState(false);
  const [previewZoom, setPreviewZoom] = useState(0.62);
  const [hoverCoords, setHoverCoords] = useState<{ x: number; y: number } | null>(null);
  const [calibration, setCalibration] = useState<OcCalibrationSettings>(DEFAULT_OC_CALIBRATION);
  const [fieldPositions, setFieldPositions] = useState<Record<string, OcFieldPosition>>(DEFAULT_OC_FIELD_POSITIONS);
  const [selectedField, setSelectedField] = useState<SelectedOcField | null>(null);
  const [showPreviewOverlay, setShowPreviewOverlay] = useState(false);
  const [dragState, setDragState] = useState<{
    field: SelectedOcField;
    startClientX: number;
    startClientY: number;
    startTop: number;
    startLeft: number;
    mmPerPixelX: number;
    mmPerPixelY: number;
  } | null>(null);

  useEffect(() => {
    STALE_OC_STORAGE_KEYS.forEach((key) => localStorage.removeItem(key));

    const saved = localStorage.getItem(OC_CALIBRATION_STORAGE_KEY);
    let loadedCalibration = DEFAULT_OC_CALIBRATION;
    if (saved) {
      try {
        const savedSettings = JSON.parse(saved) as Partial<OcCalibrationSettings>;
        loadedCalibration = normalizeCalibration(savedSettings);
      } catch (error) {
        console.error('Failed to parse OC calibration settings', error);
      }
    }

    // Keep all print placement settings while using the lighter shared print typeface.
    if (localStorage.getItem(OC_TYPOGRAPHY_MIGRATION_KEY) !== '1') {
      loadedCalibration = {
        ...loadedCalibration,
        fontFamily: DEFAULT_OC_CALIBRATION.fontFamily,
        bold: DEFAULT_OC_CALIBRATION.bold
      };
      localStorage.setItem(OC_CALIBRATION_STORAGE_KEY, JSON.stringify(loadedCalibration));
      localStorage.setItem(OC_TYPOGRAPHY_MIGRATION_KEY, '1');
    }
    setCalibration(loadedCalibration);
  }, []);

  useEffect(() => {
    const saved = localStorage.getItem(OC_FIELD_POSITIONS_STORAGE_KEY);
    if (saved) {
      try {
        setFieldPositions(normalizeFieldPositions(JSON.parse(saved)));
      } catch (error) {
        console.error('Failed to parse OC field positions', error);
      }
    }
  }, []);

  const saveCalibration = (next: OcCalibrationSettings) => {
    const normalized = normalizeCalibration(next);
    setCalibration(normalized);
    localStorage.setItem(OC_CALIBRATION_STORAGE_KEY, JSON.stringify(normalized));
  };

  const saveFieldPositions = (next: Record<string, OcFieldPosition>) => {
    const normalized = normalizeFieldPositions(next);
    setFieldPositions(normalized);
    localStorage.setItem(OC_FIELD_POSITIONS_STORAGE_KEY, JSON.stringify(normalized));
  };

  const loadOrdenes = async (search = query, selectedEmpresa = empresa) => {
    setLoading(true);
    setMessage(search ? 'Buscando órdenes de compra...' : 'Cargando órdenes de compra recientes...');
    setSelectedIds(new Set());
    setDirtyOrderIds(new Set());
    setPrintIds([]);

    try {
      const results = await ordenCompraService.search(search, selectedEmpresa);
      setOrdenes(results);
      setMessage(results.length ? `Se encontraron ${results.length} órdenes de compra.` : 'No se encontraron órdenes de compra.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Error al consultar órdenes de compra.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOrdenes('', 'YP');
  }, []);

  const selectedSummaries = useMemo(
    () => ordenes.filter((orden) => selectedIds.has(orden.id)),
    [ordenes, selectedIds]
  );
  const selectedHasAnulada = selectedSummaries.some(isOrdenAnulada);

  const printableOrders = printIds
    .map((id) => detailsById.get(id))
    .filter((orden): orden is OrdenCompra => Boolean(orden))
    .filter((orden) => !isOrdenAnulada(orden));

  const ensureDetails = async (ids: number[]) => {
    const missing = ids.filter((id) => !detailsById.has(id));
    if (missing.length === 0) return;

    setLoadingDetails(true);
    try {
      const loaded = await Promise.all(missing.map((id) => ordenCompraService.getById(id)));
      setDetailsById((current) => {
        const next = new Map(current);
        loaded.forEach((orden) => next.set(orden.id, orden));
        return next;
      });
    } finally {
      setLoadingDetails(false);
    }
  };

  useEffect(() => {
    const ids = selectedSummaries.map((orden) => orden.id);
    if (ids.length > 0) {
      ensureDetails(ids).catch((error) => {
        setMessage(error instanceof Error ? error.message : 'Error al cargar el detalle de OC.');
      });
    }
  }, [selectedSummaries]);

  const handleSearch = (event?: FormEvent) => {
    event?.preventDefault();
    loadOrdenes(query, empresa);
  };

  const handleEmpresaChange = (nextEmpresa: OrdenCompraEmpresa) => {
    setEmpresa(nextEmpresa);
    loadOrdenes(query, nextEmpresa);
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === ordenes.length) {
      setSelectedIds(new Set());
      return;
    }
    setSelectedIds(new Set(ordenes.map((orden) => orden.id)));
  };

  const toggleSelect = (id: number) => {
    const next = new Set(selectedIds);
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    setSelectedIds(next);
  };

  const handleMouseMove = (event: MouseEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const xMm = ((event.clientX - rect.left) / rect.width) * calibration.pageWidth;
    const yMm = ((event.clientY - rect.top) / rect.height) * PAGE_HEIGHT_MM;
    setHoverCoords({ x: xMm, y: yMm });
  };

  const getFieldPosition = (field: SelectedOcField): OcFieldPosition => {
    const savedPosition = fieldPositions[field.key];
    if (savedPosition) return savedPosition;

    const basePosition = fieldPositions[field.baseKey] ?? DEFAULT_OC_FIELD_POSITIONS[field.baseKey];
    return {
      ...basePosition,
      top: roundMoney(field.baseTop + basePosition.top)
    };
  };

  const moveField = (field: SelectedOcField, deltaX: number, deltaY: number) => {
    const position = getFieldPosition(field);
    const next = normalizeFieldPositions({
      ...fieldPositions,
      [field.key]: {
        ...position,
        left: roundMoney(position.left + deltaX),
        top: roundMoney(position.top + deltaY)
      }
    });
    saveFieldPositions(next);
  };

  const updateSelectedFieldWidth = (widthMm: number) => {
    if (!selectedField) return;
    const position = getFieldPosition(selectedField);
    const next = normalizeFieldPositions({
      ...fieldPositions,
      [selectedField.key]: {
        ...position,
        width: `${widthMm}mm`
      }
    });
    saveFieldPositions(next);
  };

  useEffect(() => {
    if (!selectedField) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName)) return;

      const directions: Record<string, [number, number]> = {
        ArrowUp: [0, -1],
        ArrowDown: [0, 1],
        ArrowLeft: [-1, 0],
        ArrowRight: [1, 0]
      };
      const direction = directions[event.key];
      if (!direction) return;

      event.preventDefault();
      const step = event.altKey ? 0.1 : event.shiftKey ? 1 : 0.5;
      moveField(selectedField, direction[0] * step, direction[1] * step);
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedField, fieldPositions]);

  useEffect(() => {
    if (!dragState) return;

    const handleDrag = (event: globalThis.MouseEvent) => {
      const next = normalizeFieldPositions({
        ...fieldPositions,
        [dragState.field.key]: {
          ...getFieldPosition(dragState.field),
          left: roundMoney(dragState.startLeft + (event.clientX - dragState.startClientX) * dragState.mmPerPixelX),
          top: roundMoney(dragState.startTop + (event.clientY - dragState.startClientY) * dragState.mmPerPixelY)
        }
      });
      saveFieldPositions(next);
    };

    const handleDragEnd = () => setDragState(null);

    window.addEventListener('mousemove', handleDrag);
    window.addEventListener('mouseup', handleDragEnd, { once: true });
    return () => {
      window.removeEventListener('mousemove', handleDrag);
      window.removeEventListener('mouseup', handleDragEnd);
    };
  }, [dragState, fieldPositions]);

  const handlePrint = async () => {
    const ids = selectedSummaries.map((orden) => orden.id);
    if (ids.length === 0) {
      alert('Seleccione al menos una orden de compra para imprimir.');
      return;
    }
    if (selectedHasAnulada) {
      alert('No se puede imprimir una orden de compra anulada.');
      return;
    }

    try {
      await ensureDetails(ids);
      setPrintIds(ids);
      window.setTimeout(() => window.print(), 120);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Error al preparar la impresión.');
    }
  };

  const handleDownloadPdf = async (orden: OrdenCompra) => {
    setPdfGeneratingIds((current) => new Set(current).add(orden.id));

    try {
      const { jsPDF } = await import('jspdf');
      const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
      const margin = 14;
      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();
      const contentWidth = pageWidth - margin * 2;
      const currency = orden.moneda === 'D' ? '$' : 'S/.';
      const subtotal = calculateOrderSubtotal(orden);

      const drawFooter = () => {
        doc.setDrawColor(180, 180, 180);
        doc.setLineWidth(0.2);
        doc.line(margin, pageHeight - 16, pageWidth - margin, pageHeight - 16);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(90, 90, 90);
        doc.text('Documento generado por Sistema Ychiforma', margin, pageHeight - 10);
        doc.text('LO-F-02  Version: 01', pageWidth / 2, pageHeight - 10, { align: 'center' });
      };

      const drawHeader = async () => {
        try {
          const logoDataUrl = await loadImageDataUrl('/assets/logo-ychiformas.jpeg');
          doc.addImage(logoDataUrl, 'JPEG', margin, 10, 62, 18);
        } catch (error) {
          console.warn('No se pudo cargar el logo para el PDF', error);
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(18);
          doc.text(companyLabel(orden.origen).toUpperCase(), margin, 22);
        }

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(16);
        doc.setTextColor(25, 25, 25);
        doc.text('ORDEN DE COMPRA', pageWidth - margin, 17, { align: 'right' });
        doc.setFontSize(12);
        doc.text(orden.numero, pageWidth - margin, 25, { align: 'right' });

        doc.setDrawColor(40, 40, 40);
        doc.setLineWidth(0.3);
        doc.line(margin, 34, pageWidth - margin, 34);
      };

      await drawHeader();
      drawFooter();

      doc.setTextColor(25, 25, 25);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.text('Av. Luna Pizarro 1316 - La Victoria - Lima', margin, 31);
      doc.text('Central: 265-7188', margin + 68, 31);

      let y = 42;
      const headerBoxHeight = 48;
      doc.setDrawColor(120, 120, 120);
      doc.setLineWidth(0.25);
      doc.rect(margin, y, contentWidth, headerBoxHeight);
      doc.line(margin + 112, y, margin + 112, y + headerBoxHeight);

      const leftX = margin + 4;
      const rightX = margin + 116;
      doc.setFontSize(9);
      doc.setFont('helvetica', 'bold');
      doc.text('Proveedor', leftX, y + 7);
      doc.text('Datos de emision', rightX, y + 7);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      const providerWidth = 104;
      const direccionLines = doc.splitTextToSize(`Direccion: ${orden.direccion || '-'}`, providerWidth);
      const contactY = y + 26 + direccionLines.length * 4.2;
      doc.text(`Senor(es): ${orden.razon || '-'}`, leftX, y + 14);
      doc.text(`Atencion: ${orden.atencion || orden.encargado || '-'}`, leftX, y + 20);
      doc.text(direccionLines, leftX, y + 26);
      doc.text(`RUC: ${orden.ruc || '-'}`, leftX, contactY);
      doc.text(`Telef.: ${orden.telefono || '-'}`, leftX + 42, contactY);
      doc.text(`Fax: ${orden.fax || '-'}`, leftX + 78, contactY);
      doc.text(`Correo: ${orden.email || '-'}`, leftX, contactY + 5);

      doc.text(`Fecha emision: ${formatDate(orden.fechaEmision)}`, rightX, y + 14);
      doc.text(`Fecha entrega: ${formatDate(orden.fechaEntrega)}`, rightX, y + 20);
      doc.text(`Forma de pago: ${orden.formaPago || '-'}`, rightX, y + 26);
      doc.text(`Empresa: ${companyLabel(orden.origen)}`, rightX, y + 32);

      y += headerBoxHeight + 10;

      const columns = [
        { label: 'Item', x: margin, width: 10, align: 'center' as const },
        { label: 'Cod.', x: margin + 10, width: 16, align: 'center' as const },
        { label: 'Descripcion', x: margin + 26, width: 66, align: 'left' as const },
        { label: 'F. Entrega', x: margin + 92, width: 20, align: 'center' as const },
        { label: 'Und.', x: margin + 112, width: 12, align: 'center' as const },
        { label: 'Cant.', x: margin + 124, width: 16, align: 'right' as const },
        { label: 'P.Unit', x: margin + 140, width: 22, align: 'right' as const },
        { label: 'Total', x: margin + 162, width: 20, align: 'right' as const }
      ];

      const drawTableHeader = () => {
        doc.setFillColor(245, 245, 245);
        doc.setDrawColor(120, 120, 120);
        doc.setLineWidth(0.25);
        doc.rect(margin, y, contentWidth, 8, 'FD');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.2);
        doc.setTextColor(30, 30, 30);
        columns.forEach((column) => {
          const textX = column.align === 'right'
            ? column.x + column.width - 2
            : column.align === 'center'
              ? column.x + column.width / 2
              : column.x + 2;
          doc.text(column.label, textX, y + 5.3, { align: column.align });
          if (column.x > margin) doc.line(column.x, y, column.x, y + 8);
        });
        y += 8;
      };

      const addNewPage = () => {
        doc.addPage();
        y = 18;
        drawFooter();
        drawTableHeader();
      };

      drawTableHeader();
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.6);

      orden.items.forEach((item, index) => {
        const descLines = doc.splitTextToSize(item.descripcion || '-', columns[2].width - 4);
        const obsLines = item.observacion ? doc.splitTextToSize(`Obs: ${item.observacion}`, columns[2].width - 4) : [];
        const rowHeight = Math.max(10, descLines.length * 4.1 + obsLines.length * 4 + 4);

        if (y + rowHeight > pageHeight - 28) addNewPage();

        const rowTop = y;
        doc.setDrawColor(210, 210, 210);
        doc.rect(margin, rowTop, contentWidth, rowHeight);
        columns.slice(1).forEach((column) => doc.line(column.x, rowTop, column.x, rowTop + rowHeight));

        doc.setTextColor(25, 25, 25);
        doc.text(String(index + 1), columns[0].x + columns[0].width / 2, rowTop + 5.5, { align: 'center' });
        doc.text(String(item.codigo ?? ''), columns[1].x + columns[1].width / 2, rowTop + 5.5, { align: 'center' });
        doc.text(descLines, columns[2].x + 2, rowTop + 5.5);
        doc.text(formatDate(orden.fechaEntrega), columns[3].x + columns[3].width / 2, rowTop + 5.5, { align: 'center' });
        doc.text(item.unidad || '', columns[4].x + columns[4].width / 2, rowTop + 5.5, { align: 'center' });
        doc.text(formatMoney(item.cantidad), columns[5].x + columns[5].width - 2, rowTop + 5.5, { align: 'right' });
        doc.text(`${currency} ${formatMoney(item.valorUnitario)}`, columns[6].x + columns[6].width - 2, rowTop + 5.5, { align: 'right' });
        doc.text(`${currency} ${formatMoney(item.total)}`, columns[7].x + columns[7].width - 2, rowTop + 5.5, { align: 'right' });

        if (obsLines.length > 0) {
          doc.setFontSize(7.4);
          doc.text(obsLines, columns[2].x + 2, rowTop + 5.5 + descLines.length * 4.1);
          doc.setFontSize(7.6);
        }

        y += rowHeight;
      });

      y += 8;
      if (y > pageHeight - 58) addNewPage();

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.text('Observaciones', margin, y);
      doc.setFont('helvetica', 'normal');
      const observationLines = doc.splitTextToSize(orden.observaciones || '-', 105);
      doc.text(observationLines, margin, y + 6);

      const totalsX = pageWidth - margin - 62;
      const totalsY = y - 2;
      doc.setDrawColor(120, 120, 120);
      doc.rect(totalsX, totalsY, 62, 28);
      doc.setFont('helvetica', 'bold');
      doc.text('Sub-total', totalsX + 4, totalsY + 7);
      doc.text('I.G.V.', totalsX + 4, totalsY + 15);
      doc.text('Total', totalsX + 4, totalsY + 23);
      doc.setFont('helvetica', 'normal');
      doc.text(`${currency} ${formatMoney(subtotal)}`, totalsX + 58, totalsY + 7, { align: 'right' });
      doc.text(`${currency} ${formatMoney(orden.igv)}`, totalsX + 58, totalsY + 15, { align: 'right' });
      doc.text(`${currency} ${formatMoney(orden.total)}`, totalsX + 58, totalsY + 23, { align: 'right' });

      if (isOrdenAnulada(orden)) {
        doc.setTextColor(170, 40, 40);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(34);
        doc.text('ANULADA', pageWidth / 2, pageHeight / 2, { align: 'center', angle: 30 });
      }

      const pageCount = doc.getNumberOfPages();
      for (let page = 1; page <= pageCount; page += 1) {
        doc.setPage(page);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(90, 90, 90);
        doc.text(`Pagina ${page} de ${pageCount}`, pageWidth - margin, pageHeight - 10, { align: 'right' });
      }

      const safeNumber = orden.numero.replace(/[^\w-]+/g, '_');
      doc.save(`OrdenCompra_${safeNumber}.pdf`);
      setMessage(`PDF generado para ${orden.numero}.`);
    } catch (error) {
      console.error('Error al generar PDF de OC', error);
      setMessage(error instanceof Error ? error.message : 'No se pudo generar el PDF de la orden de compra.');
    } finally {
      setPdfGeneratingIds((current) => {
        const next = new Set(current);
        next.delete(orden.id);
        return next;
      });
    }
  };

  const handleCopyPositions = async () => {
    const visiblePositions: Record<string, OcFieldPosition> = {};
    const addPosition = (key: string, baseKey: OcFieldKey, baseTop = 0, forcedTop?: number) => {
      const position = getFieldPosition({ key, baseKey, baseTop });
      visiblePositions[key] = {
        ...position,
        top: forcedTop ?? position.top
      };
    };

    addPosition('numero', 'numero');
    addPosition('email', 'email');
    addPosition('pagina', 'pagina');
    addPosition('razon', 'razon');
    addPosition('encargado', 'encargado');
    addPosition('direccion', 'direccion');
    addPosition('ruc', 'ruc');
    addPosition('telefono', 'telefono');
    addPosition('fax', 'fax');
    addPosition('fechaEmision', 'fechaEmision');
    addPosition('fechaEntrega', 'fechaEntrega');
    addPosition('formaPago', 'formaPago');

    const referenceOrder = previewOrders[0];
    const descriptionWidthMm = parseMmValue(
      getFieldPosition({ key: 'itemDescripcion', baseKey: 'itemDescripcion', baseTop: 0 }).width,
      80
    );
    const layoutList = referenceOrder
      ? calculateItemLayout(referenceOrder.items, calibration.itemStartY, calibration.fontSize, descriptionWidthMm)
      : [];

    referenceOrder?.items.slice(0, MAX_ITEMS_PER_OC_PRINT_PAGE).forEach((item, index) => {
      const layout = layoutList[index] ?? { top: calibration.itemStartY + index * calibration.itemRowGap, obsTop: calibration.itemStartY + index * calibration.itemRowGap + 4.2 };
      const top = layout.top;
      addPosition(`itemNumero:${index}`, 'itemNumero', top, top);
      addPosition(`itemCodigo:${index}`, 'itemCodigo', top, top);
      addPosition(`itemDescripcion:${index}`, 'itemDescripcion', top, top);
      addPosition(`itemFecha:${index}`, 'itemFecha', top, top);
      addPosition(`itemUnidad:${index}`, 'itemUnidad', top, top);
      addPosition(`itemCantidad:${index}`, 'itemCantidad', top, top);
      addPosition(`itemPrecioSimbolo:${index}`, 'itemPrecioSimbolo', top, top);
      addPosition(`itemPrecio:${index}`, 'itemPrecio', top, top);
      addPosition(`itemTotalSimbolo:${index}`, 'itemTotalSimbolo', top, top);
      addPosition(`itemTotal:${index}`, 'itemTotal', top, top);
      if (item.observacion) {
        addPosition(`itemObservacion:${index}`, 'itemObservacion', layout.obsTop, layout.obsTop);
      }
    });

    addPosition('comprobantesMensaje', 'comprobantesMensaje');
    addPosition('observaciones', 'observaciones');
    addPosition('subtotalSimbolo', 'subtotalSimbolo');
    addPosition('subtotal', 'subtotal');
    addPosition('igvSimbolo', 'igvSimbolo');
    addPosition('igv', 'igv');
    addPosition('totalSimbolo', 'totalSimbolo');
    addPosition('total', 'total');

    const item0Numero = getFieldPosition({ key: 'itemNumero:0', baseKey: 'itemNumero', baseTop: calibration.itemStartY });
    const item1Numero = getFieldPosition({ key: 'itemNumero:1', baseKey: 'itemNumero', baseTop: calibration.itemStartY + calibration.itemRowGap });
    const calculatedItemStartY = roundMoney(item0Numero.top);
    const calculatedItemRowGap = roundMoney(item1Numero.top - item0Numero.top);

    const basePositions: Record<string, OcFieldPosition> = {};
    const directKeys: OcFieldKey[] = [
      'numero', 'email', 'pagina', 'razon', 'encargado', 'direccion',
      'ruc', 'telefono', 'fax', 'fechaEmision', 'fechaEntrega', 'formaPago',
      'comprobantesMensaje', 'observaciones', 'subtotalSimbolo', 'subtotal',
      'igvSimbolo', 'igv', 'totalSimbolo', 'total'
    ];

    directKeys.forEach((key) => {
      basePositions[key] = getFieldPosition({ key, baseKey: key, baseTop: 0 });
    });

    const itemBaseKeys: OcFieldKey[] = [
      'itemNumero', 'itemCodigo', 'itemDescripcion', 'itemFecha',
      'itemUnidad', 'itemCantidad', 'itemPrecioSimbolo', 'itemPrecio',
      'itemTotalSimbolo', 'itemTotal'
    ];

    itemBaseKeys.forEach((key) => {
      const pos = getFieldPosition({ key: `${key}:0`, baseKey: key, baseTop: calculatedItemStartY });
      basePositions[key] = {
        ...pos,
        top: 0
      };
    });

    const itemObs0 = getFieldPosition({ key: 'itemObservacion:0', baseKey: 'itemObservacion', baseTop: calculatedItemStartY });
    basePositions['itemObservacion'] = {
      ...itemObs0,
      top: roundMoney(itemObs0.top - calculatedItemStartY)
    };

    const configExport = {
      calibration: {
        ...calibration,
        itemStartY: calculatedItemStartY,
        itemRowGap: calculatedItemRowGap > 0 ? calculatedItemRowGap : calibration.itemRowGap
      },
      fieldPositions: basePositions
    };

    const text = `const OC_CONFIG_EXPORT = ${JSON.stringify(configExport, null, 2)};\n\nconst OC_FIELD_COORDINATES = ${JSON.stringify(visiblePositions, null, 2)};`;
    try {
      await navigator.clipboard.writeText(text);
      setMessage('Coordenadas de cada dato copiadas. Se pueden fijar como valores base en el código.');
    } catch (error) {
      console.error('Failed to copy OC positions', error);
      setMessage('No se pudieron copiar las coordenadas al portapapeles.');
    }
  };

  const updateItemValue = (
    ordenId: number,
    itemId: number,
    field: 'cantidad' | 'valorUnitario' | 'descripcion' | 'observacion',
    value: string
  ) => {
    setDetailsById((current) => {
      const orden = current.get(ordenId);
      if (!orden) return current;
      if (isOrdenAnulada(orden)) return current;

      const nextValue = field === 'cantidad' || field === 'valorUnitario'
        ? (Number.isFinite(Number(value)) ? Number(value) : 0)
        : value;

      const editedOrder = recalculateOrder({
        ...orden,
        items: orden.items.map((item) => (
          item.idDet === itemId
            ? { ...item, [field]: nextValue }
            : item
        ))
      }, orderHasIgv(orden));

      const next = new Map(current);
      next.set(ordenId, editedOrder);
      return next;
    });

    setDirtyOrderIds((current) => {
      const next = new Set(current);
      next.add(ordenId);
      return next;
    });
  };

  const updateOrderValue = (
    ordenId: number,
    field: 'fechaEmision' | 'fechaEntrega' | 'observaciones' | 'email' | 'encargado',
    value: string
  ) => {
    setDetailsById((current) => {
      const orden = current.get(ordenId);
      if (!orden) return current;
      if (isOrdenAnulada(orden)) return current;

      const next = new Map(current);
      next.set(ordenId, {
        ...orden,
        [field]: value
      });
      return next;
    });

    setDirtyOrderIds((current) => {
      const next = new Set(current);
      next.add(ordenId);
      return next;
    });
  };

  const updateOrderIgv = (ordenId: number, includeIgv: boolean) => {
    setDetailsById((current) => {
      const orden = current.get(ordenId);
      if (!orden) return current;
      if (isOrdenAnulada(orden)) return current;

      const next = new Map(current);
      next.set(ordenId, recalculateOrder(orden, includeIgv));
      return next;
    });

    setDirtyOrderIds((current) => {
      const next = new Set(current);
      next.add(ordenId);
      return next;
    });
  };

  const removeOrderItem = (ordenId: number, itemId: number) => {
    setDetailsById((current) => {
      const orden = current.get(ordenId);
      if (!orden) return current;
      if (isOrdenAnulada(orden)) return current;

      if (orden.items.length <= 1) {
        setMessage('La orden de compra debe conservar al menos un item.');
        return current;
      }

      const editedOrder = recalculateOrder({
        ...orden,
        items: orden.items.filter((item) => item.idDet !== itemId)
      }, orderHasIgv(orden));

      const next = new Map(current);
      next.set(ordenId, editedOrder);
      return next;
    });

    setDeletedItemIdsByOrder((current) => {
      const next = new Map(current);
      const ids = next.get(ordenId) ?? [];
      if (!ids.includes(itemId)) {
        next.set(ordenId, [...ids, itemId]);
      }
      return next;
    });

    setDirtyOrderIds((current) => {
      const next = new Set(current);
      next.add(ordenId);
      return next;
    });
  };

  const handleSaveImportes = async (orden: OrdenCompra) => {
    if (isOrdenAnulada(orden)) {
      setMessage('No se pueden guardar importes en una orden de compra anulada.');
      return;
    }

    setSavingOrderIds((current) => {
      const next = new Set(current);
      next.add(orden.id);
      return next;
    });
    setMessage(`Guardando cambios de ${orden.numero}...`);

    try {
      const savedOrder = await ordenCompraService.saveImportes(
        orden.id,
        {
          header: {
            fechaEmision: formatDateInput(orden.fechaEmision),
            fechaEntrega: formatDateInput(orden.fechaEntrega),
            observaciones: orden.observaciones,
            email: orden.email,
            encargado: orden.encargado,
            includeIgv: orderHasIgv(orden)
          },
          items: orden.items.map((item) => ({
            idDet: item.idDet,
            cantidad: item.cantidad,
            valorUnitario: item.valorUnitario,
            descripcion: item.descripcion,
            observacion: item.observacion
          })),
          deletedItemIds: deletedItemIdsByOrder.get(orden.id) ?? []
        }
      );

      setDetailsById((current) => {
        const next = new Map(current);
        next.set(savedOrder.id, savedOrder);
        return next;
      });
      setOrdenes((current) => current.map((summary) => (
        summary.id === savedOrder.id
          ? {
              ...summary,
              fechaEmision: savedOrder.fechaEmision,
              fechaEntrega: savedOrder.fechaEntrega,
              observaciones: savedOrder.observaciones,
              encargado: savedOrder.encargado,
              igv: savedOrder.igv,
              total: savedOrder.total
            }
          : summary
      )));
      setDirtyOrderIds((current) => {
        const next = new Set(current);
        next.delete(savedOrder.id);
        return next;
      });
      setDeletedItemIdsByOrder((current) => {
        const next = new Map(current);
        next.delete(savedOrder.id);
        return next;
      });
      setMessage(`Cambios guardados en ${savedOrder.numero}.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No se pudieron guardar los cambios.');
    } finally {
      setSavingOrderIds((current) => {
        const next = new Set(current);
        next.delete(orden.id);
        return next;
      });
    }
  };

  const handleAnularOrden = async (orden: OrdenCompra) => {
    if (isOrdenAnulada(orden)) {
      setModalMessage(`La Orden de Compra ${orden.numero} ya fue anulada.`);
      return;
    }

    const confirmed = window.confirm(`¿Desea anular la Orden de Compra ${orden.numero}?`);
    if (!confirmed) return;

    setCancelingOrderIds((current) => {
      const next = new Set(current);
      next.add(orden.id);
      return next;
    });
    setMessage(`Anulando ${orden.numero}...`);

    try {
      const canceledOrder = await ordenCompraService.anular(orden.id);
      setDetailsById((current) => {
        const next = new Map(current);
        next.set(canceledOrder.id, canceledOrder);
        return next;
      });
      setOrdenes((current) => current.map((summary) => (
        summary.id === canceledOrder.id
          ? {
              ...summary,
              estado: canceledOrder.estado,
              igv: canceledOrder.igv,
              total: canceledOrder.total
            }
          : summary
      )));
      setDirtyOrderIds((current) => {
        const next = new Set(current);
        next.delete(canceledOrder.id);
        return next;
      });
      setPrintIds((current) => current.filter((id) => id !== canceledOrder.id));
      setMessage(`Orden de Compra ${canceledOrder.numero} anulada.`);
      setModalMessage(`Se ha anulado la Orden de Compra ${canceledOrder.numero}.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No se pudo anular la orden de compra.');
    } finally {
      setCancelingOrderIds((current) => {
        const next = new Set(current);
        next.delete(orden.id);
        return next;
      });
    }
  };

  const fieldStyle = (
    top: number,
    left: number,
    width = 'auto',
    options: CSSProperties = {}
  ): CSSProperties => ({
    position: 'absolute',
    top: `${top + calibration.offsetY}mm`,
    left: `${left + calibration.offsetX}mm`,
    width,
    color: '#000',
    fontFamily: calibration.fontFamily,
    fontSize: `${calibration.fontSize}px`,
    fontWeight: calibration.bold ? 700 : 400,
    lineHeight: 1.08,
    overflow: 'hidden',
    whiteSpace: 'nowrap',
    ...options
  });

  const fieldPositionStyle = (
    key: OcFieldKey,
    options: CSSProperties = {},
    baseTop = 0,
    positionKey: string = key,
    forcedTop?: number
  ): CSSProperties => {
    const position = getFieldPosition({ key: positionKey, baseKey: key, baseTop });
    return fieldStyle(forcedTop ?? position.top, position.left, position.width, {
      textAlign: position.textAlign,
      whiteSpace: position.whiteSpace,
      fontSize: `${calibration.fontSize + (position.extraFontSize ?? 0)}px`,
      ...options
    });
  };

  const handleFieldMouseDown = (field: SelectedOcField, event: MouseEvent<HTMLDivElement>) => {
    const page = event.currentTarget.closest('.oc-virtual-page');
    if (!(page instanceof HTMLElement)) return;

    const rect = page.getBoundingClientRect();
    const position = getFieldPosition(field);

    event.preventDefault();
    event.stopPropagation();
    setSelectedField(field);
    setDragState({
      field,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startLeft: position.left,
      startTop: position.top,
      mmPerPixelX: calibration.pageWidth / rect.width,
      mmPerPixelY: PAGE_HEIGHT_MM / rect.height
    });
  };

  const renderField = (
    key: OcFieldKey,
    content: ReactNode,
    preview: boolean,
    options: CSSProperties = {},
    baseTop = 0,
    positionKey: string = key,
    forcedTop?: number
  ) => {
    const field = { key: positionKey, baseKey: key, baseTop };

    return (
      <div
        className={preview ? `oc-movable-field${selectedField?.key === positionKey ? ' selected' : ''}` : undefined}
        data-field-key={positionKey}
        onMouseDown={preview ? (event) => handleFieldMouseDown(field, event) : undefined}
        style={fieldPositionStyle(key, options, baseTop, positionKey, forcedTop)}
        title={preview ? positionKey : undefined}
      >
        {content}
      </div>
    );
  };

  const renderPrintableOrder = (orden: OrdenCompra, preview = false) => {
    const subtotal = calculateOrderSubtotal(orden);
    const currency = orden.moneda === 'D' ? '$' : 'S/.';
    const descriptionWidthMm = parseMmValue(
      getFieldPosition({ key: 'itemDescripcion', baseKey: 'itemDescripcion', baseTop: 0 }).width,
      80
    );
    const itemPages = paginateItemsByLayout(
      orden.items,
      calibration.itemStartY,
      calibration.fontSize,
      descriptionWidthMm
    );
    const pageCount = itemPages.length;

    return (
      <>
        {itemPages.map((pageItems, pageIndex) => {
          const isLastPage = pageIndex === pageCount - 1;

          return (
            <div
              key={`${orden.id}-${pageIndex}`}
              className={preview ? 'oc-virtual-page' : 'oc-print-page'}
              style={{ width: `${calibration.pageWidth}mm` }}
              onMouseMove={preview ? handleMouseMove : undefined}
              onMouseLeave={preview ? () => setHoverCoords(null) : undefined}
            >
        {preview && (
          <>
            <div className="oc-guide-box" style={{ top: '36mm', left: '31mm', width: '160mm', height: '26mm' }} />
            <div className="oc-guide-box" style={{ top: '62mm', left: '31mm', width: '160mm', height: '132mm' }} />
            <div className="oc-guide-box" style={{ top: '194mm', left: '31mm', width: '160mm', height: '26mm' }} />
          </>
        )}

        {renderField('numero', orden.numero, preview)}
        {renderField('email', `CORREO:${orden.email || ''}`, preview)}
        {renderField('pagina', 'Página 1 de 1', preview)}

        {renderField('pagina', `Página ${pageIndex + 1} de ${pageCount}`, preview, { background: '#fff' }, 0, `pagina:${pageIndex}`)}

        {renderField('razon', orden.razon, preview)}
        {renderField('encargado', orden.encargado, preview)}
        {renderField('direccion', orden.direccion, preview)}
        {renderField('ruc', orden.ruc, preview)}
        {renderField('telefono', orden.telefono, preview)}
        {renderField('fax', orden.fax, preview)}

        {renderField('fechaEmision', formatDate(orden.fechaEmision), preview)}
        {renderField('fechaEntrega', formatDate(orden.fechaEntrega), preview)}
        {renderField('formaPago', orden.formaPago, preview)}

        {(() => {
          return pageItems.map(({ item, layout, originalIndex }, index) => {
            const top = layout.top;
            const displayIndex = originalIndex + 1;

            return (
              <div key={item.idDet}>
                {renderField('itemNumero', displayIndex, preview, {}, top, `itemNumero:${index}`, top)}
                {renderField('itemCodigo', item.codigo, preview, {}, top, `itemCodigo:${index}`, top)}
                {renderField('itemDescripcion', item.descripcion, preview, {}, top, `itemDescripcion:${index}`, top)}
                {renderField('itemFecha', formatDate(orden.fechaEntrega), preview, {}, top, `itemFecha:${index}`, top)}
                {renderField('itemUnidad', item.unidad, preview, {}, top, `itemUnidad:${index}`, top)}
                {renderField('itemCantidad', formatMoney(item.cantidad), preview, {}, top, `itemCantidad:${index}`, top)}
                {renderField('itemPrecioSimbolo', currency, preview, {}, top, `itemPrecioSimbolo:${index}`, top)}
                {renderField('itemPrecio', formatMoney(item.valorUnitario), preview, {}, top, `itemPrecio:${index}`, top)}
                {renderField('itemTotalSimbolo', currency, preview, {}, top, `itemTotalSimbolo:${index}`, top)}
                {renderField('itemTotal', formatMoney(item.total), preview, {}, top, `itemTotal:${index}`, top)}
                {item.observacion && (
                  renderField('itemObservacion', `Obs: ${item.observacion}`, preview, {}, layout.obsTop, `itemObservacion:${index}`, layout.obsTop)
                )}
              </div>
            );
          });
        })()}

        {isLastPage && (
          <>
            {renderField(
              'comprobantesMensaje',
              'A LOS EMISORES DE COMPROBANTES ELECTRONICOS: Por favor enviar sus comprobantes a dep@ychiformas.com',
              preview
            )}
            {renderField('observaciones', orden.observaciones, preview)}
            {renderField('subtotalSimbolo', currency, preview)}
            {renderField('subtotal', formatMoney(subtotal), preview)}
            {renderField('igvSimbolo', currency, preview)}
            {renderField('igv', formatMoney(orden.igv), preview)}
            {renderField('totalSimbolo', currency, preview)}
            {renderField('total', formatMoney(orden.total), preview)}
          </>
        )}
            </div>
          );
        })}
      </>
    );
  };

  const previewOrders = selectedSummaries
    .map((orden) => detailsById.get(orden.id))
    .filter((orden): orden is OrdenCompra => Boolean(orden));

  return (
    <section className="screen-panel oc-container">
      <style>{`
        .oc-container {
          display: flex;
          flex-direction: column;
          min-height: calc(100vh - 88px);
        }
        .oc-layout {
          display: block;
          flex: 1;
          overflow: hidden;
          padding: 16px;
          position: relative;
        }
        .oc-controls {
          display: flex;
          flex-direction: column;
          gap: 16px;
          min-width: 0;
          width: 100%;
        }
        .oc-list-editor-grid {
          display: grid;
          gap: 12px;
          grid-template-columns: minmax(330px, 0.8fr) minmax(560px, 1.2fr);
          min-height: 0;
        }
        .settings-grid {
          display: grid;
          gap: 12px;
          grid-template-columns: repeat(2, 1fr);
        }
        .oc-numeric-input,
        .oc-settings-card input[type="number"],
        .oc-edit-table input {
          -moz-appearance: textfield;
        }
        .oc-numeric-input::-webkit-outer-spin-button,
        .oc-numeric-input::-webkit-inner-spin-button,
        .oc-settings-card input[type="number"]::-webkit-outer-spin-button,
        .oc-settings-card input[type="number"]::-webkit-inner-spin-button,
        .oc-edit-table input::-webkit-outer-spin-button,
        .oc-edit-table input::-webkit-inner-spin-button {
          -webkit-appearance: none;
          margin: 0;
        }
        .oc-preview {
          align-items: center;
          background: #334155;
          border-radius: 6px;
          display: flex;
          flex-direction: column;
          height: 100vh;
          max-height: 100vh;
          overflow-y: auto;
          padding: 12px;
          width: min(1040px, calc(100vw - 64px));
        }
        .oc-preview-backdrop {
          background: rgba(15, 23, 42, 0.46);
          display: flex;
          inset: 0;
          justify-content: flex-end;
          position: fixed;
          z-index: 50;
        }
        .oc-preview-drawer {
          background: #334155;
          box-shadow: -12px 0 30px rgba(15, 23, 42, 0.35);
          height: 100vh;
        }
        .oc-preview-toggle {
          align-items: center;
          background: #0f766e;
          border: 0;
          border-radius: 6px 0 0 6px;
          box-shadow: 0 6px 18px rgba(15, 23, 42, 0.28);
          color: #fff;
          cursor: pointer;
          display: flex;
          gap: 6px;
          padding: 10px 12px;
          position: fixed;
          right: 0;
          top: 50%;
          transform: translateY(-50%);
          z-index: 40;
        }
        .oc-search-card, .oc-settings-card {
          background: #fff;
          border: 1px solid #cbd5e1;
          border-radius: 6px;
          padding: 16px;
        }
        .oc-title {
          align-items: center;
          border-bottom: 1px solid #e2e8f0;
          color: #1e293b;
          display: flex;
          font-size: 16px;
          font-weight: 700;
          gap: 8px;
          margin: 0 0 14px;
          padding-bottom: 8px;
        }
        .oc-search-row {
          align-items: end;
          display: grid;
          gap: 10px;
          grid-template-columns: minmax(180px, 1fr) 150px 110px;
        }
        .oc-table-wrap {
          background: #fff;
          border: 1px solid #cbd5e1;
          border-radius: 6px;
          max-height: 520px;
          overflow: auto;
        }
        .oc-table {
          border-collapse: collapse;
          font-size: 13px;
          width: 100%;
        }
        .oc-table th, .oc-table td {
          border-bottom: 1px solid #e2e8f0;
          padding: 8px 10px;
        }
        .oc-table th {
          background: #f8fafc;
          color: #475569;
          position: sticky;
          top: 0;
        }
        .oc-table tr:hover {
          background: #f1f5f9;
        }
        .oc-table tr.oc-row-canceled {
          background: #fee2e2;
          color: #7f1d1d;
        }
        .oc-table tr.oc-row-canceled:hover {
          background: #fecaca;
        }
        .oc-status-badge {
          border-radius: 999px;
          display: inline-flex;
          font-size: 11px;
          font-weight: 800;
          line-height: 1;
          padding: 5px 8px;
          text-transform: uppercase;
        }
        .oc-status-badge.canceled {
          background: #fee2e2;
          color: #991b1b;
        }
        .oc-anular-button {
          background: #b91c1c !important;
          border-color: #b91c1c !important;
        }
        .oc-anular-button:disabled {
          cursor: not-allowed;
          opacity: 0.55;
        }
        .oc-edit-panel {
          border: 1px solid #dbe4ee;
          border-radius: 6px;
          max-height: 520px;
          overflow: auto;
          padding: 10px;
        }
        .oc-edit-title {
          align-items: center;
          color: #334155;
          display: flex;
          font-size: 13px;
          font-weight: 700;
          justify-content: space-between;
          gap: 10px;
          margin-bottom: 8px;
        }
        .oc-edit-form-grid {
          display: grid;
          gap: 8px 10px;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          margin-bottom: 10px;
        }
        .oc-edit-field {
          display: flex;
          flex-direction: column;
          gap: 4px;
          min-width: 0;
        }
        .oc-edit-field.wide {
          grid-column: span 2;
        }
        .oc-edit-field.full {
          grid-column: 1 / -1;
        }
        .oc-edit-field label {
          color: #475569;
          font-size: 11px;
          font-weight: 700;
        }
        .oc-edit-field input,
        .oc-edit-field textarea {
          border: 1px solid #cbd5e1;
          border-radius: 6px;
          font: inherit;
          font-size: 12px;
          min-height: 32px;
          padding: 6px 8px;
          width: 100%;
        }
        .oc-edit-field textarea {
          min-height: 54px;
          resize: vertical;
        }
        .oc-edit-field .oc-igv-toggle {
          align-items: center;
          border: 1px solid #cbd5e1;
          border-radius: 6px;
          color: #0f172a;
          display: flex;
          font-size: 12px;
          font-weight: 600;
          gap: 8px;
          min-height: 32px;
          padding: 6px 8px;
        }
        .oc-edit-field .oc-igv-toggle input {
          min-height: auto;
          padding: 0;
          width: auto;
        }
        .oc-edit-field input:disabled,
        .oc-edit-field textarea:disabled,
        .oc-edit-table input:disabled,
        .oc-edit-table textarea:disabled {
          background: #f8fafc;
          color: #64748b;
        }
        .oc-edit-table {
          border-collapse: collapse;
          font-size: 12px;
          width: 100%;
        }
        .oc-edit-table th,
        .oc-edit-table td {
          border-bottom: 1px solid #e2e8f0;
          padding: 5px 6px;
          text-align: left;
        }
        .oc-edit-table th {
          color: #475569;
          font-weight: 700;
        }
        .oc-edit-table input {
          font-size: 12px;
          height: 28px;
          padding: 4px 6px;
          text-align: right;
          width: 76px;
        }
        .oc-edit-table textarea {
          border: 1px solid #cbd5e1;
          border-radius: 6px;
          font: inherit;
          font-size: 12px;
          min-height: 44px;
          padding: 5px 6px;
          resize: vertical;
          width: 100%;
        }
        .oc-delete-item-button {
          align-items: center;
          background: #fff;
          border: 1px solid #fecaca;
          border-radius: 6px;
          color: #b91c1c;
          cursor: pointer;
          display: inline-flex;
          font-size: 11px;
          font-weight: 700;
          gap: 5px;
          min-height: 28px;
          padding: 4px 7px;
          white-space: nowrap;
        }
        .oc-delete-item-button:hover:not(:disabled) {
          background: #fef2f2;
        }
        .oc-delete-item-button:disabled {
          cursor: not-allowed;
          opacity: 0.5;
        }
        .oc-item-text-stack {
          display: grid;
          gap: 5px;
          min-width: 280px;
        }
        .oc-edit-total {
          color: #0f172a;
          display: flex;
          font-size: 12px;
          gap: 12px;
          justify-content: flex-end;
          margin-top: 8px;
        }
        .oc-preview-controls {
          align-items: center;
          background: rgba(15, 23, 42, 0.62);
          border-radius: 4px;
          color: #fff;
          display: flex;
          font-size: 13px;
          justify-content: space-between;
          margin-bottom: 12px;
          padding: 6px 12px;
          width: calc(100% - 24px);
        }
        .oc-preview-controls button {
          align-items: center;
          background: rgba(15, 23, 42, 0.4);
          border: 1px solid rgba(255, 255, 255, 0.22);
          border-radius: 4px;
          color: #fff;
          cursor: pointer;
          display: inline-flex;
          gap: 6px;
          padding: 5px 8px;
        }
        .oc-pages {
          align-items: center;
          display: flex;
          flex-direction: column;
          width: 100%;
        }
        .oc-virtual-page, .oc-print-page {
          background: #fff;
          height: ${PAGE_HEIGHT_MM}mm;
          position: relative;
        }
        .oc-virtual-page {
          background-image: linear-gradient(rgba(241, 245, 249, 0.5) 1px, transparent 1px),
                            linear-gradient(90deg, rgba(241, 245, 249, 0.5) 1px, transparent 1px);
          background-size: 5mm 5mm;
          border: 1px solid #94a3b8;
          box-shadow: 0 10px 25px rgba(0,0,0,0.3);
          cursor: crosshair;
        }
        .oc-guide-box {
          background: rgba(20, 184, 166, 0.03);
          border: 1px dotted rgba(20, 184, 166, 0.35);
          box-sizing: border-box;
          pointer-events: none;
          position: absolute;
        }
        .oc-movable-field {
          cursor: move;
          outline: 1px dashed transparent;
          outline-offset: 1px;
          user-select: none;
        }
        .oc-movable-field:hover {
          background: rgba(14, 165, 233, 0.08);
          outline-color: rgba(14, 165, 233, 0.55);
        }
        .oc-movable-field.selected {
          background: rgba(34, 197, 94, 0.12);
          outline: 2px solid rgba(34, 197, 94, 0.85);
          z-index: 5;
        }
        .oc-print-only {
          display: none;
        }
        .oc-modal-backdrop {
          align-items: center;
          background: rgba(15, 23, 42, 0.48);
          display: flex;
          inset: 0;
          justify-content: center;
          position: fixed;
          z-index: 80;
        }
        .oc-modal {
          background: #fff;
          border: 1px solid #cbd5e1;
          border-radius: 8px;
          box-shadow: 0 20px 45px rgba(15, 23, 42, 0.28);
          max-width: 420px;
          padding: 18px;
          width: calc(100vw - 32px);
        }
        .oc-modal-title {
          color: #0f172a;
          font-size: 17px;
          font-weight: 800;
          margin-bottom: 8px;
        }
        .oc-modal-message {
          color: #334155;
          font-size: 14px;
          line-height: 1.45;
          margin-bottom: 16px;
        }
        @media print {
          @page {
            size: ${calibration.pageWidth}mm ${PAGE_HEIGHT_MM}mm;
            margin: 0;
          }
          .no-print, .topbar, header, nav {
            display: none !important;
          }
          .oc-print-only {
            display: block !important;
          }
          body, html, .app-shell, main, .page, .screen-panel, .oc-container {
            background: #fff !important;
            border: none !important;
            display: block !important;
            height: auto !important;
            margin: 0 !important;
            min-height: 0 !important;
            overflow: visible !important;
            padding: 0 !important;
            position: static !important;
          }
          .oc-print-page {
            break-after: page;
            box-sizing: border-box;
            height: ${PAGE_HEIGHT_MM}mm;
            margin: 0 !important;
            overflow: hidden;
            page-break-after: always;
            position: relative;
            width: ${calibration.pageWidth}mm;
          }
          .oc-print-page:last-child {
            break-after: auto;
            page-break-after: auto;
          }
          .oc-print-page * {
            font-synthesis: none;
            text-rendering: geometricPrecision;
            -webkit-font-smoothing: antialiased;
          }
        }
        @media (max-width: 1100px) {
          .oc-list-editor-grid {
            grid-template-columns: 1fr;
          }
        }
      `}</style>

      <div className="oc-layout no-print">
        <div className="oc-controls">
          <form className="oc-search-card" onSubmit={handleSearch}>
            <h3 className="oc-title">
              <Search size={18} />
              Buscar Orden de Compra
            </h3>
            <div className="oc-search-row">
              <div className="form-group">
                <label style={{ fontSize: '13px', fontWeight: 600 }}>Nro. OC o proveedor</label>
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Ej: OC02600686 o ALFLEX"
                />
              </div>
              <div className="form-group">
                <label style={{ fontSize: '13px', fontWeight: 600 }}>Empresa</label>
                <select value={empresa} onChange={(event) => handleEmpresaChange(event.target.value as OrdenCompraEmpresa)}>
                  <option value="YP">Ambas</option>
                  <option value="Y">Ychiformas</option>
                  <option value="P">Paprinco</option>
                </select>
              </div>
              <button type="submit" className="tool-button primary-tool" disabled={loading}>
                {loading ? <RefreshCw size={16} className="animate-spin" /> : <Search size={16} />}
                Buscar
              </button>
            </div>
            {message && (
              <div className="inline-message" style={{ fontSize: '12.5px', marginTop: '10px' }}>
                {message}
              </div>
            )}
          </form>

          <div className="oc-search-card" style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
            <div style={{ alignItems: 'center', display: 'flex', justifyContent: 'space-between', marginBottom: '10px' }}>
              <h3 className="oc-title" style={{ border: 0, margin: 0, padding: 0 }}>
                Órdenes de Compra
              </h3>
              <span style={{ color: '#64748b', fontSize: '12px' }}>
                {selectedIds.size} seleccionadas
              </span>
            </div>

            <div className="oc-list-editor-grid">
              <div className="oc-table-wrap">
                <table className="oc-table">
                  <thead>
                    <tr>
                      <th className="checkbox-cell" onClick={toggleSelectAll}>
                        {selectedIds.size === ordenes.length && ordenes.length > 0 ? <CheckSquare size={16} /> : <Square size={16} />}
                      </th>
                      <th>OC</th>
                      <th>Proveedor</th>
                      <th>Fecha</th>
                      <th>Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ordenes.map((orden) => (
                      <tr
                        key={orden.id}
                        className={isOrdenAnulada(orden) ? 'oc-row-canceled' : undefined}
                        onDoubleClick={() => setSelectedIds(new Set([orden.id]))}
                      >
                        <td className="checkbox-cell" onClick={() => toggleSelect(orden.id)}>
                          {selectedIds.has(orden.id) ? <CheckSquare size={16} /> : <Square size={16} />}
                        </td>
                        <td>
                          <strong>{orden.numero}</strong>
                          {isOrdenAnulada(orden) && (
                            <div style={{ marginTop: '4px' }}>
                              <span className="oc-status-badge canceled">Anulada</span>
                            </div>
                          )}
                        </td>
                        <td>{orden.razon}</td>
                        <td>{formatDate(orden.fechaEmision)}</td>
                        <td>{orden.moneda === 'D' ? '$' : 'S/.'} {formatMoney(orden.total)}</td>
                      </tr>
                    ))}
                    {ordenes.length === 0 && (
                      <tr>
                        <td colSpan={5} className="empty-row">Sin órdenes de compra para mostrar.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              <div className="oc-edit-panel">
                {previewOrders.length === 0 ? (
                  <div style={{ color: '#64748b', fontSize: '13px', padding: '8px' }}>
                    Seleccione una OC para editar datos de impresion, cantidades y precios.
                  </div>
                ) : previewOrders.map((orden) => {
                  const subtotal = calculateOrderSubtotal(orden);
                  const anulada = isOrdenAnulada(orden);
                  const isCanceling = cancelingOrderIds.has(orden.id);
                  const isGeneratingPdf = pdfGeneratingIds.has(orden.id);
                  return (
                    <div key={`edit-${orden.id}`} style={{ marginBottom: previewOrders.length > 1 ? '14px' : 0 }}>
                      <div className="oc-edit-title">
                        <span>
                          {orden.numero} - Editar datos de impresion
                          {anulada && (
                            <span className="oc-status-badge canceled" style={{ marginLeft: '8px' }}>Anulada</span>
                          )}
                        </span>
                        <div style={{ alignItems: 'center', display: 'flex', gap: '8px' }}>
                          {dirtyOrderIds.has(orden.id) && !anulada && (
                            <button
                              type="button"
                              className="tool-button primary-tool"
                              disabled={savingOrderIds.has(orden.id)}
                              onClick={() => handleSaveImportes(orden)}
                              style={{ minHeight: '30px', padding: '5px 10px' }}
                            >
                              {savingOrderIds.has(orden.id) ? <RefreshCw size={15} className="animate-spin" /> : <Save size={15} />}
                              Guardar Cambios
                            </button>
                          )}
                          <button
                            type="button"
                            className="tool-button secondary-button"
                            disabled={isGeneratingPdf}
                            onClick={() => handleDownloadPdf(orden)}
                            style={{ minHeight: '30px', padding: '5px 10px' }}
                          >
                            {isGeneratingPdf ? <RefreshCw size={15} className="animate-spin" /> : <FileText size={15} />}
                            PDF
                          </button>
                          <button
                            type="button"
                            className="tool-button primary-tool oc-anular-button"
                            disabled={anulada || isCanceling}
                            onClick={() => handleAnularOrden(orden)}
                            style={{ minHeight: '30px', padding: '5px 10px' }}
                          >
                            {isCanceling ? <RefreshCw size={15} className="animate-spin" /> : <Ban size={15} />}
                            {anulada ? 'Anulada' : 'Anular'}
                          </button>
                        </div>
                      </div>
                      {anulada && (
                        <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '6px', color: '#991b1b', fontSize: '13px', marginBottom: '10px', padding: '8px 10px' }}>
                          Esta orden de compra fue anulada. No se puede editar ni imprimir.
                        </div>
                      )}
                      <div className="oc-edit-form-grid">
                        <div className="oc-edit-field">
                          <label>Fecha emision</label>
                          <input
                            type="date"
                            value={formatDateInput(orden.fechaEmision)}
                            disabled={anulada}
                            onChange={(event) => updateOrderValue(orden.id, 'fechaEmision', event.target.value)}
                          />
                        </div>
                        <div className="oc-edit-field">
                          <label>Fecha entrega</label>
                          <input
                            type="date"
                            value={formatDateInput(orden.fechaEntrega)}
                            disabled={anulada}
                            onChange={(event) => updateOrderValue(orden.id, 'fechaEntrega', event.target.value)}
                          />
                        </div>
                        <div className="oc-edit-field wide">
                          <label>Correo</label>
                          <input
                            value={orden.email ?? ''}
                            disabled={anulada}
                            maxLength={50}
                            onChange={(event) => updateOrderValue(orden.id, 'email', event.target.value)}
                          />
                        </div>
                        <div className="oc-edit-field wide">
                          <label>Encargado</label>
                          <input
                            value={orden.encargado ?? ''}
                            disabled={anulada}
                            maxLength={100}
                            onChange={(event) => updateOrderValue(orden.id, 'encargado', event.target.value)}
                          />
                        </div>
                        <div className="oc-edit-field">
                          <label>Forma de pago</label>
                          <input value={orden.formaPago ?? ''} disabled title="Este dato viene de una propiedad de la BD." />
                        </div>
                        <div className="oc-edit-field">
                          <label>IGV</label>
                          <label className="oc-igv-toggle">
                            <input
                              type="checkbox"
                              checked={orderHasIgv(orden)}
                              disabled={anulada}
                              onChange={(event) => updateOrderIgv(orden.id, event.target.checked)}
                            />
                            Aplicar 18%
                          </label>
                        </div>
                        <div className="oc-edit-field full">
                          <label>Referencia / observaciones</label>
                          <textarea
                            value={orden.observaciones ?? ''}
                            disabled={anulada}
                            maxLength={750}
                            onChange={(event) => updateOrderValue(orden.id, 'observaciones', event.target.value)}
                          />
                        </div>
                      </div>
                      <table className="oc-edit-table">
                        <thead>
                          <tr>
                            <th>Item</th>
                            <th>Descripcion</th>
                            <th>Obs.</th>
                          <th>Cant.</th>
                          <th>P.Unit</th>
                          <th>Total</th>
                          <th></th>
                          </tr>
                        </thead>
                        <tbody>
                          {orden.items.map((item, index) => (
                            <tr key={item.idDet}>
                              <td>{index + 1}</td>
                              <td>
                                <textarea
                                  value={item.descripcion ?? ''}
                                  disabled={anulada}
                                  maxLength={400}
                                  onChange={(event) => updateItemValue(orden.id, item.idDet, 'descripcion', event.target.value)}
                                />
                              </td>
                              <td>
                                <textarea
                                  value={item.observacion ?? ''}
                                  disabled={anulada}
                                  maxLength={100}
                                  onChange={(event) => updateItemValue(orden.id, item.idDet, 'observacion', event.target.value)}
                                />
                              </td>
                              <td>
                                <NumericInput
                                  value={item.cantidad}
                                  disabled={anulada}
                                  onChange={(val) => updateItemValue(orden.id, item.idDet, 'cantidad', String(val))}
                                />
                              </td>
                              <td>
                                <NumericInput
                                  value={item.valorUnitario}
                                  disabled={anulada}
                                  onChange={(val) => updateItemValue(orden.id, item.idDet, 'valorUnitario', String(val))}
                                />
                              </td>
                              <td>{orden.moneda === 'D' ? '$' : 'S/.'} {formatMoney(item.total)}</td>
                              <td>
                                <button
                                  type="button"
                                  className="oc-delete-item-button"
                                  disabled={anulada || orden.items.length <= 1}
                                  onClick={() => removeOrderItem(orden.id, item.idDet)}
                                  title={orden.items.length <= 1 ? 'La orden debe conservar al menos un item.' : 'Eliminar item'}
                                >
                                  <Trash2 size={14} />
                                  Eliminar
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      <div className="oc-edit-total">
                        <span>Sub-total: {formatMoney(subtotal)}</span>
                        <span>IGV: {formatMoney(orden.igv)}</span>
                        <span>Total: {formatMoney(orden.total)}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div style={{ display: 'flex', gap: '10px', marginTop: '14px' }}>
              <button
                type="button"
                className="tool-button primary-tool flex-grow"
                onClick={handlePrint}
                disabled={selectedIds.size === 0 || loadingDetails || selectedHasAnulada}
                title={selectedHasAnulada ? 'No se puede imprimir una orden de compra anulada.' : undefined}
                style={{ background: '#16823d', borderColor: '#16823d' }}
              >
                {loadingDetails ? <RefreshCw size={16} className="animate-spin" /> : <Printer size={16} />}
                {selectedHasAnulada ? 'Impresión bloqueada' : `Imprimir Selección (${selectedIds.size})`}
              </button>
              <button type="button" className="tool-button secondary-button" onClick={() => setShowSettings(!showSettings)}>
                <Sliders size={16} />
                Calibrar
              </button>
            </div>
          </div>

          {showSettings && (
            <div className="oc-settings-card">
              <h3 className="oc-title">
                <Sliders size={18} />
                Calibración OC (mm / px)
              </h3>
              <div className="settings-grid">
                <div className="form-group">
                  <label style={{ fontSize: '12px' }}>Desplazar Vertical (mm)</label>
                  <NumericInput value={calibration.offsetY} onChange={(val) => saveCalibration({ ...calibration, offsetY: val })} />
                </div>
                <div className="form-group">
                  <label style={{ fontSize: '12px' }}>Desplazar Horizontal (mm)</label>
                  <NumericInput value={calibration.offsetX} onChange={(val) => saveCalibration({ ...calibration, offsetX: val })} />
                </div>
                <div className="form-group">
                  <label style={{ fontSize: '12px' }}>Ancho de Formato (mm)</label>
                  <NumericInput value={calibration.pageWidth} onChange={(val) => saveCalibration({ ...calibration, pageWidth: val })} />
                </div>
                <div className="form-group">
                  <label style={{ fontSize: '12px' }}>Tamaño de Fuente (px)</label>
                  <NumericInput value={calibration.fontSize} onChange={(val) => saveCalibration({ ...calibration, fontSize: val })} />
                </div>
                <div className="form-group">
                  <label style={{ fontSize: '12px' }}>Fuente</label>
                  <select value={calibration.fontFamily} onChange={(event) => saveCalibration({ ...calibration, fontFamily: event.target.value })}>
                    <option value="Courier New">Courier New</option>
                    <option value="Arial">Arial</option>
                    <option value="Consolas">Consolas</option>
                  </select>
                </div>
                <div className="form-group">
                  <label style={{ fontSize: '12px' }}>Estilo</label>
                  <label style={{ alignItems: 'center', display: 'flex', gap: '8px', minHeight: '34px' }}>
                    <input type="checkbox" checked={calibration.bold} onChange={(event) => saveCalibration({ ...calibration, bold: event.target.checked })} style={{ width: 'auto', minHeight: 'auto' }} />
                    Negrita
                  </label>
                </div>
                <div className="form-group">
                  <label style={{ fontSize: '12px' }}>Inicio de Ítems (mm)</label>
                  <NumericInput value={calibration.itemStartY} onChange={(val) => saveCalibration({ ...calibration, itemStartY: val })} />
                </div>
                <div className="form-group">
                  <label style={{ fontSize: '12px' }}>Espacio entre Ítems (mm)</label>
                  <NumericInput value={calibration.itemRowGap} onChange={(val) => saveCalibration({ ...calibration, itemRowGap: val })} />
                </div>
              </div>
              <div style={{ borderTop: '1px solid #e2e8f0', marginTop: '12px', paddingTop: '12px' }}>
                <div style={{ color: '#334155', fontSize: '12px', fontWeight: 700, marginBottom: '8px' }}>
                  Dato seleccionado: {selectedField?.key ?? 'ninguno'}
                  {selectedField && (
                    <span style={{ color: '#64748b', fontWeight: 600 }}>
                      {' '}X={getFieldPosition(selectedField).left.toFixed(1)}mm, Y={getFieldPosition(selectedField).top.toFixed(1)}mm, Ancho={parseFloat(getFieldPosition(selectedField).width) || 0}mm
                    </span>
                  )}
                </div>
                {selectedField && (
                  <div className="form-group" style={{ marginBottom: '10px' }}>
                    <label style={{ fontSize: '12px' }}>Ancho de {selectedField.key} (mm)</label>
                    <NumericInput
                      value={parseFloat(getFieldPosition(selectedField).width) || 74}
                      onChange={(val) => updateSelectedFieldWidth(val)}
                    />
                  </div>
                )}
                <div style={{ display: 'grid', gap: '8px', gridTemplateColumns: '1fr 1fr' }}>
                  <button type="button" className="tool-button secondary-button" onClick={handleCopyPositions}>
                    Copiar Coordenadas
                  </button>
                  <button
                    type="button"
                    className="tool-button secondary-button"
                    style={{ color: '#b91c1c' }}
                    onClick={() => saveFieldPositions(DEFAULT_OC_FIELD_POSITIONS)}
                  >
                    Restaurar Coordenadas
                  </button>
                </div>
              </div>
              <button
                type="button"
                className="tool-button secondary-button"
                style={{ color: '#b91c1c', marginTop: '12px', width: '100%' }}
                onClick={() => saveCalibration(DEFAULT_OC_CALIBRATION)}
              >
                Restaurar Valores por Defecto
              </button>
            </div>
          )}
        </div>
      </div>

      <button type="button" className="oc-preview-toggle no-print" onClick={() => setShowPreviewOverlay(true)}>
        <ChevronLeft size={18} />
        Vista previa
      </button>

      {showPreviewOverlay && (
        <div className="oc-preview-backdrop no-print" onMouseDown={() => setShowPreviewOverlay(false)}>
          <div className="oc-preview-drawer" onMouseDown={(event) => event.stopPropagation()}>
            <div className="oc-preview">
              <div className="oc-preview-controls">
                <button type="button" onClick={() => setShowPreviewOverlay(false)}>
                  <X size={16} />
                  Cerrar
                </button>
                <span>Vista previa OC</span>
                {hoverCoords && (
                  <span style={{ color: '#38bdf8', fontWeight: 700 }}>
                    X={hoverCoords.x.toFixed(1)}mm, Y={hoverCoords.y.toFixed(1)}mm
                  </span>
                )}
                <div style={{ alignItems: 'center', display: 'flex', gap: '8px' }}>
                  <span>Zoom: {Math.round(previewZoom * 100)}%</span>
                  <input type="range" min="0.3" max="1" step="0.05" value={previewZoom} onChange={(event) => setPreviewZoom(Number(event.target.value))} style={{ width: '120px' }} />
                </div>
              </div>

              <div className="oc-pages">
                {previewOrders.length === 0 ? (
                  <div style={{ color: '#94a3b8', fontSize: '14px', margin: '40px auto', textAlign: 'center' }}>
                    Seleccione una OC para previsualizarla.
                  </div>
                ) : (
                  previewOrders.map((orden) => (
                    <div
                      key={orden.id}
                      style={{
                        marginBottom: `calc(-${PAGE_HEIGHT_MM}mm * ${1 - previewZoom} + 20px)`,
                        transform: `scale(${previewZoom})`,
                        transformOrigin: 'top center'
                      }}
                    >
                      {renderPrintableOrder(orden, true)}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {modalMessage && (
        <div className="oc-modal-backdrop no-print" onMouseDown={() => setModalMessage('')}>
          <div className="oc-modal" onMouseDown={(event) => event.stopPropagation()}>
            <div className="oc-modal-title">Orden de Compra</div>
            <div className="oc-modal-message">{modalMessage}</div>
            <button type="button" className="tool-button primary-tool" onClick={() => setModalMessage('')} style={{ width: '100%' }}>
              Aceptar
            </button>
          </div>
        </div>
      )}

      <div className="oc-print-only">
        {printableOrders.map((orden) => renderPrintableOrder(orden))}
      </div>
    </section>
  );
}
