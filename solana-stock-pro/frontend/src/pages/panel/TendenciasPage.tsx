/**
 * Tendencias (`/admin/tendencias`): for planning. Uso en los últimos 7 días, the Calendario de
 * pedidos for the coming week and the Registro de conteos. Data: GET /api/panel.
 */
import { ErrorState } from '../../components/ErrorState';
import { Skeleton } from '../../components/Skeleton';
import { Toast } from '../../components/Toast';
import { CalendarioSection, RegistroSection, UsoSection } from './PanelSections';
import { usePanel } from './usePanel';

export default function TendenciasPage() {
  const { panel, err, load, toast, loadingMore, moreRegistro } = usePanel();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl text-text">Tendencias</h1>
        <p className="text-base text-text-muted">Para planificar: cómo cambia el uso y cuándo se pide a cada proveedor.</p>
      </div>

      {err ? <ErrorState message={err} onRetry={load} /> : null}
      {!panel && !err ? <Skeleton rows={4} label="Cargando Tendencias" /> : null}

      {panel ? (
        <>
          <UsoSection rows={panel.tendencias} />
          <CalendarioSection calendario={panel.calendario} />
          <RegistroSection registro={panel.registro} loadingMore={loadingMore} onMore={moreRegistro} />
        </>
      ) : null}

      {toast ? <Toast tone={toast.tone} message={toast.text} className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50" /> : null}
    </div>
  );
}
