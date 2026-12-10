import { FormEvent, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { authApi, userFacingApiError} from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { SolanaButton } from '../components/SolanaButton';
import { SolanaLogo } from '../components/SolanaLogo';
import { canAccessAdmin } from '../auth/access';

export default function LoginPage() {
  const nav = useNavigate();
  const { refresh } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      const { user } = await authApi.login({ email, password });
      await refresh();
      // Admins land on the Panel; the Tienda account on Conteo.
      nav(canAccessAdmin(user) && !user.passwordResetRequired ? '/panel' : '/', { replace: true });
    } catch (ex) {
      setErr(userFacingApiError(ex, 'Error de acceso'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4 py-10 bg-harina">
      <div className="w-full max-w-md">
        <div className="flex justify-center mb-2">
          <SolanaLogo />
        </div>
        <p className="text-center text-text-muted text-sm mb-8">Stock: acceso interno</p>

        <div className="card">
          <h1 className="text-lg font-semibold text-text mb-1">Iniciar sesión</h1>
          <p className="text-xs text-text-muted mb-6">Credenciales asignadas por administración.</p>

          <form onSubmit={onSubmit} className="space-y-4">
            <div>
              <label className="lbl">Correo</label>
              <input
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={`inp ${err ? 'inp--invalid' : ''}`}
              />
            </div>
            <div>
              <label className="lbl">Contraseña</label>
              <input
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="inp"
              />
            </div>
            {err && (
              <p className="toast toast--error" role="alert">
                {err}
              </p>
            )}
            <SolanaButton type="submit" className="w-full" disabled={busy}>
              {busy ? 'Entrando…' : 'Entrar'}
            </SolanaButton>
          </form>
        </div>
        <p className="text-center text-[11px] text-text-faint mt-6">Uso interno del equipo Solana.</p>
      </div>
    </div>
  );
}
