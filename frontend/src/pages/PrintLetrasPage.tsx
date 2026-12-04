import { useEffect, useState, type CSSProperties, type MouseEvent } from 'react';
import { Printer, RefreshCw, Search, Sliders, CheckSquare, Square } from 'lucide-react';
import { letraService, type Letra } from '../services/LetraService';



interface CalibrationSettings {
  offsetY: number; // general vertical offset in mm
  offsetX: number; // general horizontal offset in mm
  copyGap: number; // vertical offset specifically for the second copy in mm
  fontSize: number; // font size in pixels
  fontFamily: string; // font-family
  bold: boolean; // whether text should be bold
}

interface LetterFieldPosition {
  top: number;
  left: number;
  width: string;
}

interface SelectedLetterField {
  key: string;
  label: string;
}

const PAGE_WIDTH_MM = 215.9;
const LETTER_PAGE_HEIGHT_MM = 279.4;
const COPY_OFFSET_MM = 139.7;
const LETTER_CALIBRATION_STORAGE_KEY = 'letra_print_calibration';
const LETTER_FIELD_POSITIONS_STORAGE_KEY = 'letra_print_field_positions_v1';
const LETTER_TYPOGRAPHY_MIGRATION_KEY = 'letra_print_typography_v2';

const DEFAULT_CALIBRATION: CalibrationSettings = {
  offsetY: 0,
  offsetX: 0,
  copyGap: 0,
  fontSize: 13,
  fontFamily: 'Arial',
  bold: false
};

const BASE_LETTER_FIELD_POSITIONS: Record<string, LetterFieldPosition> = {
  numero: { top: 9.5, left: 30, width: '30mm' },
  refGirador: { top: 9.5, left: 51, width: '30mm' },
  giroDia: { top: 9.5, left: 75, width: '8mm' },
  giroMes: { top: 9.5, left: 85, width: '8mm' },
  giroAnio: { top: 9.5, left: 95, width: '8mm' },
  lugarGiro: { top: 9.5, left: 114, width: '25mm' },
  vencDia: { top: 9.5, left: 134, width: '8mm' },
  vencMes: { top: 9.5, left: 144, width: '8mm' },
  vencAnio: { top: 9.5, left: 154, width: '8mm' },
  monedaImporte: { top: 9.5, left: 172, width: '38mm' },
  montoLetras: { top: 23, left: 44, width: '165mm' },
  clienteNombre: { top: 36, left: 38, width: '115mm' },
  clienteDireccion: { top: 44.5, left: 37, width: '72mm' },
  clienteLocalidad: { top: 48, left: 84.5, width: '55mm' },
  clienteRuc: { top: 52.5, left: 35, width: '45mm' },
  clienteTelefono: { top: 52.5, left: 84, width: '55mm' }
};

function normalizeCalibration(settings: Partial<CalibrationSettings>): CalibrationSettings {
  return { ...DEFAULT_CALIBRATION, ...settings };
}

function getDefaultLetterFieldPosition(fieldId: string, isSecondCopy: boolean): LetterFieldPosition {
  const base = BASE_LETTER_FIELD_POSITIONS[fieldId] ?? { top: 0, left: 0, width: 'auto' };
  return {
    ...base,
    top: base.top + (isSecondCopy ? COPY_OFFSET_MM : 0)
  };
}

function normalizeFieldPositions(settings: Record<string, Partial<LetterFieldPosition>> = {}) {
  const normalized: Record<string, LetterFieldPosition> = {};

  Object.entries(settings).forEach(([key, value]) => {
    const [fieldId, copyKey] = key.split(':');
    if (!fieldId || (copyKey !== 'original' && copyKey !== 'copia')) return;
    normalized[key] = {
      ...getDefaultLetterFieldPosition(fieldId, copyKey === 'copia'),
      ...value
    };
  });

  return normalized;
}

