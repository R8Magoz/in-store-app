import { useState } from 'react';
import { BookOpen, Clock, List, Settings } from 'lucide-react';
import { Badge } from '../../components/Badge';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { Dialog } from '../../components/Dialog';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import { Field } from '../../components/Field';
import { NumberStepper } from '../../components/NumberStepper';
import { Skeleton } from '../../components/Skeleton';
import { SolanaLogo } from '../../components/SolanaLogo';
import { TabBar } from '../../components/TabBar';
import { Toast } from '../../components/Toast';

const ICON_STROKE = 1.75;
const ICON_TAB = 18;
const ICON_GEAR = 22;

const swatches: { name: string; cls: string; note: string }[] = [
  { name: 'oliva', cls: 'bg-oliva', note: 'Acento positivo' },
  { name: 'azulejo', cls: 'bg-azulejo', note: 'Secundario / info' },
  { name: 'teja', cls: 'bg-teja', note: 'Acción (relleno)' },
  { name: 'link', cls: 'bg-link', note: 'Enlaces de texto' },
  { name: 'sol', cls: 'bg-sol', note: 'Aviso / destaque' },
  { name: 'harina', cls: 'bg-harina border border-border', note: 'Fondo de página' },
  { name: 'sal', cls: 'bg-sal border border-border', note: 'Tarjetas' },
  { name: 'text', cls: 'bg-text', note: 'Texto' },
  { name: 'text-muted', cls: 'bg-text-muted', note: 'Secundario' },
  { name: 'text-faint', cls: 'bg-text-faint', note: 'Metadatos' },
];

export default function BrandKitPage() {
  const [qty, setQty] = useState('2');
  const [email, setEmail] = useState('ejemplo@solana.test');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [stepperError, setStepperError] = useState('');

  return (
    <div className="min-h-screen bg-harina text-text px-4 py-8">
      <div className="max-w-4xl mx-auto space-y-10 pb-24">
        <header className="space-y-2">
          <h1 className="text-page font-semibold font-mono">Guía de marca: Solana Stock</h1>
          <p className="text-body text-text-muted">
            WP0 foundations. Cuerpo proporcional, mono solo en cantidades y el logo.
          </p>
          <a className="text-link text-body font-semibold" href="#componentes">
            Ir a componentes
          </a>
        </header>

        <section className="space-y-3">
          <h2 className="text-section font-semibold">Paleta</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
            {swatches.map((s) => (
              <Card key={s.name} className="space-y-2">
                <div className={`h-14 rounded-control ${s.cls}`} />
                <p className="text-secondary font-semibold">{s.name}</p>
                <p className="text-secondary text-text-muted">{s.note}</p>
              </Card>
            ))}
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="text-section font-semibold">Logo (solo sal / sol / oliva)</h2>
          <div className="flex flex-wrap gap-4 items-center">
            <Card className="flex flex-col items-center gap-2">
              <SolanaLogo surface="sal" />
              <span className="text-secondary text-text-muted">sal</span>
            </Card>
            <div className="card flex flex-col items-center gap-2 bg-sol shadow-card">
              <SolanaLogo surface="sol" />
              <span className="text-secondary text-text-muted">sol</span>
            </div>
            <div className="card flex flex-col items-center gap-2 bg-oliva shadow-card">
              <SolanaLogo surface="oliva" />
              <span className="text-secondary text-text-muted">oliva</span>
            </div>
          </div>
        </section>

        <section id="componentes" className="space-y-4">
          <h2 className="text-section font-semibold">Componentes</h2>

          <Card className="space-y-3 max-w-md">
            <Field id="kit-correo" label="Correo" value={email} onChange={(e) => setEmail(e.target.value)} />
            <Field id="kit-invalido" label="Cantidad" error="Introduce un número positivo" value="-1" onChange={() => {}} unit="kg" />
            <NumberStepper
              id="kit-stepper"
              label="Contado"
              value={qty}
              unit="cajas"
              error={stepperError}
              onChange={(v) => {
                setQty(v);
                const n = Number(String(v).replace(',', '.'));
                setStepperError(!Number.isFinite(n) || n < 0 ? 'Introduce un número positivo' : '');
              }}
              onStep={(d) => {
                const n = Math.max(0, (Number(String(qty).replace(',', '.')) || 0) + d);
                setQty(String(n));
                setStepperError('');
              }}
            />
          </Card>

          <div className="flex flex-wrap gap-2">
            <Button>Primario</Button>
            <Button variant="secondary">Secundario</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="danger">Peligro</Button>
            <Button loading>Guardar</Button>
            <Button disabled>Desactivado</Button>
            <Button type="button" variant="secondary" onClick={() => setDialogOpen(true)}>
              Abrir diálogo
            </Button>
          </div>

          <div className="flex flex-wrap gap-2">
            <Badge tone="approved">Guardado</Badge>
            <Badge tone="pending">Pendiente</Badge>
            <Badge tone="rejected">Error</Badge>
            <Badge>Neutro</Badge>
          </div>

          <div className="space-y-2 max-w-md">
            <Toast tone="success" message="Cambios guardados" />
            <Toast tone="error" message="No se pudo guardar" />
          </div>

          <Skeleton rows={2} label="Cargando lista" />
          <EmptyState
            title="Todavía no hay conteos"
            description="Cuando envíes el primero, aparecerá aquí."
            action={{ label: 'Ir al conteo', onClick: () => undefined }}
          />
          <ErrorState message="No se pudo cargar la lista." onRetry={() => undefined} />
        </section>

        <Dialog
          open={dialogOpen}
          title="Descartar cambios"
          onClose={() => setDialogOpen(false)}
          destructive
          secondaryAction={{ label: 'Seguir editando', onClick: () => setDialogOpen(false) }}
          primaryAction={{ label: 'Descartar cambios', onClick: () => setDialogOpen(false) }}
        >
          <Field
            id="dialog-motivo"
            label="Motivo"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <p>Hay cambios sin guardar.</p>
        </Dialog>

        <div className="fixed inset-x-0 bottom-0 z-20 mx-auto max-w-4xl border-t border-border bg-sal">
          <TabBar
            items={[
              {
                to: '/dev/marca',
                end: true,
                label: 'Conteo',
                icon: <List size={ICON_TAB} strokeWidth={ICON_STROKE} aria-hidden="true" />,
              },
              {
                to: '/historial',
                label: 'Historial',
                icon: <Clock size={ICON_TAB} strokeWidth={ICON_STROKE} aria-hidden="true" />,
              },
              {
                to: '/recetas',
                label: 'Recetas',
                icon: <BookOpen size={ICON_TAB} strokeWidth={ICON_STROKE} aria-hidden="true" />,
              },
              {
                to: '/admin',
                label: 'Admin',
                icon: <Settings size={ICON_GEAR} strokeWidth={ICON_STROKE} aria-hidden="true" />,
              },
            ]}
          />
        </div>
      </div>
    </div>
  );
}
