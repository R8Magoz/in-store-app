import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Family, Product, ProductSupplierLink, Supplier, Unit } from '../../../api/client';
import { catalogueApi } from '../../../api/client';
import { EditableNumber } from '../../../components/EditableNumber';
import { EditableSelect } from '../../../components/EditableSelect';
import { EditableText } from '../../../components/EditableText';
import { EditModeBar } from '../../../components/EditModeBar';
import { SolanaButton } from '../../../components/SolanaButton';
import { COLOR_TOKENS, tokenSwatch } from './colorTokens';

type TabId = 'productos' | 'familias' | 'unidades' | 'proveedores';

const TABS: { id: TabId; label: string }[] = [
  { id: 'productos', label: 'Productos' },
  { id: 'familias', label: 'Familias' },
  { id: 'unidades', label: 'Unidades' },
  { id: 'proveedores', label: 'Proveedores' },
];

export default function CatalogoPage() {
  const [tab, setTab] = useState<TabId>('productos');
  const [q, setQ] = useState('');
  const [familyFilter, setFamilyFilter] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  const [err, setErr] = useState('');
  const [toast, setToast] = useState('');

  const [families, setFamilies] = useState<Family[]>([]);
  const [units, setUnits] = useState<Unit[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const reloadLists = useCallback(async () => {
    setErr('');
    try {
      const [f, u, s, p] = await Promise.all([
        catalogueApi.families({ inactive: showInactive, q: tab === 'familias' ? q : undefined }),
        catalogueApi.units({ inactive: showInactive, q: tab === 'unidades' ? q : undefined }),
        catalogueApi.suppliers({ inactive: showInactive, q: tab === 'proveedores' ? q : undefined }),
        catalogueApi.products({
          q: tab === 'productos' ? q : undefined,
          familyId: tab === 'productos' && familyFilter ? familyFilter : undefined,
          inactive: showInactive,
          limit: 500,
        }),
      ]);
      setFamilies(f.families);
      setUnits(u.units);
      setSuppliers(s.suppliers);
      setProducts(p.products);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Error al cargar el catálogo');
    }
  }, [q, familyFilter, showInactive, tab]);

  useEffect(() => {
    reloadLists();
  }, [reloadLists]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 2500);
    return () => clearTimeout(t);
  }, [toast]);

  async function onNuevo() {
    setErr('');
    try {
      if (tab === 'familias') {
        const { family } = await catalogueApi.createFamily({
          name: `Nueva familia ${Date.now()}`,
          colorToken: 'oliva',
          sortOrder: families.length,
        });
        setToast('Familia creada');
        await reloadLists();
        return family.id;
      }
      if (tab === 'unidades') {
        await catalogueApi.createUnit({
          name: `Nueva unidad ${Date.now()}`,
          abrev: `n${String(Date.now()).slice(-4)}`,
          sortOrder: units.length,
        });
        setToast('Unidad creada');
        await reloadLists();
        return;
      }
      if (tab === 'proveedores') {
        await catalogueApi.createSupplier({ name: `Nuevo proveedor ${Date.now()}` });
        setToast('Proveedor creado');
        await reloadLists();
        return;
      }
      const firstUnit = units[0]?.id;
      const { product } = await catalogueApi.createProduct({
        name: `Nuevo producto ${Date.now()}`,
        unitBaseId: firstUnit || null,
        familyId: familyFilter || families[0]?.id || null,
        minStock: 0,
        targetStock: 0,
        suppliers: [],
      });
      setToast('Producto creado');
      await reloadLists();
      setSelectedId(product.id);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No se pudo crear');
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl md:text-3xl text-text">Catálogo</h1>
          <p className="text-sm text-text-muted mt-1">
            Productos, familias, unidades y proveedores base de la tienda.
          </p>
        </div>
        <SolanaButton type="button" onClick={() => onNuevo()}>
          + Nuevo
        </SolanaButton>
      </div>

      <div className="flex flex-wrap gap-1 border-b border-border" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => {
              setTab(t.id);
              setSelectedId(null);
              setQ('');
            }}
            className={`px-4 py-2.5 min-h-[44px] text-sm font-bold uppercase tracking-wider border-b-2 transition-colors ${
              tab === t.id
                ? 'border-teja text-text'
                : 'border-transparent text-text-muted hover:text-text'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar…"
          className="inp max-w-xs"
          aria-label="Buscar"
        />
        {tab === 'productos' && (
          <select
            value={familyFilter}
            onChange={(e) => setFamilyFilter(e.target.value)}
            className="inp max-w-[12rem]"
            aria-label="Filtrar por familia"
          >
            <option value="">Todas las familias</option>
            {families
              .filter((f) => f.isActive)
              .map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
          </select>
        )}
        <label className="inline-flex items-center gap-2 text-sm text-text-muted cursor-pointer">
          <input
            type="checkbox"
            checked={showInactive}
            onChange={(e) => setShowInactive(e.target.checked)}
            className="rounded border-border"
          />
          Inactivos
        </label>
      </div>

      {err && <p className="text-sm text-rejected-text">{err}</p>}
      {toast && <p className="text-sm text-approved-text">{toast}</p>}

      {tab === 'productos' && !selectedId && (
        <ProductsList products={products} onSelect={setSelectedId} />
      )}
      {tab === 'productos' && selectedId && (
        <ProductDetail
          productId={selectedId}
          families={families}
          units={units}
          suppliers={suppliers}
          onBack={() => {
            setSelectedId(null);
            reloadLists();
          }}
          onSaved={() => {
            setToast('Producto guardado');
            reloadLists();
          }}
        />
      )}
      {tab === 'familias' && (
        <FamiliesTab
          families={families}
          onChanged={async () => {
            setToast('Familias actualizadas');
            await reloadLists();
          }}
          onError={setErr}
        />
      )}
      {tab === 'unidades' && (
        <UnitsTab
          units={units}
          onChanged={async () => {
            setToast('Unidades actualizadas');
            await reloadLists();
          }}
          onError={setErr}
        />
      )}
      {tab === 'proveedores' && (
        <SuppliersTab
          suppliers={suppliers}
          onChanged={async () => {
            setToast('Proveedores actualizados');
            await reloadLists();
          }}
          onError={setErr}
        />
      )}
    </div>
  );
}

function ProductsList({
  products,
  onSelect,
}: {
  products: Product[];
  onSelect: (id: string) => void;
}) {
  if (products.length === 0) {
    return <p className="text-sm text-text-muted py-8">No hay productos que coincidan.</p>;
  }
  return (
    <ul className="divide-y divide-border-light border border-border rounded-xl bg-sal overflow-hidden">
      {products.map((p) => (
        <li key={p.id}>
          <button
            type="button"
            onClick={() => onSelect(p.id)}
            className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-alpha-teja-4 transition-colors min-h-[52px]"
          >
            <span
              className={`w-2.5 h-2.5 rounded-full shrink-0 ${tokenSwatch(p.familyColorToken)}`}
              aria-hidden
            />
            <span className="flex-1 min-w-0">
              <span className="block font-semibold text-text truncate">{p.name}</span>
              <span className="block text-xs text-text-muted">
                {[p.familyName, p.unitAbrev].filter(Boolean).join(' · ') || 'Sin familia'}
                {p.minStock != null || p.targetStock != null
                  ? ` · mín ${p.minStock ?? 0} / obj ${p.targetStock ?? 0}`
                  : ''}
                {!p.isActive ? ' · Inactivo' : ''}
              </span>
            </span>
            {p.imgUrl ? (
              <img src={p.imgUrl} alt="" className="w-10 h-10 rounded object-cover shrink-0" />
            ) : (
              <span className="w-10 h-10 rounded bg-surface-warm border border-border shrink-0" aria-hidden />
            )}
          </button>
        </li>
      ))}
    </ul>
  );
}

type ProductDraft = {
  name: string;
  familyId: string;
  unitBaseId: string;
  minStock: number | null;
  targetStock: number | null;
  imgUrl: string;
  countFrequency: 'daily' | 'weekly';
  notes: string;
  isActive: boolean;
  suppliers: ProductSupplierLink[];
};

/** Stay under the API JSON limit (200 KB) after the rest of the product body. */
const IMAGE_DATA_URL_LIMIT = 100_000;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const url = typeof reader.result === 'string' ? reader.result : '';
      if (!url) reject(new Error('No se pudo leer la imagen'));
      else resolve(url);
    };
    reader.onerror = () => reject(new Error('No se pudo leer la imagen'));
    reader.readAsDataURL(file);
  });
}

function shrinkProductImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const canvas = document.createElement('canvas');
      let maxEdge = 960;
      let quality = 0.82;
      const encode = () => {
        const longest = Math.max(img.width, img.height, 1);
        const scale = Math.min(1, maxEdge / longest);
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('No se pudo leer la imagen');
        // JPEG has no alpha. Draw onto white first so transparent pixels stay
        // white in the preview and the saved image instead of turning black.
        ctx.fillStyle = 'white';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        return canvas.toDataURL('image/jpeg', quality);
      };
      try {
        let url = encode();
        while (url.length > IMAGE_DATA_URL_LIMIT && (quality > 0.5 || maxEdge > 320)) {
          if (quality > 0.5) quality = Math.round((quality - 0.12) * 100) / 100;
          else maxEdge = Math.round(maxEdge * 0.75);
          url = encode();
        }
        if (url.length > IMAGE_DATA_URL_LIMIT) {
          reject(new Error('La imagen es demasiado grande. Elige una más pequeña.'));
          return;
        }
        resolve(url);
      } catch (e) {
        reject(e instanceof Error ? e : new Error('No se pudo leer la imagen'));
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('No se pudo leer la imagen'));
    };
    img.src = objectUrl;
  });
}

async function fitProductImage(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('El archivo no es una imagen');
  }
  if (file.size > 0 && file.size < 70_000) {
    const url = await readFileAsDataUrl(file);
    if (url.length <= IMAGE_DATA_URL_LIMIT) return url;
  }
  return shrinkProductImage(file);
}

function ProductDetail({
  productId,
  families,
  units,
  suppliers,
  onBack,
  onSaved,
}: {
  productId: string;
  families: Family[];
  units: Unit[];
  suppliers: Supplier[];
  onBack: () => void;
  onSaved: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const [product, setProduct] = useState<Product | null>(null);
  const [draft, setDraft] = useState<ProductDraft | null>(null);

  const load = useCallback(async () => {
    setErr('');
    try {
      const { product: p } = await catalogueApi.getProduct(productId);
      setProduct(p);
      setDraft(toDraft(p));
      setEditing(false);
      setDirty(false);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No se pudo cargar');
    }
  }, [productId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!editing || !dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [editing, dirty]);

  function touch(updater: (d: ProductDraft) => ProductDraft) {
    setDraft((prev) => (prev ? updater(prev) : prev));
    setDirty(true);
  }

  function cancelEdit() {
    if (dirty && !window.confirm('¿Descartar los cambios?')) return;
    if (product) setDraft(toDraft(product));
    setEditing(false);
    setDirty(false);
    setErr('');
  }

  async function save() {
    if (!draft) return;
    setSaving(true);
    setErr('');
    try {
      const { product: saved } = await catalogueApi.saveProduct(productId, {
        name: draft.name.trim(),
        familyId: draft.familyId || null,
        unitBaseId: draft.unitBaseId || null,
        minStock: draft.minStock ?? 0,
        targetStock: draft.targetStock ?? 0,
        imgUrl: draft.imgUrl.trim() || null,
        countFrequency: draft.countFrequency,
        notes: draft.notes.trim() || null,
        isActive: draft.isActive,
        suppliers: draft.suppliers.map((s) => ({
          supplierId: s.supplierId,
          purchaseFormat: s.purchaseFormat || null,
          purchaseUnitId: s.purchaseUnitId || null,
          conversionToBase: s.conversionToBase,
          price: s.price ?? 0,
          purchaseMultiple: s.purchaseMultiple || 1,
          isPreferred: s.isPreferred,
          supplierSku: s.supplierSku || null,
        })),
      });
      setProduct(saved);
      setDraft(toDraft(saved));
      setEditing(false);
      setDirty(false);
      onSaved();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Error al guardar');
    } finally {
      setSaving(false);
    }
  }

  async function deactivate() {
    if (!window.confirm('¿Desactivar este producto?')) return;
    try {
      await catalogueApi.deleteProduct(productId);
      onSaved();
      onBack();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No se pudo desactivar');
    }
  }

  const familyOptions = useMemo(
    () => families.filter((f) => f.isActive || f.id === draft?.familyId).map((f) => ({ value: f.id, label: f.name })),
    [families, draft?.familyId],
  );
  const unitOptions = useMemo(
    () =>
      units
        .filter((u) => u.isActive !== false || u.id === draft?.unitBaseId)
        .map((u) => ({ value: u.id, label: `${u.name} (${u.abrev})` })),
    [units, draft?.unitBaseId],
  );
  const supplierOptions = useMemo(
    () =>
      suppliers
        .filter((s) => s.isActive)
        .map((s) => ({ value: s.id, label: s.name })),
    [suppliers],
  );

  if (!draft) {
    return <p className="text-sm text-text-muted">{err || 'Cargando…'}</p>;
  }

  return (
    <div className={`space-y-5 ${editing ? 'pb-28' : ''}`}>
      <div className="flex flex-wrap items-center gap-2">
        <SolanaButton
          type="button"
          variant="secondary"
          onClick={() => {
            if (editing && dirty && !window.confirm('¿Salir y descartar cambios?')) return;
            onBack();
          }}
        >
          ← Volver
        </SolanaButton>
        {!editing && (
          <>
            <SolanaButton type="button" onClick={() => setEditing(true)}>
              Editar
            </SolanaButton>
            {draft.isActive && (
              <SolanaButton type="button" variant="secondary" onClick={deactivate}>
                Desactivar
              </SolanaButton>
            )}
          </>
        )}
      </div>

      <div className="grid gap-4 md:grid-cols-[1fr_auto]">
        <div className="space-y-3">
          <label className="block text-xs font-bold uppercase tracking-wide text-text-muted">Nombre</label>
          <EditableText
            editing={editing}
            value={draft.name}
            onChange={(v) => touch((d) => ({ ...d, name: v }))}
            as="h2"
            className="text-xl font-semibold text-text"
          />
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wide text-text-muted mb-1">
                Familia
              </label>
              <EditableSelect
                editing={editing}
                value={draft.familyId}
                onChange={(v) => touch((d) => ({ ...d, familyId: v }))}
                options={familyOptions}
                emptyLabel="Sin familia"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wide text-text-muted mb-1">
                Unidad base
              </label>
              <EditableSelect
                editing={editing}
                value={draft.unitBaseId}
                onChange={(v) => touch((d) => ({ ...d, unitBaseId: v }))}
                options={unitOptions}
                emptyLabel="Sin unidad"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wide text-text-muted mb-1">
                Frecuencia de conteo
              </label>
              {editing ? (
                <select
                  className="inp"
                  value={draft.countFrequency}
                  onChange={(e) =>
                    touch((d) => ({ ...d, countFrequency: e.target.value === 'weekly' ? 'weekly' : 'daily' }))
                  }
                >
                  <option value="daily">Cada día</option>
                  <option value="weekly">Cada semana</option>
                </select>
              ) : (
                <p className="text-base text-text">{draft.countFrequency === 'weekly' ? 'Cada semana' : 'Cada día'}</p>
              )}
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wide text-text-muted mb-1">
                Stock mínimo
              </label>
              <EditableNumber
                editing={editing}
                value={draft.minStock}
                onChange={(v) => touch((d) => ({ ...d, minStock: v }))}
                min={0}
                step={0.001}
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wide text-text-muted mb-1">
                Stock objetivo
              </label>
              <EditableNumber
                editing={editing}
                value={draft.targetStock}
                onChange={(v) => touch((d) => ({ ...d, targetStock: v }))}
                min={0}
                step={0.001}
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold uppercase tracking-wide text-text-muted mb-1">
              URL de imagen
            </label>
            <EditableText
              editing={editing}
              value={draft.imgUrl}
              onChange={(v) => touch((d) => ({ ...d, imgUrl: v }))}
              placeholder="https://…"
            />
            {editing && (
              <input
                type="file"
                accept="image/*"
                aria-label="Elegir imagen"
                className="mt-2 block w-full text-xs text-text-muted"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file) return;
                  void fitProductImage(file).then(
                    (url) => touch((d) => ({ ...d, imgUrl: url })),
                    (err) => setErr(err instanceof Error ? err.message : 'No se pudo leer la imagen'),
                  );
                }}
              />
            )}
          </div>
          <div>
            <label className="block text-xs font-bold uppercase tracking-wide text-text-muted mb-1">
              Notas
            </label>
            <EditableText
              editing={editing}
              value={draft.notes}
              onChange={(v) => touch((d) => ({ ...d, notes: v }))}
              multiline
              rows={3}
            />
          </div>
        </div>
        {draft.imgUrl ? (
          <img
            src={draft.imgUrl}
            alt=""
            className="w-28 h-28 md:w-36 md:h-36 rounded-xl object-cover border border-border shrink-0"
          />
        ) : (
          <div className="w-28 h-28 md:w-36 md:h-36 rounded-xl bg-surface-warm border border-border flex items-center justify-center text-xs text-text-faint">
            Sin imagen
          </div>
        )}
      </div>

      <div>
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-sm font-bold uppercase tracking-wide text-text">Proveedores</h3>
          {editing && (
            <SolanaButton
              type="button"
              variant="secondary"
              className="!text-xs"
              onClick={() => {
                const available = supplierOptions.find(
                  (o) => !draft.suppliers.some((s) => s.supplierId === o.value),
                );
                if (!available) {
                  setErr('No hay más proveedores activos para vincular');
                  return;
                }
                touch((d) => ({
                  ...d,
                  suppliers: [
                    ...d.suppliers,
                    {
                      supplierId: available.value,
                      purchaseFormat: '',
                      purchaseUnitId: d.unitBaseId || null,
                      conversionToBase: 1,
                      price: 0,
                      purchaseMultiple: 1,
                      isPreferred: d.suppliers.length === 0,
                      supplierSku: '',
                    },
                  ],
                }));
              }}
            >
              + Proveedor
            </SolanaButton>
          )}
        </div>
        {draft.suppliers.length === 0 ? (
          <p className="text-sm text-text-muted">Sin proveedores vinculados.</p>
        ) : (
          <div className="overflow-x-auto border border-border rounded-xl bg-sal">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-text-muted border-b border-border-light">
                  <th className="px-3 py-2">Pref.</th>
                  <th className="px-3 py-2">Proveedor</th>
                  <th className="px-3 py-2">Formato</th>
                  <th className="px-3 py-2">Conv.</th>
                  <th className="px-3 py-2">Precio</th>
                  <th className="px-3 py-2">Múlt.</th>
                  <th className="px-3 py-2">SKU</th>
                  {editing && <th className="px-3 py-2" />}
                </tr>
              </thead>
              <tbody>
                {draft.suppliers.map((link, idx) => (
                  <tr key={`${link.supplierId}-${idx}`} className="border-b border-border-light last:border-0">
                    <td className="px-3 py-2">
                      {editing ? (
                        <input
                          type="radio"
                          name="preferred"
                          checked={link.isPreferred}
                          onChange={() =>
                            touch((d) => ({
                              ...d,
                              suppliers: d.suppliers.map((s, i) => ({
                                ...s,
                                isPreferred: i === idx,
                              })),
                            }))
                          }
                          aria-label="Preferido"
                        />
                      ) : link.isPreferred ? (
                        '★'
                      ) : (
                        ''
                      )}
                    </td>
                    <td className="px-3 py-2">
                      {editing ? (
                        <select
                          className="inp !py-1"
                          value={link.supplierId}
                          onChange={(e) =>
                            touch((d) => ({
                              ...d,
                              suppliers: d.suppliers.map((s, i) =>
                                i === idx ? { ...s, supplierId: e.target.value } : s,
                              ),
                            }))
                          }
                        >
                          {supplierOptions.map((o) => (
                            <option key={o.value} value={o.value}>
                              {o.label}
                            </option>
                          ))}
                        </select>
                      ) : (
                        link.supplierName ||
                        suppliers.find((s) => s.id === link.supplierId)?.name ||
                        '—'
                      )}
                    </td>
                    <td className="px-3 py-2">
                      {editing ? (
                        <input
                          className="inp !py-1 min-w-[6rem]"
                          value={link.purchaseFormat || ''}
                          onChange={(e) =>
                            touch((d) => ({
                              ...d,
                              suppliers: d.suppliers.map((s, i) =>
                                i === idx ? { ...s, purchaseFormat: e.target.value } : s,
                              ),
                            }))
                          }
                        />
                      ) : (
                        link.purchaseFormat || '—'
                      )}
                    </td>
                    <td className="px-3 py-2">
                      {editing ? (
                        <input
                          type="number"
                          step="0.0001"
                          min="0.0001"
                          className="inp !py-1 w-20"
                          value={link.conversionToBase}
                          onChange={(e) =>
                            touch((d) => ({
                              ...d,
                              suppliers: d.suppliers.map((s, i) =>
                                i === idx
                                  ? { ...s, conversionToBase: Number(e.target.value) || 1 }
                                  : s,
                              ),
                            }))
                          }
                        />
                      ) : (
                        link.conversionToBase
                      )}
                    </td>
                    <td className="px-3 py-2">
                      {editing ? (
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          className="inp !py-1 w-24"
                          value={link.price ?? 0}
                          onChange={(e) =>
                            touch((d) => ({
                              ...d,
                              suppliers: d.suppliers.map((s, i) =>
                                i === idx ? { ...s, price: Number(e.target.value) || 0 } : s,
                              ),
                            }))
                          }
                        />
                      ) : (
                        link.price ?? '—'
                      )}
                    </td>
                    <td className="px-3 py-2">
                      {editing ? (
                        <input
                          type="number"
                          step="0.001"
                          min="0.001"
                          className="inp !py-1 w-20"
                          value={link.purchaseMultiple ?? 1}
                          onChange={(e) =>
                            touch((d) => ({
                              ...d,
                              suppliers: d.suppliers.map((s, i) =>
                                i === idx
                                  ? { ...s, purchaseMultiple: Number(e.target.value) || 1 }
                                  : s,
                              ),
                            }))
                          }
                        />
                      ) : (
                        link.purchaseMultiple ?? 1
                      )}
                    </td>
                    <td className="px-3 py-2">
                      {editing ? (
                        <input
                          className="inp !py-1 w-24"
                          value={link.supplierSku || ''}
                          onChange={(e) =>
                            touch((d) => ({
                              ...d,
                              suppliers: d.suppliers.map((s, i) =>
                                i === idx ? { ...s, supplierSku: e.target.value } : s,
                              ),
                            }))
                          }
                        />
                      ) : (
                        link.supplierSku || '—'
                      )}
                    </td>
                    {editing && (
                      <td className="px-3 py-2">
                        <button
                          type="button"
                          className="text-xs font-semibold text-teja hover:underline"
                          onClick={() =>
                            touch((d) => ({
                              ...d,
                              suppliers: d.suppliers.filter((_, i) => i !== idx),
                            }))
                          }
                        >
                          Quitar
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <EditModeBar visible={editing} saving={saving} onCancel={cancelEdit} onSave={save} error={err} />
    </div>
  );
}

function toDraft(p: Product): ProductDraft {
  return {
    name: p.name || '',
    familyId: p.familyId || '',
    unitBaseId: p.unitBaseId || '',
    minStock: p.minStock ?? 0,
    targetStock: p.targetStock ?? 0,
    imgUrl: p.imgUrl || '',
    countFrequency: p.countFrequency === 'weekly' ? 'weekly' : 'daily',
    notes: p.notes || '',
    isActive: p.isActive !== false,
    suppliers: (p.suppliers || []).map((s) => ({ ...s })),
  };
}

function FamiliesTab({
  families,
  onChanged,
  onError,
}: {
  families: Family[];
  onChanged: () => Promise<void>;
  onError: (msg: string) => void;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ name: string; colorToken: string } | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);

  function startEdit(f: Family) {
    setEditingId(f.id);
    setDraft({ name: f.name, colorToken: f.colorToken });
  }

  async function save(id: string) {
    if (!draft) return;
    try {
      await catalogueApi.patchFamily(id, {
        name: draft.name.trim(),
        colorToken: draft.colorToken,
      });
      setEditingId(null);
      setDraft(null);
      await onChanged();
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Error al guardar familia');
    }
  }

  async function deactivate(id: string) {
    try {
      await catalogueApi.deleteFamily(id);
      await onChanged();
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Error al desactivar');
    }
  }

  async function onDrop(targetId: string) {
    if (!dragId || dragId === targetId) return;
    const ids = families.map((f) => f.id);
    const from = ids.indexOf(dragId);
    const to = ids.indexOf(targetId);
    if (from < 0 || to < 0) return;
    ids.splice(from, 1);
    ids.splice(to, 0, dragId);
    setDragId(null);
    try {
      await catalogueApi.reorderFamilies(ids);
      await onChanged();
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Error al reordenar');
    }
  }

  return (
    <ul className="divide-y divide-border-light border border-border rounded-xl bg-sal overflow-hidden">
      {families.map((f) => {
        const editing = editingId === f.id;
        return (
          <li
            key={f.id}
            draggable={!editing}
            onDragStart={() => setDragId(f.id)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => onDrop(f.id)}
            className="flex flex-wrap items-center gap-3 px-4 py-3 min-h-[52px]"
          >
            <span className={`w-4 h-4 rounded-full shrink-0 ${tokenSwatch(editing ? draft?.colorToken : f.colorToken)}`} />
            {editing && draft ? (
              <>
                <input
                  className="inp flex-1 min-w-[8rem]"
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                />
                <select
                  className="inp"
                  value={draft.colorToken}
                  onChange={(e) => setDraft({ ...draft, colorToken: e.target.value })}
                >
                  {COLOR_TOKENS.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
                <SolanaButton type="button" className="!text-xs" onClick={() => save(f.id)}>
                  Guardar
                </SolanaButton>
                <SolanaButton
                  type="button"
                  variant="secondary"
                  className="!text-xs"
                  onClick={() => {
                    setEditingId(null);
                    setDraft(null);
                  }}
                >
                  Cancelar
                </SolanaButton>
              </>
            ) : (
              <>
                <span className="flex-1 font-semibold text-text">
                  {f.name}
                  {!f.isActive ? <span className="text-text-muted font-normal"> · Inactiva</span> : null}
                </span>
                <SolanaButton type="button" variant="secondary" className="!text-xs" onClick={() => startEdit(f)}>
                  Editar
                </SolanaButton>
                {f.isActive && (
                  <button type="button" className="text-xs text-teja font-semibold" onClick={() => deactivate(f.id)}>
                    Desactivar
                  </button>
                )}
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function UnitsTab({
  units,
  onChanged,
  onError,
}: {
  units: Unit[];
  onChanged: () => Promise<void>;
  onError: (msg: string) => void;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ name: string; abrev: string } | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);

  async function save(id: string) {
    if (!draft) return;
    try {
      await catalogueApi.patchUnit(id, { name: draft.name.trim(), abrev: draft.abrev.trim() });
      setEditingId(null);
      setDraft(null);
      await onChanged();
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Error al guardar unidad');
    }
  }

  async function onDrop(targetId: string) {
    if (!dragId || dragId === targetId) return;
    const ids = units.map((u) => u.id!);
    const from = ids.indexOf(dragId);
    const to = ids.indexOf(targetId);
    if (from < 0 || to < 0) return;
    ids.splice(from, 1);
    ids.splice(to, 0, dragId);
    setDragId(null);
    try {
      await catalogueApi.reorderUnits(ids);
      await onChanged();
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Error al reordenar');
    }
  }

  return (
    <ul className="divide-y divide-border-light border border-border rounded-xl bg-sal overflow-hidden">
      {units.map((u) => {
        const editing = editingId === u.id;
        return (
          <li
            key={u.id}
            draggable={!editing}
            onDragStart={() => setDragId(u.id)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => onDrop(u.id)}
            className="flex flex-wrap items-center gap-3 px-4 py-3 min-h-[52px]"
          >
            {editing && draft ? (
              <>
                <input
                  className="inp flex-1 min-w-[8rem]"
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                />
                <input
                  className="inp w-24"
                  value={draft.abrev}
                  onChange={(e) => setDraft({ ...draft, abrev: e.target.value })}
                />
                <SolanaButton type="button" className="!text-xs" onClick={() => save(u.id)}>
                  Guardar
                </SolanaButton>
                <SolanaButton
                  type="button"
                  variant="secondary"
                  className="!text-xs"
                  onClick={() => {
                    setEditingId(null);
                    setDraft(null);
                  }}
                >
                  Cancelar
                </SolanaButton>
              </>
            ) : (
              <>
                <span className="flex-1 font-semibold text-text">
                  {u.name}{' '}
                  <span className="text-text-muted font-normal">({u.abrev})</span>
                  {u.isActive === false ? (
                    <span className="text-text-muted font-normal"> · Inactiva</span>
                  ) : null}
                </span>
                <SolanaButton
                  type="button"
                  variant="secondary"
                  className="!text-xs"
                  onClick={() => {
                    setEditingId(u.id);
                    setDraft({ name: u.name, abrev: u.abrev });
                  }}
                >
                  Editar
                </SolanaButton>
                {u.isActive !== false && (
                  <button
                    type="button"
                    className="text-xs text-teja font-semibold"
                    onClick={async () => {
                      try {
                        await catalogueApi.deleteUnit(u.id);
                        await onChanged();
                      } catch (e) {
                        onError(e instanceof Error ? e.message : 'Error');
                      }
                    }}
                  >
                    Desactivar
                  </button>
                )}
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function SuppliersTab({
  suppliers,
  onChanged,
  onError,
}: {
  suppliers: Supplier[];
  onChanged: () => Promise<void>;
  onError: (msg: string) => void;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<{
    name: string;
    contactName: string;
    phone: string;
    email: string;
    orderNotes: string;
  } | null>(null);

  async function save(id: string) {
    if (!draft) return;
    try {
      await catalogueApi.patchSupplier(id, {
        name: draft.name.trim(),
        contactName: draft.contactName.trim() || null,
        phone: draft.phone.trim() || null,
        email: draft.email.trim() || null,
        orderNotes: draft.orderNotes.trim() || null,
      });
      setEditingId(null);
      setDraft(null);
      await onChanged();
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Error al guardar proveedor');
    }
  }

  return (
    <ul className="divide-y divide-border-light border border-border rounded-xl bg-sal overflow-hidden">
      {suppliers.map((s) => {
        const editing = editingId === s.id;
        return (
          <li key={s.id} className="px-4 py-3 space-y-2">
            {editing && draft ? (
              <div className="grid sm:grid-cols-2 gap-2">
                <input
                  className="inp"
                  placeholder="Nombre"
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                />
                <input
                  className="inp"
                  placeholder="Contacto"
                  value={draft.contactName}
                  onChange={(e) => setDraft({ ...draft, contactName: e.target.value })}
                />
                <input
                  className="inp"
                  placeholder="Teléfono"
                  value={draft.phone}
                  onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
                />
                <input
                  className="inp"
                  placeholder="Email"
                  value={draft.email}
                  onChange={(e) => setDraft({ ...draft, email: e.target.value })}
                />
                <textarea
                  className="inp sm:col-span-2"
                  rows={2}
                  placeholder="Notas de pedido"
                  value={draft.orderNotes}
                  onChange={(e) => setDraft({ ...draft, orderNotes: e.target.value })}
                />
                <div className="sm:col-span-2 flex gap-2">
                  <SolanaButton type="button" className="!text-xs" onClick={() => save(s.id)}>
                    Guardar
                  </SolanaButton>
                  <SolanaButton
                    type="button"
                    variant="secondary"
                    className="!text-xs"
                    onClick={() => {
                      setEditingId(null);
                      setDraft(null);
                    }}
                  >
                    Cancelar
                  </SolanaButton>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-start gap-3">
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-text">
                    {s.name}
                    {!s.isActive ? <span className="text-text-muted font-normal"> · Inactivo</span> : null}
                  </p>
                  <p className="text-xs text-text-muted mt-0.5">
                    {[s.contactName, s.phone, s.email].filter(Boolean).join(' · ') || 'Sin contacto'}
                  </p>
                </div>
                <SolanaButton
                  type="button"
                  variant="secondary"
                  className="!text-xs"
                  onClick={() => {
                    setEditingId(s.id);
                    setDraft({
                      name: s.name,
                      contactName: s.contactName || '',
                      phone: s.phone || '',
                      email: s.email || '',
                      orderNotes: s.orderNotes || '',
                    });
                  }}
                >
                  Editar
                </SolanaButton>
                {s.isActive && (
                  <button
                    type="button"
                    className="text-xs text-teja font-semibold"
                    onClick={async () => {
                      try {
                        await catalogueApi.deleteSupplier(s.id);
                        await onChanged();
                      } catch (e) {
                        onError(e instanceof Error ? e.message : 'Error');
                      }
                    }}
                  >
                    Desactivar
                  </button>
                )}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
