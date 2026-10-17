import { Link } from 'react-router-dom';

type Props = {
  title: string;
  description?: string;
};

export default function AdminModulePlaceholder({ title, description }: Props) {
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl md:text-3xl text-text">{title}</h1>
        <p className="text-sm text-text-muted mt-1 max-w-xl">
          {description ??
            'Este módulo se conectará con el inventario y compras en una entrega posterior. Mientras tanto, el acceso y los usuarios ya están operativos desde el panel.'}
        </p>
      </div>
      <div className="card max-w-md">
        <p className="text-xs font-bold uppercase tracking-wide text-teja mb-1">Próximamente</p>
        <p className="text-sm text-text leading-relaxed">
          Este espacio se completará con el módulo de stock. Mientras, gestiona usuarios desde el menú.
        </p>
        <Link
          to="/admin/usuarios"
          className="inline-block mt-4 text-sm font-semibold text-teja hover:underline underline-offset-2"
        >
          Ir a Usuarios →
        </Link>
      </div>
    </div>
  );
}
