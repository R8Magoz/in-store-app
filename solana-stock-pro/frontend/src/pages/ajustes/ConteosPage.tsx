/**
 * Admin, Conteos y email, top section: two counts a day. The switch, the time each count starts ("a partir de",
 * a 24-hour select like Email diario, so no AM or PM whatever the browser's language),
 * the days with two counts and which counts have compulsory products. Layout follows the
 * "Admin, Conteos" artboard (right column of "Revisar y dos conteos").
 */
import { forwardRef, useEffect, useImperativeHandle, useState } from 'react';
import { conteosApi, userFacingApiError, type ConteosSettings } from '../../api/client';
import { CompulsoryDaysPicker } from '../../components/CompulsoryDaysPicker';
import { ErrorState } from '../../components/ErrorState';
import { Skeleton } from '../../components/Skeleton';
import { sameSettings, type SectionHandle } from './sectionHandle';
import { TIME_OPTIONS } from '../../lib/emailDiario';

/** Saved by the page's single Guardar (`ref.save()`); reports unsaved changes with `onDirty`. */
export const ConteosSection = forwardRef<SectionHandle, { onDirty: (dirty: boolean) => void }>(function ConteosSection(
  { onDirty },
  ref,
) {
  const [settings, setSettings] = useState<ConteosSettings | null>(null);
  const [saved, setSaved] = useState<ConteosSettings | null>(null);
  const [loadErr, setLoadErr] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [saveErr, setSaveErr] = useState('');

  useEffect(() => {
    setLoadErr('');
    conteosApi
      .get()
      .then(({ conteos }) => {
        setSettings(conteos);
        setSaved(conteos);
      })
      .catch((e) => setLoadErr(userFacingApiError(e, 'No se pudieron cargar los conteos')));
  }, [reloadKey]);

  const dirty = settings != null && !sameSettings(settings, saved);
  useEffect(() => onDirty(dirty), [dirty, onDirty]);

  useImperativeHandle(ref, () => ({
    async save() {
      if (!settings || !dirty) return null;
      setSaveErr('');
      try {
        const { conteos } = await conteosApi.save(settings);
        setSettings(conteos);
        setSaved(conteos);
        return null;
      } catch (err) {
        const msg = userFacingApiError(err, 'No se pudieron guardar los conteos');
        setSaveErr(msg);
        return msg;
      }
    },
  }));

  function update(patch: Partial<ConteosSettings>) {
    setSettings((s) => (s ? { ...s, ...patch } : s));
    setSaveErr('');
  }

  return (
    <section className="space-y-3" aria-labelledby="conteos-title">
      <h2 id="conteos-title" className="text-xl font-semibold text-text">
        Conteos
      </h2>

      {loadErr ? <ErrorState message={loadErr} onRetry={() => setReloadKey((k) => k + 1)} /> : null}
      {!settings && !loadErr ? <Skeleton rows={3} label="Cargando los conteos" /> : null}

      {settings ? (
        <form className="card space-y-5" onSubmit={(e) => e.preventDefault()} noValidate data-testid="conteos-form">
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
        </form>
      ) : null}

    </section>
  );
});
