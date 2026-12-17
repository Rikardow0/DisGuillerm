import React, { useEffect, useRef, useState } from 'react';
import { Camera, Plus, Trash2, Upload, X } from 'lucide-react';
import type { InventoryItem } from '../types';
import {
  CATEGORIES,
  formatCOP,
  generateSkuHijo,
  generateSkuPadre,
  SUPPLIER_NAMES,
} from '../utils/inventoryLogic';
import { resolveAssetUrl } from '../utils/assetUrl';

function compressImage(base64Str: string, maxWidth = 480, maxHeight = 480, quality = 0.72): Promise<string> {
  return new Promise((resolve) => {
    if (!base64Str || !base64Str.startsWith('data:image')) return resolve(base64Str);
    const img = new Image();
    img.src = base64Str;
    img.onload = () => {
      let width = img.width;
      let height = img.height;
      if (width > height && width > maxWidth) {
        height = Math.round((height * maxWidth) / width);
        width = maxWidth;
      } else if (height >= width && height > maxHeight) {
        width = Math.round((width * maxHeight) / height);
        height = maxHeight;
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx?.drawImage(img, 0, 0, width, height);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => resolve(base64Str);
  });
}

// ======================================================
// 1. NEW PRODUCT MODAL (PADRE + HIJOS + CAMERA/UPLOAD)
// ======================================================
interface VariantDraft {
  key: string;
  talla: string;
  color: string;
  refUnicaHijo: string;
  stock: number;
  imagen: string;
}

interface NewProductModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (padre: InventoryItem, hijos: InventoryItem[]) => Promise<void>;
}

export const NewProductModal: React.FC<NewProductModalProps> = ({ isOpen, onClose, onSave }) => {
  const [supplier, setSupplier] = useState('DG');
  const [category, setCategory] = useState('Calzado');
  const [description, setDescription] = useState('');
  const [subtitulo, setSubtitulo] = useState('');
  const [material, setMaterial] = useState('Cuero genuino artesanal');
  const [skuPadre, setSkuPadre] = useState('DG-CAL-MOD');
  const [cost, setCost] = useState('');
  const [priceDetal, setPriceDetal] = useState('');
  const [priceWholesale, setPriceWholesale] = useState('');
  const [extraInput, setExtraInput] = useState('');
  const [extras, setExtras] = useState<string[]>(['Bolsa guardapolvo DG']);
  const [photoBase64, setPhotoBase64] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraHint, setCameraHint] = useState<string | null>(null);
  const [variants, setVariants] = useState<VariantDraft[]>([
    { key: 'v1', talla: '36', color: 'Nude', refUnicaHijo: '', stock: 5, imagen: '' },
  ]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
    } else {
      setError(null);
      setCameraHint(null);
    }
  }, [isOpen]);

  useEffect(() => {
    setSkuPadre(generateSkuPadre(supplier, category, description));
  }, [supplier, category, description]);

  if (!isOpen) return null;

  const startCamera = async () => {
    setCameraHint(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraHint('Tu navegador no permite cámara directa aquí; usa el botón "Subir foto".');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 60);
    } catch {
      setCameraHint('Permiso de cámara no disponible en este entorno. Usa "Subir foto" para cargar una imagen.');
    }
  };

  const capturePhoto = async () => {
    if (!videoRef.current) return;
    const canvas = document.createElement('canvas');
    canvas.width = videoRef.current.videoWidth || 640;
    canvas.height = videoRef.current.videoHeight || 480;
    const ctx = canvas.getContext('2d');
    ctx?.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
    const compressed = await compressImage(canvas.toDataURL('image/jpeg'));
    setPhotoBase64(compressed);
    stopCamera();
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      if (typeof ev.target?.result === 'string') {
        const compressed = await compressImage(ev.target.result);
        setPhotoBase64(compressed);
        stopCamera();
      }
    };
    reader.readAsDataURL(file);
  };

  const handleVariantPhoto = (index: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      if (typeof ev.target?.result === 'string') {
        const compressed = await compressImage(ev.target.result, 400, 400);
        setVariants((prev) =>
          prev.map((v, i) => (i === index ? { ...v, imagen: compressed } : v))
        );
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const costNum = Number(cost) || 0;
    const detalNum = Number(priceDetal) || 0;
    const wholesaleNum = Number(priceWholesale) || Math.round(detalNum * 0.78);

    if (!description.trim() || !skuPadre.trim() || costNum <= 0 || detalNum <= 0) {
      setError('Completa Descripción, SKU Padre, Costo Unitario y Precio Detal.');
      return;
    }

    const timestamp = new Date().toISOString().replace('T', ' ').substring(0, 19);
    const fallbackImg = resolveAssetUrl('/src/assets/images/prod_bolso_cognac_1797521362648.jpg');
    const baseId = Date.now();
    let totalStock = 0;

    const hijos: InventoryItem[] = variants.map((v, idx) => {
      const qty = Math.max(0, Math.floor(Number(v.stock) || 0));
      totalStock += qty;
      const generated = generateSkuHijo(skuPadre.trim(), v.talla, v.color || 'Único');
      return {
        id: baseId + idx + 1,
        tipo: 'HIJO',
        proveedor: supplier,
        categoria: category,
        skuPadre: skuPadre.trim().toUpperCase(),
        skuHijo: generated.skuHijo,
        refUnicaHijo: v.refUnicaHijo.trim().toUpperCase() || generated.autoRef,
        descripcion: description.trim(),
        talla: v.talla,
        color: v.color.trim() || 'Único',
        stockInicial: qty,
        stockActual: qty,
        ventasRealizadas: 0,
        costoUnitario: costNum,
        precioDetal: detalNum,
        precioMayorista: wholesaleNum,
        tipoVentaReal: '',
        precioVentaEfectivo: 0,
        fechaIngreso: timestamp,
        fechaBaja: '',
        estado: qty > 0 ? 'ACTIVO' : 'INACTIVO',
        marcaEliminacion: 'NO',
        faseManual: '',
        accesorios: [],
        imagen: v.imagen || photoBase64 || fallbackImg,
      };
    });

    const padre: InventoryItem = {
      id: baseId,
      tipo: 'PADRE',
      proveedor: supplier,
      categoria: category,
      skuPadre: skuPadre.trim().toUpperCase(),
      skuHijo: '',
      refUnicaHijo: '',
      descripcion: description.trim(),
      subtitulo: subtitulo.trim() || undefined,
      material: material.trim() || undefined,
      talla: '',
      color: '',
      stockInicial: totalStock,
      stockActual: totalStock,
      ventasRealizadas: 0,
      costoUnitario: costNum,
      precioDetal: detalNum,
      precioMayorista: wholesaleNum,
      tipoVentaReal: '',
      precioVentaEfectivo: 0,
      fechaIngreso: timestamp,
      fechaBaja: '',
      estado: totalStock > 0 ? 'ACTIVO' : 'INACTIVO',
      marcaEliminacion: 'NO',
      faseManual: '',
      accesorios: extras,
      imagen: photoBase64 || fallbackImg,
    };

    setSaving(true);
    try {
      await onSave(padre, hijos);
      setDescription('');
      setSubtitulo('');
      setCost('');
      setPriceDetal('');
      setPriceWholesale('');
      setPhotoBase64('');
      setVariants([{ key: 'v1', talla: '36', color: 'Nude', refUnicaHijo: '', stock: 5, imagen: '' }]);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el producto.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-product-title"
      className="fixed inset-0 z-50 bg-[#111111]/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
    >
      <div className="bg-white w-full max-w-3xl rounded-2xl shadow-2xl border border-[#E8DCCF] overflow-hidden my-auto">
        <div className="bg-[#111111] text-white px-5 py-4 flex items-center justify-between border-b border-[#C8A96B]/30">
          <h3 id="new-product-title" className="font-display text-lg font-semibold">
            Nuevo Producto (Padre e Hijos)
          </h3>
          <button type="button" onClick={onClose} aria-label="Cerrar modal nuevo producto" className="text-white/60 hover:text-white p-1">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-5 max-h-[80vh] overflow-y-auto">
          {/* Photo Capture / Upload */}
          <div className="rounded-xl border border-[#E8DCCF] bg-[#FAF7F2] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#111111]">
                1. Fotografía principal (aparecerá también en la tienda virtual)
              </span>
              <span className="text-xs text-[#9C6B43]">
                {photoBase64 ? 'Imagen cargada' : 'Opcional (usa foto boutique por defecto)'}
              </span>
            </div>

            <div className="relative h-44 bg-[#111111] rounded-lg overflow-hidden flex items-center justify-center">
              {cameraActive ? (
                <video ref={videoRef} autoPlay playsInline className="w-full h-full object-cover" />
              ) : photoBase64 ? (
                <img src={photoBase64} alt="Previsualización" className="w-full h-full object-contain" />
              ) : (
                <div className="text-center text-white/60 p-4">
                  <Camera className="w-8 h-8 text-[#C8A96B] mx-auto mb-1.5" />
                  <p className="text-xs">Toma una foto en vivo o sube una imagen desde tu equipo.</p>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!cameraActive ? (
                <button
                  type="button"
                  onClick={startCamera}
                  className="px-3.5 py-2 rounded-lg bg-[#111111] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Camera className="w-3.5 h-3.5 text-[#C8A96B]" />
                  <span>Abrir cámara</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={capturePhoto}
                  className="px-4 py-2 rounded-lg bg-rose-600 text-white text-xs font-semibold"
                >
                  Capturar foto
                </button>
              )}

              <label className="px-3.5 py-2 rounded-lg border border-[#E8DCCF] bg-white text-[#111111] text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5 hover:bg-[#F5EFE7]">
                <Upload className="w-3.5 h-3.5 text-[#9C6B43]" />
                <span>Subir foto</span>
                <input type="file" accept="image/*" onChange={handleFileUpload} className="hidden" />
              </label>

              {photoBase64 && (
                <button
                  type="button"
                  onClick={() => setPhotoBase64('')}
                  className="text-xs text-rose-700 hover:underline ml-auto"
                >
                  Quitar foto
                </button>
              )}
            </div>
            {cameraHint && <p className="text-xs text-[#9C6B43]">{cameraHint}</p>}
          </div>

          {/* Core Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="np-supplier" className="block text-xs font-semibold text-[#111111]/75 mb-1">
                Proveedor *
              </label>
              <select
                id="np-supplier"
                value={supplier}
                onChange={(e) => setSupplier(e.target.value)}
                className="w-full px-3 py-2 border border-[#E8DCCF] rounded-lg text-sm bg-white"
              >
                {Object.entries(SUPPLIER_NAMES).map(([code, name]) => (
                  <option key={code} value={code}>
                    {code} - {name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="np-category" className="block text-xs font-semibold text-[#111111]/75 mb-1">
                Categoría *
              </label>
              <select
                id="np-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 border border-[#E8DCCF] rounded-lg text-sm bg-white"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="np-desc" className="block text-xs font-semibold text-[#111111]/75 mb-1">
                Nombre / Descripción del modelo *
              </label>
              <input
                id="np-desc"
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Ej. Botín Chelsea Cuero Tabaco"
                className="w-full px-3 py-2 border border-[#E8DCCF] rounded-lg text-sm"
              />
            </div>

            <div>
              <label htmlFor="np-sub" className="block text-xs font-semibold text-[#111111]/75 mb-1">
                Descripción corta para tienda
              </label>
              <input
                id="np-sub"
                type="text"
                value={subtitulo}
                onChange={(e) => setSubtitulo(e.target.value)}
                placeholder="Acabado artesanal en cuero suave..."
                className="w-full px-3 py-2 border border-[#E8DCCF] rounded-lg text-sm"
              />
            </div>

            <div>
              <label htmlFor="np-sku" className="block text-xs font-semibold text-[#111111]/75 mb-1">
                SKU Padre (Automático)
              </label>
              <input
                id="np-sku"
                type="text"
                value={skuPadre}
                onChange={(e) => setSkuPadre(e.target.value.toUpperCase())}
                className="w-full px-3 py-2 border border-[#E8DCCF] rounded-lg text-sm font-mono bg-[#FAF7F2]"
              />
            </div>

            <div>
              <label htmlFor="np-cost" className="block text-xs font-semibold text-[#111111]/75 mb-1">
                Costo Unitario ($ COP) *
              </label>
              <input
                id="np-cost"
                type="number"
                value={cost}
                onChange={(e) => setCost(e.target.value)}
                placeholder="65000"
                className="w-full px-3 py-2 border border-[#E8DCCF] rounded-lg text-sm tabular-nums"
              />
            </div>

            <div>
              <label htmlFor="np-detal" className="block text-xs font-semibold text-[#111111]/75 mb-1">
                Precio Detal Tienda ($ COP) *
              </label>
              <input
                id="np-detal"
                type="number"
                value={priceDetal}
                onChange={(e) => setPriceDetal(e.target.value)}
                placeholder="185000"
                className="w-full px-3 py-2 border border-[#E8DCCF] rounded-lg text-sm tabular-nums"
              />
            </div>

            <div>
              <label htmlFor="np-mayor" className="block text-xs font-semibold text-[#111111]/75 mb-1">
                Precio Mayorista ($ COP)
              </label>
              <input
                id="np-mayor"
                type="number"
                value={priceWholesale}
                onChange={(e) => setPriceWholesale(e.target.value)}
                placeholder="135000"
                className="w-full px-3 py-2 border border-[#E8DCCF] rounded-lg text-sm tabular-nums"
              />
            </div>

            <div>
              <label htmlFor="np-mat" className="block text-xs font-semibold text-[#111111]/75 mb-1">
                Material
              </label>
              <input
                id="np-mat"
                type="text"
                value={material}
                onChange={(e) => setMaterial(e.target.value)}
                className="w-full px-3 py-2 border border-[#E8DCCF] rounded-lg text-sm"
              />
            </div>

            {/* Extras */}
            <div className="sm:col-span-2">
              <label htmlFor="np-extra" className="block text-xs font-semibold text-[#111111]/75 mb-1">
                Accesorios extras incluidos
              </label>
              <div className="flex gap-2">
                <input
                  id="np-extra"
                  type="text"
                  value={extraInput}
                  onChange={(e) => setExtraInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      if (extraInput.trim()) {
                        setExtras((prev) => [...prev, extraInput.trim()]);
                        setExtraInput('');
                      }
                    }
                  }}
                  placeholder="Ej. Correa desmontable, Caja rígida..."
                  className="flex-1 px-3 py-2 border border-[#E8DCCF] rounded-lg text-xs"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (extraInput.trim()) {
                      setExtras((prev) => [...prev, extraInput.trim()]);
                      setExtraInput('');
                    }
                  }}
                  className="px-3.5 py-2 rounded-lg bg-[#111111] text-white text-xs font-semibold"
                >
                  Agregar
                </button>
              </div>
              {extras.length > 0 && (
                <div className="flex flex-wrap gap-2 mt-2">
                  {extras.map((ex, i) => (
                    <span
                      key={`${ex}-${i}`}
                      className="inline-flex items-center gap-1.5 text-xs bg-[#F5EFE7] border border-[#E8DCCF] px-2.5 py-1 rounded-md"
                    >
                      <span>{ex}</span>
                      <button
                        type="button"
                        onClick={() => setExtras((prev) => prev.filter((_, idx) => idx !== i))}
                        aria-label={`Quitar ${ex}`}
                        className="text-[#9C6B43] hover:text-[#111111] font-bold"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Variants (Hijos) */}
          <div className="border-t border-[#E8DCCF] pt-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#111111]">
                2. Variantes (SKU Hijos · Talla + Color + Referencia Única)
              </span>
              <button
                type="button"
                onClick={() =>
                  setVariants((prev) => [
                    ...prev,
                    {
                      key: `v-${Date.now()}`,
                      talla: '37',
                      color: 'Coñac',
                      refUnicaHijo: '',
                      stock: 4,
                      imagen: '',
                    },
                  ])
                }
                className="text-xs font-semibold text-[#9C6B43] hover:text-[#111111] inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Agregar variante</span>
              </button>
            </div>

            <div className="space-y-2.5">
              {variants.map((v, idx) => (
                <div
                  key={v.key}
                  className="grid grid-cols-12 gap-2 items-center bg-[#FAF7F2] border border-[#E8DCCF] rounded-lg p-2.5"
                >
                  <div className="col-span-2 sm:col-span-1">
                    <label className="cursor-pointer block w-9 h-9 rounded border border-[#E8DCCF] bg-white overflow-hidden flex items-center justify-center">
                      {v.imagen ? (
                        <img src={v.imagen} alt="Variante" className="w-full h-full object-cover" />
                      ) : (
                        <Camera className="w-3.5 h-3.5 text-[#9C6B43]" />
                      )}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => handleVariantPhoto(idx, e)}
                      />
                    </label>
                  </div>
                  <div className="col-span-3 sm:col-span-2">
                    <label className="block text-[10px] text-[#111111]/60 font-medium">Talla</label>
                    <select
                      value={v.talla}
                      onChange={(e) =>
                        setVariants((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, talla: e.target.value } : row))
                        )
                      }
                      className="w-full p-1.5 border border-[#E8DCCF] rounded text-xs bg-white"
                    >
                      {['34', '35', '36', '37', '38', '39', '40', '41', '42', '32', 'Única', '15"'].map((sz) => (
                        <option key={sz} value={sz}>
                          {sz}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-span-4 sm:col-span-3">
                    <label className="block text-[10px] text-[#111111]/60 font-medium">Color</label>
                    <input
                      type="text"
                      value={v.color}
                      onChange={(e) =>
                        setVariants((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, color: e.target.value } : row))
                        )
                      }
                      className="w-full p-1.5 border border-[#E8DCCF] rounded text-xs bg-white"
                    />
                  </div>
                  <div className="col-span-5 sm:col-span-3">
                    <label className="block text-[10px] text-[#111111]/60 font-medium">Ref. Única</label>
                    <input
                      type="text"
                      value={v.refUnicaHijo}
                      placeholder="Auto"
                      onChange={(e) =>
                        setVariants((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, refUnicaHijo: e.target.value.toUpperCase() } : row
                          )
                        )
                      }
                      className="w-full p-1.5 border border-[#E8DCCF] rounded text-xs font-mono bg-white"
                    />
                  </div>
                  <div className="col-span-5 sm:col-span-2">
                    <label className="block text-[10px] text-[#111111]/60 font-medium">Stock</label>
                    <input
                      type="number"
                      min={1}
                      value={v.stock}
                      onChange={(e) =>
                        setVariants((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, stock: Math.max(0, Number(e.target.value)) } : row
                          )
                        )
                      }
                      className="w-full p-1.5 border border-[#E8DCCF] rounded text-xs bg-white tabular-nums"
                    />
                  </div>
                  <div className="col-span-2 sm:col-span-1 text-right pt-3">
                    {variants.length > 1 && (
                      <button
                        type="button"
                        aria-label="Eliminar variante"
                        onClick={() => setVariants((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-rose-600 hover:text-rose-800 p-1"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {error && (
            <p role="alert" className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#E8DCCF]">
            <button type="button" onClick={onClose} className="px-4 py-2 text-xs font-semibold text-[#111111]/70">
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 rounded-lg bg-[#111111] hover:bg-[#2a241f] text-white text-xs font-semibold"
            >
              {saving ? 'Guardando...' : 'Guardar y publicar en tienda'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// ======================================================
// 2. EDIT PRODUCT MODAL
// ======================================================
interface EditProductModalProps {
  padre: InventoryItem | null;
  hijos: InventoryItem[];
  onClose: () => void;
  onSave: (
    padreId: number,
    padreUpdates: Partial<InventoryItem>,
    hijosUpdates: Array<Partial<InventoryItem> & { id: number }>
  ) => Promise<void>;
}

export const EditProductModal: React.FC<EditProductModalProps> = ({
  padre,
  hijos,
  onClose,
  onSave,
}) => {
  const [form, setForm] = useState({
    proveedor: 'DG',
    categoria: 'Calzado',
    descripcion: '',
    subtitulo: '',
    costoUnitario: 0,
    precioDetal: 0,
    precioMayorista: 0,
  });
  const [childForms, setChildForms] = useState<
    Array<{
      id: number;
      skuHijo: string;
      refUnicaHijo: string;
      talla: string;
      color: string;
      stockActual: number;
      shopifyVariantId: string;
    }>
  >([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!padre) return;
    setError(null);
    setForm({
      proveedor: padre.proveedor,
      categoria: padre.categoria,
      descripcion: padre.descripcion,
      subtitulo: padre.subtitulo || '',
      costoUnitario: padre.costoUnitario,
      precioDetal: padre.precioDetal,
      precioMayorista: padre.precioMayorista,
    });
    setChildForms(
      hijos.map((h) => ({
        id: h.id,
        skuHijo: h.skuHijo,
        refUnicaHijo: h.refUnicaHijo,
        talla: h.talla,
        color: h.color,
        stockActual: h.stockActual,
        shopifyVariantId: h.shopifyVariantId || '',
      }))
    );
  }, [padre, hijos]);

  if (!padre) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await onSave(padre.id, form, childForms);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron guardar los cambios.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-product-title"
      className="fixed inset-0 z-50 bg-[#111111]/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
    >
      <div className="bg-white w-full max-w-3xl rounded-2xl shadow-2xl border border-[#E8DCCF] overflow-hidden my-auto">
        <div className="bg-[#111111] text-white px-5 py-4 flex items-center justify-between border-b border-[#C8A96B]/30">
          <h3 id="edit-product-title" className="font-display text-lg font-semibold">
            Editar {padre.skuPadre} y Variantes
          </h3>
          <button type="button" onClick={onClose} aria-label="Cerrar edición" className="text-white/60 hover:text-white p-1">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-5 max-h-[80vh] overflow-y-auto">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-[#111111]/70 mb-1">Proveedor</label>
              <select
                value={form.proveedor}
                onChange={(e) => setForm((f) => ({ ...f, proveedor: e.target.value }))}
                className="w-full px-3 py-2 border border-[#E8DCCF] rounded-lg text-sm bg-white"
              >
                {Object.entries(SUPPLIER_NAMES).map(([code, name]) => (
                  <option key={code} value={code}>
                    {code} - {name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#111111]/70 mb-1">Categoría</label>
              <select
                value={form.categoria}
                onChange={(e) => setForm((f) => ({ ...f, categoria: e.target.value }))}
                className="w-full px-3 py-2 border border-[#E8DCCF] rounded-lg text-sm bg-white"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#111111]/70 mb-1">Nombre del producto</label>
              <input
                type="text"
                value={form.descripcion}
                onChange={(e) => setForm((f) => ({ ...f, descripcion: e.target.value }))}
                className="w-full px-3 py-2 border border-[#E8DCCF] rounded-lg text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#111111]/70 mb-1">Costo ($ COP)</label>
              <input
                type="number"
                value={form.costoUnitario}
                onChange={(e) => setForm((f) => ({ ...f, costoUnitario: Number(e.target.value) }))}
                className="w-full px-3 py-2 border border-[#E8DCCF] rounded-lg text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#111111]/70 mb-1">Precio Detal ($ COP)</label>
              <input
                type="number"
                value={form.precioDetal}
                onChange={(e) => setForm((f) => ({ ...f, precioDetal: Number(e.target.value) }))}
                className="w-full px-3 py-2 border border-[#E8DCCF] rounded-lg text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#111111]/70 mb-1">Precio Mayorista ($ COP)</label>
              <input
                type="number"
                value={form.precioMayorista}
                onChange={(e) => setForm((f) => ({ ...f, precioMayorista: Number(e.target.value) }))}
                className="w-full px-3 py-2 border border-[#E8DCCF] rounded-lg text-sm tabular-nums"
              />
            </div>
          </div>

          <div className="border-t border-[#E8DCCF] pt-4 space-y-2.5">
            <p className="text-xs font-semibold text-[#111111]">
              Variantes Hijos (SKU, Ref. Extra, Stock e ID Variante Shopify opcional)
            </p>
            {childForms.map((cf, idx) => (
              <div
                key={cf.id}
                className="grid grid-cols-12 gap-2 bg-[#FAF7F2] border border-[#E8DCCF] rounded-lg p-2.5"
              >
                <div className="col-span-6 sm:col-span-3">
                  <label className="block text-[10px] text-[#111111]/60">SKU Hijo</label>
                  <input
                    type="text"
                    value={cf.skuHijo}
                    onChange={(e) =>
                      setChildForms((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, skuHijo: e.target.value } : row))
                      )
                    }
                    className="w-full p-1.5 border border-[#E8DCCF] rounded text-xs font-mono bg-white"
                  />
                </div>
                <div className="col-span-6 sm:col-span-2">
                  <label className="block text-[10px] text-[#111111]/60">Ref. Extra</label>
                  <input
                    type="text"
                    value={cf.refUnicaHijo}
                    onChange={(e) =>
                      setChildForms((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, refUnicaHijo: e.target.value.toUpperCase() } : row
                        )
                      )
                    }
                    className="w-full p-1.5 border border-[#E8DCCF] rounded text-xs font-mono bg-white"
                  />
                </div>
                <div className="col-span-3 sm:col-span-1">
                  <label className="block text-[10px] text-[#111111]/60">Talla</label>
                  <input
                    type="text"
                    value={cf.talla}
                    onChange={(e) =>
                      setChildForms((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, talla: e.target.value } : row))
                      )
                    }
                    className="w-full p-1.5 border border-[#E8DCCF] rounded text-xs bg-white"
                  />
                </div>
                <div className="col-span-5 sm:col-span-2">
                  <label className="block text-[10px] text-[#111111]/60">Color</label>
                  <input
                    type="text"
                    value={cf.color}
                    onChange={(e) =>
                      setChildForms((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, color: e.target.value } : row))
                      )
                    }
                    className="w-full p-1.5 border border-[#E8DCCF] rounded text-xs bg-white"
                  />
                </div>
                <div className="col-span-4 sm:col-span-2">
                  <label className="block text-[10px] text-[#111111]/60">Stock</label>
                  <input
                    type="number"
                    min={0}
                    value={cf.stockActual}
                    onChange={(e) =>
                      setChildForms((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, stockActual: Math.max(0, Number(e.target.value)) } : row
                        )
                      )
                    }
                    className="w-full p-1.5 border border-[#E8DCCF] rounded text-xs bg-white font-semibold tabular-nums"
                  />
                </div>
                <div className="col-span-12 sm:col-span-2">
                  <label className="block text-[10px] text-[#111111]/60">Shopify ID</label>
                  <input
                    type="text"
                    placeholder="Opcional"
                    value={cf.shopifyVariantId}
                    onChange={(e) =>
                      setChildForms((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, shopifyVariantId: e.target.value } : row
                        )
                      )
                    }
                    className="w-full p-1.5 border border-[#E8DCCF] rounded text-xs font-mono bg-white"
                  />
                </div>
              </div>
            ))}
          </div>

          {error && (
            <p role="alert" className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-3 pt-3 border-t border-[#E8DCCF]">
            <button type="button" onClick={onClose} className="px-4 py-2 text-xs font-semibold text-[#111111]/70">
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 rounded-lg bg-[#C8A96B] hover:bg-[#b59457] text-[#111111] text-xs font-semibold"
            >
              {saving ? 'Guardando...' : 'Guardar cambios'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// ======================================================
// 3. SALE MODAL
// ======================================================
interface SaleModalProps {
  hijo: InventoryItem | null;
  onClose: () => void;
  onConfirm: (payload: {
    hijoId: number;
    quantity: number;
    effectivePrice: number;
    saleType: string;
  }) => Promise<void>;
}

export const SaleModal: React.FC<SaleModalProps> = ({ hijo, onClose, onConfirm }) => {
  const [saleType, setSaleType] = useState<'DETAL' | 'MAYORISTA' | 'DESCUENTO'>('DETAL');
  const [quantity, setQuantity] = useState(1);
  const [effectivePrice, setEffectivePrice] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!hijo) return;
    setError(null);
    setSaleType('DETAL');
    setQuantity(1);
    setEffectivePrice(hijo.precioDetal);
  }, [hijo]);

  if (!hijo) return null;

  const profit = (effectivePrice - hijo.costoUnitario) * quantity;

  const handleTypeChange = (next: 'DETAL' | 'MAYORISTA' | 'DESCUENTO') => {
    setSaleType(next);
    if (next === 'DETAL') setEffectivePrice(hijo.precioDetal);
    if (next === 'MAYORISTA') setEffectivePrice(hijo.precioMayorista);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await onConfirm({
        hijoId: hijo.id,
        quantity,
        effectivePrice,
        saleType,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo registrar la venta.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="sale-modal-title"
      className="fixed inset-0 z-50 bg-[#111111]/75 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-[#E8DCCF] overflow-hidden">
        <div className="bg-[#111111] text-white px-5 py-4 flex items-center justify-between">
          <h3 id="sale-modal-title" className="font-display text-base font-semibold">
            Registrar Venta / Descuento
          </h3>
          <button type="button" onClick={onClose} aria-label="Cerrar venta" className="text-white/60 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          <div className="bg-[#FAF7F2] border border-[#E8DCCF] rounded-xl p-3 flex items-center gap-3">
            <img src={hijo.imagen} alt={hijo.descripcion} className="w-12 h-12 rounded object-cover" />
            <div className="min-w-0">
              <p className="font-mono font-semibold text-[#9C6B43]">{hijo.skuHijo}</p>
              <p className="font-semibold text-[#111111] truncate">
                {hijo.descripcion} · Talla {hijo.talla} ({hijo.color})
              </p>
              <p className="text-[#111111]/65 mt-0.5">
                Stock: <strong>{hijo.stockActual} un</strong> · Costo: {formatCOP(hijo.costoUnitario)}
              </p>
            </div>
          </div>

          <div>
            <label className="block font-semibold text-[#111111]/75 mb-1">Modalidad de venta</label>
            <select
              value={saleType}
              onChange={(e) => handleTypeChange(e.target.value as 'DETAL' | 'MAYORISTA' | 'DESCUENTO')}
              className="w-full px-3 py-2 border border-[#E8DCCF] rounded-lg bg-white"
            >
              <option value="DETAL">DETAL (Precio regular)</option>
              <option value="MAYORISTA">MAYORISTA (Precio por mayor)</option>
              <option value="DESCUENTO">DESCUENTO / LIQUIDACIÓN</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-[#111111]/75 mb-1">Cantidad vendida</label>
              <input
                type="number"
                min={1}
                max={hijo.stockActual}
                value={quantity}
                onChange={(e) => setQuantity(Math.min(hijo.stockActual, Math.max(1, Number(e.target.value))))}
                className="w-full px-3 py-2 border border-[#E8DCCF] rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#111111]/75 mb-1">Precio efectivo ($ COP)</label>
              <input
                type="number"
                min={0}
                value={effectivePrice}
                onChange={(e) => setEffectivePrice(Number(e.target.value))}
                className="w-full px-3 py-2 border border-[#E8DCCF] rounded-lg tabular-nums"
              />
            </div>
          </div>

          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-between">
            <span className="font-semibold text-emerald-900">Utilidad estimada</span>
            <span className="font-bold text-emerald-800 tabular-nums">{formatCOP(profit)}</span>
          </div>

          {error && (
            <p role="alert" className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="px-4 py-2 text-[#111111]/70 font-semibold">
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold"
            >
              {saving ? 'Registrando...' : 'Confirmar venta'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// ======================================================
// 4. LOSS / ADJUSTMENT MODAL
// ======================================================
interface LossModalProps {
  hijo: InventoryItem | null;
  onClose: () => void;
  onConfirm: (payload: { hijoId: number; quantity: number; reason: string }) => Promise<void>;
}

export const LossModal: React.FC<LossModalProps> = ({ hijo, onClose, onConfirm }) => {
  const [reason, setReason] = useState('Daño / Defecto de fábrica');
  const [quantity, setQuantity] = useState(1);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
    setQuantity(1);
    setReason('Daño / Defecto de fábrica');
  }, [hijo]);

  if (!hijo) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await onConfirm({ hijoId: hijo.id, quantity, reason });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo procesar la salida.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="loss-modal-title"
      className="fixed inset-0 z-50 bg-[#111111]/75 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-[#E8DCCF] overflow-hidden">
        <div className="bg-rose-950 text-white px-5 py-4 flex items-center justify-between">
          <h3 id="loss-modal-title" className="font-display text-base font-semibold">
            Salida de Inventario / Baja
          </h3>
          <button type="button" onClick={onClose} aria-label="Cerrar salida" className="text-white/60 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          <p className="font-semibold text-[#111111]">
            {hijo.skuHijo} — {hijo.descripcion} ({hijo.talla} · {hijo.color}) · Disponible:{' '}
            {hijo.stockActual} un
          </p>

          <div>
            <label className="block font-semibold text-[#111111]/75 mb-1">Motivo de salida</label>
            <select
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full px-3 py-2 border border-[#E8DCCF] rounded-lg bg-white"
            >
              <option value="Daño / Defecto de fábrica">Daño / Defecto de fábrica</option>
              <option value="Pérdida / Extravío">Pérdida / Extravío</option>
              <option value="Obsequio / Muestra comercial">Obsequio / Muestra comercial</option>
              <option value="Compensación / Ajuste">Compensación / Ajuste de inventario</option>
            </select>
          </div>

          <div>
            <label className="block font-semibold text-[#111111]/75 mb-1">Cantidad a dar de baja</label>
            <input
              type="number"
              min={1}
              max={hijo.stockActual}
              value={quantity}
              onChange={(e) => setQuantity(Math.min(hijo.stockActual, Math.max(1, Number(e.target.value))))}
              className="w-full px-3 py-2 border border-[#E8DCCF] rounded-lg tabular-nums"
            />
          </div>

          {error && (
            <p role="alert" className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="px-4 py-2 text-[#111111]/70 font-semibold">
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg bg-rose-700 hover:bg-rose-800 text-white font-semibold"
            >
              {saving ? 'Procesando...' : 'Confirmar salida'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// ======================================================
// 5. LIFECYCLE PHASES GUIDE MODAL
// ======================================================
export const PhasesInfoModal: React.FC<{ isOpen: boolean; onClose: () => void }> = ({
  isOpen,
  onClose,
}) => {
  if (!isOpen) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="phases-info-title"
      className="fixed inset-0 z-50 bg-[#111111]/75 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white w-full max-w-2xl rounded-2xl shadow-2xl border border-[#E8DCCF] overflow-hidden">
        <div className="bg-[#111111] text-white px-5 py-4 flex items-center justify-between">
          <h3 id="phases-info-title" className="font-display text-lg font-semibold">
            Cronómetro de Fases del Ciclo de Vida
          </h3>
          <button type="button" onClick={onClose} aria-label="Cerrar guía de fases" className="text-white/60 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-6 space-y-4 text-sm text-[#111111]/80">
          <p>
            El sistema calcula automáticamente los días de permanencia de cada modelo para guiar
            estrategias de precio y rotación comercial:
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200">
              <strong className="text-emerald-900 block">Fase Alta (Días 1 a 21)</strong>
              <p className="mt-1 text-emerald-800">Precio regular y máxima exposición en tienda y Shopify.</p>
            </div>
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200">
              <strong className="text-amber-900 block">Fase Media (Días 22 a 42)</strong>
              <p className="mt-1 text-amber-800">Rotación constante y promociones combinadas.</p>
            </div>
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200">
              <strong className="text-rose-900 block">Fase Salida (Días 43 a 63)</strong>
              <p className="mt-1 text-rose-800">Descuentos activos para acelerar la liberación de capital.</p>
            </div>
            <div className="p-3.5 rounded-xl bg-purple-50 border border-purple-200">
              <strong className="text-purple-900 block">Liquidación (&gt; 63 Días)</strong>
              <p className="mt-1 text-purple-800">Precio de remate para renovar colección.</p>
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-sky-50 border border-sky-200 text-xs text-sky-900">
            <strong>Fase Congelado ❄️:</strong> Pausa el contador de antigüedad del producto sin
            acumular días adicionales hasta que decidas reactivarlo.
          </div>
        </div>
        <div className="px-6 py-3 bg-[#FAF7F2] border-t border-[#E8DCCF] text-right">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-lg bg-[#111111] text-white text-xs font-semibold"
          >
            Entendido
          </button>
        </div>
      </div>
    </div>
  );
};
