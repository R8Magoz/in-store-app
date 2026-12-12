import { FormEvent, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { authApi, userFacingApiError} from '../api/client';
import { canAccessAdmin } from '../auth/access';
import { useAuth } from '../auth/AuthContext';
import { Button } from '../components/Button';
import { Field } from '../components/Field';

/**
 * Admin tab: the Tienda account gets the Modo encargado form (admin email and password);
 * once elevated, and for admin accounts straight away, it opens Control de stock.
 */
export default function AdminHub() {
  const { user, setUser } = useAuth();
  const officeAccess = canAccessAdmin(user);
  const [elevateEmail, setElevateEmail] = useState('');
  const [elevatePassword, setElevatePassword] = useState('');
  const [elevateErr, setElevateErr] = useState('');
  const [elevateBusy, setElevateBusy] = useState(false);

  if (officeAccess) {
    return <Navigate to="/admin/control" replace />;
  }

  async function onElevate(e: FormEvent) {
    e.preventDefault();
    setElevateErr('');
    setElevateBusy(true);
    try {
      const { user: next } = await authApi.elevate({ email: elevateEmail, password: elevatePassword });
      setUser(next);
      setElevatePassword('');
    } catch (ex) {
      setElevateErr(userFacingApiError(ex, 'No se pudo abrir el modo encargado'));
    } finally {
      setElevateBusy(false);
    }
  }

  return (
    <div className="space-y-6 max-w-lg">
      <form className="card space-y-3" onSubmit={onElevate}>
        <h1 className="text-page text-text">Modo encargado</h1>
        <p className="text-body text-text-muted">
          Introduce la cuenta de un administrador. La sesión de la tienda no se cierra. Tras 10 minutos sin
          actividad de encargado, vuelves a la tienda.
        </p>
        <Field
          id="encargado-email"
          label="Correo del encargado"
          type="email"
          autoComplete="username"
          required
          value={elevateEmail}
          onChange={(e) => setElevateEmail(e.target.value)}
        />
        <Field
          id="encargado-clave"
          label="Contraseña"
          type="password"
          autoComplete="current-password"
          required
          value={elevatePassword}
          onChange={(e) => setElevatePassword(e.target.value)}
        />
        {elevateErr && (
          <p className="text-body text-rejected-text" role="alert">
            {elevateErr}
          </p>
        )}
        <Button type="submit" loading={elevateBusy}>
          Entrar como encargado
        </Button>
      </form>
    </div>
  );
}
