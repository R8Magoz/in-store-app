/**
 * Data for the two Admin pages built from GET /api/panel (Control de stock and Tendencias):
 * load, Hecho, Deshacer, Copiar tabla and "Ver más" in Registro, with one toast.
 */
import { useCallback, useEffect, useState } from 'react';
import { panelApi, userFacingApiError, type Panel } from '../../api/client';

export type PanelToast = { tone: 'success' | 'error'; text: string } | null;

export function usePanel() {
  const [panel, setPanel] = useState<Panel | null>(null);
  const [err, setErr] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toast, setToast] = useState<PanelToast>(null);

  const load = useCallback(async () => {
    setErr('');
    try {
      const { panel: p } = await panelApi.get();
      setPanel(p);
    } catch (e) {
      setErr(userFacingApiError(e, 'No se pudieron cargar los datos'));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function hecho(supplierId: string) {
    setBusyId(supplierId);
    setToast(null);
    try {
      await panelApi.hecho(supplierId);
      await load();
    } catch (e) {
      setToast({ tone: 'error', text: userFacingApiError(e, 'No se pudo marcar como hecho') });
    } finally {
      setBusyId(null);
    }
  }

  async function deshacer(hechoId: string) {
    setBusyId(hechoId);
    setToast(null);
    try {
      await panelApi.deshacer(hechoId);
      await load();
    } catch (e) {
      setToast({ tone: 'error', text: userFacingApiError(e, 'No se pudo deshacer') });
    } finally {
      setBusyId(null);
    }
  }

  return { panel, err, load, busyId, toast, hecho, deshacer };
}
