import { useMediaQuery, WIDE_QUERY } from '../../lib/useMediaQuery';
import { ArrowDown, ArrowLeft, ArrowUp } from 'lucide-react';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCenter,
  type DragEndEvent,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Family, PreferredSupplierItem, Product, ProductSupplierLink, Supplier, Unit } from '../../api/client';
import { supplierDisplay } from '../../lib/supplierName';
import { catalogueApi, settingsApi, userFacingApiError } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/Button';
import { CompulsoryDaysPicker } from '../../components/CompulsoryDaysPicker';
import { Dialog } from '../../components/Dialog';
import { Field } from '../../components/Field';
import { ProductThumb } from '../../components/ProductThumb';
import { Toast } from '../../components/Toast';
import { ALL_DAYS, compulsoryDaysText } from '../../lib/compulsoryDays';

/** How long the bulk "Deshacer" stays available. */
const UNDO_MS = 10_000;

/** Phone list mode: default rows are read-only; checkboxes and reorder controls appear on demand. */
type ListMode = 'normal' | 'seleccionar' | 'ordenar';

type SortableRowProps = {
  product: Product;
  mode: ListMode;
  selected: boolean;
  checked: boolean;
  onToggleChecked: (id: string) => void;
  onEdit: (id: string) => void;
  onMove: (id: string, dir: -1 | 1) => void;
};

/** Second-line items of a product row, shown side by side with a gap (no separators). */
function productMetaParts(p: Product): string[] {
  const unit = p.unitAbrev || '';
  const withUnit = (n: number) => (unit ? `${fmtNum(n)} ${unit}` : fmtNum(n));
  const parts = [p.unitAbrev || 'Sin unidad', `Mínimo ${withUnit(p.minStock ?? 0)}`];
  if (p.maxStock != null) parts.push(`Máximo ${withUnit(p.maxStock)}`);
  parts.push(compulsoryDaysText(p.compulsoryDays ?? ALL_DAYS));
  if (p.preferredSupplierName) parts.push(supplierDisplay(p.preferredSupplierName));
  return parts;
}

/** Admin cue on a product row ("Sin foto"): plain muted text, no dot. "Sin proveedor" is a flag in
 *  the rotura colour until a supplier is assigned (every product needs one). */
function RowCue({ label, flag = false }: { label: string; flag?: boolean }) {
  return (
    <span className={`shrink-0 text-secondary ${flag ? 'font-semibold text-status-rotura' : 'text-text-muted'}`} data-testid={flag ? 'producto-sin-proveedor' : undefined}>
      {label}
    </span>
  );
}

function hasSupplier(p: Product) {
  return Boolean(p.preferredSupplierId);
}

function fmtNum(n: number) {
  return new Intl.NumberFormat('es-ES', { maximumFractionDigits: 3 }).format(n);
}

/** The maximum must be empty or greater than the minimum ("lo que cabe en tienda"). */
function maxStockError(minRaw: string, maxRaw: string): string | null {
  const t = maxRaw.trim();
  if (t === '') return null;
  const max = Number(t.replace(',', '.'));
  if (!Number.isFinite(max) || max < 0) return 'El máximo tiene que ser un número';
  const min = Number(String(minRaw).replace(',', '.')) || 0;
  return max > min ? null : 'El máximo tiene que ser mayor que el mínimo';
}

function productosText(n: number) {
  return n === 1 ? '1 producto' : `${n} productos`;
}

