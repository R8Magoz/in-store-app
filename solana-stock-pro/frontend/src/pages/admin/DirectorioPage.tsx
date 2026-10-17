import { useCallback, useEffect, useState } from 'react';
import type { Supplier } from '../../api/client';
import { catalogueApi } from '../../api/client';
import { SolanaButton } from '../../components/SolanaButton';

type SupplierCard = Supplier & {
  products: { id: string; name: string; isActive: boolean; isPreferred: boolean }[];
};

export default function DirectorioPage() {
  const [cards, setCards] = useState<SupplierCard[]>([]);
  const [err, setErr] = useState('');
  const [copied, setCopied] = useState('');

  const load = useCallback(async () => {
    setErr('');
    try {
      const { suppliers } = await catalogueApi.suppliers();
      const detailed = await Promise.all(
        suppliers.map(async (s) => {
          const { supplier, products } = await catalogueApi.getSupplier(s.id);
          return { ...supplier, products };
        }),
      );
      setCards(detailed);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No se pudo cargar el directorio');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(''), 2000);
    return () => clearTimeout(t);
  }, [copied]);

  async function copyText(label: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
    } catch {
      setErr('No se pudo copiar al portapapeles');
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl md:text-3xl text-text">Directorio</h1>
        <p className="text-sm text-text-muted mt-1">
          Contactos de proveedores y productos que suministran.
        </p>
      </div>

      {err && <p className="text-sm text-rejected-text">{err}</p>}
      {copied && <p className="text-sm text-approved-text">Copiado: {copied}</p>}

      {cards.length === 0 && !err ? (
        <p className="text-sm text-text-muted py-8">No hay proveedores activos.</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {cards.map((s) => (
            <article
              key={s.id}
              className="rounded-xl border border-border bg-sal p-4 shadow-card space-y-3"
            >
              <div>
                <h2 className="text-lg font-semibold text-text">{s.name}</h2>
                {s.contactName ? (
                  <p className="text-sm text-text-muted mt-0.5">{s.contactName}</p>
                ) : null}
              </div>

              <div className="flex flex-wrap gap-2">
                {s.phone ? (
                  <SolanaButton
                    type="button"
                    variant="secondary"
                    className="!text-xs"
                    onClick={() => copyText(s.phone!, s.phone!)}
                  >
                    Tel. {s.phone}
                  </SolanaButton>
                ) : null}
                {s.email ? (
                  <SolanaButton
                    type="button"
                    variant="secondary"
                    className="!text-xs"
                    onClick={() => copyText(s.email!, s.email!)}
                  >
                    {s.email}
                  </SolanaButton>
                ) : null}
              </div>

              {s.orderNotes ? (
                <p className="text-xs text-text-muted leading-relaxed">{s.orderNotes}</p>
              ) : null}

              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-text-muted mb-1">
                  Productos
                </p>
                {s.products.length === 0 ? (
                  <p className="text-sm text-text-faint">Sin productos vinculados.</p>
                ) : (
                  <ul className="text-sm text-text space-y-1">
                    {s.products
                      .filter((p) => p.isActive)
                      .map((p) => (
                        <li key={p.id}>
                          {p.name}
                          {p.isPreferred ? (
                            <span className="text-text-muted"> · preferido</span>
                          ) : null}
                        </li>
                      ))}
                  </ul>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
