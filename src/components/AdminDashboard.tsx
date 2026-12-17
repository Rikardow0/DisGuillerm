import React, { useCallback, useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Activity,
  ArrowLeft,
  BarChart3,
  Clock,
  Copy,
  Download,
  FileSpreadsheet,
  FolderOpen,
  LayoutGrid,
  LogOut,
  MessageSquare,
  Package,
  PackageX,
  Plus,
  Printer,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  Table as TableIcon,
  Upload,
} from 'lucide-react';
import type {
  AIInsightsReport,
  CustomQuoteRequest,
  InventoryItem,
  MovementSummary,
  ShopifyConfig,
  SuggestionItem,
  SuggestionStatus,
} from '../types';
import {
  buildShopifyCsv,
  calculateABC,
  calculateDaysInInventory,
  CATEGORIES,
  computeInventoryMetrics,
  formatCOP,
  formatCOPCompact,
  getAutoLifecyclePhase,
  getEffectiveLifecyclePhase,
  SUPPLIER_NAMES,
} from '../utils/inventoryLogic';
import { resolveAssetUrl } from '../utils/assetUrl';
import {
  createAdminProduct,
  deleteAdminProduct,
  fetchAdminInventory,
  fetchAdminMovements,
  fetchAdminShopify,
  fetchAdminSuggestions,
  importAdminInventory,
  registerAdminLoss,
  registerAdminSale,
  requestAIInsights,
  resetAdminMetrics,
  saveAdminShopify,
  testAdminShopify,
  updateAdminPhase,
  updateAdminProduct,
  updateSuggestionStatus,
} from '../utils/api';
import { BrandMark } from './BrandMark';
import { CrestSeal, FiligreeDivider } from './CrestOrnaments';
import {
  EditProductModal,
  LossModal,
  NewProductModal,
  PhasesInfoModal,
  SaleModal,
} from './AdminModals';

interface AdminDashboardProps {
  token: string;
  onExitToStorefront: () => void;
  onLogout: () => void;
  onInventoryMutated: () => void;
}