function SortableProductRow({ product: p, mode, selected, checked, onToggleChecked, onEdit, onMove }: SortableRowProps) {
  // Below 768px: checkboxes only in "Seleccionar", handle and arrows only in "Ordenar".
  const phoneHideReorder = mode === 'ordenar' ? '' : 'max-[767px]:hidden';
  const phoneHideSelect = mode === 'seleccionar' ? '' : 'max-[767px]:hidden';
  const { attributes, listeners, setNodeRef, transform, transition, isDragging, isOver } = useSortable({
    id: p.id,
  });
  const style = {
    transform: CSS.Transform.toString(
      isDragging && transform ? { ...transform, scaleX: 1.02, scaleY: 1.02 } : transform,
    ),
    transition,
    opacity: isDragging ? 0.95 : 1,
    zIndex: isDragging ? 2 : undefined,
  };

  return (
    <li
      ref={setNodeRef}
      style={style}
      className={`relative px-2 py-1 flex items-center gap-1 bg-sal rounded-xl ${
        isDragging ? 'shadow-card ring-1 ring-border scale-[1.02]' : ''
      }`}
      data-product-id={p.id}
      data-product-name={p.name}
    >
      {isOver && !isDragging ? (
        <span
          aria-hidden="true"
          className="absolute left-2 right-2 -top-px h-0.5 rounded-full bg-azulejo-strong"
        />
      ) : null}
      <button
        type="button"
        className={`shrink-0 min-h-[var(--target-min)] min-w-[var(--target-min)] rounded-xl text-text-muted hover:bg-alpha-teja-7 cursor-grab active:cursor-grabbing touch-none ${phoneHideReorder}`}
        aria-label={`Reordenar ${p.name}`}
        data-dnd-handle={p.id}
        {...attributes}
        {...listeners}
      >
        ⋮⋮
      </button>
      <label
        className={`shrink-0 min-h-[var(--target-min)] min-w-[var(--target-min)] flex items-center justify-center cursor-pointer ${phoneHideSelect}`}
      >
        <input
          type="checkbox"
          checked={checked}
          onChange={() => onToggleChecked(p.id)}
          aria-label={`Seleccionar ${p.name}`}
          style={{ accentColor: 'var(--color-teja)' }}
        />
      </label>
      <button
        type="button"
        className={`flex-1 min-w-0 text-left min-h-[var(--target-min)] px-2 rounded-xl ${selected ? 'bg-alpha-teja-7' : ''}`}
        onClick={() => onEdit(p.id)}
      >
        {/* Name in full (never truncated), then unit, minimum, days, supplier and the admin cues
            as separate items with a gap; they wrap to a third line when they do not fit. */}
        <span className="block font-semibold text-text break-words" data-testid="producto-nombre">
          {p.name}
        </span>
        <span className="flex flex-wrap items-center gap-x-3 text-secondary text-text-muted" data-testid="producto-detalles">
          {productMetaParts(p).map((part, i) => (
            <span key={i} className="min-w-0 break-words">
              {part}
            </span>
          ))}
          {!p.imgUrl ? <RowCue label="Sin foto" /> : null}
          {!hasSupplier(p) ? <RowCue label="Sin proveedor" flag /> : null}
        </span>
      </button>
      <Button
        type="button"
        variant="ghost"
        className={`!min-w-[var(--target-min)] !px-0 text-text-muted ${phoneHideReorder}`}
        aria-label={`Subir ${p.name}`}
        onClick={() => onMove(p.id, -1)}
      >
        <ArrowUp size={20} strokeWidth={1.75} aria-hidden="true" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        className={`!min-w-[var(--target-min)] !px-0 text-text-muted ${phoneHideReorder}`}
        aria-label={`Bajar ${p.name}`}
        onClick={() => onMove(p.id, 1)}
      >
        <ArrowDown size={20} strokeWidth={1.75} aria-hidden="true" />
      </Button>
    </li>
  );
}

type Draft = {
  name: string;
  unitBaseId: string;
  familyId: string;
  minStock: string;
  maxStock: string;
  compulsoryDays: number[];
  supplierId: string;
  conversionToBase: string;
  purchaseMultiple: string;
  isActive: boolean;
  imgUrl: string | null;
};

const emptyDraft = (defaultMin = '0'): Draft => ({
  name: '',
  unitBaseId: '',
  familyId: '',
  minStock: defaultMin,
  maxStock: '',
  compulsoryDays: [...ALL_DAYS],
  supplierId: '',
  conversionToBase: '1',
  purchaseMultiple: '1',
  isActive: true,
  imgUrl: null,
});

type Filter = 'activos' | 'inactivos' | 'sin-proveedor';

type UndoState =
  | { kind: 'days'; message: string; previous: { productId: string; compulsoryDays: number[] }[] }
  | {
      kind: 'supplier';
      message: string;
      previous: PreferredSupplierItem[];
      created: { productId: string; supplierId: string }[];
    };

