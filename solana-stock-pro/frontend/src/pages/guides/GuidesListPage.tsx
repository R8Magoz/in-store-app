import { FormEvent, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { GuideCategory, GuideListItem } from '../../api/client';
import { guidesApi, userFacingApiError} from '../../api/client';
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
      setErr(userFacingApiError(e, 'Error al cargar guías'));
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type, categoryId]);

  const visible = useMemo(() => {
    if (!isAdmin || status === 'all') return guides;
    if (status === 'draft') return guides.filter((g) => !g.isPublished);
    return guides.filter((g) => g.isPublished);
  }, [guides, isAdmin, status]);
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
      setErr(userFacingApiError(e, 'No se pudo crear'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6 pb-8">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="text-page text-text">Recetas</h1>
          <p className="text-body text-text-muted mt-1">Preparaciones de la tienda.</p>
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
          aria-label="Familia"
          value={categoryId}
          onChange={(e) => setCategoryId(e.target.value)}
          className="inp"
        >
          <option value="">Todas las familias</option>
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

      {err && (
        <p className="text-body text-rejected-text" role="alert">
          {err}
        </p>
      )}

      <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {visible.map((g) => (
          <li key={g.id}>
            <Link to={`${basePath}/${g.slug || g.id}`} className="card !p-0 overflow-hidden flex flex-col min-h-12">
              {g.coverImageUrl ? (
                <img src={g.coverImageUrl} alt="" className="h-36 w-full object-cover" />
              ) : (
                <span className="h-36 w-full bg-surface-warm inline-flex items-center justify-center text-kpi text-text-muted">
                  {g.title.slice(0, 1).toUpperCase()}
                </span>
              )}
              <span className="p-3">
                <span className="block text-body font-semibold text-text">{g.title}</span>
                <span className="block text-secondary text-text-muted mt-1">
                  {g.prepMinutes ? `${g.prepMinutes} min` : 'Sin tiempo de preparación'}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>

      {visible.length === 0 && !err && (
        <p className="text-center text-secondary text-text-muted py-10">
          {isAdmin ? 'No hay guías con estos filtros.' : 'Todavía no hay recetas publicadas.'}
        </p>
      )}
    </div>
  );
}
