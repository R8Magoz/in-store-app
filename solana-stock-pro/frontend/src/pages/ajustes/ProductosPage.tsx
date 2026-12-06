import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCenter,
  type DragEndEvent,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Family, Product, Supplier, Unit } from '../../api/client';
import { catalogueApi, settingsApi, userFacingApiError} from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/Button';
import { Field } from '../../components/Field';
import { ProductThumb } from '../../components/ProductThumb';
import { COLOR_TOKENS } from '../admin/catalogo/colorTokens';

type SortableRowProps = {
  product: Product;
  selected: boolean;
  onEdit: (id: string) => void;
  onMove: (id: string, dir: -1 | 1) => void;
};

function SortableProductRow({ product: p, selected, onEdit, onMove }: SortableRowProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: p.id,
  });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.85 : 1,
    zIndex: isDragging ? 1 : undefined,
  };

  return (
    <li
      ref={setNodeRef}
      style={style}
      className="px-2 py-1 flex items-center gap-1 bg-sal"
      data-product-id={p.id}
      data-product-name={p.name}
    >
      <button
        type="button"
        className="shrink-0 min-h-[var(--target-min)] min-w-[var(--target-min)] rounded-xl text-text-muted hover:bg-alpha-teja-7 cursor-grab active:cursor-grabbing touch-none"
        aria-label={`Reordenar ${p.name}`}
        data-dnd-handle={p.id}
        {...attributes}
        {...listeners}
      >
        ⋮⋮
      </button>
      <button
        type="button"
        className={`flex-1 text-left min-h-[var(--target-min)] px-2 rounded-xl ${selected ? 'bg-alpha-teja-7' : ''}`}
        onClick={() => onEdit(p.id)}
      >
        <span className="block font-semibold text-text">{p.name}</span>
        <span className="block text-sm text-text-muted">
          {p.unitAbrev || 'sin unidad'} · {p.isActive === false ? 'inactivo' : 'activo'}
        </span>
      </button>
      <Button
        type="button"
        variant="ghost"
        className="!min-w-[var(--target-min)] !px-0 text-text-muted"
        aria-label={`Subir ${p.name}`}
        onClick={() => onMove(p.id, -1)}
      >
        ↑
      </Button>
      <Button
        type="button"
        variant="ghost"
        className="!min-w-[var(--target-min)] !px-0 text-text-muted"
        aria-label={`Bajar ${p.name}`}
        onClick={() => onMove(p.id, 1)}
      >
        ↓
      </Button>
    </li>
  );
}

const WEEKDAYS = [
  { value: 0, label: 'Lunes' },
  { value: 1, label: 'Martes' },
  { value: 2, label: 'Miércoles' },
  { value: 3, label: 'Jueves' },
  { value: 4, label: 'Viernes' },
  { value: 5, label: 'Sábado' },
  { value: 6, label: 'Domingo' },
];

type Draft = {
  name: string;
  unitBaseId: string;
  familyId: string;
  minStock: string;
  countFrequency: 'daily' | 'weekly';
  countWeekday: string;
  supplierId: string;
  conversionToBase: string;
  purchaseMultiple: string;
  isActive: boolean;
  imgUrl: string | null;
};

const emptyDraft = (defaultMin = '0'): Draft => ({
  name: '',
  unitBaseId: '',
  familyId: '',
  minStock: defaultMin,
  countFrequency: 'daily',
  countWeekday: '0',
  supplierId: '',
  conversionToBase: '1',
  purchaseMultiple: '1',
  isActive: true,
  imgUrl: null,
});

type Filter = 'activos' | 'inactivos';

