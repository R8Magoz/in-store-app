import { FormEvent, useCallback, useEffect, useState } from 'react';
import type { Supplier } from '../../api/client';
import { catalogueApi, userFacingApiError} from '../../api/client';
import { Button } from '../../components/Button';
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
  const [mergeIntoId, setMergeIntoId] = useState('');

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

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 2500);
    return () => clearTimeout(t);
  }, [toast]);

  function openNew() {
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
    setMergeIntoId('');
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!draft) return;
    const name = draft.name.trim();
    if (!name) {
      setErr('El nombre del proveedor es obligatorio');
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
    };
    setBusy(true);
    setErr('');
    try {
      if (isNew || !selectedId) {
        await catalogueApi.createSupplier(body);
        setToast('Proveedor creado');
      } else {
        await catalogueApi.patchSupplier(selectedId, body);
        setToast('Proveedor guardado');
      }
      closeForm();
      await load();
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
      closeForm();
      await load();
    } catch (ex) {
      setErr(userFacingApiError(ex, 'No se pudo desactivar'));
    } finally {
      setBusy(false);
    }
  }

  async function confirmMerge() {
    if (!selectedId || !mergeIntoId) return;
    setBusy(true);
    setErr('');
    try {
      const result = await catalogueApi.mergeSupplier(selectedId, mergeIntoId);
      const intoName = result.intoSupplier?.name || 'el proveedor elegido';
      setToast(`Fusionado en «${intoName}» (${result.moved} movidos)`);
      setMergeOpen(false);
      setMergeIntoId('');
      closeForm();
      await load();
    } catch (ex) {
      setErr(userFacingApiError(ex, 'No se pudo fusionar'));
    } finally {
      setBusy(false);
    }
  }

  const mergeCandidates = suppliers.filter((s) => s.id !== selectedId);

  const formPanel =
    formOpen && draft ? (
      <form className="card space-y-3" onSubmit={(e) => void save(e)}>
        <div className="flex items-start justify-between gap-2">
          <h2 className="text-lg font-semibold text-text">
            {isNew ? 'Nuevo proveedor' : 'Editar proveedor'}
          </h2>
          <Button type="button" variant="ghost" onClick={closeForm}>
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
        <label className="flex items-center gap-2 text-sm text-text min-h-[var(--target-min)]">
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
              <a className="btn-secondary text-sm" href={`tel:${phoneDigits(draft.phone) || draft.phone}`}>
                Llamar
              </a>
            ) : null}
            {waHref(draft.whatsappSameAsPhone ? draft.phone : draft.whatsapp) ? (
              <a
                className="btn-secondary text-sm"
                href={waHref(draft.whatsappSameAsPhone ? draft.phone : draft.whatsapp) || undefined}
                target="_blank"
                rel="noreferrer"
              >
                WhatsApp
              </a>
            ) : null}
            {draft.email.trim() ? (
              <a className="btn-secondary text-sm" href={`mailto:${draft.email.trim()}`}>
                Email
              </a>
            ) : null}
            {websiteHref(draft.website) ? (
              <a
                className="btn-secondary text-sm"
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
                  setMergeIntoId('');
                  setMergeOpen(true);
                }}
                disabled={mergeCandidates.length === 0}
              >
                Fusionar con…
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
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl md:text-3xl text-text">Proveedores</h1>
          <p className="text-sm text-text-muted mt-1">Contactos y productos vinculados.</p>
        </div>
        <Button type="button" onClick={openNew}>
          Nuevo proveedor
        </Button>
      </div>

      {err ? <p className="text-sm text-rejected-text">{err}</p> : null}
      {toast ? <Toast tone="success" message={toast} /> : null}

      <div className={`grid grid-cols-1 gap-6 ${formOpen ? 'lg:grid-cols-2' : ''}`}>
        <div className={`space-y-2 ${formOpen ? 'max-lg:hidden' : ''}`}>
          {suppliers.length === 0 ? (
            <p className="text-sm text-text-muted py-6">No hay proveedores activos.</p>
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
                      onClick={() => openEdit(s)}
                    >
                      <span className="block font-semibold text-text">{s.name}</span>
                      <span className="block text-sm text-text-muted mt-0.5">
                        {[s.contactName, s.phone].filter(Boolean).join(' · ') || 'Sin contacto'}
                        {' · '}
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
          Se desactivará «{draft?.name || 'este proveedor'}». Los productos vinculados se mantienen; no se
          borra el registro.
        </p>
      </Dialog>

      <Dialog
        open={mergeOpen}
        title="Fusionar proveedor"
        onClose={() => {
          setMergeOpen(false);
          setMergeIntoId('');
        }}
        destructive
        secondaryAction={{
          label: 'Cancelar',
          onClick: () => {
            setMergeOpen(false);
            setMergeIntoId('');
          },
        }}
        primaryAction={{
          label: 'Fusionar',
          loading: busy,
          onClick: () => void confirmMerge(),
        }}
      >
        <p>
          Los productos de «{draft?.name || 'este proveedor'}» pasarán al proveedor elegido y este quedará
          desactivado.
        </p>
        <Field
          id="merge-into"
          as="select"
          label="Fusionar con"
          value={mergeIntoId}
          onChange={(e) => setMergeIntoId(e.target.value)}
          required
        >
          <option value="">Elige un proveedor</option>
          {mergeCandidates.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </Field>
      </Dialog>
    </div>
  );
}
