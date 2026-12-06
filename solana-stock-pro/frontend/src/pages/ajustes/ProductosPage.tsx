import { FormEvent, useCallback, useEffect, useState } from 'react';
import type { Family, Product, Supplier, Unit } from '../../api/client';
import { catalogueApi, settingsApi } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/Button';
import { Field } from '../../components/Field';
import { COLOR_TOKENS } from '../admin/catalogo/colorTokens';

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

const emptyDraft = (): Draft => ({
  name: '',
  unitBaseId: '',
  familyId: '',
  minStock: '0',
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
  const [defaultMinStock, setDefaultMinStock] = useState('0');
  const [storeName, setStoreName] = useState('');
  const [settingsMsg, setSettingsMsg] = useState('');
  const [unitName, setUnitName] = useState('');
  const [unitAbrev, setUnitAbrev] = useState('');
  const [familyName, setFamilyName] = useState('');
  const [allUnits, setAllUnits] = useState<Unit[]>([]);
  const [allFamilies, setAllFamilies] = useState<Family[]>([]);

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
      setAllUnits(u);
      setAllFamilies(f);
      setUnits(u.filter((x) => x.isActive));
      setFamilies(f.filter((x) => x.isActive));
      setSuppliers(s.filter((x) => x.isActive));
      setDefaultMinStock(String(settingsRes.settings.defaultMinStock ?? 0));
      setStoreName(settingsRes.settings.storeName || '');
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
            Unidad de conteo, mínimo, frecuencia y orden de recorrido.
          </p>
        </div>
        <Button type="button" onClick={openNew}>
          Nuevo producto
        </Button>
      </div>

      <p className="text-sm text-text-muted">
        Si la unidad es incorrecta y ya hay movimientos: crea un producto nuevo con la unidad
        correcta, copia mínimos/proveedor y desactiva el antiguo. No reescribimos el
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

      <section className="card space-y-3 max-w-xl" aria-labelledby="productos-tienda">
        <h2 id="productos-tienda" className="text-lg font-semibold text-text">
          Valores de tienda
        </h2>
        <p className="text-sm text-text-muted">
          Antes en Ajustes de tienda: nombre y mínimo por defecto al crear productos.
        </p>
        <Field
          id="tienda-nombre"
          label="Nombre de la tienda"
          value={storeName}
          onChange={(e) => setStoreName(e.target.value)}
        />
        <Field
          id="tienda-min-default"
          label="Mínimo por defecto"
          type="number"
          inputMode="decimal"
          value={defaultMinStock}
          onChange={(e) => setDefaultMinStock(e.target.value)}
        />
        {settingsMsg ? <p className="text-sm text-text">{settingsMsg}</p> : null}
        <Button
          type="button"
          loading={busy}
          onClick={async () => {
            setBusy(true);
            setSettingsMsg('');
            try {
              const { settings } = await settingsApi.patch({
                storeName: storeName.trim(),
                defaultMinStock: Number(defaultMinStock),
              });
              setStoreName(settings.storeName);
              setDefaultMinStock(String(settings.defaultMinStock ?? 0));
              setSettingsMsg('Valores de tienda guardados');
            } catch (e) {
              setSettingsMsg(e instanceof Error ? e.message : 'No se pudo guardar');
            } finally {
              setBusy(false);
            }
          }}
        >
          Guardar valores de tienda
        </Button>
      </section>

      <section className="card space-y-3" aria-labelledby="productos-unidades">
        <h2 id="productos-unidades" className="text-lg font-semibold text-text">
          Unidades
        </h2>
        <p className="text-sm text-text-muted">Lista de unidades de conteo (antes en Catálogo).</p>
        <ul className="divide-y divide-border-light border border-border rounded-xl overflow-hidden">
          {allUnits.map((u) => (
            <li key={u.id} className="flex flex-wrap items-center gap-2 px-3 py-2 min-h-[var(--target-min)]">
              <span className="flex-1 text-sm font-semibold text-text">
                {u.name} ({u.abrev}){u.isActive === false ? ' · inactiva' : ''}
              </span>
              {u.isActive !== false ? (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={async () => {
                    setBusy(true);
                    try {
                      await catalogueApi.patchUnit(u.id, { isActive: false });
                      await load();
                    } catch (e) {
                      setErr(e instanceof Error ? e.message : 'No se pudo desactivar');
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
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-end">
          <Field id="nueva-unidad-nombre" label="Nombre" value={unitName} onChange={(e) => setUnitName(e.target.value)} />
          <Field id="nueva-unidad-abrev" label="Abrev." value={unitAbrev} onChange={(e) => setUnitAbrev(e.target.value)} />
          <Button
            type="button"
            loading={busy}
            onClick={async () => {
              if (!unitName.trim() || !unitAbrev.trim()) return;
              setBusy(true);
              try {
                await catalogueApi.createUnit({ name: unitName.trim(), abrev: unitAbrev.trim() });
                setUnitName('');
                setUnitAbrev('');
                await load();
              } catch (e) {
                setErr(e instanceof Error ? e.message : 'No se pudo crear la unidad');
              } finally {
                setBusy(false);
              }
            }}
          >
            Añadir unidad
          </Button>
        </div>
      </section>

      <section className="card space-y-3" aria-labelledby="productos-familias">
        <h2 id="productos-familias" className="text-lg font-semibold text-text">
          Familias
        </h2>
        <p className="text-sm text-text-muted">Zonas / familias de producto (antes en Catálogo).</p>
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
                      setErr(e instanceof Error ? e.message : 'No se pudo desactivar');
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
                setErr(e instanceof Error ? e.message : 'No se pudo crear la familia');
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
