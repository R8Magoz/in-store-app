import { Link } from 'react-router-dom';

export default function AdminHome() {
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl md:text-3xl font-serif text-solana-primary">Dashboard</h1>
        <p className="text-solana-muted text-sm max-w-2xl mt-1 leading-relaxed">
          Resumen del área de administración. Gestiona el acceso del equipo en{' '}
          <Link to="/admin/usuarios" className="text-solana-terracotta font-semibold underline-offset-2 hover:underline">
            Usuarios
          </Link>
          . Los módulos de catálogo, pedidos y registros se irán enlazando desde el menú superior.
        </p>
      </div>
      <div className="rounded-2xl border border-solana-border bg-white p-5 shadow-soft max-w-md">
        <p className="text-sm font-bold text-solana-primary mb-1">Operativo</p>
        <p className="text-xs text-solana-muted leading-relaxed">
          Misma línea visual SOLANA: cálida, clara y lista para el día a día en tienda.
        </p>
      </div>
    </div>
  );
}