export default function ProductosPage() {
  const { policy } = useAuth();
  const fileRef = useRef<HTMLInputElement>(null);
  const [products, setProducts] = useState<Product[] | null>(null);
  const [units, setUnits] = useState<Unit[]>([]);
  const [families, setFamilies] = useState<Family[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(emptyDraft());
  // Every supplier link of the product being edited, so saving keeps the non-preferred ones.
  const [links, setLinks] = useState<ProductSupplierLink[]>([]);
  const [originalUnitId, setOriginalUnitId] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [err, setErr] = useState('');
  const [supplierErr, setSupplierErr] = useState('');
  const [toast, setToast] = useState('');
  const [busy, setBusy] = useState(false);
  const [hasMovements, setHasMovements] = useState(false);
  const [defaultMinStock, setDefaultMinStock] = useState('0');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('activos');
  const [unitConfirmOpen, setUnitConfirmOpen] = useState(false);
  // Bulk "Días obligatorios…"
  const [checkedIds, setCheckedIds] = useState<Set<string>>(() => new Set());
  const [listMode, setListMode] = useState<ListMode>('normal');

  function toggleListMode(next: ListMode) {
    setListMode((prev) => {
      const mode = prev === next ? 'normal' : next;
      // Leaving "Seleccionar" clears the selection so nothing stays selected out of sight.
      if (prev === 'seleccionar' && mode !== 'seleccionar') setCheckedIds(new Set());
      return mode;
    });
  }
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkDays, setBulkDays] = useState<number[]>([...ALL_DAYS]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [undo, setUndo] = useState<UndoState | null>(null);
  // Bulk "Asignar proveedor"
  const [assignOpen, setAssignOpen] = useState(false);
  const [assignSearch, setAssignSearch] = useState('');
  const [assignSupplierId, setAssignSupplierId] = useState('');
  const [assignBusy, setAssignBusy] = useState(false);
  const undoTimer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (undoTimer.current) window.clearTimeout(undoTimer.current);
    },
    [],
  );

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const load = useCallback(async () => {
    setErr('');
    try {
      const [{ products: rows }, { units: u }, { families: f }, { suppliers: s }, settingsRes] =
        await Promise.all([
          catalogueApi.products({ inactive: true, limit: 500 }),
          catalogueApi.units({ inactive: true }),
          catalogueApi.families({ inactive: true }),
          catalogueApi.suppliers({ inactive: true }),
          settingsApi.get(),
        ]);
      setProducts(rows);
      setUnits(u.filter((x) => x.isActive));
      setFamilies(f.filter((x) => x.isActive));
      setSuppliers(s.filter((x) => x.isActive));
      setDefaultMinStock(String(settingsRes.settings.defaultMinStock ?? 0));
    } catch (e) {
      setProducts([]);
      setErr(userFacingApiError(e, 'No se pudo cargar el catálogo'));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    if (!products) return [];
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      const active = p.isActive !== false;
      if (filter === 'activos' && !active) return false;
      if (filter === 'inactivos' && active) return false;
      if (filter === 'sin-proveedor' && (!active || hasSupplier(p))) return false;
      if (!q) return true;
      return p.name.toLowerCase().includes(q) || (p.familyName || '').toLowerCase().includes(q);
    });
  }, [products, search, filter]);

  const sinProveedorCount = useMemo(
    () => (products || []).filter((p) => p.isActive !== false && !hasSupplier(p)).length,
    [products],
  );

  const assignOptions = useMemo(() => {
    const q = assignSearch.trim().toLowerCase();
    return suppliers.filter((sup) => !q || sup.name.toLowerCase().includes(q));
  }, [suppliers, assignSearch]);

  const groups = useMemo(() => {
    const map = new Map<string, { id: string; name: string; products: Product[] }>();
    for (const p of filtered) {
      const id = p.familyId || 'sin-familia';
      if (!map.has(id)) {
        map.set(id, { id, name: p.familyName || 'Sin familia', products: [] });
      }
      map.get(id)!.products.push(p);
    }
    return [...map.values()];
  }, [filtered]);

  // Laptop and tablet in landscape: the edit panel is always open, on the first product of the
  // list at first; picking another product switches it. Phones keep list, then edit view.
  const wide = useMediaQuery(WIDE_QUERY);
  const firstId = groups[0]?.products[0]?.id ?? null;
  // Opened by this rule, not by a tap: going narrow (rotating a tablet) shows the list again.
  const autoOpened = useRef(false);
  useEffect(() => {
    if (!wide) {
      if (formOpen && autoOpened.current) closeForm();
      return;
    }
    if (!formOpen && !busy && firstId) {
      autoOpened.current = true;
      void openEdit(firstId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wide, formOpen, firstId]);

  // A product opened by the auto-open can arrive after "Nuevo producto" or another click: only the
  // latest request may fill the form.
  const editToken = useRef(0);

  function openNew() {
    autoOpened.current = false;
    editToken.current += 1;
    setSelectedId(null);
    setDraft(emptyDraft(defaultMinStock));
    setLinks([]);
    setOriginalUnitId('');
    setHasMovements(false);
    setToast('');
    setErr('');
    setFormOpen(true);
  }

  async function openEdit(id: string) {
    const token = (editToken.current += 1);
    setErr('');
    setSupplierErr('');
    setToast('');
    setBusy(true);
    try {
      const { product } = await catalogueApi.getProduct(id);
      if (token !== editToken.current) return;
      // Only the preferred link counts as the product's supplier; none means "Sin proveedor".
      const preferred = product.suppliers?.find((s) => s.isPreferred);
      setLinks(product.suppliers || []);
      setSelectedId(id);
      setHasMovements(Boolean(product.hasMovements));
      setOriginalUnitId(product.unitBaseId || '');
      setDraft({
        name: product.name,
        unitBaseId: product.unitBaseId || '',
        familyId: product.familyId || '',
        minStock: String(product.minStock ?? 0),
        maxStock: product.maxStock != null ? String(product.maxStock) : '',
        compulsoryDays: product.compulsoryDays ?? [...ALL_DAYS],
        supplierId: preferred?.supplierId || '',
        conversionToBase: String(preferred?.conversionToBase ?? 1),
        purchaseMultiple: String(preferred?.purchaseMultiple ?? 1),
        isActive: product.isActive !== false,
        imgUrl: product.imgUrl || null,
      });
      setFormOpen(true);
    } catch (e) {
      setErr(userFacingApiError(e, 'No se pudo abrir el producto'));
    } finally {
      setBusy(false);
    }
  }

  function closeForm() {
    setFormOpen(false);
    setSelectedId(null);
  }

  const unitLocked = hasMovements && !policy.testMode;
  const showUnitChangeHint =
    Boolean(selectedId) &&
    hasMovements &&
    draft.unitBaseId !== originalUnitId &&
    draft.unitBaseId !== '';

  async function onPhoto(file: File | null) {
    if (!file) return;
    setBusy(true);
    setErr('');
    try {
      const { imgUrl } = await catalogueApi.uploadProductPhoto(file);
      setDraft((d) => ({ ...d, imgUrl }));
      setToast('Foto subida');
    } catch (e) {
      setErr(userFacingApiError(e, 'No se pudo subir la foto'));
    } finally {
      setBusy(false);
    }
  }

  /** Keeps every existing link; only the preferred flag and the chosen link's pack fields change. */
  function supplierLinksForSave() {
    const chosen = draft.supplierId;
    const out = links.map((l) => ({
      supplierId: l.supplierId,
      purchaseFormat: l.purchaseFormat ?? null,
      purchaseUnitId: l.purchaseUnitId ?? null,
      conversionToBase:
        l.supplierId === chosen ? Number(draft.conversionToBase) || 1 : Number(l.conversionToBase) || 1,
      purchaseMultiple:
        l.supplierId === chosen ? Number(draft.purchaseMultiple) || 1 : Number(l.purchaseMultiple) || 1,
      supplierSku: l.supplierSku ?? null,
      isPreferred: l.supplierId === chosen,
    }));
    if (chosen && !out.some((l) => l.supplierId === chosen)) {
      out.push({
        supplierId: chosen,
        purchaseFormat: null,
        purchaseUnitId: null,
        conversionToBase: Number(draft.conversionToBase) || 1,
        purchaseMultiple: Number(draft.purchaseMultiple) || 1,
        supplierSku: null,
        isPreferred: true,
      });
    }
    return out;
  }

  async function persistSave() {
    setBusy(true);
    setErr('');
    setSupplierErr('');
    setToast('');
    const supplierLinks = supplierLinksForSave();
    try {
      const body: Record<string, unknown> = {
        name: draft.name.trim(),
        unitBaseId: draft.unitBaseId || null,
        familyId: draft.familyId || null,
        minStock: Number(draft.minStock),
        maxStock: draft.maxStock.trim() === '' ? null : Number(draft.maxStock.trim().replace(',', '.')),
        compulsoryDays: draft.compulsoryDays,
        imgUrl: draft.imgUrl,
        isActive: draft.isActive,
        suppliers: supplierLinks,
      };
      if (selectedId) {
        await catalogueApi.patchProduct(selectedId, body);
        setToast('Producto guardado');
        setOriginalUnitId(draft.unitBaseId);
      } else {
        const { product } = await catalogueApi.createProduct(body);
        setSelectedId(product.id);
        setToast('Producto creado');
      }
      setLinks(supplierLinks);
      setUnitConfirmOpen(false);
      await load();
    } catch (ex) {
      setErr(userFacingApiError(ex, 'No se pudo guardar'));
      setUnitConfirmOpen(false);
    } finally {
      setBusy(false);
    }
  }

  async function onSave(e: FormEvent) {
    e.preventDefault();
    if (!draft.supplierId) {
      setSupplierErr('Elige el proveedor del producto');
      return;
    }
    const maxErr = maxStockError(draft.minStock, draft.maxStock);
    if (maxErr) {
      setErr(maxErr);
      return;
    }
    if (showUnitChangeHint) {
      setUnitConfirmOpen(true);
      return;
    }
    await persistSave();
  }

  function toggleChecked(id: string) {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function showUndo(next: UndoState) {
    if (undoTimer.current) window.clearTimeout(undoTimer.current);
    setUndo(next);
    undoTimer.current = window.setTimeout(() => setUndo(null), UNDO_MS);
  }

  function openAssign() {
    setAssignSearch('');
    setAssignSupplierId('');
    setAssignOpen(true);
  }

  async function applyAssign() {
    const ids = [...checkedIds];
    if (ids.length === 0 || !assignSupplierId) return;
    setAssignBusy(true);
    setErr('');
    try {
      const { previous, created } = await catalogueApi.setPreferredSupplier({
        productIds: ids,
        supplierId: assignSupplierId,
      });
      setAssignOpen(false);
      setCheckedIds(new Set());
      showUndo({
        kind: 'supplier',
        message: `Proveedor asignado a ${productosText(ids.length)}`,
        previous,
        created,
      });
      await load();
    } catch (e) {
      setErr(userFacingApiError(e, 'No se pudo asignar el proveedor'));
    } finally {
      setAssignBusy(false);
    }
  }

  async function applyBulkDays() {
    const ids = [...checkedIds];
    if (ids.length === 0) return;
    setBulkBusy(true);
    setErr('');
    try {
      const { previous } = await catalogueApi.setCompulsoryDays({ productIds: ids, compulsoryDays: bulkDays });
      setBulkOpen(false);
      setCheckedIds(new Set());
      showUndo({ kind: 'days', message: `Días obligatorios cambiados en ${productosText(ids.length)}.`, previous });
      await load();
    } catch (e) {
      setErr(userFacingApiError(e, 'No se pudieron cambiar los días obligatorios'));
    } finally {
      setBulkBusy(false);
    }
  }

  async function undoBulk() {
    if (!undo) return;
    const current = undo;
    if (undoTimer.current) window.clearTimeout(undoTimer.current);
    setUndo(null);
    setErr('');
    try {
      if (current.kind === 'days') {
        await catalogueApi.setCompulsoryDays({ items: current.previous });
      } else {
        await catalogueApi.setPreferredSupplier({ items: current.previous, removeLinks: current.created });
      }
      setToast('Cambio deshecho');
      await load();
    } catch (e) {
      setErr(userFacingApiError(e, 'No se pudo deshacer'));
    }
  }

  async function persistOrder(next: Product[]) {
    setProducts(next);
    setBusy(true);
    try {
      await catalogueApi.reorderProducts(next.map((p) => p.id));
    } catch (e) {
      setErr(userFacingApiError(e, 'No se pudo reordenar'));
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function moveWithinFamily(id: string, dir: -1 | 1) {
    if (!products) return;
    const product = products.find((p) => p.id === id);
    if (!product) return;
    const familyId = product.familyId || null;
    const familyIds = products
      .filter((p) => (p.familyId || null) === familyId && p.isActive !== false)
      .map((p) => p.id);
    const localIdx = familyIds.indexOf(id);
    const swapLocal = localIdx + dir;
    if (localIdx < 0 || swapLocal < 0 || swapLocal >= familyIds.length) return;
    const a = familyIds[localIdx];
    const b = familyIds[swapLocal];
    const next = [...products];
    const ia = next.findIndex((p) => p.id === a);
    const ib = next.findIndex((p) => p.id === b);
    if (ia < 0 || ib < 0) return;
    const tmp = next[ia];
    next[ia] = next[ib];
    next[ib] = tmp;
    await persistOrder(next);
  }

  async function onFamilyDragEnd(event: DragEndEvent, familyId: string | null) {
    const { active, over } = event;
    if (!products || !over || active.id === over.id) return;
    const familyIds = products
      .filter((p) => (p.familyId || null) === familyId && p.isActive !== false)
      .map((p) => p.id);
    const oldIndex = familyIds.indexOf(String(active.id));
    const newIndex = familyIds.indexOf(String(over.id));
    if (oldIndex < 0 || newIndex < 0 || oldIndex === newIndex) return;
    const reorderedFamily = arrayMove(familyIds, oldIndex, newIndex);
    const next = [...products];
    let fi = 0;
    for (let i = 0; i < next.length; i++) {
      if ((next[i].familyId || null) === familyId && next[i].isActive !== false) {
        const id = reorderedFamily[fi++];
        const row = products.find((p) => p.id === id);
        if (row) next[i] = row;
      }
    }
    await persistOrder(next);
  }


  const formPanel = (
    <form
      className="card space-y-3 h-full overflow-y-auto lg:sticky lg:top-4 lg:self-start"
      onSubmit={(e) => void onSave(e)}
    >
      <div className="flex items-center gap-2 lg:hidden">
        <button
          type="button"
          className="inline-flex items-center gap-1.5 min-h-[var(--target-min)] px-2 text-secondary font-semibold text-link"
          onClick={closeForm}
        >
          <ArrowLeft size={20} strokeWidth={1.75} aria-hidden="true" />
          Volver a la lista
        </button>
      </div>
      <h2 className="text-section font-semibold text-text">
        {selectedId ? 'Editar producto' : 'Nuevo producto'}
      </h2>

      <div className="space-y-2">
        {draft.imgUrl ? (
          <ProductThumb
            name={draft.name || 'P'}
            imgUrl={draft.imgUrl}
            sizeClass="w-40 h-40"
            textClass="text-kpi"
          />
        ) : (
          <p className="w-40 h-40 text-body text-text-muted border border-dashed border-border rounded-xl flex items-center justify-center text-center px-2">
            Sin foto
          </p>
        )}
        <input
          ref={fileRef}
          id="producto-foto"
          type="file"
          accept="image/*"
          capture="environment"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => void onPhoto(e.target.files?.[0] || null)}
        />
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" onClick={() => fileRef.current?.click()}>
            Hacer o elegir foto
          </Button>
          {draft.imgUrl ? (
            <Button type="button" variant="ghost" onClick={() => setDraft((d) => ({ ...d, imgUrl: null }))}>
              Quitar foto
            </Button>
          ) : null}
        </div>
      </div>

      <Field
        id="producto-nombre"
        label="Nombre"
        value={draft.name}
        onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
        required
      />

      <Field
        id="producto-familia"
        as="select"
        label="Familia"
        value={draft.familyId}
        onChange={(e) => setDraft((d) => ({ ...d, familyId: e.target.value }))}
      >
        <option value="">Sin familia</option>
        {families.map((f) => (
          <option key={f.id} value={f.id}>
            {f.name}
          </option>
        ))}
      </Field>

      <Field
        id="producto-unidad"
        as="select"
        label="Unidad de conteo"
        value={draft.unitBaseId}
        onChange={(e) => setDraft((d) => ({ ...d, unitBaseId: e.target.value }))}
        disabled={unitLocked}
      >
        <option value="">Elegir unidad</option>
        {units.map((u) => (
          <option key={u.id} value={u.id}>
            {u.name} ({u.abrev})
          </option>
        ))}
      </Field>

      {showUnitChangeHint ? (
        <div
          className="rounded-xl border border-pending-text/40 bg-pending-bg px-3 py-2 text-secondary text-pending-text"
          role="alert"
        >
          Si la unidad es incorrecta y ya hay movimientos: crea un producto nuevo con la unidad
          correcta, copia mínimos/proveedor y desactiva el antiguo. No reescribimos el historial.
        </div>
      ) : null}

      <Field
        id="producto-min"
        label="Mínimo"
        type="number"
        inputMode="decimal"
        value={draft.minStock}
        onChange={(e) => setDraft((d) => ({ ...d, minStock: e.target.value }))}
      />

      <Field
        id="producto-max"
        label="Máximo (lo que cabe en tienda)"
        type="text"
        inputMode="decimal"
        value={draft.maxStock}
        onChange={(e) => setDraft((d) => ({ ...d, maxStock: e.target.value }))}
        error={maxStockError(draft.minStock, draft.maxStock) ?? undefined}
      />

      <CompulsoryDaysPicker
        idPrefix="producto-dias"
        value={draft.compulsoryDays}
        onChange={(days) => setDraft((d) => ({ ...d, compulsoryDays: days }))}
      />

      <Field
        id="producto-proveedor"
        as="select"
        label="Proveedor"
        value={draft.supplierId}
        error={supplierErr || undefined}
        onChange={(e) => {
          setDraft((d) => ({ ...d, supplierId: e.target.value }));
          setSupplierErr('');
        }}
      >
        {/* Every product needs a supplier: no "Sin proveedor" choice. */}
        <option value="" disabled>
          Elige un proveedor
        </option>
        {suppliers.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </Field>

      <Field
        id="producto-conversion"
        label="Unidades por paquete del proveedor"
        type="number"
        inputMode="decimal"
        value={draft.conversionToBase}
        onChange={(e) => setDraft((d) => ({ ...d, conversionToBase: e.target.value }))}
      />
      <Field
        id="producto-multiple"
        label="Se compra en múltiplos de"
        type="number"
        inputMode="decimal"
        value={draft.purchaseMultiple}
        onChange={(e) => setDraft((d) => ({ ...d, purchaseMultiple: e.target.value }))}
      />

      <label className="flex items-center gap-2 min-h-[var(--target-min)]">
        <input
          type="checkbox"
          checked={draft.isActive}
          onChange={(e) => setDraft((d) => ({ ...d, isActive: e.target.checked }))}
        />
        <span className="text-body text-text">Activo</span>
      </label>

      <Button type="submit" loading={busy}>
        Guardar
      </Button>
    </form>
  );

  return (
    <div className="space-y-6 max-w-5xl">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h1 className="text-page text-text">Productos</h1>
        </div>
        <Button type="button" onClick={openNew}>
          Nuevo producto
        </Button>
      </div>

      {err ? (
        <p className="text-body text-rejected-text" role="alert">
          {err}
        </p>
      ) : null}
      {toast ? <p className="text-body text-approved-text">{toast}</p> : null}
      {undo ? (
        <Toast
          tone="success"
          message={
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>{undo.message}</span>
              <button
                type="button"
                className="min-h-[var(--target-min)] px-2 font-semibold underline"
                onClick={() => void undoBulk()}
              >
                Deshacer
              </button>
            </span>
          }
        />
      ) : null}

      {/* Older products may still lack a supplier: flagged here until each one has one. */}
      {sinProveedorCount > 0 ? (
        <div
          className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-[var(--radius-card)] border border-aviso-border bg-aviso-bg px-4 py-2"
          data-testid="aviso-sin-proveedor"
        >
          <p className="text-body font-semibold text-aviso-text">
            {sinProveedorCount === 1 ? '1 producto sin proveedor.' : `${sinProveedorCount} productos sin proveedor.`}
          </p>
          {filter !== 'sin-proveedor' ? (
            <Button variant="secondary" onClick={() => setFilter('sin-proveedor')}>
              Ver cuáles
            </Button>
          ) : null}
        </div>
      ) : null}

      <div className={`grid grid-cols-1 gap-6 ${formOpen ? 'lg:grid-cols-2' : ''}`}>
        <div className={`space-y-3 ${formOpen ? 'max-lg:hidden' : ''}`}>
          <Field
            id="productos-buscar"
            type="search"
            className="inp--search"
            label="Buscar"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Nombre o familia"
          />
          <div
            className="inline-flex flex-wrap rounded-xl border border-border bg-sal p-1 gap-1"
            role="group"
            aria-label="Filtrar por estado"
          >
            {(['activos', 'inactivos', 'sin-proveedor'] as const).map((key) => (
              <button
                key={key}
                type="button"
                className={`min-h-[var(--target-min)] px-3 rounded-lg text-secondary font-semibold whitespace-nowrap ${
                  filter === key ? 'bg-azulejo-strong text-sal' : 'text-text-muted'
                }`}
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
              >
                {key === 'activos'
                  ? 'Activos'
                  : key === 'inactivos'
                    ? 'Inactivos'
                    : `Sin proveedor (${sinProveedorCount})`}
              </button>
            ))}
          </div>

          {filter !== 'inactivos' ? (
            <div className="flex gap-2 md:hidden" role="group" aria-label="Acciones de la lista">
              {(
                [
                  ['seleccionar', 'Seleccionar'],
                  ['ordenar', 'Ordenar'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={`min-h-[var(--target-min)] px-3 rounded-xl border text-secondary font-semibold ${
                    listMode === key
                      ? 'bg-azulejo-strong text-sal border-azulejo-strong'
                      : 'bg-sal text-text border-border'
                  }`}
                  aria-pressed={listMode === key}
                  onClick={() => toggleListMode(key)}
                >
                  {label}
                </button>
              ))}
            </div>
          ) : null}

          {checkedIds.size > 0 ? (
            <div
              className="card flex flex-wrap items-center gap-2"
              role="region"
              aria-label="Productos seleccionados"
            >
              <p className="text-body text-text flex-1">
                {checkedIds.size === 1 ? '1 seleccionado' : `${checkedIds.size} seleccionados`}
              </p>
              <Button
                type="button"
                onClick={() => {
                  setBulkDays([...ALL_DAYS]);
                  setBulkOpen(true);
                }}
              >
                Días obligatorios…
              </Button>
              <Button type="button" variant="secondary" onClick={openAssign}>
                Asignar proveedor
              </Button>
              <Button type="button" variant="ghost" onClick={() => setCheckedIds(new Set())}>
                Quitar selección
              </Button>
            </div>
          ) : null}

          <div className="card p-0 overflow-hidden">
            {!products ? (
              <p className="px-4 py-3 text-text-muted">Cargando…</p>
            ) : groups.length === 0 ? (
              <p className="px-4 py-3 text-text-muted">No hay productos en este filtro.</p>
            ) : (
              groups.map((group) => {
                const familyId = group.id === 'sin-familia' ? null : group.id;
                const ids = group.products.map((p) => p.id);
                const listBody =
                  filter !== 'inactivos' ? (
                    <DndContext
                      sensors={sensors}
                      collisionDetection={closestCenter}
                      onDragEnd={(e) => void onFamilyDragEnd(e, familyId)}
                    >
                      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
                        <ul className="divide-y divide-border-light" data-family-id={group.id}>
                          {group.products.map((p) => (
                            <SortableProductRow
                              key={p.id}
                              product={p}
                              mode={listMode}
                              selected={selectedId === p.id}
                              checked={checkedIds.has(p.id)}
                              onToggleChecked={toggleChecked}
                              onEdit={(id) => {
                                autoOpened.current = false;
                                void openEdit(id);
                              }}
                              onMove={(id, dir) => void moveWithinFamily(id, dir)}
                            />
                          ))}
                        </ul>
                      </SortableContext>
                    </DndContext>
                  ) : (
                    <ul className="divide-y divide-border-light">
                      {group.products.map((p) => (
                        <li key={p.id} className="px-2 py-1 flex items-center gap-1" data-product-id={p.id}>
                          <button
                            type="button"
                            className={`flex-1 text-left min-h-[var(--target-min)] px-2 rounded-xl ${
                              selectedId === p.id ? 'bg-alpha-teja-7' : ''
                            }`}
                            onClick={() => {
                              autoOpened.current = false;
                              void openEdit(p.id);
                            }}
                          >
                            <span className="block font-semibold text-text">{p.name}</span>
                            <span className="flex flex-wrap gap-x-3 text-secondary text-text-muted">
                              <span>{p.unitAbrev || 'Sin unidad'}</span>
                              <span>Inactivo</span>
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  );
                return (
                  <section key={group.id} className="border-b border-border-light last:border-0">
                    <h3 className="px-4 py-2 text-secondary font-bold text-text bg-surface-warm">{group.name}</h3>
                    {listBody}
                  </section>
                );
              })
            )}
          </div>
        </div>

        {formOpen ? (
          <div className="fixed inset-0 z-50 min-h-dvh overflow-y-auto bg-harina p-4 pt-[max(1rem,env(safe-area-inset-top))] lg:static lg:z-auto lg:min-h-0 lg:overflow-visible lg:bg-transparent lg:p-0 lg:self-start">
            {formPanel}
          </div>
        ) : null}
      </div>

      <Dialog
        open={bulkOpen}
        title="Días obligatorios"
        onClose={() => (!bulkBusy ? setBulkOpen(false) : undefined)}
        secondaryAction={{ label: 'Cancelar', disabled: bulkBusy, onClick: () => setBulkOpen(false) }}
        primaryAction={{
          label: 'Aplicar',
          loading: bulkBusy,
          disabled: bulkBusy,
          onClick: () => void applyBulkDays(),
        }}
      >
        <div className="space-y-3">
          <p className="text-body text-text">Para {productosText(checkedIds.size)}.</p>
          <CompulsoryDaysPicker idPrefix="bulk-dias" value={bulkDays} onChange={setBulkDays} />
          <p className="text-secondary text-text-muted">{compulsoryDaysText(bulkDays)}</p>
        </div>
      </Dialog>

      <Dialog
        open={assignOpen}
        title="Asignar proveedor"
        onClose={() => (!assignBusy ? setAssignOpen(false) : undefined)}
        secondaryAction={{ label: 'Cancelar', disabled: assignBusy, onClick: () => setAssignOpen(false) }}
        primaryAction={{
          label: checkedIds.size === 1 ? 'Asignar a 1 producto' : `Asignar a ${checkedIds.size} productos`,
          loading: assignBusy,
          disabled: assignBusy || !assignSupplierId,
          onClick: () => void applyAssign(),
        }}
      >
        <div className="space-y-3">
          <Field
            id="asignar-buscar"
            type="search"
            className="inp--search"
            label="Buscar proveedor"
            value={assignSearch}
            onChange={(e) => setAssignSearch(e.target.value)}
          />
          {assignOptions.length === 0 ? (
            <p className="text-body text-text-muted">No hay proveedores activos con ese nombre.</p>
          ) : (
            <ul className="max-h-[45vh] overflow-y-auto rounded-xl border border-border divide-y divide-border-light" aria-label="Proveedores activos">
              {assignOptions.map((sup) => (
                <li key={sup.id}>
                  <label className="flex items-center gap-3 min-h-[var(--target-min)] px-3 cursor-pointer">
                    <input
                      type="radio"
                      name="asignar-proveedor"
                      value={sup.id}
                      checked={assignSupplierId === sup.id}
                      onChange={() => setAssignSupplierId(sup.id)}
                      style={{ accentColor: 'var(--color-teja)' }}
                    />
                    <span className="text-body text-text">{sup.name}</span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Dialog>

      <Dialog
        open={unitConfirmOpen}
        title="¿Cambiar la unidad de conteo?"
        onClose={() => (!busy ? setUnitConfirmOpen(false) : undefined)}
        destructive
        secondaryAction={{
          label: 'Cancelar',
          onClick: () => setUnitConfirmOpen(false),
        }}
        primaryAction={{
          label: 'Guardar igual',
          loading: busy,
          onClick: () => void persistSave(),
        }}
      >
        <p>
          Este producto ya tiene movimientos. Las cantidades anteriores quedarán en la unidad antigua.
          Si la unidad es incorrecta, mejor crea un producto nuevo y desactiva este.
        </p>
      </Dialog>
    </div>
  );
}
