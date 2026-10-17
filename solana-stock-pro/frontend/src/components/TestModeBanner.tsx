import { useAuth } from '../auth/AuthContext';

/** Fixed strip when AUTH_TEST_MODE is on (sol surface + text token per BRAND.md). */
export function TestModeBanner() {
  const { policy } = useAuth();
  if (!policy.testMode) return null;

  return (
    <div className="sticky top-0 z-[60] w-full border-b border-border bg-sol px-4 py-2.5 text-center shadow-card" role="status">
      <p className="text-sm font-bold text-text tracking-tight">
        MODO PRUEBA — todas las contraseñas son 0000. No usar con datos reales.
      </p>
    </div>
  );
}