type AdminTab =
  | 'active'
  | 'inactive'
  | 'gallery'
  | 'metrics'
  | 'insights'
  | 'suggestions'
  | 'shopify';

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  token,
  onExitToStorefront,
  onLogout,
  onInventoryMutated,
}) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('active');
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [movements, setMovements] = useState<MovementSummary | null>(null);
  const [suggestions, setSuggestions] = useState<SuggestionItem[]>([]);
  const [quotes, setQuotes] = useState<CustomQuoteRequest[]>([]);
  const [shopify, setShopify] = useState<ShopifyConfig>({
    storeDomain: '',
    storefrontTokenConfigured: false,
    currency: 'COP',
    checkoutMode: 'whatsapp_y_reserva',
  });
  const [shopifyDomainDraft, setShopifyDomainDraft] = useState('');
  const [shopifyModeDraft, setShopifyModeDraft] = useState<'shopify_cart' | 'whatsapp_y_reserva'>(
    'whatsapp_y_reserva'
  );
  const [shopifyTestMsg, setShopifyTestMsg] = useState<string | null>(null);

  // Filters & Layout
  const [searchTxt, setSearchTxt] = useState('');
  const [filterSupplier, setFilterSupplier] = useState('ALL');
  const [filterCategory, setFilterCategory] = useState('ALL');
  const [filterLifecycle, setFilterLifecycle] = useState('ALL');
  const [catalogLayout, setCatalogLayout] = useState<'grid' | 'table'>('grid');

  // Gallery sub-view
  const [gallerySubTab, setGallerySubTab] = useState<'folders' | 'catalog'>('folders');
  const [galleryGroupBy, setGalleryGroupBy] = useState<'category' | 'reference' | 'name'>('category');
  const [catalogCatFilter, setCatalogCatFilter] = useState('ALL');

  // AI Insights state
  const [aiReport, setAiReport] = useState<AIInsightsReport | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  // Modals
  const [newModalOpen, setNewModalOpen] = useState(false);
  const [phasesModalOpen, setPhasesModalOpen] = useState(false);
  const [editingPadre, setEditingPadre] = useState<InventoryItem | null>(null);
  const [saleHijo, setSaleHijo] = useState<InventoryItem | null>(null);
  const [lossHijo, setLossHijo] = useState<InventoryItem | null>(null);

  // Toast
  const [toast, setToast] = useState<{ msg: string; isError?: boolean } | null>(null);
  const notify = useCallback((msg: string, isError = false) => {
    setToast({ msg, isError });
    setTimeout(() => setToast(null), 3500);
  }, []);

  const loadAllAdminData = useCallback(async () => {
    try {
      const [invRes, movRes, sugRes, shopRes] = await Promise.all([
        fetchAdminInventory(token),
        fetchAdminMovements(token),
        fetchAdminSuggestions(token),
        fetchAdminShopify(token),
      ]);
      setInventory(invRes.inventory);
      setMovements(movRes.summary);
      setSuggestions(sugRes.suggestions);
      setQuotes(sugRes.quotes);
      setShopify(shopRes.shopify);
      setShopifyDomainDraft(shopRes.shopify.storeDomain);
      setShopifyModeDraft(shopRes.shopify.checkoutMode);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Error cargando datos del panel.', true);
    }
  }, [token, notify]);

  useEffect(() => {
    loadAllAdminData();
  }, [loadAllAdminData]);

  // Keyboard shortcut Alt+N for New Product (from original Inventario.html)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.altKey || e.ctrlKey) && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        setNewModalOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const metrics = useMemo(() => computeInventoryMetrics(inventory), [inventory]);

  const { activeParents, inactiveParents, activeInvestment } = useMemo(() => {
    const q = searchTxt.toLowerCase().trim();
    const parents = inventory.filter((i) => i.tipo === 'PADRE' && i.marcaEliminacion !== 'SI');

    const act: Array<{
      padre: InventoryItem;
      hijos: InventoryItem[];
      totalStock: number;
      phase: string;
      days: number;
      abc: 'A' | 'B' | 'C';
    }> = [];
    const inact: typeof act = [];
    let investment = 0;

    for (const padre of parents) {
      const hijos = inventory.filter(
        (i) => i.tipo === 'HIJO' && i.skuPadre === padre.skuPadre && i.marcaEliminacion !== 'SI'
      );
      const totalStock = hijos.reduce((sum, h) => sum + h.stockActual, 0);
      const phase = getEffectiveLifecyclePhase({ ...padre, stockActual: totalStock });
      const isFrozen = padre.faseManual === 'Congelado';
      const days = calculateDaysInInventory(
        padre.fechaIngreso,
        padre.fechaBaja,
        isFrozen,
        padre.fechaCongelado
      );
      const abc = calculateABC(padre.costoUnitario, padre.stockInicial);

      const matchesSearch =
        !q ||
        padre.skuPadre.toLowerCase().includes(q) ||
        padre.descripcion.toLowerCase().includes(q) ||
        hijos.some(
          (h) =>
            h.skuHijo.toLowerCase().includes(q) ||
            (h.refUnicaHijo || '').toLowerCase().includes(q)
        );
      const matchesSupplier = filterSupplier === 'ALL' || padre.proveedor === filterSupplier;
      const matchesCategory = filterCategory === 'ALL' || padre.categoria === filterCategory;

      let matchesLifecycle = true;
      if (filterLifecycle !== 'ALL') {
        if (filterLifecycle === 'Alta') matchesLifecycle = phase.includes('Alta');
        else if (filterLifecycle === 'Media') matchesLifecycle = phase.includes('Media');
        else if (filterLifecycle === 'Salida') matchesLifecycle = phase.includes('Salida');
        else if (filterLifecycle === 'Liquidacion') matchesLifecycle = phase.includes('Liquidación');
        else if (filterLifecycle === 'Congelado') matchesLifecycle = phase.includes('Congelado');
        else if (filterLifecycle === 'Agotado') matchesLifecycle = totalStock === 0;
      }

      if (!matchesSearch || !matchesSupplier || !matchesCategory || !matchesLifecycle) continue;

      const entry = { padre, hijos, totalStock, phase, days, abc };
      if (totalStock > 0) {
        act.push(entry);
        investment += totalStock * padre.costoUnitario;
      } else {
        inact.push(entry);
      }
    }

    return { activeParents: act, inactiveParents: inact, activeInvestment: investment };
  }, [inventory, searchTxt, filterSupplier, filterCategory, filterLifecycle]);

  const handleExportExcel = () => {
    const excelRows = inventory.map((item) => {
      const isFrozen = item.faseManual === 'Congelado';
      const daysInInv = calculateDaysInInventory(
        item.fechaIngreso,
        item.fechaBaja,
        isFrozen,
        item.fechaCongelado
      );
      return {
        ID_Registro: item.id,
        Tipo_Registro: item.tipo,
        Proveedor: item.proveedor,
        Categoría: item.categoria,
        SKU_Padre: item.skuPadre,
        SKU_Hijo: item.skuHijo || '',
        Ref_Unica_Extra: item.refUnicaHijo || '',
        Descripción_Producto: item.descripcion,
        Talla: item.talla || '',
        Color: item.color || '',
        Stock_Inicial: item.stockInicial,
        Stock_Actual: item.stockActual,
        Ventas_Realizadas: item.ventasRealizadas || 0,
        Costo_Unitario: item.costoUnitario,
        Precio_Detal: item.precioDetal,
        Precio_Mayorista: item.precioMayorista,
        Tipo_Venta_Real: item.tipoVentaReal || '',
        Precio_Venta_Efectivo: item.precioVentaEfectivo || 0,
        Fecha_Hora_Ingreso: item.fechaIngreso,
        Fecha_Hora_Baja: item.fechaBaja || '',
        Estado_Registro: item.estado,
        Marca_Eliminacion: item.marcaEliminacion,
        Dias_En_Inventario: daysInInv,
        Fase_Ciclo_Vida_Auto: getAutoLifecyclePhase(daysInInv, item.stockActual),
        Fase_Ciclo_Vida_Manual: item.faseManual || '',
        Accesorios_Extras: Array.isArray(item.accesorios) ? item.accesorios.join(', ') : '',
      };
    });

    const wb = XLSX.utils.book_new();
    const wsUnified = XLSX.utils.json_to_sheet(excelRows);
    XLSX.utils.book_append_sheet(wb, wsUnified, 'Matriz_Visual_Inventario');
    const systemBackupData = JSON.stringify({ appVersion: '5.0', inventoryData: inventory });
    const wsBackup = XLSX.utils.aoa_to_sheet([['SYSTEM_BACKUP_JSON'], [systemBackupData]]);
    XLSX.utils.book_append_sheet(wb, wsBackup, '_SYSTEM_CONFIG_BACKUP');
    XLSX.writeFile(
      wb,
      `Matriz_Inventario_DisenosGuillermo_${new Date().toISOString().split('T')[0]}.xlsx`
    );
    notify('Excel generado exitosamente.');
  };

  const handleImportExcel = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        const data = new Uint8Array(ev.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: 'array' });
        let parsedItems: InventoryItem[] = [];

        if (workbook.SheetNames.includes('_SYSTEM_CONFIG_BACKUP')) {
          const backupSheet = workbook.Sheets['_SYSTEM_CONFIG_BACKUP'];
          const jsonCell = backupSheet['A2']?.v;
          if (jsonCell) {
            const parsedBackup = JSON.parse(jsonCell);
            if (Array.isArray(parsedBackup.inventoryData)) {
              parsedItems = parsedBackup.inventoryData;
            }
          }
        }

        if (parsedItems.length === 0) {
          const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
          const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet);
          parsedItems = rows.map((r, idx) => ({
            id: Number(r['ID_Registro']) || Date.now() + idx,
            tipo: (r['Tipo_Registro'] === 'HIJO' || r['SKU_Hijo'] ? 'HIJO' : 'PADRE'),
            proveedor: String(r['Proveedor'] || 'DG'),
            categoria: String(r['Categoría'] || 'Calzado'),
            skuPadre: String(r['SKU_Padre'] || `DG-MOD-${idx}`),
            skuHijo: String(r['SKU_Hijo'] || ''),
            refUnicaHijo: String(r['Ref_Unica_Extra'] || ''),
            descripcion: String(r['Descripción_Producto'] || 'Importado'),
            talla: String(r['Talla'] || ''),
            color: String(r['Color'] || ''),
            stockInicial: Number(r['Stock_Inicial']) || 0,
            stockActual: Number(r['Stock_Actual']) || 0,
            ventasRealizadas: Number(r['Ventas_Realizadas']) || 0,
            costoUnitario: Number(r['Costo_Unitario']) || 0,
            precioDetal: Number(r['Precio_Detal']) || 0,
            precioMayorista: Number(r['Precio_Mayorista']) || 0,
            tipoVentaReal: String(r['Tipo_Venta_Real'] || ''),
            precioVentaEfectivo: Number(r['Precio_Venta_Efectivo']) || 0,
            fechaIngreso:
              String(r['Fecha_Hora_Ingreso'] || '') ||
              new Date().toISOString().replace('T', ' ').substring(0, 19),
            fechaBaja: String(r['Fecha_Hora_Baja'] || ''),
            estado: r['Estado_Registro'] === 'INACTIVO' ? 'INACTIVO' : 'ACTIVO',
            marcaEliminacion: r['Marca_Eliminacion'] === 'SI' ? 'SI' : 'NO',
            faseManual: String(r['Fase_Ciclo_Vida_Manual'] || ''),
            accesorios: r['Accesorios_Extras'] ? String(r['Accesorios_Extras']).split(', ') : [],
            imagen: resolveAssetUrl('/src/assets/images/prod_bolso_cognac_1797521362648.jpg'),
          }));
        }

        if (parsedItems.length === 0) {
          notify('El archivo Excel no contiene filas válidas.', true);
          return;
        }

        const res = await importAdminInventory(token, parsedItems);
        setInventory(res.inventory);
        onInventoryMutated();
        notify(`Se importaron ${parsedItems.length} registros y se actualizó la tienda.`);
      } catch (err) {
        notify(err instanceof Error ? err.message : 'No se pudo leer el archivo Excel.', true);
      } finally {
        e.target.value = '';
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const handleDownloadShopifyCsv = () => {
    const csv = buildShopifyCsv(inventory);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Shopify_Catalogo_DisenosGuillermo_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Archivo CSV listo para importar directamente en Shopify Admin.');
  };

  const handleRunAIInsights = async () => {
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await requestAIInsights(token);
      setAiReport(res.report);
      notify('Análisis inteligente completado.');
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'No se pudo generar el análisis.');
    } finally {
      setAiLoading(false);
    }
  };

  const copyWhatsAppHijoInfo = (hijo: InventoryItem, padre?: InventoryItem) => {
    const acc = padre?.accesorios?.length ? `\nAccesorios: ${padre.accesorios.join(', ')}` : '';
    const ref = hijo.refUnicaHijo ? `\nRef: ${hijo.refUnicaHijo}` : '';
    const txt = `${hijo.descripcion}\nSKU: ${hijo.skuHijo}${ref}\nTalla: ${hijo.talla} · Color: ${hijo.color}${acc}\nPrecio Detal: ${formatCOP(hijo.precioDetal)}`;
    navigator.clipboard?.writeText(txt).catch(() => {});
    notify('Información del SKU copiada al portapapeles.');
  };

  const newSuggestionsCount = suggestions.filter((s) => s.estado === 'nueva').length;

  const renderParentCards = (entries: typeof activeParents) => (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
      {entries.map(({ padre, hijos, totalStock, phase, days, abc }) => (
        <div
          key={padre.id}
          className="bg-white rounded-xl border border-[#E8DCCF] overflow-hidden flex flex-col shadow-xs"
        >
          <div className="relative h-44 bg-[#F5EFE7] border-b border-[#E8DCCF]">
            <img
              src={padre.imagen}
              alt={padre.descripcion}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2 text-[11px] font-semibold">
              <span className="px-2 py-0.5 rounded bg-[#111111]/90 text-[#C8A96B]">
                {padre.proveedor} · {phase}
              </span>
              <span className="px-2 py-0.5 rounded bg-white/95 text-[#111111] border border-[#E8DCCF]">
                ABC {abc}
              </span>
            </div>
          </div>

          <div className="p-4 flex-1 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <span className="font-mono text-xs font-semibold text-[#9C6B43] block">
                  {padre.skuPadre}
                </span>
                <h3 className="font-sans text-sm font-semibold text-[#111111] truncate">
                  {padre.descripcion}
                </h3>
              </div>
              <span className="text-xs font-bold tabular-nums text-[#111111] bg-[#FAF7F2] border border-[#E8DCCF] px-2 py-0.5 rounded shrink-0">
                {totalStock} un
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 bg-[#FAF7F2] border border-[#E8DCCF] rounded-lg p-2 text-center text-xs">
              <div>
                <span className="block text-[10px] text-[#111111]/55">Costo</span>
                <span className="font-semibold tabular-nums">
                  {formatCOPCompact(padre.costoUnitario)}
                </span>
              </div>
              <div>
                <span className="block text-[10px] text-[#111111]/55">Detal</span>
                <span className="font-semibold text-emerald-800 tabular-nums">
                  {formatCOPCompact(padre.precioDetal)}
                </span>
              </div>
              <div>
                <span className="block text-[10px] text-[#111111]/55">Mayorista</span>
                <span className="font-semibold text-[#9C6B43] tabular-nums">
                  {formatCOPCompact(padre.precioMayorista)}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-[#111111]/65 font-medium">Fase manual:</span>
              <select
                aria-label={`Fase manual para ${padre.skuPadre}`}
                value={padre.faseManual}
                onChange={async (e) => {
                  try {
                    const res = await updateAdminPhase(token, padre.id, e.target.value);
                    setInventory(res.inventory);
                    notify(`Fase actualizada para ${padre.skuPadre}.`);
                  } catch (err) {
                    notify(
                      err instanceof Error ? err.message : 'No se pudo actualizar la fase.',
                      true
                    );
                  }
                }}
                className="text-xs px-2 py-1 rounded border border-[#E8DCCF] bg-white"
              >
                <option value="">Auto ({days}d)</option>
                <option value="Congelado">Congelado ❄️ (Pausar)</option>
                <option value="Fase Alta">Fase Alta (1-21d)</option>
                <option value="Fase Media">Fase Media (22-42d)</option>
                <option value="Fase Salida">Fase Salida (43-63d)</option>
                <option value="Liquidación Crítica">Liquidación (&gt;63d)</option>
              </select>
            </div>

            <details className="border-t border-[#E8DCCF] pt-2.5">
              <summary className="cursor-pointer text-xs font-semibold text-[#111111] hover:text-[#9C6B43]">
                Ver variantes hijos ({hijos.length})
              </summary>
              <div className="mt-2.5 overflow-x-auto">
                <table className="w-full text-left text-[11px] border-collapse">
                  <thead>
                    <tr className="border-b border-[#E8DCCF] text-[#111111]/55">
                      <th className="py-1 pr-2">SKU / Ref</th>
                      <th className="py-1 px-1">Talla</th>
                      <th className="py-1 px-1">Color</th>
                      <th className="py-1 px-1 text-center">Stock</th>
                      <th className="py-1 pl-1 text-right">Acción</th>
                    </tr>
                  </thead>
                  <tbody>
                    {hijos.map((h) => (
                      <tr key={h.id} className="border-b border-[#F5EFE7]">
                        <td className="py-1.5 pr-2 font-mono">
                          <span className="block font-semibold text-[#111111]">{h.skuHijo}</span>
                          {h.refUnicaHijo && (
                            <span className="text-[10px] text-[#9C6B43]">{h.refUnicaHijo}</span>
                          )}
                        </td>
                        <td className="py-1.5 px-1">{h.talla}</td>
                        <td className="py-1.5 px-1">{h.color}</td>
                        <td className="py-1.5 px-1 text-center font-bold tabular-nums">
                          {h.stockActual}
                        </td>
                        <td className="py-1.5 pl-1 text-right whitespace-nowrap space-x-1">
                          {h.stockActual > 0 ? (
                            <>
                              <button
                                type="button"
                                onClick={() => setSaleHijo(h)}
                                className="px-2 py-1 rounded bg-emerald-700 hover:bg-emerald-800 text-white text-[10px] font-semibold"
                              >
                                Vender
                              </button>
                              <button
                                type="button"
                                onClick={() => setLossHijo(h)}
                                className="px-2 py-1 rounded bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 text-[10px] font-semibold"
                              >
                                Baja
                              </button>
                            </>
                          ) : (
                            <span className="text-[10px] text-[#111111]/45">Agotado</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          </div>

          <div className="px-4 py-2.5 bg-[#FAF7F2] border-t border-[#E8DCCF] flex items-center justify-between text-[11px] text-[#111111]/65">
            <span>Ingreso: {padre.fechaIngreso.split(' ')[0]}</span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setEditingPadre(padre)}
                className="font-semibold text-[#111111] hover:text-[#9C6B43]"
              >
                Editar
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    const res = await deleteAdminProduct(token, padre.id);
                    setInventory(res.inventory);
                    onInventoryMutated();
                    notify(`Producto ${padre.skuPadre} archivado.`);
                  } catch (err) {
                    notify(
                      err instanceof Error ? err.message : 'No se pudo archivar el producto.',
                      true
                    );
                  }
                }}
                className="text-rose-700 hover:underline"
              >
                Eliminar
              </button>
            </div>
          </div>
        </div>
      ))}
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F5EFE7] text-[#111111] flex flex-col">
      {/* Admin Top Header */}
      <header className="no-print sticky top-0 z-30 bg-[#111111] text-[#FAF7F2] border-b border-[#C8A96B]/30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <BrandMark dark onHomeClick={onExitToStorefront} />
            <span className="hidden lg:inline text-xs text-[#C8A96B] border-l border-white/15 pl-4 whitespace-nowrap">
              Modo Administrador · Inventario y Analítica
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onExitToStorefront}
              className="px-3 py-2 rounded-lg border border-white/20 hover:border-[#C8A96B] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-[#C8A96B]" />
              <span>Ver Tienda</span>
            </button>

            <button
              type="button"
              onClick={() => setPhasesModalOpen(true)}
              className="hidden md:inline-flex px-3 py-2 rounded-lg border border-white/15 hover:border-[#C8A96B]/60 text-xs font-medium items-center gap-1.5 whitespace-nowrap"
            >
              <Clock className="w-3.5 h-3.5 text-[#C8A96B]" />
              <span>Fases</span>
            </button>

            <label className="hidden sm:inline-flex px-3 py-2 rounded-lg border border-emerald-500/40 bg-emerald-950/40 hover:bg-emerald-900/50 text-emerald-200 text-xs font-semibold cursor-pointer items-center gap-1.5 whitespace-nowrap">
              <Upload className="w-3.5 h-3.5" />
              <span>Importar Excel</span>
              <input type="file" accept=".xlsx,.xls" onChange={handleImportExcel} className="hidden" />
            </label>

            <button
              type="button"
              onClick={handleExportExcel}
              className="hidden sm:inline-flex px-3 py-2 rounded-lg border border-[#C8A96B]/40 bg-[#C8A96B]/10 hover:bg-[#C8A96B]/20 text-[#C8A96B] text-xs font-semibold items-center gap-1.5 whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Exportar Excel</span>
            </button>

            <button
              type="button"
              onClick={() => setNewModalOpen(true)}
              className="px-3.5 py-2 rounded-lg bg-[#C8A96B] hover:bg-[#b59457] text-[#111111] text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Nuevo</span>
            </button>

            <button
              type="button"
              onClick={onLogout}
              aria-label="Cerrar sesión administrativa"
              className="p-2 rounded-lg border border-white/15 text-white/70 hover:text-white hover:border-white/40"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Admin Sub-Navigation Tabs */}
        <div className="bg-[#181614] border-t border-white/10">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 flex items-center gap-1 overflow-x-auto text-xs font-medium">
            {[
              { id: 'active', label: `Catálogo Activo (${activeParents.length})`, icon: Package },
              { id: 'inactive', label: `Agotados (${inactiveParents.length})`, icon: PackageX },
              { id: 'gallery', label: 'Galería y Catálogo', icon: FolderOpen },
              { id: 'metrics', label: 'Métricas Financieras', icon: BarChart3 },
              { id: 'insights', label: 'Inteligencia y Mejoras', icon: Activity },
              {
                id: 'suggestions',
                label: `Buzón (${newSuggestionsCount > 0 ? `${newSuggestionsCount} nuevas` : suggestions.length})`,
                icon: MessageSquare,
              },
              { id: 'shopify', label: 'Enlace Shopify', icon: ShoppingBag },
            ].map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id as AdminTab)}
                  className={`py-3 px-3 border-b-2 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                    isActive
                      ? 'border-[#C8A96B] text-[#C8A96B] font-semibold'
                      : 'border-transparent text-white/65 hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Mobile Admin Quick Actions (Excel & Phases) */}
        <div className="no-print flex sm:hidden flex-wrap items-center gap-2">
          <label className="flex-1 justify-center px-3 py-2 rounded-lg border border-emerald-700/30 bg-emerald-50 text-emerald-900 text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap">
            <Upload className="w-3.5 h-3.5" />
            <span>Importar Excel</span>
            <input type="file" accept=".xlsx,.xls" onChange={handleImportExcel} className="hidden" />
          </label>
          <button
            type="button"
            onClick={handleExportExcel}
            className="flex-1 justify-center px-3 py-2 rounded-lg border border-[#C8A96B] bg-white text-[#111111] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#9C6B43]" />
            <span>Exportar Excel</span>
          </button>
          <button
            type="button"
            onClick={() => setPhasesModalOpen(true)}
            className="px-3 py-2 rounded-lg border border-[#E8DCCF] bg-white text-[#111111] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Clock className="w-3.5 h-3.5 text-[#9C6B43]" />
            <span>Fases</span>
          </button>
        </div>

        {/* Shared Filters for Active & Inactive Inventory */}
        {(activeTab === 'active' || activeTab === 'inactive') && (
          <section className="no-print bg-white rounded-xl border border-[#E8DCCF] p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="lg:col-span-2">
              <label htmlFor="adm-search" className="block text-[11px] font-semibold text-[#111111]/60 mb-1">
                Búsqueda rápida (SKU Padre, SKU Hijo, Ref, Nombre)
              </label>
              <input
                id="adm-search"
                type="text"
                value={searchTxt}
                onChange={(e) => setSearchTxt(e.target.value)}
                placeholder="Ej. DG-CAL-DALL, RF-ND-36, Bolso..."
                className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8DCCF]"
              />
            </div>

            <div>
              <label htmlFor="adm-supp" className="block text-[11px] font-semibold text-[#111111]/60 mb-1">
                Proveedor
              </label>
              <select
                id="adm-supp"
                value={filterSupplier}
                onChange={(e) => setFilterSupplier(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8DCCF] bg-white"
              >
                <option value="ALL">Todos los proveedores</option>
                {Object.entries(SUPPLIER_NAMES).map(([code, name]) => (
                  <option key={code} value={code}>
                    {code} - {name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="adm-cat" className="block text-[11px] font-semibold text-[#111111]/60 mb-1">
                Categoría
              </label>
              <select
                id="adm-cat"
                value={filterCategory}
                onChange={(e) => setFilterCategory(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8DCCF] bg-white"
              >
                <option value="ALL">Todas las categorías</option>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="adm-phase" className="block text-[11px] font-semibold text-[#111111]/60 mb-1">
                Fase ciclo de vida
              </label>
              <select
                id="adm-phase"
                value={filterLifecycle}
                onChange={(e) => setFilterLifecycle(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8DCCF] bg-white"
              >
                <option value="ALL">Todas las fases</option>
                <option value="Alta">Fase Alta (1-21d)</option>
                <option value="Media">Fase Media (22-42d)</option>
                <option value="Salida">Fase Salida (43-63d)</option>
                <option value="Liquidacion">Liquidación (&gt;63d)</option>
                <option value="Congelado">Congelado ❄️</option>
                <option value="Agotado">Agotado (0 Stock)</option>
              </select>
            </div>
          </section>
        )}

        {/* TAB 1: ACTIVE CATALOG */}
        {activeTab === 'active' && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="font-display text-2xl font-semibold text-[#111111]">
                  Inventario Activo (Alimenta la Tienda en Vivo)
                </h1>
                <p className="text-xs text-[#111111]/65 mt-0.5">
                  Inversión activa en bodega:{' '}
                  <strong className="text-[#111111] tabular-nums">{formatCOP(activeInvestment)}</strong>
                </p>
              </div>
              <div className="flex items-center gap-1.5 bg-white border border-[#E8DCCF] p-1 rounded-lg">
                <button
                  type="button"
                  onClick={() => setCatalogLayout('grid')}
                  className={`px-3 py-1.5 rounded text-xs font-semibold inline-flex items-center gap-1.5 ${
                    catalogLayout === 'grid' ? 'bg-[#111111] text-white' : 'text-[#111111]/70'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span>Tarjetas</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCatalogLayout('table')}
                  className={`px-3 py-1.5 rounded text-xs font-semibold inline-flex items-center gap-1.5 ${
                    catalogLayout === 'table' ? 'bg-[#111111] text-white' : 'text-[#111111]/70'
                  }`}
                >
                  <TableIcon className="w-3.5 h-3.5" />
                  <span>Tabla Workstation</span>
                </button>
              </div>
            </div>

            {activeParents.length === 0 ? (
              <div className="bg-white rounded-xl border border-[#E8DCCF] p-12 text-center space-y-3">
                <p className="font-display text-lg text-[#111111]">No hay productos activos con este filtro</p>
                <button
                  type="button"
                  onClick={() => setNewModalOpen(true)}
                  className="px-4 py-2 rounded-lg bg-[#111111] text-white text-xs font-semibold"
                >
                  + Agregar nuevo producto
                </button>
              </div>
            ) : catalogLayout === 'grid' ? (
              renderParentCards(activeParents)
            ) : (
              <div className="bg-white rounded-xl border border-[#E8DCCF] overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-[#111111] text-white text-[11px]">
                      <th className="py-3 px-4">SKU Padre</th>
                      <th className="py-3 px-4">Modelo</th>
                      <th className="py-3 px-4">Proveedor</th>
                      <th className="py-3 px-4">Categoría</th>
                      <th className="py-3 px-4 text-center">Stock</th>
                      <th className="py-3 px-4 text-right">Costo</th>
                      <th className="py-3 px-4 text-right">Detal</th>
                      <th className="py-3 px-4 text-right">Mayorista</th>
                      <th className="py-3 px-4 text-center">Fase</th>
                      <th className="py-3 px-4 text-center">Acción</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeParents.map(({ padre, totalStock, phase }) => (
                      <tr key={padre.id} className="border-b border-[#E8DCCF] hover:bg-[#FAF7F2]">
                        <td className="py-2.5 px-4 font-mono font-semibold text-[#9C6B43]">
                          {padre.skuPadre}
                        </td>
                        <td className="py-2.5 px-4 font-semibold">{padre.descripcion}</td>
                        <td className="py-2.5 px-4">{padre.proveedor}</td>
                        <td className="py-2.5 px-4">{padre.categoria}</td>
                        <td className="py-2.5 px-4 text-center font-bold tabular-nums">{totalStock} un</td>
                        <td className="py-2.5 px-4 text-right tabular-nums">
                          {formatCOPCompact(padre.costoUnitario)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-semibold text-emerald-800 tabular-nums">
                          {formatCOPCompact(padre.precioDetal)}
                        </td>
                        <td className="py-2.5 px-4 text-right tabular-nums">
                          {formatCOPCompact(padre.precioMayorista)}
                        </td>
                        <td className="py-2.5 px-4 text-center">{phase}</td>
                        <td className="py-2.5 px-4 text-center">
                          <button
                            type="button"
                            onClick={() => setEditingPadre(padre)}
                            className="px-2.5 py-1 rounded bg-[#111111] text-white text-[11px] font-semibold"
                          >
                            Editar
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* TAB 2: INACTIVE / AGOTADOS */}
        {activeTab === 'inactive' && (
          <section className="space-y-4">
            <div>
              <h1 className="font-display text-2xl font-semibold text-[#111111]">
                Histórico de Agotados e Inactivos
              </h1>
              <p className="text-xs text-[#111111]/65 mt-0.5">
                Los productos con stock en 0 se ocultan automáticamente de la tienda pública y se conservan aquí para contabilidad.
              </p>
            </div>
            {inactiveParents.length === 0 ? (
              <div className="bg-white rounded-xl border border-[#E8DCCF] p-12 text-center text-sm text-[#111111]/65">
                Todos tus modelos actuales cuentan con stock disponible.
              </div>
            ) : (
              renderParentCards(inactiveParents)
            )}
          </section>
        )}

        {/* TAB 3: GALLERY & FOLDERS + SKU HIJOS CATALOG */}
        {activeTab === 'gallery' && (
          <section className="bg-white rounded-xl border border-[#E8DCCF] p-5 space-y-5">
            <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-[#E8DCCF] pb-4">
              <div>
                <h1 className="font-display text-2xl font-semibold text-[#111111]">
                  Galería, Carpetas y Catálogo para WhatsApp / PDF
                </h1>
                <p className="text-xs text-[#111111]/65">
                  Organiza las fotos de tu inventario o genera un catálogo imprimible por variante.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex bg-[#F5EFE7] p-1 rounded-lg text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => setGallerySubTab('folders')}
                    className={`px-3 py-1.5 rounded ${
                      gallerySubTab === 'folders' ? 'bg-[#111111] text-white' : 'text-[#111111]/70'
                    }`}
                  >
                    Carpetas
                  </button>
                  <button
                    type="button"
                    onClick={() => setGallerySubTab('catalog')}
                    className={`px-3 py-1.5 rounded ${
                      gallerySubTab === 'catalog' ? 'bg-[#111111] text-white' : 'text-[#111111]/70'
                    }`}
                  >
                    Catálogo SKU Hijos
                  </button>
                </div>

                {gallerySubTab === 'folders' ? (
                  <select
                    aria-label="Agrupar carpetas por"
                    value={galleryGroupBy}
                    onChange={(e) =>
                      setGalleryGroupBy(e.target.value as 'category' | 'reference' | 'name')
                    }
                    className="px-3 py-1.5 text-xs rounded-lg border border-[#E8DCCF] bg-white"
                  >
                    <option value="category">Agrupar por Categoría</option>
                    <option value="reference">Agrupar por SKU Padre</option>
                    <option value="name">Agrupar por Nombre</option>
                  </select>
                ) : (
                  <>
                    <select
                      aria-label="Filtrar catálogo por categoría"
                      value={catalogCatFilter}
                      onChange={(e) => setCatalogCatFilter(e.target.value)}
                      className="px-3 py-1.5 text-xs rounded-lg border border-[#E8DCCF] bg-white"
                    >
                      <option value="ALL">Todas las categorías</option>
                      {CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="px-3.5 py-1.5 rounded-lg bg-[#C8A96B] text-[#111111] text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Imprimir / PDF</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            {gallerySubTab === 'folders' ? (
              <div className="space-y-5">
                {Object.entries(
                  inventory
                    .filter((i) => i.marcaEliminacion !== 'SI' && i.imagen)
                    .reduce<Record<string, InventoryItem[]>>((acc, item) => {
                      const key =
                        galleryGroupBy === 'category'
                          ? item.categoria
                          : galleryGroupBy === 'reference'
                          ? item.skuPadre
                          : item.descripcion;
                      if (!acc[key]) acc[key] = [];
                      acc[key].push(item);
                      return acc;
                    }, {})
                ).map(([folderName, items]) => (
                  <div key={folderName} className="rounded-xl bg-[#FAF7F2] border border-[#E8DCCF] p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <h2 className="font-sans text-sm font-semibold text-[#111111]">
                        Carpeta: {folderName} ({items.length})
                      </h2>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
                      {items.map((item) => {
                        const title = item.skuHijo || item.skuPadre;
                        return (
                          <div
                            key={item.id}
                            className="bg-white rounded-lg border border-[#E8DCCF] p-2 flex flex-col gap-1.5"
                          >
                            <img
                              src={item.imagen}
                              alt={title}
                              className="h-28 w-full object-cover rounded"
                            />
                            <span className="font-mono text-[10px] font-semibold truncate">{title}</span>
                            <a
                              href={item.imagen}
                              download={`${title}.jpg`}
                              className="mt-auto py-1 px-2 rounded bg-[#111111] text-[#C8A96B] text-[10px] font-semibold text-center inline-flex items-center justify-center gap-1"
                            >
                              <Download className="w-3 h-3" />
                              <span>Descargar</span>
                            </a>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="space-y-6">
                <div className="rounded-xl bg-[#FAF7F2] border border-[#C8A96B]/45 px-5 py-4 flex flex-col sm:flex-row items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5">
                    <CrestSeal size="md" />
                    <div>
                      <p className="text-[11px] font-medium tracking-[0.18em] uppercase text-[#9C6B43]">
                        100% Calidad · Catálogo Oficial
                      </p>
                      <h2 className="font-display text-xl font-semibold text-[#111111]">
                        Diseños Guillermo — Calzado y Marroquinería
                      </h2>
                      <p className="text-xs text-[#111111]/65">
                        Av. 15 Oe. #8-46, Cali · WhatsApp +57 311 7621172
                      </p>
                    </div>
                  </div>
                  <div className="w-full sm:w-44">
                    <FiligreeDivider label="DG" />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {inventory
                  .filter(
                    (i) =>
                      i.tipo === 'HIJO' &&
                      i.stockActual > 0 &&
                      i.marcaEliminacion !== 'SI' &&
                      (catalogCatFilter === 'ALL' || i.categoria === catalogCatFilter)
                  )
                  .map((hijo) => {
                    const padre = inventory.find((p) => p.tipo === 'PADRE' && p.skuPadre === hijo.skuPadre);
                    return (
                      <div
                        key={hijo.id}
                        className="rounded-xl border border-[#E8DCCF] bg-[#FAF7F2] overflow-hidden flex flex-col"
                      >
                        <img src={hijo.imagen} alt={hijo.descripcion} className="h-48 w-full object-cover" />
                        <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                          <div>
                            <p className="font-mono text-xs text-[#9C6B43] font-semibold">
                              {hijo.skuHijo} {hijo.refUnicaHijo ? `· ${hijo.refUnicaHijo}` : ''}
                            </p>
                            <h3 className="font-display text-base font-semibold text-[#111111] mt-0.5">
                              {hijo.descripcion}
                            </h3>
                            <p className="text-xs text-[#111111]/70 mt-1">
                              Talla {hijo.talla} · Color {hijo.color} · {hijo.stockActual} un
                            </p>
                          </div>
                          <div className="space-y-2">
                            <p className="text-lg font-bold text-[#111111] tabular-nums">
                              {formatCOP(hijo.precioDetal)}
                            </p>
                            <div className="no-print grid grid-cols-2 gap-2">
                              <a
                                href={hijo.imagen}
                                download={`${hijo.skuHijo}.jpg`}
                                className="py-2 px-2 rounded-lg bg-[#111111] text-white text-xs font-semibold inline-flex items-center justify-center gap-1"
                              >
                                <Download className="w-3.5 h-3.5 text-[#C8A96B]" />
                                <span>Foto</span>
                              </a>
                              <button
                                type="button"
                                onClick={() => copyWhatsAppHijoInfo(hijo, padre)}
                                className="py-2 px-2 rounded-lg bg-[#C8A96B] text-[#111111] text-xs font-semibold inline-flex items-center justify-center gap-1"
                              >
                                <Copy className="w-3.5 h-3.5" />
                                <span>Copiar Info</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>
        )}

        {/* TAB 4: FINANCIAL METRICS */}
        {activeTab === 'metrics' && (
          <section className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="font-display text-2xl font-semibold text-[#111111]">
                  Métricas Financieras y Ciclo de Vida
                </h1>
                <p className="text-xs text-[#111111]/65">
                  Control contable en tiempo real basado en tu inventario y ventas registradas.
                </p>
              </div>
              <button
                type="button"
                onClick={async () => {
                  try {
                    const res = await resetAdminMetrics(token);
                    setInventory(res.inventory);
                    notify('Métricas de ventas acumuladas reiniciadas.');
                  } catch (err) {
                    notify(
                      err instanceof Error ? err.message : 'No se pudieron reiniciar las métricas.',
                      true
                    );
                  }
                }}
                className="px-3.5 py-2 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 text-xs font-semibold"
              >
                Reiniciar métricas de ventas
              </button>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                { label: 'Capital en Bodega', value: formatCOPCompact(metrics.capital), sub: 'A costo unitario' },
                {
                  label: 'Proyección Venta (Detal)',
                  value: formatCOPCompact(metrics.detalProjection),
                  sub: 'Retorno bruto potencial',
                },
                {
                  label: 'Utilidad Real Acumulada',
                  value: formatCOPCompact(metrics.realProfit),
                  sub: 'Ganancia neta registrada',
                },
                {
                  label: 'Unidades Vendidas',
                  value: `${metrics.totalSalesQty} un`,
                  sub: `Promedio ${metrics.avgDaysTotal}d hasta venta`,
                },
              ].map((kpi) => (
                <div key={kpi.label} className="bg-white rounded-xl border border-[#E8DCCF] p-4">
                  <p className="text-xs text-[#111111]/60 font-medium">{kpi.label}</p>
                  <p className="text-xl sm:text-2xl font-bold text-[#111111] mt-1 tabular-nums">
                    {kpi.value}
                  </p>
                  <p className="text-[11px] text-[#9C6B43] mt-0.5">{kpi.sub}</p>
                </div>
              ))}
            </div>

            {/* Phase Distribution */}
            <div className="bg-white rounded-xl border border-[#E8DCCF] p-5 space-y-4">
              <h2 className="font-sans text-sm font-semibold text-[#111111]">
                Distribución actual por fase del ciclo de vida
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-center text-xs">
                {[
                  { title: 'Fase Alta (1-21d)', count: metrics.phases.alta.count, units: metrics.phases.alta.units },
                  { title: 'Fase Media (22-42d)', count: metrics.phases.media.count, units: metrics.phases.media.units },
                  { title: 'Fase Salida (43-63d)', count: metrics.phases.salida.count, units: metrics.phases.salida.units },
                  { title: 'Liquidación (>63d)', count: metrics.phases.liquidacion.count, units: metrics.phases.liquidacion.units },
                  { title: 'Congelados ❄️', count: metrics.phases.congelado.count, units: metrics.phases.congelado.units },
                  { title: 'Agotados', count: metrics.phases.agotado.count, units: 0 },
                ].map((p) => (
                  <div key={p.title} className="rounded-lg bg-[#FAF7F2] border border-[#E8DCCF] p-3">
                    <span className="block text-[11px] text-[#111111]/65">{p.title}</span>
                    <span className="block text-lg font-bold text-[#111111] mt-1 tabular-nums">
                      {p.count} prod
                    </span>
                    <span className="text-[11px] text-[#9C6B43] tabular-nums">{p.units} un</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Supplier Breakdown */}
            <div className="bg-white rounded-xl border border-[#E8DCCF] p-5 space-y-3 overflow-x-auto">
              <h2 className="font-sans text-sm font-semibold text-[#111111]">
                Inventario e inversión por proveedor
              </h2>
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#E8DCCF] text-[#111111]/60">
                    <th className="py-2 px-3">Código</th>
                    <th className="py-2 px-3">Proveedor</th>
                    <th className="py-2 px-3 text-center">Unidades</th>
                    <th className="py-2 px-3 text-right">Inversión</th>
                  </tr>
                </thead>
                <tbody>
                  {metrics.suppliers.map((s) => (
                    <tr key={s.code} className="border-b border-[#F5EFE7]">
                      <td className="py-2 px-3 font-mono font-semibold text-[#9C6B43]">{s.code}</td>
                      <td className="py-2 px-3">{s.name}</td>
                      <td className="py-2 px-3 text-center font-semibold tabular-nums">{s.stock} un</td>
                      <td className="py-2 px-3 text-right font-semibold tabular-nums">
                        {formatCOPCompact(s.capital)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* TAB 5: MOVEMENT INTELLIGENCE & GEMINI AI INSIGHTS API */}
        {activeTab === 'insights' && (
          <section className="space-y-6">
            <div className="bg-[#111111] text-[#FAF7F2] rounded-2xl p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
              <div className="space-y-2 max-w-2xl">
                <p className="text-xs text-[#C8A96B] font-medium">
                  API de lectura e interpretación de movimientos
                </p>
                <h1 className="font-display text-2xl sm:text-3xl font-semibold">
                  Inteligencia para mejorar tu página y tu tienda
                </h1>
                <p className="text-sm text-[#FAF7F2]/75 leading-relaxed">
                  Registra automáticamente visitas a productos, filtros, búsquedas sin stock,
                  agregados a bolsa, ventas e ideas del buzón de sugerencias para generar acciones
                  concretas con Gemini.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={loadAllAdminData}
                  className="px-4 py-2.5 rounded-lg border border-white/20 hover:border-[#C8A96B] text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Actualizar datos</span>
                </button>
                <button
                  type="button"
                  onClick={handleRunAIInsights}
                  disabled={aiLoading}
                  className="px-5 py-3 rounded-lg bg-[#C8A96B] hover:bg-[#b59457] disabled:opacity-60 text-[#111111] text-xs font-bold inline-flex items-center gap-2 whitespace-nowrap"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>
                    {aiLoading ? 'Analizando movimientos...' : 'Analizar movimientos con IA'}
                  </span>
                </button>
              </div>
            </div>

            {aiError && (
              <div
                role="alert"
                className="rounded-xl bg-rose-50 border border-rose-200 p-4 text-sm text-rose-800"
              >
                {aiError}
              </div>
            )}

            {/* AI Insights Output */}
            {aiReport && (
              <div className="bg-white rounded-2xl border border-[#C8A96B]/60 p-6 space-y-6 animate-subtle-reveal">
                <div className="border-b border-[#E8DCCF] pb-4 space-y-2">
                  <p className="text-xs font-semibold text-[#9C6B43]">
                    Diagnóstico estratégico generado ·{' '}
                    {new Date(aiReport.generatedAt).toLocaleString('es-CO')}
                  </p>
                  <h2 className="font-display text-2xl text-[#111111]">{aiReport.indicadorClave}</h2>
                  <p className="text-sm text-[#111111]/80 leading-relaxed">
                    {aiReport.resumenEjecutivo}
                  </p>
                  <p className="text-xs text-[#9C6B43] pt-1">
                    <strong>Voz de los clientes:</strong> {aiReport.resumenSugerencias}
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {aiReport.recomendaciones.map((rec, idx) => (
                    <div
                      key={`${rec.titulo}-${idx}`}
                      className="rounded-xl bg-[#FAF7F2] border border-[#E8DCCF] p-5 space-y-2.5"
                    >
                      <div className="flex items-center justify-between text-xs text-[#9C6B43] font-semibold">
                        <span>{rec.area}</span>
                        <span>Prioridad {rec.prioridad}</span>
                      </div>
                      <h3 className="font-display text-lg font-semibold text-[#111111]">
                        {rec.titulo}
                      </h3>
                      <p className="text-xs text-[#111111]/75 leading-relaxed">
                        <strong>Hallazgo:</strong> {rec.hallazgo}
                      </p>
                      <p className="text-xs text-[#111111] leading-relaxed">
                        <strong>Acción recomendada:</strong> {rec.accionRecomendada}
                      </p>
                      <p className="text-xs text-emerald-800 pt-1">
                        <strong>Impacto esperado:</strong> {rec.impactoEsperado}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Live Movement Telemetry Summary */}
            {movements && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                <div className="bg-white rounded-xl border border-[#E8DCCF] p-5 space-y-3">
                  <h2 className="font-sans text-sm font-semibold text-[#111111]">
                    Embudo de conversión web
                  </h2>
                  <div className="space-y-2.5 text-xs">
                    <div className="flex justify-between py-1.5 border-b border-[#F5EFE7]">
                      <span>Vistas de producto</span>
                      <strong className="tabular-nums">{movements.funnel.productViews}</strong>
                    </div>
                    <div className="flex justify-between py-1.5 border-b border-[#F5EFE7]">
                      <span>Agregados a la bolsa</span>
                      <strong className="tabular-nums">{movements.funnel.addToCart}</strong>
                    </div>
                    <div className="flex justify-between py-1.5 border-b border-[#F5EFE7]">
                      <span>Intenciones de pago / Shopify</span>
                      <strong className="tabular-nums">{movements.funnel.checkoutIntents}</strong>
                    </div>
                    <div className="flex justify-between py-1.5 border-b border-[#F5EFE7]">
                      <span>Pedidos y ventas confirmadas</span>
                      <strong className="tabular-nums">{movements.funnel.ordersCompleted}</strong>
                    </div>
                    <div className="flex justify-between pt-1 text-[#9C6B43] font-semibold">
                      <span>Tasa vista → bolsa</span>
                      <span className="tabular-nums">{movements.funnel.conversionRate}%</span>
                    </div>
                  </div>
                </div>

                <div className="bg-white rounded-xl border border-[#E8DCCF] p-5 space-y-3">
                  <h2 className="font-sans text-sm font-semibold text-[#111111]">
                    Piezas más consultadas y búsquedas
                  </h2>
                  <div className="space-y-2 text-xs">
                    {movements.topViewedProducts.map((p) => (
                      <div key={p.sku} className="flex justify-between gap-2 py-1 border-b border-[#F5EFE7]">
                        <span className="truncate">{p.label}</span>
                        <span className="font-semibold tabular-nums shrink-0">{p.views} vistas</span>
                      </div>
                    ))}
                  </div>
                  {movements.topSearches.length > 0 && (
                    <div className="pt-2">
                      <p className="text-[11px] font-semibold text-[#9C6B43] mb-1.5">
                        Búsquedas recientes de clientes
                      </p>
                      <div className="flex flex-wrap gap-2 text-xs text-[#111111]/80">
                        {movements.topSearches.map((s) => (
                          <span key={s.term} className="bg-[#FAF7F2] border border-[#E8DCCF] px-2 py-0.5 rounded">
                            “{s.term}” ({s.count})
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div className="bg-white rounded-xl border border-[#E8DCCF] p-5 space-y-3">
                  <h2 className="font-sans text-sm font-semibold text-[#111111]">
                    Últimos movimientos registrados ({movements.totalEvents})
                  </h2>
                  <div className="max-h-60 overflow-y-auto divide-y divide-[#F5EFE7] text-xs">
                    {movements.recentEvents.map((ev) => (
                      <div key={ev.id} className="py-2 flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-medium text-[#111111] truncate">{ev.label}</p>
                          <p className="text-[10px] text-[#111111]/55">
                            {ev.source === 'admin' ? 'Admin' : 'Tienda'} · {ev.type}
                          </p>
                        </div>
                        <span className="text-[10px] text-[#111111]/50 shrink-0 tabular-nums">
                          {new Date(ev.timestamp).toLocaleTimeString('es-CO', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </section>
        )}

        {/* TAB 6: SUGGESTION BOX & CUSTOM QUOTES INBOX */}
        {activeTab === 'suggestions' && (
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 space-y-4">
              <div>
                <h1 className="font-display text-2xl font-semibold text-[#111111]">
                  Buzón de Sugerencias de Clientes
                </h1>
                <p className="text-xs text-[#111111]/65">
                  Cada comentario alimenta directamente el análisis de mejoras de la tienda.
                </p>
              </div>

              <div className="space-y-3">
                {suggestions.map((sug) => (
                  <div
                    key={sug.id}
                    className="bg-white rounded-xl border border-[#E8DCCF] p-5 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 text-[#9C6B43] font-semibold">
                        <span>{sug.nombre}</span>
                        <span aria-hidden="true">·</span>
                        <span>{sug.tema}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{sug.calificacion}/5 ★</span>
                      </div>
                      <select
                        aria-label={`Estado de sugerencia de ${sug.nombre}`}
                        value={sug.estado}
                        onChange={async (e) => {
                          try {
                            const next = e.target.value as SuggestionStatus;
                            const res = await updateSuggestionStatus(token, sug.id, next);
                            setSuggestions((prev) =>
                              prev.map((item) => (item.id === sug.id ? res.suggestion : item))
                            );
                            notify('Estado de sugerencia actualizado.');
                          } catch (err) {
                            notify(
                              err instanceof Error
                                ? err.message
                                : 'No se pudo actualizar la sugerencia.',
                              true
                            );
                          }
                        }}
                        className="px-2.5 py-1 rounded border border-[#E8DCCF] bg-[#FAF7F2] text-xs font-medium"
                      >
                        <option value="nueva">Nueva</option>
                        <option value="en_revision">En revisión</option>
                        <option value="implementada">Implementada</option>
                      </select>
                    </div>
                    <p className="text-sm text-[#111111] leading-relaxed">{sug.mensaje}</p>
                    <p className="text-[11px] text-[#111111]/50">
                      {new Date(sug.fecha).toLocaleString('es-CO')}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-5 space-y-4">
              <div>
                <h2 className="font-display text-2xl font-semibold text-[#111111]">
                  Solicitudes de Diseño y Reparación
                </h2>
                <p className="text-xs text-[#111111]/65">
                  Cotizaciones enviadas desde el taller virtual.
                </p>
              </div>

              <div className="space-y-3">
                {quotes.map((q) => (
                  <div key={q.id} className="bg-white rounded-xl border border-[#E8DCCF] p-4 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <strong className="text-[#111111]">{q.nombre}</strong>
                      <span className="text-[#9C6B43] font-semibold">{q.servicio}</span>
                    </div>
                    <p className="text-xs text-[#111111]/80 leading-relaxed">{q.detalle}</p>
                    <div className="text-[11px] text-[#111111]/60 flex flex-wrap gap-x-3 pt-1">
                      {q.telefono && <span>Tel: {q.telefono}</span>}
                      {q.correo && <span>{q.correo}</span>}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* TAB 7: SHOPIFY LINK & CSV EXPORT */}
        {activeTab === 'shopify' && (
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 bg-white rounded-2xl border border-[#E8DCCF] p-6 space-y-5">
              <div>
                <p className="text-xs font-semibold text-[#9C6B43]">Integración E-Commerce</p>
                <h1 className="font-display text-2xl font-semibold text-[#111111] mt-0.5">
                  Enlace con Shopify
                </h1>
                <p className="text-sm text-[#111111]/70 mt-1 leading-relaxed">
                  Conecta tu dominio oficial de Shopify para habilitar el botón de pago directo en
                  Shopify desde la bolsa de compra y sincronizar tus SKUs.
                </p>
              </div>

              <div className="space-y-4">
                <div>
                  <label htmlFor="shopify-domain" className="block text-xs font-semibold text-[#111111]/75 mb-1.5">
                    Dominio oficial de tu tienda Shopify
                  </label>
                  <input
                    id="shopify-domain"
                    type="text"
                    value={shopifyDomainDraft}
                    onChange={(e) => setShopifyDomainDraft(e.target.value)}
                    placeholder="disenos-guillermo.myshopify.com"
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8DCCF] font-mono"
                  />
                  <p className="text-[11px] text-[#111111]/55 mt-1">
                    Usa tu subdominio <code className="font-mono">*.myshopify.com</code>. Si deseas
                    sincronización avanzada por Storefront API, define{' '}
                    <code className="font-mono">SHOPIFY_STOREFRONT_TOKEN</code> en Settings &gt; Secrets.
                  </p>
                </div>

                <div>
                  <label htmlFor="shopify-mode" className="block text-xs font-semibold text-[#111111]/75 mb-1.5">
                    Modo de finalización en tienda
                  </label>
                  <select
                    id="shopify-mode"
                    value={shopifyModeDraft}
                    onChange={(e) =>
                      setShopifyModeDraft(e.target.value as 'shopify_cart' | 'whatsapp_y_reserva')
                    }
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8DCCF] bg-white"
                  >
                    <option value="whatsapp_y_reserva">Reserva directa + WhatsApp + Botón Shopify</option>
                    <option value="shopify_cart">Priorizar Checkout en Shopify</option>
                  </select>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const res = await saveAdminShopify(token, {
                          storeDomain: shopifyDomainDraft,
                          checkoutMode: shopifyModeDraft,
                        });
                        setShopify(res.shopify);
                        onInventoryMutated();
                        notify('Configuración de Shopify guardada.');
                      } catch (err) {
                        notify(err instanceof Error ? err.message : 'Dominio inválido.', true);
                      }
                    }}
                    className="px-5 py-2.5 rounded-lg bg-[#111111] hover:bg-[#2a241f] text-white text-xs font-semibold"
                  >
                    Guardar enlace Shopify
                  </button>

                  <button
                    type="button"
                    onClick={async () => {
                      setShopifyTestMsg(null);
                      try {
                        const res = await testAdminShopify(token);
                        setShopifyTestMsg(res.message);
                      } catch (err) {
                        setShopifyTestMsg(
                          err instanceof Error ? err.message : 'Error al probar conexión.'
                        );
                      }
                    }}
                    className="px-4 py-2.5 rounded-lg border border-[#C8A96B] text-[#111111] hover:bg-[#F5EFE7] text-xs font-semibold"
                  >
                    Probar conexión
                  </button>
                </div>

                {shopifyTestMsg && (
                  <p className="text-xs bg-[#FAF7F2] border border-[#E8DCCF] rounded-lg p-3 text-[#111111]">
                    {shopifyTestMsg}
                  </p>
                )}
              </div>
            </div>

            <div className="lg:col-span-5 bg-[#FAF7F2] rounded-2xl border border-[#E8DCCF] p-6 space-y-4">
              <h2 className="font-display text-xl font-semibold text-[#111111]">
                Exportar catálogo listo para Shopify
              </h2>
              <p className="text-xs text-[#111111]/75 leading-relaxed">
                Descarga un archivo CSV con el formato oficial de columnas de Shopify (Handle,
                Talla, Color, SKU Hijo, Inventario y Precio Detal) generado directamente desde tu
                inventario actual para subir todos tus productos a Shopify en segundos.
              </p>
              <div className="text-xs space-y-1.5 border-y border-[#E8DCCF] py-3 text-[#111111]/75">
                <p>
                  • Dominio actual:{' '}
                  <strong className="font-mono text-[#111111]">
                    {shopify.storeDomain || 'Sin configurar aún'}
                  </strong>
                </p>
                <p>
                  • Token Storefront API:{' '}
                  <strong>
                    {shopify.storefrontTokenConfigured ? 'Configurado en servidor' : 'Modo enlace/CSV'}
                  </strong>
                </p>
                <p>
                  • Modelos activos listos para exportar:{' '}
                  <strong className="tabular-nums">{activeParents.length}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={handleDownloadShopifyCsv}
                className="w-full py-3 px-4 rounded-lg bg-[#C8A96B] hover:bg-[#b59457] text-[#111111] text-xs font-bold inline-flex items-center justify-center gap-2"
              >
                <Download className="w-4 h-4" />
                <span>Descargar CSV oficial para Shopify</span>
              </button>
            </div>
          </section>
        )}
      </main>

      {/* Admin Modals */}
      <NewProductModal
        isOpen={newModalOpen}
        onClose={() => setNewModalOpen(false)}
        onSave={async (padre, hijos) => {
          const res = await createAdminProduct(token, padre, hijos);
          setInventory(res.inventory);
          onInventoryMutated();
          notify(`Producto ${padre.skuPadre} guardado y publicado en la tienda.`);
        }}
      />

      <EditProductModal
        padre={editingPadre}
        hijos={
          editingPadre
            ? inventory.filter(
                (i) =>
                  i.tipo === 'HIJO' &&
                  i.skuPadre === editingPadre.skuPadre &&
                  i.marcaEliminacion !== 'SI'
              )
            : []
        }
        onClose={() => setEditingPadre(null)}
        onSave={async (padreId, padreUpdates, hijosUpdates) => {
          const res = await updateAdminProduct(token, padreId, padreUpdates, hijosUpdates);
          setInventory(res.inventory);
          onInventoryMutated();
          notify('Cambios guardados y sincronizados con la tienda.');
        }}
      />

      <SaleModal
        hijo={saleHijo}
        onClose={() => setSaleHijo(null)}
        onConfirm={async (payload) => {
          const res = await registerAdminSale(token, payload);
          setInventory(res.inventory);
          onInventoryMutated();
          notify('Venta registrada y stock actualizado en tienda.');
        }}
      />

      <LossModal
        hijo={lossHijo}
        onClose={() => setLossHijo(null)}
        onConfirm={async (payload) => {
          const res = await registerAdminLoss(token, payload);
          setInventory(res.inventory);
          onInventoryMutated();
          notify('Salida de inventario registrada.');
        }}
      />

      <PhasesInfoModal isOpen={phasesModalOpen} onClose={() => setPhasesModalOpen(false)} />

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl shadow-xl text-xs font-semibold border ${
            toast.isError
              ? 'bg-rose-950 text-rose-100 border-rose-700'
              : 'bg-[#111111] text-[#FAF7F2] border-[#C8A96B]/60'
          }`}
        >
          {toast.msg}
        </div>
      )}
    </div>
  );
};
