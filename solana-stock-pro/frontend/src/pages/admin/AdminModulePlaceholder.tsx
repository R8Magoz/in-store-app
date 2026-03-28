import { Link } from 'react-router-dom';

type Props = {
  title: string;
  description?: string;
};

export default function AdminModulePlaceholder({ title, description }: Props) {
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl md:text-3xl font-serif text-solana-primary">{title}</h1>
        <p className="text-sm text-solana-muted mt-1 max-w-xl">
          {description ??
            'Este módulo se conectará con el inventario y compras en una entrega posterior. Mientras tanto, el acceso y los usuarios ya están operativos desde el panel.'}
        </p>
      </div>
      <div className="rounded-2xl border border-solana-border bg-white p-6 shadow-soft max-w-md">
        <p className="text-xs font-bold uppercase tracking-wide text-solana-terracotta mb-1">Próximamente</p>
        <p className="text-sm text-solana-primary leading-relaxed">
          Seguimos la misma línea visual SOLANA: cálida, clara y operativa.
        </p>
        <Link
          to="/admin/usuarios"
          className="inline-block mt-4 text-sm font-semibold text-solana-terracotta hover:underline underline-offset-2"
        >
          Ir a Usuarios →
        </Link>
      </div>
    </div>
  );
}
