import { useAuth } from '../auth/AuthContext';

/** Fixed amber strip when AUTH_TEST_MODE is on (uses Tailwind amber / pending tokens). */
export function TestModeBanner() {
  const { policy } = useAuth();
  if (!policy.testMode) return null;

  return (
    <div
      className="sticky top-0 z-[60] w-full border-b border-amber-500/70 bg-amber-50 px-4 py-2.5 text-center shadow-sm"
      role="status"
    >
      <p className="text-secondary font-bold text-amber-950 tracking-tight">
        Modo prueba. Las cuentas de tablet tienda creadas sin contraseña usan 0000 y piden cambiarla al entrar. No uses datos reales.
      </p>
    </div>
  );
}
