/**
 * Panel (admins and Modo encargado): the landing page for admins. Sections in the order of
 * the approved artboard: warning, summary, three figures, Estado de los productos, Pedidos por
 * proveedor, Recepción, Tendencias de uso, Registro. Data: GET /api/panel.
 */
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { panelApi, userFacingApiError, type Panel, type PanelFigure, type PanelPendingSupplier } from '../../api/client';
import { Button } from '../../components/Button';
import { ErrorState } from '../../components/ErrorState';
import { Skeleton } from '../../components/Skeleton';
import { Toast } from '../../components/Toast';
import { FigureCards } from './FigureCards';
import { EstadoSection, PedidosSection, RecepcionSection, RegistroSection, TendenciasSection } from './PanelSections';

export default function PanelPage() {
  const nav = useNavigate();
  const [panel, setPanel] = useState<Panel | null>(null);
  const [err, setErr] = useState('');
  const [filter, setFilter] = useState<PanelFigure['status'] | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  const load = useCallback(async () => {
    setErr('');
    try {
      const { panel: p } = await panelApi.get();
      setPanel(p);
    } catch (e) {
      setErr(userFacingApiError(e, 'No se pudo cargar el panel'));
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

  async function copy(s: PanelPendingSupplier) {
    try {
      await navigator.clipboard.writeText(s.copyText);
      setToast({ tone: 'success', text: `Tabla de ${s.name} copiada` });
    } catch {
      setToast({ tone: 'error', text: 'No se pudo copiar la tabla' });
    }
  }

  async function moreRegistro() {
    if (!panel?.registro.nextBefore) return;
    setLoadingMore(true);
    try {
      const { registro } = await panelApi.registro(panel.registro.nextBefore);
      setPanel({
        ...panel,
        registro: { rows: [...panel.registro.rows, ...registro.rows], nextBefore: registro.nextBefore },
      });
    } catch (e) {
      setToast({ tone: 'error', text: userFacingApiError(e, 'No se pudo cargar más') });
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl text-text">Panel</h1>
        {panel ? (
          <div className="text-base text-text-muted">
            <p>{panel.summary.countText}</p>
            {panel.summary.emailText ? <p>{panel.summary.emailText}</p> : null}
          </div>
        ) : null}
      </div>

      {panel?.warning ? (
        <section
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-card)] border border-aviso-border bg-aviso-bg px-4 py-3"
          data-testid="aviso-conteo"
        >
          <div className="min-w-0">
            <p className="text-base font-semibold text-aviso-text">Conteo sin enviar</p>
            <p className="text-base text-text">{panel.warning.text}</p>
          </div>
          <Button variant="secondary" onClick={() => nav('/')}>
            Abrir el conteo
          </Button>
        </section>
      ) : null}

      {err ? <ErrorState message={err} onRetry={load} /> : null}
      {!panel && !err ? <Skeleton rows={4} label="Cargando el panel" /> : null}

      {panel ? (
        <>
          <FigureCards
            figures={panel.figures}
            active={filter}
            onToggle={(s) => setFilter((cur) => (cur === s ? null : s))}
          />
          <EstadoSection estado={panel.estado} filter={filter} />
          <PedidosSection
            pedidos={panel.pedidos}
            busyId={busyId}
            onHecho={hecho}
            onUndo={deshacer}
            onCopy={copy}
          />
          <RecepcionSection rows={panel.recepcion} />
          <TendenciasSection rows={panel.tendencias} />
          <RegistroSection registro={panel.registro} loadingMore={loadingMore} onMore={moreRegistro} />
        </>
      ) : null}

      {toast ? <Toast tone={toast.tone} message={toast.text} className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50" /> : null}
    </div>
  );
}