function roundMm(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function PrintLetrasPage() {
  const [numeros, setNumeros] = useState('');
  const [letras, setLetras] = useState<Letra[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [hoverCoords, setHoverCoords] = useState<{ x: number; y: number } | null>(null);
  
  // Calibration panel settings
  const [calibration, setCalibration] = useState<CalibrationSettings>(DEFAULT_CALIBRATION);
  const [fieldPositions, setFieldPositions] = useState<Record<string, LetterFieldPosition>>({});
  const [selectedField, setSelectedField] = useState<SelectedLetterField | null>(null);
  const [dragState, setDragState] = useState<{
    field: SelectedLetterField;
    startClientX: number;
    startClientY: number;
    startTop: number;
    startLeft: number;
    mmPerPixelX: number;
    mmPerPixelY: number;
  } | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [previewZoom, setPreviewZoom] = useState(0.6);

  // Load calibration from localStorage on mount
  useEffect(() => {
    const saved = localStorage.getItem(LETTER_CALIBRATION_STORAGE_KEY);
    let loadedCalibration = DEFAULT_CALIBRATION;
    if (saved) {
      try {
        loadedCalibration = normalizeCalibration(JSON.parse(saved));
      } catch (e) {
        console.error('Failed to parse calibration settings', e);
      }
    }

    // Preserve all placement settings while replacing the old heavy print defaults.
    if (localStorage.getItem(LETTER_TYPOGRAPHY_MIGRATION_KEY) !== '1') {
      loadedCalibration = {
        ...loadedCalibration,
        fontFamily: DEFAULT_CALIBRATION.fontFamily,
        bold: DEFAULT_CALIBRATION.bold
      };
      localStorage.setItem(LETTER_CALIBRATION_STORAGE_KEY, JSON.stringify(loadedCalibration));
      localStorage.setItem(LETTER_TYPOGRAPHY_MIGRATION_KEY, '1');
    }
    setCalibration(loadedCalibration);

    const savedPositions = localStorage.getItem(LETTER_FIELD_POSITIONS_STORAGE_KEY);
    if (savedPositions) {
      try {
        setFieldPositions(normalizeFieldPositions(JSON.parse(savedPositions)));
      } catch (e) {
        console.error('Failed to parse letter field positions', e);
      }
    }
  }, []);

  const saveCalibration = (newVal: CalibrationSettings) => {
    const normalized = normalizeCalibration(newVal);
    setCalibration(normalized);
    localStorage.setItem(LETTER_CALIBRATION_STORAGE_KEY, JSON.stringify(normalized));
  };

  const saveFieldPositions = (next: Record<string, LetterFieldPosition>) => {
    const normalized = normalizeFieldPositions(next);
    setFieldPositions(normalized);
    localStorage.setItem(LETTER_FIELD_POSITIONS_STORAGE_KEY, JSON.stringify(normalized));
  };

  const getLetterFieldPosition = (fieldId: string, isSecondCopy: boolean): LetterFieldPosition => {
    const key = `${fieldId}:${isSecondCopy ? 'copia' : 'original'}`;
    return fieldPositions[key] ?? getDefaultLetterFieldPosition(fieldId, isSecondCopy);
  };

  const moveField = (field: SelectedLetterField, deltaX: number, deltaY: number) => {
    const [fieldId, copyKey] = field.key.split(':');
    const position = getLetterFieldPosition(fieldId, copyKey === 'copia');
    saveFieldPositions({
      ...fieldPositions,
      [field.key]: {
        ...position,
        left: roundMm(position.left + deltaX),
        top: roundMm(position.top + deltaY)
      }
    });
  };

  const updateSelectedFieldWidth = (widthMm: number) => {
    if (!selectedField) return;
    const [fieldId, copyKey] = selectedField.key.split(':');
    const position = getLetterFieldPosition(fieldId, copyKey === 'copia');
    saveFieldPositions({
      ...fieldPositions,
      [selectedField.key]: {
        ...position,
        width: `${widthMm}mm`
      }
    });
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
          ...fieldPositions[dragState.field.key],
          left: roundMm(dragState.startLeft + (event.clientX - dragState.startClientX) * dragState.mmPerPixelX),
          top: roundMm(dragState.startTop + (event.clientY - dragState.startClientY) * dragState.mmPerPixelY)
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

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const xMm = ((e.clientX - rect.left) / rect.width) * PAGE_WIDTH_MM;
    const yMm = ((e.clientY - rect.top) / rect.height) * LETTER_PAGE_HEIGHT_MM;
    setHoverCoords({ x: xMm, y: yMm });
  };

  const handleMouseLeave = () => {
    setHoverCoords(null);
  };

  const handleSearchQuery = async (searchNum: string) => {
    setLoading(true);
    setMessage(searchNum ? 'Buscando letras...' : 'Cargando letras recientes...');
    setLetras([]);
    setSelectedIds(new Set());

    try {
      const results = await letraService.search(searchNum);
      setLetras(results); 
      if (results.length === 0) {
        setMessage('No se encontraron letras.');
      } else {
        if (searchNum) {
          setMessage(`Búsqueda finalizada. Se encontraron ${results.length} letras.`);
        } else {
          setMessage(`Se cargaron las ${results.length} letras más recientes.`);
        }
        // Keep printing intentionally one letter at a time.
        setSelectedIds(results[0] ? new Set([results[0].numero]) : new Set());
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Error al consultar las letras.');
    } finally {
      setLoading(false);
    }
  };

  // Fetch recent letters on mount
  useEffect(() => {
    handleSearchQuery('');
  }, []);

  const handleSearch = (e?: React.FormEvent) => {
    e?.preventDefault();
    handleSearchQuery(numeros);
  };

  const toggleSelect = (numero: string) => {
    setSelectedIds(selectedIds.has(numero) ? new Set() : new Set([numero]));
  };

  const selectedLetters = letras.filter(l => selectedIds.has(l.numero));
  const handlePrint = () => {
    if (selectedIds.size === 0) {
      alert('Seleccione al menos una letra para imprimir.');
      return;
    }

    window.print();
  };

  // Helper to extract day, month, year from SQL ISO date
  const parseDateParts = (dateStr: string | null) => {
    if (!dateStr) return { day: '', month: '', year: '' };
    const dateText = String(dateStr);
    const match = dateText.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (match) {
      return { day: match[3], month: match[2], year: match[1].slice(-2) };
    }
    const dateObj = new Date(dateText);
    if (isNaN(dateObj.getTime())) return { day: '', month: '', year: '' };
    
    // We adjust date handling for timezone offsets
    const day = String(dateObj.getUTCDate()).padStart(2, '0');
    const month = String(dateObj.getUTCMonth() + 1).padStart(2, '0');
    const year = String(dateObj.getUTCFullYear()).slice(-2); // 2 digit year

    return { day, month, year };
  };

  const formatSqlDate = (dateStr: string | null) => {
    const { day, month, year } = parseDateParts(dateStr);
    return day && month && year ? `${day}/${month}/20${year}` : '';
  };

  const cleanDireccion = (dir: string, dep?: string) => {
    if (!dir) return '';
    let cleaned = dir
      .replace(/[\r\n]+/g, ' ')
      .replace(/\s*\/\s*/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (dep) {
      const depClean = dep.trim().toUpperCase();
      if (depClean) {
        // Escapes any regex special characters in depClean
        const escapedDep = depClean.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
        const regex = new RegExp(`[,\\s\\-]*${escapedDep}\\s*$`, 'i');
        cleaned = cleaned.replace(regex, '').trim();
      }
    }
    return cleaned;
  };

  // Base coordinates mapping for Peruvian Letra de Cambio (in mm)
  const getFieldStyle = (
    fieldId: string, 
    value: string | number, 
    isSecondCopy: boolean = false
  ): CSSProperties => {
    const position = getLetterFieldPosition(fieldId, isSecondCopy);
    const finalTop = position.top + calibration.offsetY + (isSecondCopy ? calibration.copyGap : 0);
    const finalLeft = position.left + calibration.offsetX;

    const isAddress = fieldId === 'clienteDireccion';

    return {
      position: 'absolute',
      top: `${finalTop}mm`,
      left: `${finalLeft}mm`,
      width: position.width,
      fontSize: `${calibration.fontSize}px`,
      fontFamily: calibration.fontFamily,
      fontWeight: calibration.bold ? 'bold' : 'normal',
      whiteSpace: isAddress ? 'normal' : 'nowrap',
      lineHeight: isAddress ? '1.1' : 'normal',
      overflow: 'hidden',
      textOverflow: isAddress ? 'clip' : 'ellipsis',
      textAlign: (fieldId.endsWith('Dia') || fieldId.endsWith('Mes') || fieldId.endsWith('Anio')) ? 'center' : 'left'
    };
  };

  const handleFieldMouseDown = (
    field: SelectedLetterField,
    event: MouseEvent<HTMLDivElement>
  ) => {
    event.preventDefault();
    event.stopPropagation();

    const page = event.currentTarget.closest('.virtual-page');
    if (!(page instanceof HTMLElement)) return;

    const rect = page.getBoundingClientRect();
    const [fieldId, copyKey] = field.key.split(':');
    const position = getLetterFieldPosition(fieldId, copyKey === 'copia');
    setSelectedField(field);
    setShowSettings(true);
    setDragState({
      field,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startTop: position.top,
      startLeft: position.left,
      mmPerPixelX: PAGE_WIDTH_MM / rect.width,
      mmPerPixelY: LETTER_PAGE_HEIGHT_MM / rect.height
    });
  };

  const renderFields = (letra: Letra, isSecondCopy: boolean = false, preview = false) => {
    const giro = parseDateParts(letra.fechaGiro);
    const venc = parseDateParts(letra.fechaVencimiento);
    const formattedImporte = `${letra.moneda === '$' ? '$' : 'S/.'} ${Number(letra.importe || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

    const fields = [
      { id: 'numero', val: letra.numero },
      { id: 'refGirador', val: letra.refGirador || '' },
      { id: 'giroDia', val: giro.day },
      { id: 'giroMes', val: giro.month },
      { id: 'giroAnio', val: giro.year },
      { id: 'lugarGiro', val: letra.lugar },
      { id: 'vencDia', val: venc.day },
      { id: 'vencMes', val: venc.month },
      { id: 'vencAnio', val: venc.year },
      { id: 'monedaImporte', val: formattedImporte },
      { id: 'montoLetras', val: letra.monto },
      { id: 'clienteNombre', val: letra.cliente },
      { id: 'clienteDireccion', val: cleanDireccion(letra.direccion, letra.departamento) },
      { id: 'clienteLocalidad', val: letra.departamento },
      { id: 'clienteRuc', val: letra.ruc },
      { id: 'clienteTelefono', val: letra.telefono || '' }
    ];

    return fields.map((field) => {
      const key = `${field.id}:${isSecondCopy ? 'copia' : 'original'}`;
      const selected = selectedField?.key === key;

      return (
      <div 
        key={key} 
        style={getFieldStyle(field.id, field.val, isSecondCopy)}
        className={preview ? `print-text-field letter-movable-field${selected ? ' selected' : ''}` : 'print-text-field'}
        data-field-key={key}
        onMouseDown={preview ? (event) => handleFieldMouseDown({ key, label: `${field.id} ${isSecondCopy ? 'copia' : 'original'}` }, event) : undefined}
        title={`${field.id}: ${field.val}`}
      >
        {field.val}
      </div>
    );
    });
  };

  return (
    <section className="screen-panel letters-container">
      {/* CSS Styles block - combining normal UI styling and printable layout */}
      <style>{`
        .letters-container {
          display: flex;
          flex-direction: column;
          min-height: calc(100vh - 88px);
        }
        .main-layout {
          display: flex;
          flex: 1;
          gap: 16px;
          padding: 16px;
          overflow: hidden;
        }
        .controls-pane {
          flex: 1.1;
          display: flex;
          flex-direction: column;
          gap: 16px;
          min-width: 380px;
        }
        .preview-pane {
          flex: 1.4;
          background: #334155;
          border-radius: 6px;
          display: flex;
          flex-direction: column;
          align-items: center;
          padding: 12px;
          overflow-y: auto;
          max-height: calc(100vh - 120px);
          position: relative;
        }
        .search-card, .settings-card {
          background: #ffffff;
          border: 1px solid #cbd5e1;
          border-radius: 6px;
          padding: 16px;
          box-shadow: 0 1px 3px rgba(0,0,0,0.05);
        }
        .card-title {
          font-size: 16px;
          font-weight: 700;
          color: #1e293b;
          margin: 0 0 14px 0;
          display: flex;
          align-items: center;
          gap: 8px;
          border-bottom: 1px solid #e2e8f0;
          padding-bottom: 8px;
        }
        .search-form-row {
          display: flex;
          gap: 12px;
          align-items: flex-end;
        }
        .form-group {
          display: flex;
          flex-direction: column;
          gap: 6px;
        }
        .flex-grow {
          flex: 1;
        }
        .letters-table-wrap {
          border: 1px solid #cbd5e1;
          border-radius: 6px;
          overflow: hidden;
          background: #fff;
          max-height: 280px;
          overflow-y: auto;
        }
        .letters-table {
          width: 100%;
          border-collapse: collapse;
          font-size: 13px;
        }
        .letters-table th, .letters-table td {
          padding: 8px 12px;
          text-align: left;
          border-bottom: 1px solid #e2e8f0;
        }
        .letters-table th {
          background: #f8fafc;
          font-weight: 700;
          color: #475569;
          position: sticky;
          top: 0;
        }
        .letters-table tr:hover {
          background: #f1f5f9;
        }
        .checkbox-cell {
          width: 40px;
          text-align: center;
          cursor: pointer;
        }
        .settings-grid {
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          gap: 12px;
        }
        .preview-controls {
          width: 100%;
          display: flex;
          justify-content: space-between;
          align-items: center;
          background: rgba(15, 23, 42, 0.6);
          padding: 6px 12px;
          border-radius: 4px;
          margin-bottom: 12px;
          color: #fff;
          font-size: 13px;
        }
        .zoom-slider {
          display: flex;
          align-items: center;
          gap: 8px;
        }
        .zoom-slider input {
          width: 120px;
          min-height: auto;
        }

        /* Virtual Printable Page (Screen Mockup) */
        .virtual-page-scroll-container {
          width: 100%;
          display: flex;
          flex-direction: column;
          align-items: center;
          flex: 1;
        }
        .virtual-page {
          background: #fff;
          border: 1px solid #94a3b8;
          box-shadow: 0 10px 25px rgba(0,0,0,0.3);
          width: 215.9mm;
          height: 279.4mm;
          position: relative;
          background-image: linear-gradient(rgba(241, 245, 249, 0.4) 1px, transparent 1px),
                            linear-gradient(90deg, rgba(241, 245, 249, 0.4) 1px, transparent 1px);
          background-size: 5mm 5mm;
        }
        .virtual-page::after {
          content: "PLIEGUE CORTE / MITAD DE HOJA (139.7 mm)";
          position: absolute;
          top: 139.7mm;
          left: 0;
          right: 0;
          height: 0;
          border-top: 1px dashed #ef4444;
          color: #ef4444;
          font-size: 9px;
          font-family: sans-serif;
          text-align: center;
          line-height: 12px;
          z-index: 10;
          pointer-events: none;
        }
        .virtual-copy-label {
          position: absolute;
          font-family: sans-serif;
          font-size: 10px;
          color: #94a3b8;
          font-weight: bold;
          text-transform: uppercase;
        }
        .label-original { top: 3mm; left: 3mm; }
        .label-copia { top: 142.7mm; left: 3mm; }

        /* Boxes overlays representing pre-printed paper spaces to ease calibration */
        .virtual-box-guide {
          position: absolute;
          border: 1px dotted rgba(37, 99, 235, 0.25);
          background: rgba(37, 99, 235, 0.02);
          pointer-events: none;
          box-sizing: border-box;
        }
        .letter-movable-field {
          cursor: move;
          outline: 1px dashed transparent;
          outline-offset: 1px;
        }
        .letter-movable-field:hover {
          background: rgba(14, 165, 233, 0.08);
          outline-color: rgba(14, 165, 233, 0.55);
        }
        .letter-movable-field.selected {
          background: rgba(34, 197, 94, 0.08);
          outline: 2px solid rgba(34, 197, 94, 0.85);
        }

        /* Printable stylesheet mapping */
        .print-only {
          display: none;
        }

        @media print {
          @page {
            size: letter portrait;
            margin: 0;
          }
          .no-print, .topbar, header, nav {
            display: none !important;
          }
          .print-only {
            display: block !important;
          }
          body, html, .app-shell, main, .page, .screen-panel, .letters-container {
            background: #ffffff !important;
            color: #000000 !important;
            margin: 0 !important;
            padding: 0 !important;
            border: none !important;
            width: auto !important;
            height: auto !important;
            min-height: 0 !important;
            display: block !important;
            position: static !important;
            overflow: visible !important;
          }
          .print-page {
            width: ${PAGE_WIDTH_MM}mm;
            height: ${LETTER_PAGE_HEIGHT_MM}mm;
            position: relative;
            break-after: page;
            page-break-after: always;
            break-inside: avoid;
            page-break-inside: avoid;
            overflow: hidden;
            background: none !important;
            margin: 0 !important;
            padding: 0 !important;
            box-sizing: border-box;
          }
          .print-page:last-child {
            break-after: auto;
            page-break-after: auto;
          }
          .print-text-field {
            color: #000000 !important;
            outline: none !important;
            background: transparent !important;
            font-synthesis: none;
            text-rendering: geometricPrecision;
            -webkit-font-smoothing: antialiased;
          }
        }
      `}</style>

      {/* 1. SCREEN VIEW (Controls, Filters, Tables) */}
      <div className="main-layout no-print">
        <div className="controls-pane">
          
          {/* Search Card */}
          <form className="search-card" onSubmit={handleSearch}>
            <h3 className="card-title">
              <Search size={18} />
              Buscar Letras de Cambio
            </h3>
            <div className="search-form-row">
              <div className="form-group flex-grow">
                <label style={{ fontSize: '13px', fontWeight: 600, color: '#475569' }}>Número de Letra(s)</label>
                <input
                  value={numeros}
                  onChange={(e) => setNumeros(e.target.value)}
                  placeholder="Ej: LET3631 o dejar en blanco para ver las 100 más recientes"
                />
              </div>
              <button type="submit" className="tool-button primary-tool" style={{ height: '36px' }} disabled={loading}>
                {loading ? <RefreshCw size={16} className="animate-spin" /> : <Search size={16} />}
                Buscar
              </button>
            </div>
            {message && (
              <div 
                className="inline-message" 
                style={{ 
                  color: message.includes('No se') || message.includes('Error') ? '#b91c1c' : '#1e293b',
                  fontSize: '12.5px',
                  marginTop: '10px'
                }}
              >
                {message}
              </div>
            )}
          </form>

          {/* Results Table Card */}
          {letras.length > 0 && (
            <div className="search-card" style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                <h3 className="card-title" style={{ margin: 0, border: 'none', padding: 0 }}>
                  Resultados del Servidor
                </h3>
                <span style={{ fontSize: '12px', color: '#64748b' }}>
                  {selectedIds.size === 1 ? '1 letra seleccionada' : 'Sin letra seleccionada'}
                </span>
              </div>
              
              <div className="letters-table-wrap">
                <table className="letters-table">
                  <thead>
                    <tr>
                      <th className="checkbox-cell">Sel.</th>
                      <th>Letra</th>
                      <th>Cliente</th>
                      <th>Importe</th>
                      <th>Vencimiento</th>
                    </tr>
                  </thead>
                  <tbody>
                    {letras.map((letra) => (
                      <tr key={letra.numero}>
                        <td className="checkbox-cell" onClick={() => toggleSelect(letra.numero)}>
                          {selectedIds.has(letra.numero) ? <CheckSquare size={16} /> : <Square size={16} />}
                        </td>
                        <td><strong>{letra.numero}</strong></td>
                        <td>{letra.cliente}</td>
                        <td>
                          {letra.moneda} {Number(letra.importe).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                        </td>
                        <td>{formatSqlDate(letra.fechaVencimiento)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div style={{ display: 'flex', gap: '10px', marginTop: '14px' }}>
                <button
                  type="button"
                  className="tool-button primary-tool flex-grow"
                  onClick={handlePrint}
                  disabled={selectedIds.size === 0}
                  style={{ background: '#16823d', borderColor: '#16823d' }}
                >
                  <Printer size={16} />
                  Imprimir Letra
                </button>
                
                <button
                  type="button"
                  className="tool-button secondary-button"
                  onClick={() => setShowSettings(!showSettings)}
                >
                  <Sliders size={16} />
                  Calibrar
                </button>
              </div>
            </div>
          )}

          {/* Calibration Settings Card */}
          {showSettings && (
            <div className="settings-card">
              <h3 className="card-title">
                <Sliders size={18} />
                Calibración de Impresión (mm / px)
              </h3>
              <div className="settings-grid">
                <div className="form-group">
                  <label style={{ fontSize: '12px' }}>Margen Vertical (Desplazar Top mm)</label>
                  <input
                    type="number"
                    value={calibration.offsetY}
                    onChange={(e) => saveCalibration({ ...calibration, offsetY: Number(e.target.value) })}
                    step="0.5"
                  />
                </div>
                <div className="form-group">
                  <label style={{ fontSize: '12px' }}>Margen Horizontal (Desplazar Left mm)</label>
                  <input
                    type="number"
                    value={calibration.offsetX}
                    onChange={(e) => saveCalibration({ ...calibration, offsetX: Number(e.target.value) })}
                    step="0.5"
                  />
                </div>
                <div className="form-group">
                  <label style={{ fontSize: '12px' }}>Ajuste de Salto Copia (Copia 2 mm)</label>
                  <input
                    type="number"
                    value={calibration.copyGap}
                    onChange={(e) => saveCalibration({ ...calibration, copyGap: Number(e.target.value) })}
                    step="0.5"
                  />
                </div>
                <div className="form-group">
                  <label style={{ fontSize: '12px' }}>Tamaño de Fuente (Letra px)</label>
                  <input
                    type="number"
                    value={calibration.fontSize}
                    onChange={(e) => saveCalibration({ ...calibration, fontSize: Number(e.target.value) })}
                    min="8"
                    max="24"
                  />
                </div>
                <div className="form-group">
                  <label style={{ fontSize: '12px' }}>Estilo de Letra</label>
                  <select
                    value={calibration.fontFamily}
                    onChange={(e) => saveCalibration({ ...calibration, fontFamily: e.target.value })}
                  >
                    <option value="Courier New">Courier New (Fija rápida)</option>
                    <option value="Arial">Arial (Sanson-serif)</option>
                    <option value="monospace">Monospace genérica</option>
                  </select>
                </div>
                <div className="form-group" style={{ flexDirection: 'row', alignItems: 'center', gap: '8px', paddingTop: '18px' }}>
                  <input
                    type="checkbox"
                    checked={calibration.bold}
                    onChange={(e) => saveCalibration({ ...calibration, bold: e.target.checked })}
                    style={{ width: '18px', minHeight: '18px', margin: 0 }}
                    id="bold-check"
                  />
                  <label htmlFor="bold-check" style={{ fontSize: '13px', cursor: 'pointer' }}>Texto en Negrita</label>
                </div>
              </div>
              
              <button 
                type="button" 
                className="tool-button secondary-button" 
                style={{ width: '100%', marginTop: '12px', color: '#b91c1c' }}
                onClick={() => {
                  if(confirm('¿Restaurar valores de calibración de fábrica?')) {
                    saveCalibration(DEFAULT_CALIBRATION);
                  }
                }}
              >
                Restaurar Valores por Defecto
              </button>

              <div style={{ borderTop: '1px solid #e2e8f0', marginTop: '12px', paddingTop: '12px' }}>
                <div style={{ color: '#334155', fontSize: '12px', fontWeight: 700, marginBottom: '8px' }}>
                  Dato seleccionado: {selectedField?.label ?? 'ninguno'}
                  {selectedField && (() => {
                    const [fieldId, copyKey] = selectedField.key.split(':');
                    const position = getLetterFieldPosition(fieldId, copyKey === 'copia');
                    return (
                      <span style={{ color: '#64748b', fontWeight: 600 }}>
                        {' '}X={position.left.toFixed(1)}mm, Y={position.top.toFixed(1)}mm, Ancho={parseFloat(position.width) || 0}mm
                      </span>
                    );
                  })()}
                </div>
                {selectedField && (() => {
                  const [fieldId, copyKey] = selectedField.key.split(':');
                  const position = getLetterFieldPosition(fieldId, copyKey === 'copia');
                  return (
                    <div className="form-group" style={{ marginBottom: '10px' }}>
                      <label style={{ fontSize: '12px' }}>Ancho de {selectedField.label} (mm)</label>
                      <input
                        type="number"
                        value={parseFloat(position.width) || 0}
                        onChange={(event) => updateSelectedFieldWidth(Number(event.target.value))}
                        step="0.5"
                      />
                    </div>
                  );
                })()}
                <button
                  type="button"
                  className="tool-button secondary-button"
                  style={{ color: '#b91c1c', width: '100%' }}
                  onClick={() => saveFieldPositions({})}
                >
                  Restaurar posiciones individuales
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Right Pane - Virtual preview page */}
        <div className="preview-pane">
          <div className="preview-controls">
            <span>Vista Previa del Pliego Impreso (Escalado)</span>
            {hoverCoords && (
              <span style={{ color: '#38bdf8', fontWeight: 'bold', fontSize: '13px' }}>
                Regla: X={hoverCoords.x.toFixed(1)}mm, Y={hoverCoords.y.toFixed(1)}mm
              </span>
            )}
            <div className="zoom-slider">
              <span>Zoom: {Math.round(previewZoom * 100)}%</span>
              <input
                type="range"
                min="0.3"
                max="1.0"
                step="0.05"
                value={previewZoom}
                onChange={(e) => setPreviewZoom(Number(e.target.value))}
              />
            </div>
          </div>
          
          <div className="virtual-page-scroll-container">
            {selectedLetters.length === 0 ? (
              <div style={{ color: '#94a3b8', margin: '40px auto', textAlign: 'center', fontSize: '14px' }}>
                Ingrese un número de letra y búsquelo.<br/>
                Las letras seleccionadas se previsualizarán aquí.
              </div>
            ) : (
              // Display only the first selected letter for preview, or map them all
              selectedLetters.map((letra) => (
                <div 
                  key={letra.numero} 
                  className="virtual-page" 
                  style={{
                     transform: `scale(${previewZoom})`,
                     transformOrigin: 'top center',
                     marginBottom: `calc(-279.4mm * ${1 - previewZoom} + 20px)`,
                     cursor: 'crosshair'
                  }}
                  onMouseMove={handleMouseMove}
                  onMouseLeave={handleMouseLeave}
                >
                  <span className="virtual-copy-label label-original">Original (Mitad Superior)</span>
                  <span className="virtual-copy-label label-copia">Copia (Mitad Inferior)</span>
                  
                  {/* Draft boxes overlay representing physical boxes (for calibration guidance) */}
                  {/* Numero & Ref */}
                  <div className="virtual-box-guide" style={{ top: '9.5mm', left: '30mm', width: '30mm', height: '6mm' }} />
                  <div className="virtual-box-guide" style={{ top: '9.5mm', left: '51mm', width: '30mm', height: '6mm' }} />
                  {/* Dates */}
                  <div className="virtual-box-guide" style={{ top: '9.5mm', left: '75mm', width: '28mm', height: '6mm' }} />
                  <div className="virtual-box-guide" style={{ top: '9.5mm', left: '114mm', width: '25mm', height: '6mm' }} />
                  <div className="virtual-box-guide" style={{ top: '9.5mm', left: '134mm', width: '28mm', height: '6mm' }} />
                  {/* Importe */}
                  <div className="virtual-box-guide" style={{ top: '9.5mm', left: '172mm', width: '38mm', height: '6mm' }} />
                  {/* Monto Letras */}
                  <div className="virtual-box-guide" style={{ top: '23mm', left: '44mm', width: '165mm', height: '8mm' }} />
                  {/* Aceptante Address Card */}
                  <div className="virtual-box-guide" style={{ top: '36mm', left: '38mm', width: '115mm', height: '32mm' }} />
                  {/* Render simulated print data */}
                  {renderFields(letra, false, true)}
                  {renderFields(letra, true, true)}
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* 2. PRINT OUTPUT VIEW (Only visible when print command window.print() is called) */}
      <div className="print-only">
        {selectedLetters.map((letra) => (
          <div key={letra.numero} className="print-page">
            {renderFields(letra, false)}
            {renderFields(letra, true)}
          </div>
        ))}
      </div>
    </section>
  );
}
