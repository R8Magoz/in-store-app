import { useCallback, useEffect, useState } from 'react';
import type { Family, Unit } from '../../api/client';
import { catalogueApi, settingsApi, userFacingApiError } from '../../api/client';
import { Button } from '../../components/Button';
import { Dialog } from '../../components/Dialog';
import { Field } from '../../components/Field';
import { COLOR_TOKENS } from '../admin/catalogo/colorTokens';

const STEP_OPTIONS = [
  { value: 1, label: '1' },
  { value: 0.5, label: '0,5' },
] as const;

/** Segmented control for "Paso de + y −": 1 or 0,5. */
function StepControl({
  id,
  unitName,
  value,
  disabled,
  onChange,
}: {
  id: string;
  unitName?: string;
  value: number;
  disabled?: boolean;
  onChange: (step: number) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <span id={id} className="text-sm text-text-muted" aria-hidden="true">
        Paso de + y −
      </span>
      <div
        className="inline-flex rounded-xl border border-border bg-sal p-1 gap-1"
        role="group"
        aria-label={unitName ? `Paso de + y − de ${unitName}` : 'Paso de + y −'}
      >
        {STEP_OPTIONS.map((opt) => (
          <button
            key={opt.value}
            type="button"
            disabled={disabled}
            className={`min-h-[var(--target-min)] min-w-[var(--target-min)] px-3 rounded-lg text-sm font-semibold ${
              value === opt.value ? 'bg-azulejo-strong text-sal' : 'text-text-muted'
            }`}
            aria-pressed={value === opt.value}
            onClick={() => onChange(opt.value)}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  );
}

type DeactivateTarget =
  | { kind: 'unit'; item: Unit }
  | { kind: 'family'; item: Family };

/** Unidades de conteo, familias y mínimo por defecto al crear productos. */
export default function UnidadesPage() {
  const [units, setUnits] = useState<Unit[]>([]);
  const [families, setFamilies] = useState<Family[]>([]);
  const [defaultMinStock, setDefaultMinStock] = useState('0');
  const [unitName, setUnitName] = useState('');
  const [unitAbrev, setUnitAbrev] = useState('');
  const [unitStep, setUnitStep] = useState(1);
  const [stepBusyId, setStepBusyId] = useState<string | null>(null);
  const [familyName, setFamilyName] = useState('');
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [deactivateTarget, setDeactivateTarget] = useState<DeactivateTarget | null>(null);

  const load = useCallback(async () => {
    setErr('');
    try {
      const [{ units: u }, { families: f }, settingsRes] = await Promise.all([
        catalogueApi.units({ inactive: true }),
        catalogueApi.families({ inactive: true }),
        settingsApi.get(),
      ]);
      setUnits(u);
      setFamilies(f);
      setDefaultMinStock(String(settingsRes.settings.defaultMinStock ?? 0));
    } catch (e) {
      setUnits([]);
      setFamilies([]);
      setErr(userFacingApiError(e, 'No se pudo cargar'));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function changeStep(u: Unit, step: number) {
    if ((u.countStep ?? 1) === step) return;
    setStepBusyId(u.id);
    setErr('');
    setMsg('');
    try {
      await catalogueApi.patchUnit(u.id, { countStep: step });
      setUnits((prev) => prev.map((x) => (x.id === u.id ? { ...x, countStep: step } : x)));
      setMsg(`Paso de ${u.name} guardado`);
    } catch (e) {
      setErr(userFacingApiError(e, 'No se pudo guardar el paso'));
    } finally {
      setStepBusyId(null);
    }
  }

  async function confirmDeactivate() {
    if (!deactivateTarget) return;
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      if (deactivateTarget.kind === 'unit') {
        await catalogueApi.patchUnit(deactivateTarget.item.id, { isActive: false });
      } else {
        await catalogueApi.patchFamily(deactivateTarget.item.id, { isActive: false });
      }
      setDeactivateTarget(null);
      await load();
    } catch (e) {
      setErr(userFacingApiError(e, 'No se pudo desactivar'));
      setDeactivateTarget(null);
    } finally {
      setBusy(false);
    }
  }

  const deactivateTitle =
    deactivateTarget?.kind === 'unit'
      ? `¿Desactivar la unidad ${deactivateTarget.item.name}?`
      : deactivateTarget?.kind === 'family'
        ? `¿Desactivar la familia ${deactivateTarget.item.name}?`
        : '';

  return (
    <div className="space-y-6 max-w-xl">
      <div>
        <h1 className="text-2xl text-text">Unidades y familias</h1>
        <p className="text-base text-text-muted mt-1">
          Unidades de conteo, familias y el mínimo por defecto al crear productos.
        </p>
      </div>

      {err ? (
        <p className="text-base text-rejected-text" role="alert">
          {err}
        </p>
      ) : null}
      {msg ? <p className="text-base text-approved-text">{msg}</p> : null}

      <section className="card space-y-3" aria-labelledby="unidades-min">
        <h2 id="unidades-min" className="text-lg font-semibold text-text">
          Mínimo por defecto
        </h2>
        <Field
          id="tienda-min-default"
          label="Mínimo por defecto"
          type="number"
          inputMode="decimal"
          value={defaultMinStock}
          onChange={(e) => setDefaultMinStock(e.target.value)}
          hint="Se aplica al crear un producto nuevo si no indicas otro mínimo."
        />
        <Button
          type="button"
          loading={busy}
          onClick={async () => {
            setBusy(true);
            setMsg('');
            try {
              const { settings } = await settingsApi.patch({
                defaultMinStock: Number(defaultMinStock),
              });
              setDefaultMinStock(String(settings.defaultMinStock ?? 0));
              setMsg('Mínimo por defecto guardado');
            } catch (e) {
              setErr(userFacingApiError(e, 'No se pudo guardar'));
            } finally {
              setBusy(false);
            }
          }}
        >
          Guardar mínimo
        </Button>
      </section>

      <section className="card space-y-3" aria-labelledby="unidades-lista">
        <h2 id="unidades-lista" className="text-lg font-semibold text-text">
          Lista de unidades
        </h2>
        <ul className="divide-y divide-border-light border border-border rounded-xl overflow-hidden">
          {units.map((u) => (
            <li
              key={u.id}
              className="flex flex-wrap items-center gap-2 px-3 py-2 min-h-[var(--target-min)]"
              data-unit-abrev={u.abrev}
            >
              {/* Phone: name and Desactivar on line 1, the step control on line 2. Wider: one line. */}
              <span className="order-1 flex-1 min-w-0 text-sm font-semibold text-text">
                {u.name} ({u.abrev})
                {u.isActive === false ? <span className="ml-2 font-normal text-text-muted">inactiva</span> : null}
              </span>
              {u.isActive !== false ? (
                <div className="order-3 w-full sm:order-2 sm:w-auto">
                  <StepControl
                    id={`paso-${u.id}`}
                    unitName={u.name}
                    value={u.countStep ?? 1}
                    disabled={stepBusyId === u.id}
                    onChange={(step) => void changeStep(u, step)}
                  />
                </div>
              ) : null}
              {u.isActive !== false ? (
                <Button
                  type="button"
                  variant="danger"
                  className="order-2 sm:order-3"
                  onClick={() => setDeactivateTarget({ kind: 'unit', item: u })}
                >
                  Desactivar
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-end">
          <Field id="nueva-unidad-nombre" label="Nombre" value={unitName} onChange={(e) => setUnitName(e.target.value)} />
          <Field id="nueva-unidad-abrev" label="Abrev." value={unitAbrev} onChange={(e) => setUnitAbrev(e.target.value)} />
          <Field
            id="nueva-unidad-paso"
            as="select"
            label="Paso de + y −"
            value={String(unitStep)}
            onChange={(e) => setUnitStep(Number(e.target.value))}
          >
            <option value="1">1</option>
            <option value="0.5">0,5</option>
          </Field>
          <Button
            type="button"
            loading={busy}
            onClick={async () => {
              if (!unitName.trim() || !unitAbrev.trim()) return;
              setBusy(true);
              setErr('');
              try {
                await catalogueApi.createUnit({ name: unitName.trim(), abrev: unitAbrev.trim(), countStep: unitStep });
                setUnitName('');
                setUnitAbrev('');
                setUnitStep(1);
                await load();
              } catch (e) {
                setErr(userFacingApiError(e, 'No se pudo crear la unidad'));
              } finally {
                setBusy(false);
              }
            }}
          >
            Añadir unidad
          </Button>
        </div>
      </section>

      <section className="card space-y-3" aria-labelledby="unidades-familias">
        <h2 id="unidades-familias" className="text-lg font-semibold text-text">
          Familias
        </h2>
        <ul className="divide-y divide-border-light border border-border rounded-xl overflow-hidden">
          {families.map((f) => (
            <li key={f.id} className="flex flex-wrap items-center gap-2 px-3 py-2 min-h-[var(--target-min)]">
              <span className="flex-1 text-sm font-semibold text-text">
                {f.name}
                {f.isActive === false ? <span className="ml-2 font-normal text-text-muted">inactiva</span> : null}
              </span>
              {f.isActive !== false ? (
                <Button
                  type="button"
                  variant="danger"
                  onClick={() => setDeactivateTarget({ kind: 'family', item: f })}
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
              setErr('');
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

      <Dialog
        open={Boolean(deactivateTarget)}
        title={deactivateTitle}
        onClose={() => (!busy ? setDeactivateTarget(null) : undefined)}
        destructive
        secondaryAction={{ label: 'Cancelar', onClick: () => setDeactivateTarget(null) }}
        primaryAction={{
          label: 'Desactivar',
          loading: busy,
          onClick: () => void confirmDeactivate(),
        }}
      >
        <p>
          {deactivateTarget?.kind === 'unit'
            ? 'No se podrá asignar a productos nuevos. Los productos que ya la usan no cambian.'
            : 'No se podrá asignar a productos nuevos. Los productos de esta familia no cambian.'}
        </p>
      </Dialog>
    </div>
  );
}
