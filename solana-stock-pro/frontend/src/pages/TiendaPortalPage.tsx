import { Link } from 'react-router-dom';

export default function TiendaPortalPage() {
  return (
    <div className="space-y-5 max-w-lg">
      <div>
        <h1 className="text-page text-text">Conteo y operaciones</h1>
        <p className="text-secondary text-text-muted mt-1 leading-relaxed">
          Consulta stock, registra mermas y continúa el conteo abierto.
        </p>
      </div>
      <div className="grid gap-3">
        <Link
          to="/tienda/stock"
          className="rounded-xl border border-border bg-sal px-4 py-3 shadow-card hover:bg-alpha-teja-4 transition-colors"
        >
          <span className="block font-semibold text-text">Stock</span>
          <span className="block text-secondary text-text-muted mt-0.5">Niveles y movimientos</span>
        </Link>
        <Link
          to="/tienda/stock/conteo"
          className="rounded-xl border border-border bg-sal px-4 py-3 shadow-card hover:bg-alpha-teja-4 transition-colors"
        >
          <span className="block font-semibold text-text">Conteo</span>
          <span className="block text-secondary text-text-muted mt-0.5">Contar productos en tienda</span>
        </Link>
        <Link
          to="/tienda/stock/merma"
          className="rounded-xl border border-border bg-sal px-4 py-3 shadow-card hover:bg-alpha-teja-4 transition-colors"
        >
          <span className="block font-semibold text-text">Registrar merma</span>
          <span className="block text-secondary text-text-muted mt-0.5">Caducado, roto u otro</span>
        </Link>
        <Link
          to="/tienda/guias"
          className="rounded-xl border border-border bg-sal px-4 py-3 shadow-card hover:bg-alpha-teja-4 transition-colors"
        >
          <span className="block font-semibold text-text">Recetas y guías</span>
          <span className="block text-secondary text-text-muted mt-0.5">Las recetas que ya están publicadas</span>
        </Link>
      </div>
    </div>
  );
}
