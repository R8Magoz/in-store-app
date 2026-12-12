/**
 * Control de stock: the Admin landing page (`/admin/control`). Top to bottom: the "Conteo sin
 * enviar" warning, three figure cards that filter Estado de los productos, Estado, Pedidos
 * por proveedor, the Calendario de pedidos and the Registro de conteos. Data: GET /api/panel (shared with Tendencias).
 */
import { useState } from 'react';
import type { PanelFigure } from '../../api/client';
import { ErrorState } from '../../components/ErrorState';
import { Skeleton } from '../../components/Skeleton';
import { Toast } from '../../components/Toast';
import { FigureCards } from './FigureCards';
import { CalendarioSection, EstadoSection, PedidosSection, RegistroSection } from './PanelSections';
import { usePanel } from './usePanel';

export default function ControlPage() {
  const { panel, err, load, busyId, toast, loadingMore, hecho, deshacer, moreRegistro } = usePanel();
  const [filter, setFilter] = useState<PanelFigure['status'] | null>(null);

  return (
    <div className="space-y-4">
      <h1 className="text-page text-text">Control de stock</h1>

      {panel?.warning ? (
        <section
          role="status"
          className="rounded-[var(--radius-card)] border border-aviso-border bg-aviso-bg px-4 py-2"
          data-testid="aviso-conteo"
        >
          {/* "Conteo sin enviar. Último conteo: viernes 11 a las 21:41." Nothing else. */}
          <p className="text-body text-text">
            <span className="font-semibold text-aviso-text">Conteo sin enviar.</span> {panel.warning.text}
          </p>
        </section>
      ) : null}

      {err ? <ErrorState message={err} onRetry={load} /> : null}
      {!panel && !err ? <Skeleton rows={4} label="Cargando Control de stock" /> : null}

      {panel ? (
        <>
          <FigureCards
            figures={panel.figures}
            active={filter}
            onToggle={(s) => setFilter((cur) => (cur === s ? null : s))}
          />
          <EstadoSection estado={panel.estado} filter={filter} />
          <div className="space-y-6 pt-2">
            <PedidosSection pedidos={panel.pedidos} busyId={busyId} onHecho={hecho} onUndo={deshacer} />
            <CalendarioSection calendario={panel.calendario} />
            <RegistroSection registro={panel.registro} loadingMore={loadingMore} onMore={moreRegistro} />
          </div>
        </>
      ) : null}

      {toast ? <Toast tone={toast.tone} message={toast.text} className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50" /> : null}
    </div>
  );
}
