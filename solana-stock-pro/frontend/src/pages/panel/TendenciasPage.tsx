/**
 * Tendencias (`/admin/tendencias`): Uso (the last 7 days against the 4 weeks before), Recepción (a
 * deduction from counts), then two charts over the last 4 weeks: Productos más veces en rotura and
 * Uso por día de la semana. The Calendario de pedidos and the Registro de conteos are in Control de stock.
 * Data: GET /api/panel.
 */
import { ErrorState } from '../../components/ErrorState';
import { Skeleton } from '../../components/Skeleton';
import { Toast } from '../../components/Toast';
import { RecepcionSection, UsoSection } from './PanelSections';
import { RoturaChart, UsoSemanaChart } from './TendenciasCharts';
import { usePanel } from './usePanel';

export default function TendenciasPage() {
  const { panel, err, load, toast } = usePanel();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-page text-text">Tendencias</h1>
      </div>

      {err ? <ErrorState message={err} onRetry={load} /> : null}
      {!panel && !err ? <Skeleton rows={4} label="Cargando Tendencias" /> : null}

      {panel ? (
        <>
          <UsoSection rows={panel.tendencias} />
          <RecepcionSection rows={panel.recepcion} />
          <RoturaChart rows={panel.rotura} />
          <UsoSemanaChart rows={panel.usoSemana} />
        </>
      ) : null}

      {toast ? <Toast tone={toast.tone} message={toast.text} className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50" /> : null}
    </div>
  );
}