export default function ProductosPage() {
  const { policy } = useAuth();
  const fileRef = useRef<HTMLInputElement>(null);
  const [products, setProducts] = useState<Product[] | null>(null);
  const [units, setUnits] = useState<Unit[]>([]);
  const [families, setFamilies] = useState<Family[]>([]);
  const [allFamilies, setAllFamilies] = useState<Family[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(emptyDraft());
  const [originalUnitId, setOriginalUnitId] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [err, setErr] = useState('');
  const [toast, setToast] = useState('');
  const [busy, setBusy] = useState(false);
  const [hasMovements, setHasMovements] = useState(false);
  const [defaultMinStock, setDefaultMinStock] = useState('0');
  const [familyName, setFamilyName] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('activos');

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const load = useCallback(async () => {
    setErr('');
    try {
      const [{ products: rows }, { units: u }, { families: f }, { suppliers: s }, settingsRes] =
        await Promise.all([
          catalogueApi.products({ inactive: true, limit: 500 }),
          catalogueApi.units({ inactive: true }),
          catalogueApi.families({ inactive: true }),
          catalogueApi.suppliers({ inactive: true }),
          settingsApi.get(),
        ]);
      setProducts(rows);
      setAllFamilies(f);
      setUnits(u.filter((x) => x.isActive));
      setFamilies(f.filter((x) => x.isActive));
      setSuppliers(s.filter((x) => x.isActive));
      setDefaultMinStock(String(settingsRes.settings.defaultMinStock ?? 0));
    } catch (e) {
      setProducts([]);
      setErr(userFacingApiError(e, 'No se pudo cargar el catálogo'));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    if (!products) return [];
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      const active = p.isActive !== false;
      if (filter === 'activos' && !active) return false;
      if (filter === 'inactivos' && active) return false;
      if (!q) return true;
      return p.name.toLowerCase().includes(q) || (p.familyName || '').toLowerCase().includes(q);
    });
  }, [products, search, filter]);

  const groups = useMemo(() => {
    const map = new Map<string, { id: string; name: string; products: Product[] }>();
    for (const p of filtered) {
      const id = p.familyId || 'sin-familia';
      if (!map.has(id)) {
        map.set(id, { id, name: p.familyName || 'Sin familia', products: [] });
      }
      map.get(id)!.products.push(p);
    }
    return [...map.values()];
  }, [filtered]);

  function openNew() {
    setSelectedId(null);
    setDraft(emptyDraft(defaultMinStock));
    setOriginalUnitId('');
    setHasMovements(false);
    setToast('');
    setErr('');
    setFormOpen(true);
  }

  async function openEdit(id: string) {
    setErr('');
    setToast('');
    setBusy(true);
    try {
      const { product } = await catalogueApi.getProduct(id);
      const preferred = product.suppliers?.find((s) => s.isPreferred) || product.suppliers?.[0];
      setSelectedId(id);
      setHasMovements(Boolean(product.hasMovements));
      setOriginalUnitId(product.unitBaseId || '');
      setDraft({
        name: product.name,
        unitBaseId: product.unitBaseId || '',
        familyId: product.familyId || '',
        minStock: String(product.minStock ?? 0),
        countFrequency: product.countFrequency === 'weekly' ? 'weekly' : 'daily',
        countWeekday: String(product.countWeekday ?? 0),
        supplierId: preferred?.supplierId || '',
        conversionToBase: String(preferred?.conversionToBase ?? 1),
        purchaseMultiple: String(preferred?.purchaseMultiple ?? 1),
        isActive: product.isActive !== false,
        imgUrl: product.imgUrl || null,
      });
      setFormOpen(true);
    } catch (e) {
      setErr(userFacingApiError(e, 'No se pudo abrir el producto'));
    } finally {
      setBusy(false);
    }
  }

  function closeForm() {
    setFormOpen(false);
    setSelectedId(null);
  }

  const unitLocked = hasMovements && !policy.testMode;
  const showUnitChangeHint =
    Boolean(selectedId) &&
    hasMovements &&
    draft.unitBaseId !== originalUnitId &&
    draft.unitBaseId !== '';

  async function onPhoto(file: File | null) {
    if (!file) return;
    setBusy(true);
    setErr('');
    try {
      const { imgUrl } = await catalogueApi.uploadProductPhoto(file);
      setDraft((d) => ({ ...d, imgUrl }));
      setToast('Foto subida');
    } catch (e) {
      setErr(userFacingApiError(e, 'No se pudo subir la foto'));
    } finally {
      setBusy(false);
    }
  }

  async function onSave(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr('');
    setToast('');
    try {
      const body: Record<string, unknown> = {
        name: draft.name.trim(),
        unitBaseId: draft.unitBaseId || null,
        familyId: draft.familyId || null,
        minStock: Number(draft.minStock),
        countFrequency: draft.countFrequency,
        countWeekday: draft.countFrequency === 'weekly' ? Number(draft.countWeekday) : null,
        imgUrl: draft.imgUrl,
        isActive: draft.isActive,
        suppliers: draft.supplierId
          ? [
              {
                supplierId: draft.supplierId,
                conversionToBase: Number(draft.conversionToBase) || 1,
                purchaseMultiple: Number(draft.purchaseMultiple) || 1,
                isPreferred: true,
              },
            ]
          : [],
      };
      if (selectedId) {
        await catalogueApi.patchProduct(selectedId, body);
        setToast('Producto guardado');
      } else {
        const { product } = await catalogueApi.createProduct(body);
        setSelectedId(product.id);
        setToast('Producto creado');
      }
      await load();
    } catch (ex) {
      setErr(userFacingApiError(ex, 'No se pudo guardar'));
    } finally {
      setBusy(false);
    }
  }

  async function persistOrder(next: Product[]) {
    setProducts(next);
    setBusy(true);
    try {
      await catalogueApi.reorderProducts(next.map((p) => p.id));
    } catch (e) {
      setErr(userFacingApiError(e, 'No se pudo reordenar'));
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function moveWithinFamily(id: string, dir: -1 | 1) {
    if (!products) return;
    const product = products.find((p) => p.id === id);
    if (!product) return;
    const familyId = product.familyId || null;
    const familyIds = products
      .filter((p) => (p.familyId || null) === familyId && p.isActive !== false)
      .map((p) => p.id);
    const localIdx = familyIds.indexOf(id);
    const swapLocal = localIdx + dir;
    if (localIdx < 0 || swapLocal < 0 || swapLocal >= familyIds.length) return;
    const a = familyIds[localIdx];
    const b = familyIds[swapLocal];
    const next = [...products];
    const ia = next.findIndex((p) => p.id === a);
    const ib = next.findIndex((p) => p.id === b);
    if (ia < 0 || ib < 0) return;
    const tmp = next[ia];
    next[ia] = next[ib];
    next[ib] = tmp;
    await persistOrder(next);
  }

  async function onFamilyDragEnd(event: DragEndEvent, familyId: string | null) {
    const { active, over } = event;
    if (!products || !over || active.id === over.id) return;
    const familyIds = products
      .filter((p) => (p.familyId || null) === familyId && p.isActive !== false)
      .map((p) => p.id);
    const oldIndex = familyIds.indexOf(String(active.id));
    const newIndex = familyIds.indexOf(String(over.id));
    if (oldIndex < 0 || newIndex < 0 || oldIndex === newIndex) return;
    const reorderedFamily = arrayMove(familyIds, oldIndex, newIndex);
    const next = [...products];
    let fi = 0;
    for (let i = 0; i < next.length; i++) {
      if ((next[i].familyId || null) === familyId && next[i].isActive !== false) {
        const id = reorderedFamily[fi++];
        const row = products.find((p) => p.id === id);
        if (row) next[i] = row;
      }
    }
    await persistOrder(next);
  }

  const formPanel = (
    <form className="card space-y-3 h-full overflow-y-auto" onSubmit={onSave}>
      <div className="flex items-center gap-2 lg:hidden">
        <button
          type="button"
          className="min-h-[var(--target-min)] px-2 text-sm font-semibold text-link"
          onClick={closeForm}
        >
          ← Volver a la lista
        </button>
      </div>
      <h2 className="text-lg font-semibold text-text">
        {selectedId ? 'Editar producto' : 'Nuevo producto'}
      </h2>

      <div className="space-y-2">
        {draft.imgUrl ? (
          <ProductThumb name={draft.name || 'P'} imgUrl={draft.imgUrl} sizeClass="w-full max-h-48 h-48" textClass="text-4xl" />
        ) : (
          <p className="text-base text-text-muted border border-dashed border-border rounded-xl p-6 text-center">
            Sin foto
          </p>
        )}
        <input
          ref={fileRef}
          id="producto-foto"
          type="file"
          accept="image/*"
          capture="environment"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => void onPhoto(e.target.files?.[0] || null)}
        />
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" onClick={() => fileRef.current?.click()}>
            Hacer o elegir foto
          </Button>
          {draft.imgUrl ? (
            <Button type="button" variant="ghost" onClick={() => setDraft((d) => ({ ...d, imgUrl: null }))}>
              Quitar foto
            </Button>
          ) : null}
        </div>
      </div>

      <Field
        id="producto-nombre"
        label="Nombre"
        value={draft.name}
        onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
        required
      />

      <Field
        id="producto-familia"
        as="select"
        label="Familia"
        value={draft.familyId}
        onChange={(e) => setDraft((d) => ({ ...d, familyId: e.target.value }))}
      >
        <option value="">Sin familia</option>
        {families.map((f) => (
          <option key={f.id} value={f.id}>
            {f.name}
          </option>
        ))}
      </Field>

      <Field
        id="producto-unidad"
        as="select"
        label="Unidad de conteo"
        value={draft.unitBaseId}
        onChange={(e) => setDraft((d) => ({ ...d, unitBaseId: e.target.value }))}
        disabled={unitLocked}
        hint={
          unitLocked
            ? 'Esta unidad no se puede cambiar porque el producto ya tiene movimientos de stock.'
            : showUnitChangeHint
              ? 'Si la unidad es incorrecta y ya hay movimientos: crea un producto nuevo con la unidad correcta, copia mínimos/proveedor y desactiva el antiguo. No reescribimos el historial.'
              : policy.testMode && hasMovements
                ? 'Las cantidades anteriores quedarán en la unidad antigua.'
                : undefined
        }
      >
        <option value="">Elegir unidad</option>
        {units.map((u) => (
          <option key={u.id} value={u.id}>
            {u.name} ({u.abrev})
          </option>
        ))}
      </Field>

      <Field
        id="producto-min"
        label="Mínimo"
        type="number"
        inputMode="decimal"
        value={draft.minStock}
        onChange={(e) => setDraft((d) => ({ ...d, minStock: e.target.value }))}
      />

      <Field
        id="producto-freq"
        as="select"
        label="Frecuencia"
        value={draft.countFrequency}
        onChange={(e) =>
          setDraft((d) => ({
            ...d,
            countFrequency: e.target.value === 'weekly' ? 'weekly' : 'daily',
          }))
        }
      >
        <option value="daily">Diaria</option>
        <option value="weekly">Semanal</option>
      </Field>

      {draft.countFrequency === 'weekly' ? (
        <Field
          id="producto-weekday"
          as="select"
          label="Día de la semana"
          value={draft.countWeekday}
          onChange={(e) => setDraft((d) => ({ ...d, countWeekday: e.target.value }))}
          required
        >
          {WEEKDAYS.map((d) => (
            <option key={d.value} value={d.value}>
              {d.label}
            </option>
          ))}
        </Field>
      ) : null}

      <Field
        id="producto-proveedor"
        as="select"
        label="Proveedor preferido"
        value={draft.supplierId}
        onChange={(e) => setDraft((d) => ({ ...d, supplierId: e.target.value }))}
      >
        <option value="">Sin proveedor</option>
        {suppliers.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </Field>

      <Field
        id="producto-conversion"
        label="Unidades por paquete del proveedor"
        type="number"
        inputMode="decimal"
        value={draft.conversionToBase}
        onChange={(e) => setDraft((d) => ({ ...d, conversionToBase: e.target.value }))}
        hint="Ejemplo: si el proveedor vende cajas de 12 unidades, pon 12."
      />
      <Field
        id="producto-multiple"
        label="Se compra en múltiplos de"
        type="number"
        inputMode="decimal"
        value={draft.purchaseMultiple}
        onChange={(e) => setDraft((d) => ({ ...d, purchaseMultiple: e.target.value }))}
        hint="Ejemplo: si solo puedes pedir de 6 en 6, pon 6."
      />

      <label className="flex items-center gap-2 min-h-[var(--target-min)]">
        <input
          type="checkbox"
          checked={draft.isActive}
          onChange={(e) => setDraft((d) => ({ ...d, isActive: e.target.checked }))}
        />
        <span className="text-base text-text">Activo</span>
      </label>

      <Button type="submit" loading={busy}>
        Guardar
      </Button>
    </form>
  );

  return (
    <div className="space-y-6 max-w-5xl">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl text-text">Productos</h1>
          <p className="text-base text-text-muted mt-1">
            Unidad de conteo, mínimo, frecuencia y orden de recorrido.
          </p>
        </div>
        <Button type="button" onClick={openNew}>
          Nuevo producto
        </Button>
      </div>

      {err ? (
        <p className="text-base text-rejected-text" role="alert">
          {err}
        </p>
      ) : null}
      {toast ? <p className="text-base text-approved-text">{toast}</p> : null}

      <div className={`grid grid-cols-1 gap-6 ${formOpen ? 'lg:grid-cols-2' : ''}`}>
        <div className={`space-y-3 ${formOpen ? 'max-lg:hidden' : ''}`}>
          <Field
            id="productos-buscar"
            label="Buscar"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Nombre o familia"
          />
          <div
            className="inline-flex rounded-xl border border-border bg-sal p-1 gap-1"
            role="group"
            aria-label="Filtrar por estado"
          >
            {(['activos', 'inactivos'] as const).map((key) => (
              <button
                key={key}
                type="button"
                className={`min-h-[var(--target-min)] px-3 rounded-lg text-sm font-semibold ${
                  filter === key ? 'bg-azulejo-strong text-sal' : 'text-text-muted'
                }`}
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
              >
                {key === 'activos' ? 'Activos' : 'Inactivos'}
              </button>
            ))}
          </div>

          <div className="card p-0 overflow-hidden max-h-[70vh] overflow-y-auto">
            {!products ? (
              <p className="px-4 py-3 text-text-muted">Cargando…</p>
            ) : groups.length === 0 ? (
              <p className="px-4 py-3 text-text-muted">No hay productos en este filtro.</p>
            ) : (
              groups.map((group) => {
                const familyId = group.id === 'sin-familia' ? null : group.id;
                const ids = group.products.map((p) => p.id);
                const listBody =
                  filter === 'activos' ? (
                    <DndContext
                      sensors={sensors}
                      collisionDetection={closestCenter}
                      onDragEnd={(e) => void onFamilyDragEnd(e, familyId)}
                    >
                      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
                        <ul className="divide-y divide-border-light" data-family-id={group.id}>
                          {group.products.map((p) => (
                            <SortableProductRow
                              key={p.id}
                              product={p}
                              selected={selectedId === p.id}
                              onEdit={(id) => void openEdit(id)}
                              onMove={(id, dir) => void moveWithinFamily(id, dir)}
                            />
                          ))}
                        </ul>
                      </SortableContext>
                    </DndContext>
                  ) : (
                    <ul className="divide-y divide-border-light">
                      {group.products.map((p) => (
                        <li key={p.id} className="px-2 py-1 flex items-center gap-1" data-product-id={p.id}>
                          <button
                            type="button"
                            className={`flex-1 text-left min-h-[var(--target-min)] px-2 rounded-xl ${
                              selectedId === p.id ? 'bg-alpha-teja-7' : ''
                            }`}
                            onClick={() => void openEdit(p.id)}
                          >
                            <span className="block font-semibold text-text">{p.name}</span>
                            <span className="block text-sm text-text-muted">
                              {p.unitAbrev || 'sin unidad'} · inactivo
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  );
                return (
                  <section key={group.id} className="border-b border-border-light last:border-0">
                    <h3 className="px-4 py-2 text-sm font-bold text-text bg-surface-warm">{group.name}</h3>
                    {listBody}
                  </section>
                );
              })
            )}
          </div>
        </div>

        {formOpen ? (
          <div className="fixed inset-0 z-50 min-h-dvh overflow-y-auto bg-harina p-4 pt-[max(1rem,env(safe-area-inset-top))] lg:static lg:z-auto lg:min-h-0 lg:overflow-visible lg:bg-transparent lg:p-0">
            {formPanel}
          </div>
        ) : null}
      </div>

      <section
        className={`card space-y-3 ${formOpen ? 'max-lg:hidden' : ''}`}
        aria-labelledby="productos-familias"
      >
        <h2 id="productos-familias" className="text-lg font-semibold text-text">
          Familias
        </h2>
        <ul className="divide-y divide-border-light border border-border rounded-xl overflow-hidden">
          {allFamilies.map((f) => (
            <li key={f.id} className="flex flex-wrap items-center gap-2 px-3 py-2 min-h-[var(--target-min)]">
              <span className="flex-1 text-sm font-semibold text-text">
                {f.name}
                {f.isActive === false ? ' · inactiva' : ''}
              </span>
              {f.isActive !== false ? (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={async () => {
                    setBusy(true);
                    try {
                      await catalogueApi.patchFamily(f.id, { isActive: false });
                      await load();
                    } catch (e) {
                      setErr(userFacingApiError(e, 'No se pudo desactivar'));
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  Desactivar
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-end">
          <Field
            id="nueva-familia-nombre"
            label="Nombre"
            value={familyName}
            onChange={(e) => setFamilyName(e.target.value)}
          />
          <Button
            type="button"
            loading={busy}
            onClick={async () => {
              if (!familyName.trim()) return;
              setBusy(true);
              try {
                await catalogueApi.createFamily({
                  name: familyName.trim(),
                  colorToken: COLOR_TOKENS[0]?.value || 'oliva',
                });
                setFamilyName('');
                await load();
              } catch (e) {
                setErr(userFacingApiError(e, 'No se pudo crear la familia'));
              } finally {
                setBusy(false);
              }
            }}
          >
            Añadir familia
          </Button>
        </div>
      </section>
    </div>
  );
}
