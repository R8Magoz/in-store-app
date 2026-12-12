import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { orderContactField, prefillOrderContact } from '../../lib/orderContact';
import { useMediaQuery, WIDE_QUERY } from '../../lib/useMediaQuery';
import type { Supplier } from '../../api/client';
import { eurInput, isEurInput } from '../../lib/euros';
import { supplierDisplay } from '../../lib/supplierName';
import { catalogueApi, userFacingApiError} from '../../api/client';
import { Button } from '../../components/Button';
import { CompulsoryDaysPicker } from '../../components/CompulsoryDaysPicker';
import { TIME_OPTIONS } from '../../lib/emailDiario';
import { Dialog } from '../../components/Dialog';
import { Field } from '../../components/Field';
import { Toast } from '../../components/Toast';

type Draft = {
  name: string;
  contactName: string;
  phone: string;
  whatsappSameAsPhone: boolean;
  whatsapp: string;
  email: string;
  website: string;
  orderNotes: string;
  deliveryDays: number[];
  leadDays: string;
  cutoffTime: string;
  orderMethod: '' | 'portal' | 'email' | 'telefono' | 'whatsapp';
  orderContact: string;
  minOrder: string;
  minOrderEur: string;
};

const emptyDraft = (): Draft => ({
  name: '',
  contactName: '',
  phone: '',
  whatsappSameAsPhone: true,
  whatsapp: '',
  email: '',
  website: '',
  orderNotes: '',
  deliveryDays: [],
  leadDays: '1',
  cutoffTime: '12:00',
  orderMethod: '',
  orderContact: '',
  minOrder: '',
  minOrderEur: '',
});

function draftFromSupplier(s: Supplier): Draft {
  const phone = s.phone || '';
  const whatsapp = s.whatsapp || '';
  const same = !whatsapp || whatsapp === phone;
  return {
    name: s.name || '',
    contactName: s.contactName || '',
    phone,
    whatsappSameAsPhone: same,
    whatsapp: same ? phone : whatsapp,
    email: s.email || '',
    website: s.website || '',
    orderNotes: s.orderNotes || '',
    deliveryDays: s.deliveryDays || [],
    leadDays: String(s.leadDays ?? 1),
    cutoffTime: s.cutoffTime || '12:00',
    orderMethod: s.orderMethod || '',
    orderContact: s.orderContact || '',
    minOrder: s.minOrder || '',
    minOrderEur: eurInput(s.minOrderEur),
  };
}

function phoneDigits(value: string) {
  return value.replace(/\D/g, '');
}

function waHref(value: string) {
  const digits = phoneDigits(value);
  return digits ? `https://wa.me/${digits}` : null;
}

