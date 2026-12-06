import { useCallback, useEffect, useState } from 'react';
import type { Unit } from '../../api/client';
import { catalogueApi, settingsApi } from '../../api/client';
import { Button } from '../../components/Button';
import { Field } from '../../components/Field';

/** Unidades de conteo + mínimo por defecto al crear productos. */
export default function UnidadesPage() {
  const [units, setUnits] = useState<Unit[]>([]);
  const [defaultMinStock, setDefaultMinStock] = useState('0');
  const [unitName, setUnitName] = useState('');
  const [unitAbrev, setUnitAbrev] = useState('');
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setErr('');
    try {
      const [{ units: u }, settingsRes] = await Promise.all([
        catalogueApi.units({ inactive: true }),
        settingsApi.get(),
      ]);
      setUnits(u);
      setDefaultMinStock(String(settingsRes.settings.defaultMinStock ?? 0));
    } catch (e) {
      setUnits([]);
      setErr(e instanceof Error ? e.message : 'No se pudo cargar');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-6 max-w-xl">
      <div>
        <h1 className="text-2xl text-text">Unidades</h1>
        <p className="text-base text-text-muted mt-1">
          Unidades de conteo y el mínimo por defecto al crear productos.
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
              setErr(e instanceof Error ? e.message : 'No se pudo guardar');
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
            <li key={u.id} className="flex flex-wrap items-center gap-2 px-3 py-2 min-h-[var(--target-min)]">
              <span className="flex-1 text-sm font-semibold text-text">
                {u.name} ({u.abrev})
                {u.isActive === false ? ' · inactiva' : ''}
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
    </div>
  );
}
