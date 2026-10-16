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
      <p className="text-sm font-bold text-amber-950 tracking-tight">
        MODO PRUEBA — todas las contraseñas son 0000. No usar con datos reales.
      </p>
    </div>
  );
}
