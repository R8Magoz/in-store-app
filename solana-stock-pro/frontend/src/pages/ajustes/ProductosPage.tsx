import { FormEvent, useCallback, useEffect, useState } from 'react';
import type { Family, Product, Supplier, Unit } from '../../api/client';
import { catalogueApi } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/Button';
import { Field } from '../../components/Field';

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
  targetStock: string;
  countFrequency: 'daily' | 'weekly';
  countWeekday: string;
  supplierId: string;
  conversionToBase: string;
  purchaseMultiple: string;
  isActive: boolean;
  imgUrl: string | null;
};

const emptyDraft = (): Draft => ({
  name: '',
  unitBaseId: '',
  familyId: '',
  minStock: '0',
  targetStock: '0',
  countFrequency: 'daily',
  countWeekday: '0',
  supplierId: '',
  conversionToBase: '1',
  purchaseMultiple: '1',
  isActive: true,
  imgUrl: null,
});

export default function ProductosPage() {
  const { policy } = useAuth();
  const [products, setProducts] = useState<Product[] | null>(null);
  const [units, setUnits] = useState<Unit[]>([]);
  const [families, setFamilies] = useState<Family[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [err, setErr] = useState('');
  const [toast, setToast] = useState('');
  const [busy, setBusy] = useState(false);
  const [hasMovements, setHasMovements] = useState(false);

  const load = useCallback(async () => {
    setErr('');
    try {
      const [{ products: rows }, { units: u }, { families: f }, { suppliers: s }] = await Promise.all([
        catalogueApi.products({ inactive: true, limit: 500 }),
        catalogueApi.units({ inactive: true }),
        catalogueApi.families({ inactive: true }),
        catalogueApi.suppliers({ inactive: true }),
      ]);
      setProducts(rows);
      setUnits(u.filter((x) => x.isActive));
      setFamilies(f.filter((x) => x.isActive));
      setSuppliers(s.filter((x) => x.isActive));
    } catch (e) {
      setProducts([]);
      setErr(e instanceof Error ? e.message : 'No se pudo cargar el catálogo');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function openNew() {
    setSelectedId(null);
    setDraft(emptyDraft());
    setHasMovements(false);
    setToast('');
    setErr('');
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
      setDraft({
        name: product.name,
        unitBaseId: product.unitBaseId || '',
        familyId: product.familyId || '',
        minStock: String(product.minStock ?? 0),
        targetStock: String(product.targetStock ?? 0),
        countFrequency: product.countFrequency === 'weekly' ? 'weekly' : 'daily',
        countWeekday: String(product.countWeekday ?? 0),
        supplierId: preferred?.supplierId || '',
        conversionToBase: String(preferred?.conversionToBase ?? 1),
        purchaseMultiple: String(preferred?.purchaseMultiple ?? 1),
        isActive: product.isActive !== false,
        imgUrl: product.imgUrl || null,
      });
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No se pudo abrir el producto');
    } finally {
      setBusy(false);
    }
  }

  const unitLocked = hasMovements && !policy.testMode;

  async function onPhoto(file: File | null) {
    if (!file) return;
    setBusy(true);
    setErr('');
    try {
      const { imgUrl } = await catalogueApi.uploadProductPhoto(file);
      setDraft((d) => ({ ...d, imgUrl }));
      setToast('Foto subida');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No se pudo subir la foto');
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
        targetStock: Number(draft.targetStock),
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
      setErr(ex instanceof Error ? ex.message : 'No se pudo guardar');
    } finally {
      setBusy(false);
    }
  }

  async function move(id: string, dir: -1 | 1) {
    if (!products) return;
    const idx = products.findIndex((p) => p.id === id);
    const swap = idx + dir;
    if (idx < 0 || swap < 0 || swap >= products.length) return;
    const next = [...products];
    const tmp = next[idx];
    next[idx] = next[swap];
    next[swap] = tmp;
    setProducts(next);
    setBusy(true);
    try {
      await catalogueApi.reorderProducts(next.map((p) => p.id));
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No se pudo reordenar');
      await load();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl text-text">Productos</h1>
          <p className="text-base text-text-muted mt-1">
            Unidad de conteo, mínimo, máximo, frecuencia y orden de recorrido.
          </p>
        </div>
        <Button type="button" onClick={openNew}>
          Nuevo producto
        </Button>
      </div>

      <p className="text-sm text-text-muted">
        Si la unidad es incorrecta y ya hay movimientos: crea un producto nuevo con la unidad
        correcta, copia mínimos/máximo/proveedor y desactiva el antiguo. No reescribimos el
        historial.
      </p>

      {err ? (
        <p className="text-base text-rejected-text" role="alert">
          {err}
        </p>
      ) : null}
      {toast ? <p className="text-base text-approved-text">{toast}</p> : null}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ul className="card p-0 divide-y divide-border-light overflow-hidden max-h-[70vh] overflow-y-auto">
          {!products ? (
            <li className="px-4 py-3 text-text-muted">Cargando…</li>
          ) : products.length === 0 ? (
            <li className="px-4 py-3 text-text-muted">Todavía no hay productos.</li>
          ) : (
            products.map((p) => (
              <li key={p.id} className="px-3 py-2 flex items-center gap-2">
                <button
                  type="button"
                  className={`flex-1 text-left min-h-[var(--target-min)] px-2 rounded-xl ${
                    selectedId === p.id ? 'bg-alpha-teja-7' : ''
                  }`}
                  onClick={() => void openEdit(p.id)}
                >
                  <span className="block font-semibold text-text">{p.name}</span>
                  <span className="block text-sm text-text-muted">
                    {p.unitAbrev || 'sin unidad'} · {p.isActive === false ? 'inactivo' : 'activo'}
                  </span>
                </button>
                <Button type="button" variant="ghost" aria-label="Subir" onClick={() => void move(p.id, -1)}>
                  ↑
                </Button>
                <Button type="button" variant="ghost" aria-label="Bajar" onClick={() => void move(p.id, 1)}>
                  ↓
                </Button>
              </li>
            ))
          )}
        </ul>

        <form className="card space-y-3" onSubmit={onSave}>
          <h2 className="text-lg font-semibold text-text">
            {selectedId ? 'Editar producto' : 'Nuevo producto'}
          </h2>

          <div className="space-y-2">
            {draft.imgUrl ? (
              <img src={draft.imgUrl} alt="" className="w-full max-h-48 object-cover rounded-xl" />
            ) : (
              <p className="text-base text-text-muted border border-dashed border-border rounded-xl p-6 text-center">
                Sin foto
              </p>
            )}
            <label className="lbl" htmlFor="producto-foto">
              Foto
            </label>
            <input
              id="producto-foto"
              type="file"
              accept="image/*"
              capture="environment"
              className="inp"
              onChange={(e) => void onPhoto(e.target.files?.[0] || null)}
            />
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

          <div className="grid grid-cols-2 gap-3">
            <Field
              id="producto-min"
              label="Mínimo"
              type="number"
              inputMode="decimal"
              value={draft.minStock}
              onChange={(e) => setDraft((d) => ({ ...d, minStock: e.target.value }))}
            />
            <Field
              id="producto-max"
              label="Máximo"
              type="number"
              inputMode="decimal"
              value={draft.targetStock}
              onChange={(e) => setDraft((d) => ({ ...d, targetStock: e.target.value }))}
            />
          </div>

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

          <div className="grid grid-cols-2 gap-3">
            <Field
              id="producto-conversion"
              label="Pack → base"
              type="number"
              inputMode="decimal"
              value={draft.conversionToBase}
              onChange={(e) => setDraft((d) => ({ ...d, conversionToBase: e.target.value }))}
            />
            <Field
              id="producto-multiple"
              label="Múltiplo de compra"
              type="number"
              inputMode="decimal"
              value={draft.purchaseMultiple}
              onChange={(e) => setDraft((d) => ({ ...d, purchaseMultiple: e.target.value }))}
            />
          </div>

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
      </div>
    </div>
  );
}
