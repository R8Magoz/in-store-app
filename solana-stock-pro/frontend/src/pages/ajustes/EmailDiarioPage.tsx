/**
 * Admin, Conteos y email, bottom section (admins): the switch, recipients (at most 10), send
 * times per weekday (any number up to 24: add, remove, copy to other days) and Últimos envíos
 * with the stored copy of each email ("Sin cambios" rows have none).
 */
import { FormEvent, forwardRef, useCallback, useEffect, useImperativeHandle, useState } from 'react';
import { sameSettings, type SectionHandle } from './sectionHandle';
import { X } from 'lucide-react';
import {
  dailyEmailApi,
  userFacingApiError,
  type DailyEmailEnvio,
  type DailyEmailSettings,
  type DailyEmailSnapshot,
} from '../../api/client';
import { Button } from '../../components/Button';
import { Dialog } from '../../components/Dialog';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import { Skeleton } from '../../components/Skeleton';
import {
  TIME_OPTIONS,
  WEEKDAYS,
  addSlot,
  copySlots,
  envioDayLabel,
  envioResult,
  envioTime,
  newRecipientError,
  newSlotError,
  removeSlot,
} from '../../lib/emailDiario';

/** Saved by the page's single Guardar (`ref.save()`); reports unsaved changes with `onDirty`. */
export const EmailSection = forwardRef<SectionHandle, { onDirty: (dirty: boolean) => void }>(function EmailSection(
  { onDirty },
  ref,
) {
  const [settings, setSettings] = useState<DailyEmailSettings | null>(null);
  const [saved, setSaved] = useState<DailyEmailSettings | null>(null);
  const [loadErr, setLoadErr] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [newEmail, setNewEmail] = useState('');
  const [addErr, setAddErr] = useState('');
  const [saveErr, setSaveErr] = useState('');
  const [envios, setEnvios] = useState<DailyEmailEnvio[] | null>(null);
  const [enviosErr, setEnviosErr] = useState('');
  const [viewing, setViewing] = useState<DailyEmailSnapshot | null>(null);
  const [viewErr, setViewErr] = useState('');
  // "Añadir hora": the time chosen per day, and an error per day.
  const [adding, setAdding] = useState<Record<string, string>>({});
  const [slotErr, setSlotErr] = useState<Record<string, string>>({});
  // "Copiar a otros días": the day copied from and the days ticked.
  const [copyFrom, setCopyFrom] = useState<string | null>(null);
  const [copyTo, setCopyTo] = useState<string[]>([]);

  const loadEnvios = useCallback(() => {
    setEnviosErr('');
    dailyEmailApi
      .envios()
      .then(({ envios: list }) => setEnvios(list))
      .catch((e) => setEnviosErr(userFacingApiError(e, 'No se pudieron cargar los envíos')));
  }, []);

  useEffect(() => {
    setLoadErr('');
    dailyEmailApi
      .get()
      .then(({ dailyEmail }) => {
        setSettings(dailyEmail);
        setSaved(dailyEmail);
      })
      .catch((e) => setLoadErr(userFacingApiError(e, 'No se pudo cargar el email diario')));
    loadEnvios();
  }, [reloadKey, loadEnvios]);

  function update(patch: Partial<DailyEmailSettings>) {
    setSettings((s) => (s ? { ...s, ...patch } : s));
    setSaveErr('');
  }

  const dirty = settings != null && !sameSettings(settings, saved);
  useEffect(() => onDirty(dirty), [dirty, onDirty]);

  useImperativeHandle(ref, () => ({
    async save() {
      if (!settings || !dirty) return null;
      setSaveErr('');
      try {
        const { dailyEmail } = await dailyEmailApi.save(settings);
        setSettings(dailyEmail);
        setSaved(dailyEmail);
        return null;
      } catch (e) {
        const msg = userFacingApiError(e, 'No se pudo guardar el email');
        setSaveErr(msg);
        return msg;
      }
    },
  }));

  function onAdd(e: FormEvent) {
    e.preventDefault();
    if (!settings) return;
    const err = newRecipientError(newEmail, settings.recipients);
    setAddErr(err || '');
    if (err) return;
    update({ recipients: [...settings.recipients, newEmail.trim().toLowerCase()] });
    setNewEmail('');
  }

  async function openEnvio(id: string) {
    setViewErr('');
    try {
      const { envio } = await dailyEmailApi.envio(id);
      setViewing(envio);
    } catch (e) {
      setViewErr(userFacingApiError(e, 'No se pudo abrir el envío'));
    }
  }

  return (
    <section className="space-y-3" aria-labelledby="email-title">
      <h2 id="email-title" className="text-xl font-semibold text-text">
        Email
      </h2>

      {loadErr ? <ErrorState message={loadErr} onRetry={() => setReloadKey((k) => k + 1)} /> : null}
      {!settings && !loadErr ? <Skeleton rows={3} label="Cargando el email diario" /> : null}

      {settings ? (
        <>
          <section className="card flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h3 className="text-lg font-semibold text-text">Enviar el email diario</h3>
            </div>
            <label className="flex items-center gap-3 min-h-[var(--target-min)] cursor-pointer">
              <span className="text-base font-semibold text-text">{settings.enabled ? 'Activado' : 'Desactivado'}</span>
              <input
                type="checkbox"
                role="switch"
                className="switch"
                aria-label="Enviar el email diario"
                checked={settings.enabled}
                onChange={(e) => update({ enabled: e.target.checked })}
              />
            </label>
          </section>

          <section className="card space-y-3" aria-labelledby="destinatarios-title">
            <h3 id="destinatarios-title" className="text-lg font-semibold text-text">
              Destinatarios
            </h3>
            {settings.recipients.length ? (
              <ul className="rounded-[var(--radius-control)] border border-border-light divide-y divide-border-light">
                {settings.recipients.map((email) => (
                  <li key={email} className="flex items-center justify-between gap-3 px-3 py-2" data-testid="destinatario">
                    <span className="text-base text-text break-all">{email}</span>
                    <Button
                      variant="secondary"
                      aria-label={`Quitar ${email}`}
                      onClick={() => update({ recipients: settings.recipients.filter((x) => x !== email) })}
                    >
                      Quitar
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-base text-text-muted">Ninguno.</p>
            )}
            <form className="space-y-1" onSubmit={onAdd} noValidate>
              <label className="lbl" htmlFor="email-diario-nuevo">
                Añadir email
              </label>
              <div className="flex gap-2">
                <input
                  id="email-diario-nuevo"
                  type="email"
                  inputMode="email"
                  autoComplete="off"
                  placeholder="nombre@dominio.com"
                  className={`inp ${addErr ? 'inp--invalid' : ''}`.trim()}
                  value={newEmail}
                  onChange={(e) => {
                    setNewEmail(e.target.value);
                    setAddErr('');
                  }}
                  aria-invalid={addErr ? true : undefined}
                  aria-describedby={addErr ? 'email-diario-nuevo-error' : undefined}
                />
                <Button type="submit">Añadir</Button>
              </div>
              {addErr ? (
                <p id="email-diario-nuevo-error" className="text-sm text-rejected-text" role="alert">
                  {addErr}
                </p>
              ) : null}
            </form>
          </section>

          <section className="card space-y-3" aria-labelledby="hora-envio-title">
            <h3 id="hora-envio-title" className="text-lg font-semibold text-text">
              Horas de envío
            </h3>
            <ul className="divide-y divide-border-light rounded-[var(--radius-control)] border border-border-light" data-testid="horas-envio">
              {WEEKDAYS.map((d) => {
                const list = settings.slots[d.key] || [];
                const choice = adding[d.key] ?? '22:00';
                return (
                  <li key={d.key} className="space-y-2 px-3 py-3" data-testid={`horas-${d.key}`}>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="w-24 shrink-0 text-base font-semibold text-text">{d.label}</span>
                      {list.length === 0 ? <span className="text-base text-text-muted">Sin email</span> : null}
                      {list.map((t) => (
                        <span
                          key={t}
                          className="inline-flex min-h-[var(--target-min)] items-center gap-1 rounded-[var(--radius-control)] border border-border bg-harina pl-3 tabular-nums text-text"
                          data-testid="hora-envio"
                        >
                          {t}
                          <button
                            type="button"
                            className="inline-flex min-h-[var(--target-min)] min-w-[var(--target-min)] items-center justify-center text-text-muted hover:text-text"
                            aria-label={`Quitar ${t} del ${d.label.toLowerCase()}`}
                            onClick={() => update({ slots: removeSlot(settings.slots, d.key, t) })}
                          >
                            <X size={18} strokeWidth={1.75} aria-hidden="true" />
                          </button>
                        </span>
                      ))}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="sr-only" htmlFor={`hora-nueva-${d.key}`}>
                        Hora nueva del {d.label.toLowerCase()}
                      </label>
                      <select
                        id={`hora-nueva-${d.key}`}
                        className="inp w-auto"
                        value={choice}
                        onChange={(e) => {
                          setAdding({ ...adding, [d.key]: e.target.value });
                          setSlotErr({ ...slotErr, [d.key]: '' });
                        }}
                      >
                        {TIME_OPTIONS.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                      <Button
                        variant="secondary"
                        aria-label={`Añadir hora al ${d.label.toLowerCase()}`}
                        onClick={() => {
                          const err = newSlotError(choice, list);
                          setSlotErr({ ...slotErr, [d.key]: err || '' });
                          if (!err) update({ slots: addSlot(settings.slots, d.key, choice) });
                        }}
                      >
                        Añadir hora
                      </Button>
                      <Button
                        variant="ghost"
                        aria-label={`Copiar las horas del ${d.label.toLowerCase()} a otros días`}
                        onClick={() => {
                          setCopyFrom(d.key);
                          setCopyTo([]);
                        }}
                      >
                        Copiar a otros días
                      </Button>
                    </div>
                    {slotErr[d.key] ? (
                      <p className="text-sm text-rejected-text" role="alert">
                        {slotErr[d.key]}
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>

          {saveErr ? (
            <p className="text-sm text-rejected-text" role="alert">
              {saveErr}
            </p>
          ) : null}
        </>
      ) : null}

      <section className="card space-y-3" aria-labelledby="envios-title">
        <h3 id="envios-title" className="text-lg font-semibold text-text">
          Últimos envíos
        </h3>
        {enviosErr ? <ErrorState message={enviosErr} onRetry={loadEnvios} /> : null}
        {!envios && !enviosErr ? <Skeleton rows={2} label="Cargando los envíos" /> : null}
        {envios && envios.length === 0 ? (
          <EmptyState title="Aún no hay envíos" description="El primero aparece aquí en cuanto se prepare el email." />
        ) : null}
        {envios && envios.length > 0 ? (
          <table className="w-full border-collapse" data-testid="ultimos-envios">
            <thead>
              <tr className="bg-harina">
                <th scope="col" className="text-left text-sm font-semibold text-text-muted px-3 py-2">
                  Día
                </th>
                <th scope="col" className="text-left text-sm font-semibold text-text-muted px-3 py-2">
                  Hora
                </th>
                <th scope="col" className="text-left text-sm font-semibold text-text-muted px-3 py-2">
                  Resultado
                </th>
                <th scope="col" className="px-3 py-2">
                  <span className="sr-only">Ver</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {envios.map((e) => (
                <tr key={e.id} className="border-t border-border-light align-top">
                  <td className="px-3 py-2 text-base text-text">{envioDayLabel(e.day)}</td>
                  <td className="px-3 py-2 text-base text-text tabular-nums">{envioTime(e.builtAt)}</td>
                  <td className="px-3 py-2 text-base text-text">{envioResult(e)}</td>
                  <td className="px-3 py-1 text-right">
                    {e.status === 'unchanged' ? null : (
                    <button
                      type="button"
                      className="text-link min-h-[var(--target-min)] px-2 text-base"
                      aria-label={`Ver el email del ${envioDayLabel(e.day)}, ${envioTime(e.builtAt)}`}
                      onClick={() => openEnvio(e.id)}
                    >
                      Ver
                    </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
        {viewErr ? (
          <p className="text-sm text-rejected-text" role="alert">
            {viewErr}
          </p>
        ) : null}
      </section>

      <Dialog
        open={copyFrom != null}
        title={`Copiar las horas del ${WEEKDAYS.find((d) => d.key === copyFrom)?.label.toLowerCase() ?? ''}`}
        onClose={() => setCopyFrom(null)}
        secondaryAction={{ label: 'Cancelar', onClick: () => setCopyFrom(null) }}
        primaryAction={{
          label: 'Copiar',
          disabled: copyTo.length === 0,
          onClick: () => {
            if (settings && copyFrom) update({ slots: copySlots(settings.slots, copyFrom, copyTo) });
            setCopyFrom(null);
          },
        }}
      >
        <fieldset className="space-y-1">
          <legend className="lbl">Días</legend>
          {WEEKDAYS.filter((d) => d.key !== copyFrom).map((d) => (
            <label key={d.key} className="flex min-h-[var(--target-min)] cursor-pointer items-center gap-3 text-base text-text">
              <input
                type="checkbox"
                className="size-5 accent-teja"
                checked={copyTo.includes(d.key)}
                onChange={(e) =>
                  setCopyTo(e.target.checked ? [...copyTo, d.key] : copyTo.filter((k) => k !== d.key))
                }
              />
              {d.label}
            </label>
          ))}
        </fieldset>
      </Dialog>

      <Dialog
        open={viewing != null}
        title={viewing?.snapshot.subject || 'Email'}
        onClose={() => setViewing(null)}
        primaryAction={{ label: 'Cerrar', onClick: () => setViewing(null) }}
      >
        {viewing ? (
          <div className="space-y-2">
            <p className="text-sm text-text-muted">
              Para: {viewing.snapshot.recipients.length ? viewing.snapshot.recipients.join(', ') : 'Ninguno'}
            </p>
            {/* The stored HTML, exactly as built. Sandboxed: no scripts, no same-origin access. */}
            <iframe
              title="Copia del email"
              sandbox=""
              srcDoc={viewing.snapshot.html}
              className="email-snapshot"
              data-testid="email-snapshot"
            />
          </div>
        ) : null}
      </Dialog>
    </section>
  );
});
