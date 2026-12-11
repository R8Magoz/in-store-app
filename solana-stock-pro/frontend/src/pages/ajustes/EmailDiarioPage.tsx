/**
 * Ajustes, Email diario (admins): the switch, recipients, send time per weekday and
 * Últimos envíos with the stored copy of each email. Layout follows the approved
 * "Ajustes: email diario" artboard. Replaces the old Notificaciones page.
 */
import { FormEvent, useCallback, useEffect, useState } from 'react';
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
import { Toast } from '../../components/Toast';
import {
  SIN_EMAIL,
  TIME_OPTIONS,
  WEEKDAYS,
  applyMondayToAll,
  envioDayLabel,
  envioResult,
  envioTime,
  newRecipientError,
} from '../../lib/emailDiario';

export default function EmailDiarioPage() {
  const [settings, setSettings] = useState<DailyEmailSettings | null>(null);
  const [loadErr, setLoadErr] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [newEmail, setNewEmail] = useState('');
  const [addErr, setAddErr] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveErr, setSaveErr] = useState('');
  const [toast, setToast] = useState('');
  const [envios, setEnvios] = useState<DailyEmailEnvio[] | null>(null);
  const [enviosErr, setEnviosErr] = useState('');
  const [viewing, setViewing] = useState<DailyEmailSnapshot | null>(null);
  const [viewErr, setViewErr] = useState('');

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
      .then(({ dailyEmail }) => setSettings(dailyEmail))
      .catch((e) => setLoadErr(userFacingApiError(e, 'No se pudo cargar el email diario')));
    loadEnvios();
  }, [reloadKey, loadEnvios]);

  function update(patch: Partial<DailyEmailSettings>) {
    setSettings((s) => (s ? { ...s, ...patch } : s));
    setToast('');
  }

  function onAdd(e: FormEvent) {
    e.preventDefault();
    if (!settings) return;
    const err = newRecipientError(newEmail, settings.recipients);
    setAddErr(err || '');
    if (err) return;
    update({ recipients: [...settings.recipients, newEmail.trim().toLowerCase()] });
    setNewEmail('');
  }

  async function onSave() {
    if (!settings) return;
    setSaving(true);
    setSaveErr('');
    setToast('');
    try {
      const { dailyEmail } = await dailyEmailApi.save(settings);
      setSettings(dailyEmail);
      setToast('Email diario guardado');
    } catch (e) {
      setSaveErr(userFacingApiError(e, 'No se pudo guardar'));
    } finally {
      setSaving(false);
    }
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
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl text-text">Email diario</h1>
        <p className="text-base text-text-muted mt-1">
          Un email al día con el último conteo enviado y lo que hay que pedir a cada proveedor. Cada envío
          queda guardado abajo, en Últimos envíos.
        </p>
      </div>

      {loadErr ? <ErrorState message={loadErr} onRetry={() => setReloadKey((k) => k + 1)} /> : null}
      {!settings && !loadErr ? <Skeleton rows={3} label="Cargando el email diario" /> : null}

      {settings ? (
        <>
          <section className="card flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-lg font-semibold text-text">Enviar el email diario</h2>
              <p className="text-sm text-text-muted">Si lo desactivas, no se envía nada, pero Control de stock sigue igual.</p>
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
            <h2 id="destinatarios-title" className="text-lg font-semibold text-text">
              Destinatarios
            </h2>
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
              <p className="text-base text-text-muted">Ninguno. Sin destinatarios, el email solo queda registrado.</p>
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
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0 sm:flex-1">
                <h2 id="hora-envio-title" className="text-lg font-semibold text-text">
                  Hora de envío
                </h2>
                <p className="text-sm text-text-muted">
                  Hora de Madrid. Se envía en los 5 minutos siguientes. Si el conteo llega más tarde, se envía 15
                  minutos después.
                </p>
              </div>
              <Button
                variant="secondary"
                className="self-start shrink-0"
                onClick={() => update({ times: applyMondayToAll(settings.times) })}
              >
                Aplicar el lunes a todos
              </Button>
            </div>
            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-harina">
                  <th scope="col" className="text-left text-sm font-semibold text-text-muted px-3 py-2">
                    Día
                  </th>
                  <th scope="col" className="text-left text-sm font-semibold text-text-muted px-3 py-2">
                    Hora
                  </th>
                </tr>
              </thead>
              <tbody>
                {WEEKDAYS.map((d) => (
                  <tr key={d.key} className="border-t border-border-light">
                    <th scope="row" className="text-left text-base font-semibold text-text-muted bg-harina px-3 py-2">
                      <label htmlFor={`hora-${d.key}`}>{d.label}</label>
                    </th>
                    <td className="px-3 py-2">
                      <select
                        id={`hora-${d.key}`}
                        className="inp w-auto"
                        value={settings.times[d.key] ?? SIN_EMAIL}
                        onChange={(e) =>
                          update({ times: { ...settings.times, [d.key]: e.target.value || null } })
                        }
                      >
                        <option value={SIN_EMAIL}>Sin email</option>
                        {TIME_OPTIONS.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <div className="space-y-2">
            <Button onClick={onSave} loading={saving}>
              Guardar
            </Button>
            {saveErr ? (
              <p className="text-sm text-rejected-text" role="alert">
                {saveErr}
              </p>
            ) : null}
            {toast ? <Toast tone="success" message={toast} /> : null}
          </div>
        </>
      ) : null}

      <section className="card space-y-3" aria-labelledby="envios-title">
        <h2 id="envios-title" className="text-lg font-semibold text-text">
          Últimos envíos
        </h2>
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
                    <button
                      type="button"
                      className="text-link min-h-[var(--target-min)] px-2 text-base"
                      aria-label={`Ver el email del ${envioDayLabel(e.day)}, ${envioTime(e.builtAt)}`}
                      onClick={() => openEnvio(e.id)}
                    >
                      Ver
                    </button>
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
    </div>
  );
}
