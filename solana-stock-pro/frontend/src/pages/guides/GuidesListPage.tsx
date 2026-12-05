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
  const [status, setStatus] = useState<'all' | 'draft' | 'published'>('all');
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

  const pending = useMemo(() => guides.filter((g) => !g.isPublished).length, [guides]);
  const visible = useMemo(() => {
    if (!isAdmin || status === 'all') return guides;
    if (status === 'draft') return guides.filter((g) => !g.isPublished);
    return guides.filter((g) => g.isPublished);
  }, [guides, isAdmin, status]);
  const groups = useMemo(() => {
    const order: string[] = [];
    const byName = new Map<string, GuideListItem[]>();
    for (const guide of visible) {
      const name = guide.category?.name || 'Sin categoría';
      if (!byName.has(name)) {
        byName.set(name, []);
        order.push(name);
      }
      byName.get(name)!.push(guide);
    }
    return order.map((name) => ({ name, guides: byName.get(name)! }));
  }, [visible]);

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
          <h1 className="text-2xl md:text-3xl text-text">Recetas y guías</h1>
          <p className="text-sm text-text-muted mt-1">
            {isAdmin
              ? pending
                ? `${pending} por revisar. Publicar las deja ver en tienda.`
                : 'Todas publicadas. La tienda ve las mismas.'
              : 'Recetas publicadas para el servicio.'}
          </p>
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
          className="inp"
        />
        <select
          value={type}
          onChange={(e) => setType(e.target.value)}
          className="inp"
        >
          <option value="">Todos los tipos</option>
          <option value="receta">Recetas</option>
          <option value="procedimiento">Procedimientos</option>
        </select>
        <select
          value={categoryId}
          onChange={(e) => setCategoryId(e.target.value)}
          className="inp"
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

      {isAdmin && (
        <div className="flex flex-wrap gap-2">
          {(
            [
              ['all', 'Todas'],
              ['draft', 'Por revisar'],
              ['published', 'Publicadas'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setStatus(id)}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold border ${
                status === id ? 'bg-teja text-white border-transparent' : 'bg-sal text-text border-border'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {err && <p className="text-sm toast toast--error rounded-lg px-3 py-2">{err}</p>}

      <div className="space-y-6">
        {groups.map((group) => (
          <section key={group.name} className="space-y-2">
            <h2 className="text-sm font-bold uppercase tracking-wide text-azulejo">{group.name}</h2>
            <ul className="card !p-0 divide-y divide-border-light overflow-hidden">
              {group.guides.map((g) => (
                <li key={g.id}>
                  <Link
                    to={`${basePath}/${g.slug || g.id}`}
                    className="flex items-start justify-between gap-3 px-4 py-3 hover:bg-alpha-teja-4"
                  >
                    <span className="min-w-0">
                      <span className="block text-base text-text">{g.title}</span>
                      <span className="block text-sm text-text-muted line-clamp-1 mt-0.5">
                        {g.summary || 'Sin resumen'}
                      </span>
                    </span>
                    {isAdmin && !g.isPublished && (
                      <span className="shrink-0 text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full bg-amber-50 text-amber-900 border border-amber-200">
                        Borrador
                      </span>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      {visible.length === 0 && !err && (
        <p className="text-center text-sm text-text-muted py-10">
          {isAdmin ? 'No hay guías con estos filtros.' : 'Todavía no hay recetas publicadas.'}
        </p>
      )}
    </div>
  );
}