function websiteHref(value: string) {
  const v = value.trim();
  if (!v) return null;
  if (/^https?:\/\//i.test(v)) return v;
  return `https://${v}`;
}

export default function DirectorioPage() {
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [isNew, setIsNew] = useState(false);
  const [err, setErr] = useState('');
  const [toast, setToast] = useState('');
  const [busy, setBusy] = useState(false);
  const [deactivateOpen, setDeactivateOpen] = useState(false);
  const [mergeOpen, setMergeOpen] = useState(false);
  /** Duplicate supplier id to absorb into the current (selected) supplier. */
  const [absorbId, setAbsorbId] = useState('');

  const load = useCallback(async () => {
    setErr('');
    try {
      const { suppliers: rows } = await catalogueApi.suppliers();
      setSuppliers(rows);
    } catch (e) {
      setErr(userFacingApiError(e, 'No se pudo cargar proveedores'));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Laptop and tablet in landscape: the edit panel is always open, on the first supplier at first.
  const wide = useMediaQuery(WIDE_QUERY);
  const reopenId = useRef<string | null>(null);
  // Opened by this rule, not by a tap: going narrow (rotating a tablet) shows the list again.
  const autoOpened = useRef(false);
  useEffect(() => {
    if (!wide) {
      if (formOpen && autoOpened.current) closeForm();
      return;
    }
    if (formOpen || !suppliers.length) return;
    const again = suppliers.find((s) => s.id === reopenId.current);
    reopenId.current = null;
    openEdit(again || suppliers[0]);
    autoOpened.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wide, formOpen, suppliers]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 2500);
    return () => clearTimeout(t);
  }, [toast]);

  function openNew() {
    autoOpened.current = false;
    setIsNew(true);
    setSelectedId(null);
    setDraft(emptyDraft());
    setFormOpen(true);
    setErr('');
  }

  function openEdit(s: Supplier) {
    setIsNew(false);
    setSelectedId(s.id);
    setDraft(draftFromSupplier(s));
    setFormOpen(true);
    setErr('');
  }

  function closeForm() {
    setFormOpen(false);
    setSelectedId(null);
    setDraft(null);
    setIsNew(false);
    setDeactivateOpen(false);
    setMergeOpen(false);
    setAbsorbId('');
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!draft) return;
    const name = draft.name.trim();
    if (!name) {
      setErr('El nombre del proveedor es obligatorio');
      return;
    }
    if (!isEurInput(draft.minOrderEur)) {
      setErr('El pedido mínimo tiene que ser un importe en euros, como 150 o 62,50');
      return;
    }
    const phone = draft.phone.trim() || null;
    const whatsapp = draft.whatsappSameAsPhone
      ? phone
      : draft.whatsapp.trim() || null;
    const body = {
      name,
      contactName: draft.contactName.trim() || null,
      phone,
      whatsapp,
      email: draft.email.trim() || null,
      website: draft.website.trim() || null,
      orderNotes: draft.orderNotes.trim() || null,
      deliveryDays: draft.deliveryDays,
      leadDays: Number(draft.leadDays),
      cutoffTime: draft.cutoffTime || '12:00',
      orderMethod: draft.orderMethod || null,
      orderContact: draft.orderContact.trim() || null,
      minOrder: draft.minOrder.trim() || null,
      minOrderEur: draft.minOrderEur.trim() || null,
    };
    setBusy(true);
    setErr('');
    try {
      let savedId: string;
      if (isNew || !selectedId) {
        savedId = (await catalogueApi.createSupplier(body)).supplier.id;
        setToast('Proveedor creado');
      } else {
        savedId = (await catalogueApi.patchSupplier(selectedId, body)).supplier.id;
        setToast('Proveedor guardado');
      }
      // Wide screens keep the saved supplier open once the list reloads.
      reopenId.current = savedId;
      await load();
      closeForm();
    } catch (ex) {
      setErr(userFacingApiError(ex, 'No se pudo guardar'));
    } finally {
      setBusy(false);
    }
  }

  async function confirmDeactivate() {
    if (!selectedId) return;
    setBusy(true);
    setErr('');
    try {
      await catalogueApi.deleteSupplier(selectedId);
      setToast('Proveedor desactivado');
      setDeactivateOpen(false);
      // Reload first, so the panel reopens (wide screens) on the fresh list.
      await load();
      closeForm();
    } catch (ex) {
      setErr(userFacingApiError(ex, 'No se pudo desactivar'));
    } finally {
      setBusy(false);
    }
  }

  async function confirmAbsorb() {
    if (!selectedId || !absorbId) return;
    setBusy(true);
    setErr('');
    try {
      // Source = duplicate; into = current supplier being edited (stays active).
      const result = await catalogueApi.mergeSupplier(absorbId, selectedId);
      const keptName = result.intoSupplier?.name || draft?.name || 'este proveedor';
      setToast(`Absorbido en “${keptName}” (${result.moved} movidos)`);
      setMergeOpen(false);
      setAbsorbId('');
      // Reload first, so the panel reopens (wide screens) on the fresh list.
      await load();
      closeForm();
    } catch (ex) {
      setErr(userFacingApiError(ex, 'No se pudo absorber el duplicado'));
    } finally {
      setBusy(false);
    }
  }

  const mergeCandidates = suppliers.filter((s) => s.id !== selectedId);
  const absorbTarget = mergeCandidates.find((s) => s.id === absorbId) || null;

  const contactField = orderContactField(draft?.orderMethod);

  const formPanel =
    formOpen && draft ? (
      <form className="card space-y-3" onSubmit={(e) => void save(e)}>
        <div className="flex items-start justify-between gap-2">
          <h2 className="text-section font-semibold text-text">
            {isNew ? 'Nuevo proveedor' : 'Editar proveedor'}
          </h2>
          {/* From 1024px the panel is always open: no Cerrar. */}
          <Button type="button" variant="ghost" onClick={closeForm} className="lg:hidden">
            Cerrar
          </Button>
        </div>

        <Field
          id="prov-nombre"
          label="Nombre"
          required
          value={draft.name}
          onChange={(e) => setDraft({ ...draft, name: e.target.value })}
        />
        <Field
          id="prov-contacto"
          label="Persona de contacto"
          value={draft.contactName}
          onChange={(e) => setDraft({ ...draft, contactName: e.target.value })}
        />
        <Field
          id="prov-telefono"
          label="Teléfono"
          type="tel"
          inputMode="tel"
          value={draft.phone}
          onChange={(e) => {
            const phone = e.target.value;
            setDraft({
              ...draft,
              phone,
              whatsapp: draft.whatsappSameAsPhone ? phone : draft.whatsapp,
            });
          }}
        />
        <label className="flex items-center gap-2 text-secondary text-text min-h-[var(--target-min)]">
          <input
            type="checkbox"
            className="size-4 accent-teja"
            checked={draft.whatsappSameAsPhone}
            onChange={(e) => {
              const same = e.target.checked;
              setDraft({
                ...draft,
                whatsappSameAsPhone: same,
                whatsapp: same ? draft.phone : draft.whatsapp,
              });
            }}
          />
          WhatsApp igual que el teléfono
        </label>
        {!draft.whatsappSameAsPhone ? (
          <Field
            id="prov-whatsapp"
            label="WhatsApp"
            type="tel"
            inputMode="tel"
            value={draft.whatsapp}
            onChange={(e) => setDraft({ ...draft, whatsapp: e.target.value })}
          />
        ) : null}
        <Field
          id="prov-email"
          label="Email"
          type="email"
          inputMode="email"
          value={draft.email}
          onChange={(e) => setDraft({ ...draft, email: e.target.value })}
        />
        <Field
          id="prov-web"
          label="Web"
          type="url"
          value={draft.website}
          onChange={(e) => setDraft({ ...draft, website: e.target.value })}
        />
        <section className="space-y-3 rounded-xl border border-border-light p-3" aria-labelledby="prov-pedidos-title">
          <h3 id="prov-pedidos-title" className="text-body font-semibold text-text">
            Pedidos
          </h3>
          <CompulsoryDaysPicker
            idPrefix="prov-reparto"
            label="Días de reparto"
            value={draft.deliveryDays}
            onChange={(deliveryDays) => setDraft({ ...draft, deliveryDays })}
          />
          <Field
            id="prov-antelacion"
            as="select"
            label="Antelación"
            value={draft.leadDays}
            onChange={(e) => setDraft({ ...draft, leadDays: e.target.value })}
          >
            {[0, 1, 2, 3, 4, 5, 6, 7].map((n) => (
              <option key={n} value={String(n)}>
                {n === 0
                  ? 'Pedir el mismo día del reparto'
                  : `Pedir con ${n} ${n === 1 ? 'día' : 'días'} de antelación`}
              </option>
            ))}
          </Field>
          <Field
            id="prov-hora-limite"
            as="select"
            label="Hora límite"
            value={draft.cutoffTime}
            onChange={(e) => setDraft({ ...draft, cutoffTime: e.target.value })}
          >
            {(TIME_OPTIONS.includes(draft.cutoffTime) ? TIME_OPTIONS : [draft.cutoffTime, ...TIME_OPTIONS]).map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </Field>
          <Field
            id="prov-como"
            as="select"
            label="Cómo se pide"
            value={draft.orderMethod}
            onChange={(e) => {
              // The contact fills itself from the supplier's Email, Web or Teléfono.
              const orderMethod = e.target.value as Draft['orderMethod'];
              const contacts = {
                email: draft.email,
                website: draft.website,
                phone: draft.phone,
                whatsapp: draft.whatsappSameAsPhone ? draft.phone : draft.whatsapp,
              };
              setDraft({
                ...draft,
                orderMethod,
                orderContact: prefillOrderContact(draft.orderMethod, orderMethod, draft.orderContact, contacts),
              });
            }}
          >
            <option value="">Sin indicar</option>
            <option value="portal">Portal</option>
            <option value="email">Email</option>
            <option value="telefono">Teléfono</option>
            <option value="whatsapp">WhatsApp</option>
          </Field>
          {contactField ? (
            // The same order_contact field; label and input type follow Cómo se pide.
            <Field
              id="prov-como-contacto"
              label={contactField.label}
              type={contactField.type}
              inputMode={contactField.inputMode}
              value={draft.orderContact}
              onChange={(e) => setDraft({ ...draft, orderContact: e.target.value })}
            />
          ) : null}
          <Field
            id="prov-minimo-eur"
            label="Pedido mínimo (€)"
            inputMode="decimal"
            value={draft.minOrderEur}
            error={isEurInput(draft.minOrderEur) ? undefined : 'Escribe un importe en euros, como 150 o 62,50'}
            onChange={(e) => setDraft({ ...draft, minOrderEur: e.target.value })}
          />
          <Field
            id="prov-minimo"
            label="Otras condiciones"
            value={draft.minOrder}
            onChange={(e) => setDraft({ ...draft, minOrder: e.target.value })}
          />
        </section>
        <div className="space-y-1">
          <label className="lbl" htmlFor="prov-notas">
            Notas
          </label>
          <textarea
            id="prov-notas"
            className="inp min-h-[6rem]"
            rows={3}
            value={draft.orderNotes}
            onChange={(e) => setDraft({ ...draft, orderNotes: e.target.value })}
          />
        </div>

        {!isNew && selectedId ? (
          <div className="flex flex-wrap gap-2 pt-1">
            {draft.phone.trim() ? (
              <a className="btn-secondary text-secondary" href={`tel:${phoneDigits(draft.phone) || draft.phone}`}>
                Llamar
              </a>
            ) : null}
            {waHref(draft.whatsappSameAsPhone ? draft.phone : draft.whatsapp) ? (
              <a
                className="btn-secondary text-secondary"
                href={waHref(draft.whatsappSameAsPhone ? draft.phone : draft.whatsapp) || undefined}
                target="_blank"
                rel="noreferrer"
              >
                WhatsApp
              </a>
            ) : null}
            {draft.email.trim() ? (
              <a className="btn-secondary text-secondary" href={`mailto:${draft.email.trim()}`}>
                Email
              </a>
            ) : null}
            {websiteHref(draft.website) ? (
              <a
                className="btn-secondary text-secondary"
                href={websiteHref(draft.website) || undefined}
                target="_blank"
                rel="noreferrer"
              >
                Web
              </a>
            ) : null}
          </div>
        ) : null}

        <div className="flex flex-wrap gap-2 pt-2">
          <Button type="submit" loading={busy}>
            Guardar
          </Button>
          {!isNew && selectedId ? (
            <>
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setAbsorbId('');
                  setMergeOpen(true);
                }}
                disabled={mergeCandidates.length === 0}
              >
                Absorber duplicado…
              </Button>
              <Button type="button" variant="danger" onClick={() => setDeactivateOpen(true)}>
                Desactivar
              </Button>
            </>
          ) : null}
        </div>
      </form>
    ) : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-page text-text">Proveedores</h1>
        </div>
        <Button type="button" onClick={openNew}>
          Nuevo proveedor
        </Button>
      </div>

      {err ? <p className="text-secondary text-rejected-text">{err}</p> : null}
      {toast ? <Toast tone="success" message={toast} /> : null}

      <div className={`grid grid-cols-1 gap-6 ${formOpen ? 'lg:grid-cols-2' : ''}`}>
        <div className={`space-y-2 ${formOpen ? 'max-lg:hidden' : ''}`}>
          {suppliers.length === 0 ? (
            <p className="text-secondary text-text-muted py-6">No hay proveedores activos.</p>
          ) : (
            <ul className="divide-y divide-border-light border border-border rounded-xl overflow-hidden bg-sal">
              {suppliers.map((s) => {
                const selected = selectedId === s.id;
                const count = s.productCount ?? 0;
                return (
                  <li key={s.id}>
                    <button
                      type="button"
                      data-supplier-id={s.id}
                      data-testid="supplier-row"
                      className={`w-full text-left px-3 py-3 min-h-[var(--target-min)] ${
                        selected ? 'bg-alpha-teja-7' : 'hover:bg-alpha-teja-7'
                      }`}
                      onClick={() => {
                        autoOpened.current = false;
                        openEdit(s);
                      }}
                    >
                      <span className="block font-semibold text-text">{supplierDisplay(s.name)}</span>
                      <span className="block text-secondary text-text-muted mt-0.5">
                        {[s.contactName, s.phone].filter(Boolean).join(', ') || 'Sin contacto'}
                        {', '}
                        {count === 1 ? '1 producto' : `${count} productos`}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {formOpen ? (
          <div className="fixed inset-0 z-50 overflow-y-auto bg-harina p-4 pt-[max(1rem,env(safe-area-inset-top))] lg:static lg:z-auto lg:overflow-visible lg:bg-transparent lg:p-0">
            {formPanel}
          </div>
        ) : null}
      </div>

      <Dialog
        open={deactivateOpen}
        title="Desactivar proveedor"
        onClose={() => setDeactivateOpen(false)}
        destructive
        secondaryAction={{ label: 'Cancelar', onClick: () => setDeactivateOpen(false) }}
        primaryAction={{
          label: 'Desactivar',
          loading: busy,
          onClick: () => void confirmDeactivate(),
        }}
      >
        <p>
          Se desactivará “{draft?.name || 'este proveedor'}”. Los productos vinculados se mantienen; no se
          borra el registro.
        </p>
      </Dialog>

      <Dialog
        open={mergeOpen}
        title="Absorber duplicado"
        onClose={() => {
          setMergeOpen(false);
          setAbsorbId('');
        }}
        destructive
        secondaryAction={{
          label: 'Cancelar',
          onClick: () => {
            setMergeOpen(false);
            setAbsorbId('');
          },
        }}
        primaryAction={{
          label: 'Absorber',
          loading: busy,
          disabled: !absorbId,
          onClick: () => void confirmAbsorb(),
        }}
      >
        <p>
          Elige el duplicado cuyos productos y datos de contacto vacíos se incorporarán a “
          {draft?.name || 'este proveedor'}”. El duplicado se desactivará; este proveedor permanece
          activo.
        </p>
        <Field
          id="absorb-from"
          as="select"
          label="Duplicado a absorber"
          value={absorbId}
          onChange={(e) => setAbsorbId(e.target.value)}
          required
        >
          <option value="">Elige un proveedor</option>
          {mergeCandidates.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
              {typeof s.productCount === 'number'
                ? ` (${s.productCount === 1 ? '1 producto' : `${s.productCount} productos`})`
                : ''}
            </option>
          ))}
        </Field>
        {absorbTarget ? (
          <p className="text-secondary text-text-muted">
            {absorbTarget.name} (
            {absorbTarget.productCount === 1
              ? '1 producto'
              : `${absorbTarget.productCount ?? 0} productos`}
            ) pasará a {draft?.name || 'este proveedor'} y se desactivará.
          </p>
        ) : null}
      </Dialog>
    </div>
  );
}
