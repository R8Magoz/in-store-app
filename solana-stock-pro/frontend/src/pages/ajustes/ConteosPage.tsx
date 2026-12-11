/**
 * Admin, Conteos: two counts a day. The switch, the time each count starts ("a partir de",
 * a 24-hour select like Email diario, so no AM or PM whatever the browser's language),
 * the days with two counts and which counts have compulsory products. Layout follows the
 * "Admin, Conteos" artboard (right column of "Revisar y dos conteos").
 */
import { FormEvent, useEffect, useState } from 'react';
import { conteosApi, userFacingApiError, type ConteosSettings } from '../../api/client';
import { Button } from '../../components/Button';
import { CompulsoryDaysPicker } from '../../components/CompulsoryDaysPicker';
import { ErrorState } from '../../components/ErrorState';
import { Skeleton } from '../../components/Skeleton';
import { Toast } from '../../components/Toast';
import { TIME_OPTIONS } from '../../lib/emailDiario';

export default function ConteosPage() {
  const [settings, setSettings] = useState<ConteosSettings | null>(null);
  const [loadErr, setLoadErr] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saveErr, setSaveErr] = useState('');
  const [toast, setToast] = useState('');

  useEffect(() => {
    setLoadErr('');
    conteosApi
      .get()
      .then(({ conteos }) => setSettings(conteos))
      .catch((e) => setLoadErr(userFacingApiError(e, 'No se pudieron cargar los conteos')));
  }, [reloadKey]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(''), 3000);
    return () => window.clearTimeout(t);
  }, [toast]);

  function update(patch: Partial<ConteosSettings>) {
    setSettings((s) => (s ? { ...s, ...patch } : s));
    setSaveErr('');
  }

  async function onSave(e: FormEvent) {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    setSaveErr('');
    try {
      const { conteos } = await conteosApi.save(settings);
      setSettings(conteos);
      setToast('Guardado');
    } catch (err) {
      setSaveErr(userFacingApiError(err, 'No se pudo guardar'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="text-2xl text-text">Conteos</h1>

      {loadErr ? <ErrorState message={loadErr} onRetry={() => setReloadKey((k) => k + 1)} /> : null}
      {!settings && !loadErr ? <Skeleton rows={3} label="Cargando los conteos" /> : null}

      {settings ? (
        <form className="card space-y-5" onSubmit={onSave} noValidate data-testid="conteos-form">
          <label className="flex min-h-[var(--target-min)] cursor-pointer items-start gap-3">
            <input
              type="checkbox"
              role="switch"
              className="switch mt-1 shrink-0"
              aria-label="Dos conteos al día"
              checked={settings.enabled}
              onChange={(e) => update({ enabled: e.target.checked })}
            />
            <span className="min-w-0">
              <span className="block text-lg font-semibold text-text">Dos conteos al día</span>
              <span className="block text-sm text-text-muted">
                Para días con doble turno: uno al acabar el mediodía y otro al cerrar.
              </span>
            </span>
          </label>

          <fieldset className="space-y-5" disabled={!settings.enabled}>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label htmlFor="conteo-mediodia" className="lbl">
                  Conteo de mediodía, a partir de
                </label>
                <select
                  id="conteo-mediodia"
                  className="inp"
                  value={settings.mediodiaDesde}
                  onChange={(e) => update({ mediodiaDesde: e.target.value })}
                >
                  {TIME_OPTIONS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="conteo-noche" className="lbl">
                  Conteo de noche, a partir de
                </label>
                <select
                  id="conteo-noche"
                  className="inp"
                  value={settings.nocheDesde}
                  onChange={(e) => update({ nocheDesde: e.target.value })}
                >
                  {TIME_OPTIONS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <CompulsoryDaysPicker
              idPrefix="dos-conteos-dias"
              label="Días con dos conteos"
              hint="Los demás días hay un solo conteo, como siempre."
              value={settings.dias}
              onChange={(dias) => update({ dias })}
            />

            <fieldset className="space-y-2">
              <legend className="lbl">Productos obligatorios</legend>
              {[
                { value: false, label: 'Solo en el conteo de noche (el de mediodía es opcional)' },
                { value: true, label: 'En los dos conteos' },
              ].map((o) => (
                <label key={String(o.value)} className="flex min-h-[var(--target-min)] cursor-pointer items-center gap-3 text-base text-text">
                  <input
                    type="radio"
                    name="obligatorios-mediodia"
                    className="size-5 shrink-0 accent-azulejo-strong"
                    checked={settings.obligatoriosMediodia === o.value}
                    onChange={() => update({ obligatoriosMediodia: o.value })}
                  />
                  {o.label}
                </label>
              ))}
            </fieldset>
          </fieldset>

          {saveErr ? (
            <p className="text-base text-rejected-text" role="alert">
              {saveErr}
            </p>
          ) : null}
          <Button type="submit" loading={saving}>
            Guardar
          </Button>
        </form>
      ) : null}

      <p className="text-sm text-text-muted">
        Con dos conteos, el email diario sale tras el conteo de noche, como ahora. En Historial y en el Excel cada conteo
        aparece con su turno; la columna de cada día en &ldquo;Por producto&rdquo; toma el de noche.
      </p>

      {toast ? <Toast tone="success" message={toast} className="fixed bottom-4 left-1/2 z-50 -translate-x-1/2" /> : null}
    </div>
  );
}
