import { FormEvent, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { GuideCategory, GuideListItem } from '../../api/client';
import { guidesApi } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { SolanaButton } from '../../components/SolanaButton';

type Props = { basePath: string };

export default function GuidesListPage({ basePath }: Props) {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const nav = useNavigate();
  const [guides, setGuides] = useState<GuideListItem[]>([]);
  const [categories, setCategories] = useState<GuideCategory[]>([]);
  const [q, setQ] = useState('');
  const [type, setType] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    setErr('');
    try {
      const [{ guides: list }, { categories: cats }] = await Promise.all([
        guidesApi.list({
          q: q.trim() || undefined,
          type: type || undefined,
          categoryId: categoryId || undefined,
        }),
        guidesApi.categories(),
      ]);
      setGuides(list);
      setCategories(cats);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Error al cargar guías');
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type, categoryId]);

  const filteredHint = useMemo(() => {
    if (!isAdmin) return 'Solo guías publicadas';
    return 'Incluye borradores';
  }, [isAdmin]);

  async function onSearch(e: FormEvent) {
    e.preventDefault();
    await load();
  }

  async function createGuide() {
    setBusy(true);
    setErr('');
    try {
      const { guide } = await guidesApi.create({
        title: 'Nueva guía',
        type: 'receta',
        categoryId: categoryId || categories[0]?.id || null,
      });
      nav(`${basePath}/${guide.id}`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No se pudo crear');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6 pb-8">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-serif text-solana-primary">Recetas y guías</h1>
          <p className="text-sm text-solana-muted mt-1">{filteredHint}</p>
        </div>
        {isAdmin && (
          <SolanaButton className="w-full sm:w-auto shrink-0" onClick={createGuide} disabled={busy}>
            + Nueva guía
          </SolanaButton>
        )}
      </div>

      <form onSubmit={onSearch} className="grid grid-cols-1 sm:grid-cols-4 gap-3">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar…"
          className="sm:col-span-2 rounded-xl border-2 border-solana-border px-3 py-2.5 text-sm min-h-[44px] bg-white text-solana-primary focus:outline-none focus:border-solana-terracotta"
        />
        <select
          value={type}
          onChange={(e) => setType(e.target.value)}
          className="rounded-xl border-2 border-solana-border px-3 py-2.5 text-sm min-h-[44px] bg-white text-solana-primary"
        >
          <option value="">Todos los tipos</option>
          <option value="receta">Recetas</option>
          <option value="procedimiento">Procedimientos</option>
        </select>
        <select
          value={categoryId}
          onChange={(e) => setCategoryId(e.target.value)}
          className="rounded-xl border-2 border-solana-border px-3 py-2.5 text-sm min-h-[44px] bg-white text-solana-primary"
        >
          <option value="">Todas las categorías</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <SolanaButton type="submit" variant="secondary" className="sm:col-span-4 sm:w-auto">
          Filtrar
        </SolanaButton>
      </form>

      {err && <p className="text-sm text-red-700 bg-red-50 border border-red-100 rounded-lg px-3 py-2">{err}</p>}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {guides.map((g) => (
          <Link
            key={g.id}
            to={`${basePath}/${g.slug || g.id}`}
            className="rounded-2xl border border-solana-border bg-white overflow-hidden shadow-soft hover:shadow-floating transition-shadow flex flex-col"
          >
            <div className="aspect-[16/10] bg-solana-light overflow-hidden">
              {g.coverImageUrl ? (
                <img src={g.coverImageUrl} alt="" className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-solana-muted text-sm">Sin portada</div>
              )}
            </div>
            <div className="p-4 space-y-2 flex-1">
              <div className="flex flex-wrap gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full bg-solana-light text-solana-primary border border-solana-border/60">
                  {g.type === 'receta' ? 'Receta' : 'Procedimiento'}
                </span>
                {isAdmin && !g.isPublished && (
                  <span className="text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full bg-amber-50 text-amber-900 border border-amber-200">
                    Borrador
                  </span>
                )}
              </div>
              <h2 className="font-serif text-lg text-solana-primary leading-snug">{g.title}</h2>
              <p className="text-sm text-solana-muted line-clamp-2">{g.summary || 'Sin resumen'}</p>
              {g.category && <p className="text-xs text-solana-violet font-semibold">{g.category.name}</p>}
            </div>
          </Link>
        ))}
      </div>

      {guides.length === 0 && !err && (
        <p className="text-center text-sm text-solana-muted py-10">No hay guías con estos filtros.</p>
      )}
    </div>
  );
}
