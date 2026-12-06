import { FormEvent, useEffect, useState } from 'react';
import { settingsApi, userFacingApiError} from '../../api/client';
import { Button } from '../../components/Button';

export default function NotificacionesPage() {
  const [emails, setEmails] = useState('');
  const [mailMsg, setMailMsg] = useState('');

  useEffect(() => {
    settingsApi
      .get()
      .then(({ settings }) => setEmails((settings.notifyEmails || []).join('\n')))
      .catch(() => setMailMsg('No se pudieron cargar los correos de aviso'));
  }, []);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setMailMsg('');
    const notifyEmails = emails
      .split(/[\n,]+/)
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean);
    try {
      const { settings } = await settingsApi.patch({ notifyEmails });
      setEmails((settings.notifyEmails || []).join('\n'));
      setMailMsg('Correos de aviso guardados');
    } catch (ex) {
      setMailMsg(userFacingApiError(ex, 'No se pudieron guardar los correos'));
    }
  }

  return (
    <form className="card space-y-3 max-w-lg" onSubmit={onSubmit}>
      <h1 className="text-2xl text-text">Notificaciones</h1>
      <p className="text-base text-text-muted">
        Un correo por cada conteo cerrado y un resumen al día si algo queda sin stock o bajo la mitad del mínimo.
      </p>
      <label className="lbl" htmlFor="correos-aviso-page">
        Correos de aviso
      </label>
      <textarea
        id="correos-aviso-page"
        className="inp min-h-24"
        value={emails}
        onChange={(e) => setEmails(e.target.value)}
      />
      {mailMsg && <p className="text-base text-text">{mailMsg}</p>}
      <Button type="submit">Guardar correos</Button>
    </form>
  );
}
