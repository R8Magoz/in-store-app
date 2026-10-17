import { SolanaButton } from '../../components/SolanaButton';
import { SolanaLogo } from '../../components/SolanaLogo';

const swatches: { name: string; cls: string; note: string }[] = [
  { name: 'oliva', cls: 'bg-oliva', note: 'Acento positivo' },
  { name: 'azulejo', cls: 'bg-azulejo', note: 'Secundario / info' },
  { name: 'teja', cls: 'bg-teja', note: 'Acción principal' },
  { name: 'sol', cls: 'bg-sol', note: 'Aviso / destaque' },
  { name: 'harina', cls: 'bg-harina border border-border', note: 'Fondo de página' },
  { name: 'sal', cls: 'bg-sal border border-border', note: 'Tarjetas' },
  { name: 'text', cls: 'bg-text', note: 'Gris oscuro' },
  { name: 'text-muted', cls: 'bg-text-muted', note: 'Secundario' },
  { name: 'text-faint', cls: 'bg-text-faint', note: 'Terciario' },
  { name: 'border', cls: 'bg-border', note: 'Bordes' },
  { name: 'surface-warm', cls: 'bg-surface-warm', note: 'Superficie cálida' },
];

export default function BrandKitPage() {
  return (
    <div className="min-h-screen bg-harina text-text px-4 py-8">
      <div className="max-w-4xl mx-auto space-y-10">
        <header className="space-y-2">
          <h1 className="text-2xl font-semibold">Guía de marca — Solana Stock</h1>
          <p className="text-sm text-text-muted">
            Solo desarrollo. Compara con docs/BRAND.md y solana-auth.
          </p>
        </header>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Paleta</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
            {swatches.map((s) => (
              <div key={s.name} className="card !p-3 space-y-2">
                <div className={`h-14 rounded-[7px] ${s.cls}`} />
                <p className="text-xs font-semibold">{s.name}</p>
                <p className="text-[11px] text-text-muted">{s.note}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Logo (solo sal / sol / oliva)</h2>
          <div className="flex flex-wrap gap-4 items-center">
            <div className="card flex flex-col items-center gap-2">
              <SolanaLogo surface="sal" />
              <span className="text-[11px] text-text-muted">sal</span>
            </div>
            <div className="card flex flex-col items-center gap-2 !bg-sol">
              <SolanaLogo surface="sol" />
              <span className="text-[11px] text-text-muted">sol</span>
            </div>
            <div className="card flex flex-col items-center gap-2 !bg-oliva">
              <SolanaLogo surface="oliva" />
              <span className="text-[11px] text-text-muted">oliva</span>
            </div>
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Formulario</h2>
          <div className="card max-w-md space-y-3">
            <div>
              <label className="lbl">Correo</label>
              <input className="inp" defaultValue="ejemplo@solana.test" />
            </div>
            <div>
              <label className="lbl">Inválido</label>
              <input className="inp inp--invalid" defaultValue="corto" />
            </div>
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Botones</h2>
          <div className="flex flex-wrap gap-2">
            <SolanaButton>Primario</SolanaButton>
            <SolanaButton variant="secondary">Secundario</SolanaButton>
            <SolanaButton variant="accent">Acento</SolanaButton>
            <SolanaButton variant="danger">Peligro</SolanaButton>
            <SolanaButton variant="sm">Pequeño</SolanaButton>
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Estados</h2>
          <div className="flex flex-wrap gap-2">
            <span className="badge badge--approved">Aprobado</span>
            <span className="badge badge--pending">Pendiente</span>
            <span className="badge badge--rejected">Rechazado</span>
          </div>
          <div className="space-y-2 max-w-md">
            <div className="toast toast--success">Toast éxito</div>
            <div className="toast toast--error">Toast error</div>
            <div className="toast toast--warning">Toast aviso</div>
            <div className="toast toast--info">Toast info</div>
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Fila hover</h2>
          <ul className="card !p-0 overflow-hidden divide-y divide-border">
            <li className="row-hover px-4 py-3 text-sm">Fila 1</li>
            <li className="row-hover px-4 py-3 text-sm">Fila 2</li>
            <li className="row-hover px-4 py-3 text-sm">Fila 3</li>
          </ul>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Modal (estático)</h2>
          <div className="relative rounded-[12px] border border-border bg-surface-warm p-6">
            <div className="modal-panel mx-auto shadow-card">
              <p className="font-semibold mb-2">Panel modal</p>
              <p className="text-xs text-text-muted mb-4">Radio 12px, ancho máx. 420px.</p>
              <div className="flex justify-end gap-2">
                <SolanaButton variant="secondary">Cancelar</SolanaButton>
                <SolanaButton>Confirmar</SolanaButton>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
