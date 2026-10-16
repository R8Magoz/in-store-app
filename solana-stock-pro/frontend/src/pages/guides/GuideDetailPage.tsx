import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useBlocker, useParams } from 'react-router-dom';
import type { Guide, GuideIngredient, GuideStep, GuideVideo, Unit } from '../../api/client';
import { ApiError, catalogueApi, guidesApi, videosApi } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { EditableNumber } from '../../components/EditableNumber';
import { EditableSelect } from '../../components/EditableSelect';
import { EditableText } from '../../components/EditableText';
import { EditModeBar } from '../../components/EditModeBar';
import { SolanaButton } from '../../components/SolanaButton';
import { VideoEmbed } from '../../components/VideoEmbed';

type Props = { basePath: string };

type Draft = Guide & { videoIds: string[] };

function cloneGuide(g: Guide): Draft {
  return {
    ...g,
    ingredients: g.ingredients.map((i) => ({ ...i })),
    steps: g.steps.map((s) => ({ ...s })),
    videos: g.videos.map((v) => ({ ...v })),
    videoIds: g.videos.map((v) => v.id),
  };
}

export default function GuideDetailPage({ basePath }: Props) {
  const { idOrSlug = '' } = useParams();
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [guide, setGuide] = useState<Guide | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [editing, setEditing] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [units, setUnits] = useState<Unit[]>([]);
  const [categories, setCategories] = useState<{ id: string; name: string }[]>([]);
  const [err, setErr] = useState('');
  const [toast, setToast] = useState('');
  const [saving, setSaving] = useState(false);
  const [mobileStep, setMobileStep] = useState(0);
  const [portions, setPortions] = useState(1);
  const [productQ, setProductQ] = useState('');
  const [productHits, setProductHits] = useState<{ id: string; name: string }[]>([]);
  const [pasteUrl, setPasteUrl] = useState('');
  const [stepPasteUrl, setStepPasteUrl] = useState<Record<number, string>>({});

  const blocker = useBlocker(editing && dirty);

  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    const ok = window.confirm('Hay cambios sin guardar. ¿Salir y descartarlos?');
    if (ok) blocker.proceed();
    else blocker.reset();
  }, [blocker]);

  useEffect(() => {
    if (!editing || !dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [editing, dirty]);

  const load = useCallback(async () => {
    setErr('');
    try {
      const [{ guide: g }, { units: u }, { categories: c }] = await Promise.all([
        guidesApi.get(idOrSlug),
        catalogueApi.units(),
        guidesApi.categories(),
      ]);
      setGuide(g);
      setDraft(cloneGuide(g));
      setUnits(u);
      setCategories(c);
      setPortions(1);
      setMobileStep(0);
      setEditing(false);
      setDirty(false);
    } catch (e) {
      setGuide(null);
      setDraft(null);
      setErr(e instanceof Error ? e.message : 'No se pudo cargar');
    }
  }, [idOrSlug]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 2800);
    return () => clearTimeout(t);
  }, [toast]);

  function touch(updater: (d: Draft) => Draft) {
    setDraft((prev) => (prev ? updater(prev) : prev));
    setDirty(true);
  }

  const yieldBase = draft?.yieldQty && draft.yieldQty > 0 ? draft.yieldQty : null;
  const scale = yieldBase ? portions / yieldBase : 1;

  const unitOptions = useMemo(
    () => units.map((u) => ({ value: u.id, label: `${u.name} (${u.abrev})` })),
    [units],
  );

  async function searchProducts(q: string) {
    setProductQ(q);
    if (!q.trim()) {
      setProductHits([]);
      return;
    }
    try {
      const { products } = await catalogueApi.products(q.trim());
      setProductHits(products);
    } catch {
      setProductHits([]);
    }
  }

  async function addVideoFromUrl(url: string, forStepIndex?: number) {
    setErr('');
    try {
      const { video } = await videosApi.createFromUrl({ url });
      touch((d) => {
        const videos = d.videos.some((v) => v.id === video.id) ? d.videos : [...d.videos, video];
        const videoIds = d.videoIds.includes(video.id) ? d.videoIds : [...d.videoIds, video.id];
        if (forStepIndex === undefined) {
          return { ...d, videos, videoIds };
        }
        const steps = d.steps.map((s, i) =>
          i === forStepIndex ? { ...s, videoId: video.id, video } : s,
        );
        return { ...d, videos, videoIds, steps };
      });
      setPasteUrl('');
      if (forStepIndex !== undefined) {
        setStepPasteUrl((p) => ({ ...p, [forStepIndex]: '' }));
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No se pudo añadir el vídeo');
    }
  }

  function startEdit() {
    if (!guide) return;
    setDraft(cloneGuide(guide));
    setEditing(true);
    setDirty(false);
    setErr('');
  }

  function cancelEdit() {
    if (dirty && !window.confirm('¿Descartar los cambios?')) return;
    if (guide) setDraft(cloneGuide(guide));
    setEditing(false);
    setDirty(false);
    setErr('');
  }

  async function save() {
    if (!draft) return;
    setSaving(true);
    setErr('');
    try {
      const body = {
        version: draft.version,
        type: draft.type,
        title: draft.title,
        slug: draft.slug,
        summary: draft.summary,
        coverImageUrl: draft.coverImageUrl || null,
        prepMinutes: draft.prepMinutes,
        yieldQty: draft.yieldQty,
        yieldUnitId: draft.yieldUnitId || null,
        categoryId: draft.categoryId || null,
        isPublished: draft.isPublished,
        ingredients: draft.ingredients.map((i, idx) => ({
          productId: i.productId || null,
          freeTextName: i.freeTextName || null,
          quantity: i.quantity,
          unitId: i.unitId || null,
          notes: i.notes || '',
          sortOrder: idx,
        })),
        steps: draft.steps.map((s) => ({
          instruction: s.instruction,
          tip: s.tip || '',
          timerSeconds: s.timerSeconds,
          videoId: s.videoId || null,
        })),
        videoIds: draft.videoIds,
      };
      const { guide: saved } = await guidesApi.save(draft.id, body);
      setGuide(saved);
      setDraft(cloneGuide(saved));
      setEditing(false);
      setDirty(false);
      setToast('Guía guardada');
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        setErr(e.message);
        // keep edits on screen
      } else {
        setErr(e instanceof Error ? e.message : 'Error al guardar');
      }
    } finally {
      setSaving(false);
    }
  }

  function addIngredient(kind: 'product' | 'free', product?: { id: string; name: string }) {
    touch((d) => {
      const next: GuideIngredient = {
        quantity: 1,
        unitId: units[0]?.id || null,
        sortOrder: d.ingredients.length,
        notes: '',
        productId: kind === 'product' ? product?.id || null : null,
        productName: kind === 'product' ? product?.name || null : null,
        freeTextName: kind === 'free' ? 'Nuevo ingrediente' : null,
      };
      return { ...d, ingredients: [...d.ingredients, next] };
    });
    setProductHits([]);
    setProductQ('');
  }

  function moveStep(index: number, dir: -1 | 1) {
    touch((d) => {
      const steps = [...d.steps];
      const j = index + dir;
      if (j < 0 || j >= steps.length) return d;
      const tmp = steps[index];
      steps[index] = steps[j];
      steps[j] = tmp;
      return {
        ...d,
        steps: steps.map((s, i) => ({ ...s, stepNumber: i + 1 })),
      };
    });
  }

  if (err && !draft) {
    return (
      <div className="space-y-4">
        <Link to={basePath} className="text-sm font-semibold text-solana-terracotta hover:underline">
          ← Volver al listado
        </Link>
        <p className="text-red-700 text-sm">{err}</p>
      </div>
    );
  }

  if (!draft) {
    return <p className="text-sm text-solana-muted">Cargando guía…</p>;
  }

  const steps = draft.steps;

  return (
    <div className={`space-y-6 ${editing ? 'pb-28' : 'pb-8'}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <Link to={basePath} className="text-sm font-semibold text-solana-terracotta hover:underline">
          ← Volver al listado
        </Link>
        {isAdmin && !editing && (
          <SolanaButton variant="secondary" onClick={startEdit} className="!gap-1.5">
            <span aria-hidden>✎</span> Editar
          </SolanaButton>
        )}
      </div>

      {toast && (
        <div className="rounded-xl bg-solana-primary text-white px-4 py-2 text-sm font-semibold shadow-floating">
          {toast}
        </div>
      )}
      {err && <p className="text-sm text-red-700 bg-red-50 border border-red-100 rounded-lg px-3 py-2">{err}</p>}

      <div className="rounded-2xl border border-solana-border bg-white overflow-hidden shadow-soft">
        <div className="aspect-[21/9] bg-solana-light">
          {draft.coverImageUrl ? (
            <img src={draft.coverImageUrl} alt="" className="w-full h-full object-cover" />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-solana-muted text-sm">Sin portada</div>
          )}
        </div>
        <div className="p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap gap-2 items-center">
            <EditableSelect
              editing={editing}
              value={draft.type}
              onChange={(v) => touch((d) => ({ ...d, type: v as 'receta' | 'procedimiento' }))}
              options={[
                { value: 'receta', label: 'Receta' },
                { value: 'procedimiento', label: 'Procedimiento' },
              ]}
              className="!w-auto text-[11px] font-bold uppercase"
            />
            {editing ? (
              <label className="inline-flex items-center gap-2 text-sm font-semibold text-solana-primary">
                <input
                  type="checkbox"
                  checked={draft.isPublished}
                  onChange={(e) => touch((d) => ({ ...d, isPublished: e.target.checked }))}
                />
                Publicado
              </label>
            ) : (
              !draft.isPublished && (
                <span className="text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full bg-amber-50 text-amber-900 border border-amber-200">
                  Borrador
                </span>
              )
            )}
          </div>

          <EditableText
            editing={editing}
            value={draft.title}
            onChange={(v) => touch((d) => ({ ...d, title: v }))}
            as="h1"
            className="text-2xl md:text-3xl font-serif text-solana-primary"
          />

          {editing && (
            <EditableText
              editing
              value={draft.coverImageUrl || ''}
              onChange={(v) => touch((d) => ({ ...d, coverImageUrl: v }))}
              placeholder="URL de portada (opcional)"
              className="text-sm"
            />
          )}

          <EditableSelect
            editing={editing}
            value={draft.categoryId || ''}
            onChange={(v) => touch((d) => ({ ...d, categoryId: v || null }))}
            options={categories.map((c) => ({ value: c.id, label: c.name }))}
            displayLabel={draft.category?.name}
            emptyLabel="Sin categoría"
            className="text-sm text-solana-violet font-semibold"
          />

          <EditableText
            editing={editing}
            value={draft.summary || ''}
            onChange={(v) => touch((d) => ({ ...d, summary: v }))}
            multiline
            className="text-sm text-solana-muted leading-relaxed"
            placeholder="Resumen"
          />

          <div className="flex flex-wrap gap-4 text-sm text-solana-primary">
            <div>
              <span className="text-[11px] font-bold uppercase text-solana-muted block">Prep.</span>
              <EditableNumber
                editing={editing}
                value={draft.prepMinutes}
                onChange={(v) => touch((d) => ({ ...d, prepMinutes: v }))}
                suffix="min"
                min={0}
              />
            </div>
            {draft.type === 'receta' && (
              <div>
                <span className="text-[11px] font-bold uppercase text-solana-muted block">Ración base</span>
                <div className="flex items-center gap-2">
                  <EditableNumber
                    editing={editing}
                    value={draft.yieldQty}
                    onChange={(v) => touch((d) => ({ ...d, yieldQty: v }))}
                    min={0}
                    step={0.1}
                  />
                  <EditableSelect
                    editing={editing}
                    value={draft.yieldUnitId || ''}
                    onChange={(v) => touch((d) => ({ ...d, yieldUnitId: v || null }))}
                    options={unitOptions}
                    displayLabel={draft.yieldUnit?.abrev}
                    emptyLabel="ud"
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Videos principales */}
      <section className="space-y-3">
        <h2 className="font-serif text-xl text-solana-primary">Vídeos</h2>
        {draft.videos.length === 0 && <p className="text-sm text-solana-muted">Sin vídeos principales.</p>}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {draft.videos.map((v) => (
            <div key={v.id} className="space-y-2">
              <VideoEmbed provider={v.provider} externalId={v.externalId} startSeconds={v.startSeconds} title={v.title} />
              <p className="text-sm font-semibold text-solana-primary">{v.title}</p>
              {editing && (
                <SolanaButton
                  variant="ghost"
                  className="!min-h-[40px] !text-xs"
                  onClick={() =>
                    touch((d) => ({
                      ...d,
                      videos: d.videos.filter((x) => x.id !== v.id),
                      videoIds: d.videoIds.filter((id) => id !== v.id),
                    }))
                  }
                >
                  Quitar
                </SolanaButton>
              )}
            </div>
          ))}
        </div>
        {editing && (
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              value={pasteUrl}
              onChange={(e) => setPasteUrl(e.target.value)}
              placeholder="Pegar enlace YouTube o Vimeo"
              className="flex-1 rounded-xl border-2 border-solana-border px-3 py-2.5 text-sm min-h-[44px]"
            />
            <SolanaButton variant="secondary" onClick={() => addVideoFromUrl(pasteUrl)} disabled={!pasteUrl.trim()}>
              Añadir vídeo
            </SolanaButton>
          </div>
        )}
      </section>

      {/* Ingredients */}
      {draft.type === 'receta' && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 className="font-serif text-xl text-solana-primary">Ingredientes</h2>
            {!editing && yieldBase && (
              <label className="text-sm text-solana-primary flex items-center gap-2">
                Porciones
                <input
                  type="number"
                  min={1}
                  step={1}
                  value={portions}
                  onChange={(e) => setPortions(Math.max(1, Number(e.target.value) || 1))}
                  className="w-20 rounded-lg border-2 border-solana-border px-2 py-1.5 min-h-[40px]"
                />
              </label>
            )}
          </div>
          <ul className="space-y-2">
            {draft.ingredients.map((ing, idx) => (
              <li key={idx} className="rounded-xl border border-solana-border bg-white px-3 py-2.5 flex flex-col sm:flex-row sm:items-center gap-2">
                {editing ? (
                  <>
                    <div className="flex-1 min-w-0 space-y-1">
                      {ing.productId ? (
                        <p className="text-sm font-semibold text-solana-primary">{ing.productName || 'Producto'}</p>
                      ) : (
                        <input
                          value={ing.freeTextName || ''}
                          onChange={(e) =>
                            touch((d) => {
                              const ingredients = [...d.ingredients];
                              ingredients[idx] = { ...ingredients[idx], freeTextName: e.target.value };
                              return { ...d, ingredients };
                            })
                          }
                          className="w-full rounded-lg border border-solana-border px-2 py-1.5 text-sm min-h-[40px]"
                        />
                      )}
                    </div>
                    <input
                      type="number"
                      step="any"
                      value={ing.quantity}
                      onChange={(e) =>
                        touch((d) => {
                          const ingredients = [...d.ingredients];
                          ingredients[idx] = { ...ingredients[idx], quantity: Number(e.target.value) || 0 };
                          return { ...d, ingredients };
                        })
                      }
                      className="w-24 rounded-lg border border-solana-border px-2 py-1.5 text-sm min-h-[40px]"
                    />
                    <select
                      value={ing.unitId || ''}
                      onChange={(e) =>
                        touch((d) => {
                          const ingredients = [...d.ingredients];
                          ingredients[idx] = { ...ingredients[idx], unitId: e.target.value || null };
                          return { ...d, ingredients };
                        })
                      }
                      className="rounded-lg border border-solana-border px-2 py-1.5 text-sm min-h-[40px]"
                    >
                      <option value="">—</option>
                      {units.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.abrev}
                        </option>
                      ))}
                    </select>
                    <SolanaButton
                      variant="ghost"
                      className="!min-h-[40px] !text-xs"
                      onClick={() =>
                        touch((d) => ({
                          ...d,
                          ingredients: d.ingredients.filter((_, i) => i !== idx),
                        }))
                      }
                    >
                      Quitar
                    </SolanaButton>
                  </>
                ) : (
                  <p className="text-sm text-solana-primary">
                    <span className="font-bold tabular-nums">
                      {formatQty((ing.quantity || 0) * scale)}
                      {ing.unit?.abrev ? ` ${ing.unit.abrev}` : ''}
                    </span>{' '}
                    {ing.productName || ing.freeTextName}
                    {ing.notes ? <span className="text-solana-muted"> — {ing.notes}</span> : null}
                  </p>
                )}
              </li>
            ))}
          </ul>
          {editing && (
            <div className="space-y-2 rounded-xl border border-dashed border-solana-border p-3">
              <SolanaButton variant="secondary" className="!text-xs" onClick={() => addIngredient('free')}>
                + Texto libre
              </SolanaButton>
              <input
                value={productQ}
                onChange={(e) => searchProducts(e.target.value)}
                placeholder="Buscar producto del catálogo…"
                className="w-full rounded-xl border-2 border-solana-border px-3 py-2 text-sm min-h-[44px]"
              />
              {productHits.length > 0 && (
                <ul className="bg-white border border-solana-border rounded-xl divide-y max-h-40 overflow-auto">
                  {productHits.map((p) => (
                    <li key={p.id}>
                      <button
                        type="button"
                        className="w-full text-left px-3 py-2 text-sm hover:bg-solana-light"
                        onClick={() => addIngredient('product', p)}
                      >
                        {p.name}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>
      )}

      {/* Steps */}
      <section className="space-y-3">
        <h2 className="font-serif text-xl text-solana-primary">Pasos</h2>

        {/* Mobile: one step */}
        <div className="md:hidden space-y-3">
          {steps[mobileStep] && (
            <StepCard
              step={steps[mobileStep]}
              index={mobileStep}
              editing={editing}
              onChange={(next) =>
                touch((d) => {
                  const copy = [...d.steps];
                  copy[mobileStep] = next;
                  return { ...d, steps: copy };
                })
              }
              onMoveUp={() => moveStep(mobileStep, -1)}
              onMoveDown={() => moveStep(mobileStep, 1)}
              onRemove={() =>
                touch((d) => ({
                  ...d,
                  steps: d.steps.filter((_, i) => i !== mobileStep).map((s, i) => ({ ...s, stepNumber: i + 1 })),
                }))
              }
              pasteUrl={stepPasteUrl[mobileStep] || ''}
              setPasteUrl={(v) => setStepPasteUrl((p) => ({ ...p, [mobileStep]: v }))}
              onAddVideo={() => addVideoFromUrl(stepPasteUrl[mobileStep] || '', mobileStep)}
            />
          )}
          <div className="flex justify-between gap-2">
            <SolanaButton
              variant="secondary"
              disabled={mobileStep <= 0}
              onClick={() => setMobileStep((s) => Math.max(0, s - 1))}
            >
              Anterior
            </SolanaButton>
            <span className="text-sm text-solana-muted self-center">
              {mobileStep + 1} / {steps.length || 1}
            </span>
            <SolanaButton
              variant="secondary"
              disabled={mobileStep >= steps.length - 1}
              onClick={() => setMobileStep((s) => Math.min(steps.length - 1, s + 1))}
            >
              Siguiente
            </SolanaButton>
          </div>
        </div>

        {/* Desktop: full list */}
        <div className="hidden md:block space-y-4">
          {steps.map((step, idx) => (
            <StepCard
              key={idx}
              step={step}
              index={idx}
              editing={editing}
              onChange={(next) =>
                touch((d) => {
                  const copy = [...d.steps];
                  copy[idx] = next;
                  return { ...d, steps: copy };
                })
              }
              onMoveUp={() => moveStep(idx, -1)}
              onMoveDown={() => moveStep(idx, 1)}
              onRemove={() =>
                touch((d) => ({
                  ...d,
                  steps: d.steps.filter((_, i) => i !== idx).map((s, i) => ({ ...s, stepNumber: i + 1 })),
                }))
              }
              pasteUrl={stepPasteUrl[idx] || ''}
              setPasteUrl={(v) => setStepPasteUrl((p) => ({ ...p, [idx]: v }))}
              onAddVideo={() => addVideoFromUrl(stepPasteUrl[idx] || '', idx)}
            />
          ))}
        </div>

        {editing && (
          <SolanaButton
            variant="secondary"
            onClick={() =>
              touch((d) => ({
                ...d,
                steps: [
                  ...d.steps,
                  { stepNumber: d.steps.length + 1, instruction: '', tip: '', timerSeconds: null, videoId: null },
                ],
              }))
            }
          >
            + Añadir paso
          </SolanaButton>
        )}
      </section>

      <EditModeBar visible={editing} saving={saving} onCancel={cancelEdit} onSave={save} error={err} />
    </div>
  );
}

function formatQty(n: number) {
  if (Math.abs(n - Math.round(n)) < 1e-9) return String(Math.round(n));
  return n.toFixed(2).replace(/\.?0+$/, '');
}

function StepCard({
  step,
  index,
  editing,
  onChange,
  onMoveUp,
  onMoveDown,
  onRemove,
  pasteUrl,
  setPasteUrl,
  onAddVideo,
}: {
  step: GuideStep;
  index: number;
  editing: boolean;
  onChange: (s: GuideStep) => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onRemove: () => void;
  pasteUrl: string;
  setPasteUrl: (v: string) => void;
  onAddVideo: () => void;
}) {
  const [timerLeft, setTimerLeft] = useState<number | null>(null);

  useEffect(() => {
    if (timerLeft === null || timerLeft <= 0) return;
    const t = setTimeout(() => setTimerLeft((x) => (x === null ? null : x - 1)), 1000);
    return () => clearTimeout(t);
  }, [timerLeft]);

  return (
    <article className="rounded-2xl border border-solana-border bg-white p-4 sm:p-5 shadow-soft space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] font-bold uppercase tracking-wider text-solana-terracotta">Paso {index + 1}</p>
        {editing && (
          <div className="flex flex-wrap gap-1">
            <SolanaButton variant="ghost" className="!min-h-[36px] !text-xs !px-2" onClick={onMoveUp}>
              ↑
            </SolanaButton>
            <SolanaButton variant="ghost" className="!min-h-[36px] !text-xs !px-2" onClick={onMoveDown}>
              ↓
            </SolanaButton>
            <SolanaButton variant="ghost" className="!min-h-[36px] !text-xs !px-2" onClick={onRemove}>
              Quitar
            </SolanaButton>
          </div>
        )}
      </div>
      <EditableText
        editing={editing}
        value={step.instruction}
        onChange={(v) => onChange({ ...step, instruction: v })}
        multiline
        className="text-sm text-solana-primary leading-relaxed"
        placeholder="Instrucción del paso"
      />
      {(editing || step.tip) && (
        <EditableText
          editing={editing}
          value={step.tip || ''}
          onChange={(v) => onChange({ ...step, tip: v })}
          multiline
          rows={2}
          className="text-sm text-solana-violet italic"
          placeholder="Consejo (opcional)"
        />
      )}
      {editing && (
        <EditableNumber
          editing
          value={step.timerSeconds}
          onChange={(v) => onChange({ ...step, timerSeconds: v })}
          placeholder="Temporizador (segundos)"
          min={0}
          suffix="s"
        />
      )}
      {!editing && step.timerSeconds ? (
        <SolanaButton
          variant="secondary"
          className="!text-xs"
          onClick={() => setTimerLeft(step.timerSeconds || 0)}
        >
          {timerLeft !== null && timerLeft > 0 ? `Quedan ${timerLeft}s` : `Temporizador ${step.timerSeconds}s`}
        </SolanaButton>
      ) : null}
      {step.video && (
        <VideoEmbed
          provider={step.video.provider}
          externalId={step.video.externalId}
          startSeconds={step.video.startSeconds}
          title={step.video.title}
        />
      )}
      {editing && (
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            value={pasteUrl}
            onChange={(e) => setPasteUrl(e.target.value)}
            placeholder="Vídeo del paso (URL)"
            className="flex-1 rounded-xl border-2 border-solana-border px-3 py-2 text-sm min-h-[44px]"
          />
          <SolanaButton variant="secondary" className="!text-xs" onClick={onAddVideo} disabled={!pasteUrl.trim()}>
            Pegar enlace
          </SolanaButton>
        </div>
      )}
    </article>
  );
}
