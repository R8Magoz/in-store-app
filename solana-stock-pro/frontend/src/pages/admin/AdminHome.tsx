import { Link } from 'react-router-dom';

export default function AdminHome() {
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl md:text-3xl font-semibold text-text">Inicio</h1>
        <p className="text-text-muted text-sm max-w-2xl mt-1 leading-relaxed">
          Área de administración. Gestiona quién entra en{' '}
          <Link to="/admin/usuarios" className="text-teja font-semibold underline-offset-2 hover:underline">
            Usuarios
          </Link>
          . Catálogo, pedidos e historiales se enlazan desde el menú.
        </p>
      </div>
      <div className="card max-w-md">
        <p className="text-sm font-semibold text-text mb-1">Operativo</p>
        <p className="text-xs text-text-muted leading-relaxed">
          Desde aquí controlas el acceso del equipo y abres los módulos de stock cuando estén listos.
        </p>
      </div>
    </div>
  );
}
