import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { CountSession } from '../../api/client';
import { stockApi, userFacingApiError } from '../../api/client';
import { Button } from '../../components/Button';
import { CountList } from './CountList';

/** Historial: who counted when (CountList), newest first by the time each count was first sent. */
export default function CountHistoryPage() {
  const nav = useNavigate();
  const [sessions, setSessions] = useState<CountSession[] | null>(null);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    setErr('');
    try {
      const { sessions: rows } = await stockApi.listSessions('cerrado,abandonado');
      setSessions(rows);
    } catch (e) {
      setSessions([]);
      setErr(userFacingApiError(e, 'No se pudo cargar el historial'));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (!sessions) {
    return (
      <div className="space-y-3" aria-busy="true" aria-label="Cargando historial">
        <div className="h-10 w-40 rounded-lg bg-sal animate-pulse" />
        <div className="h-20 rounded-xl bg-sal animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <h1 className="text-page text-text">Historial</h1>
      {err ? (
        <p className="text-body text-rejected-text" role="alert">
          {err}
        </p>
      ) : null}
      {sessions.length === 0 && !err ? (
        <div className="card space-y-3">
          <p className="text-body text-text-muted">Todavía no hay conteos enviados.</p>
          <Button onClick={() => nav('/')}>Ir al conteo</Button>
        </div>
      ) : null}

      <CountList sessions={sessions} />
    </div>
  );
}
