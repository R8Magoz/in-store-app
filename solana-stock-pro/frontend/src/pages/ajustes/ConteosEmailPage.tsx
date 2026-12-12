/**
 * Admin, "Conteos y email" (`/admin/conteos-y-email`): Conteos on top (two counts a day), Email
 * below (switch, recipients, send times per weekday, Últimos envíos). One Guardar at the bottom
 * (sticky on phones) saves both sections; leaving with unsaved changes asks first. The old
 * Email diario and Conteos addresses redirect here.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useBlocker } from 'react-router-dom';
import { Button } from '../../components/Button';
import { Dialog } from '../../components/Dialog';
import { Toast } from '../../components/Toast';
import { ConteosSection } from './ConteosPage';
import { EmailSection, UltimosEnvios } from './EmailDiarioPage';
import type { SectionHandle } from './sectionHandle';

export default function ConteosEmailPage() {
  const conteos = useRef<SectionHandle>(null);
  const email = useRef<SectionHandle>(null);
  const [dirtyConteos, setDirtyConteos] = useState(false);
  const [dirtyEmail, setDirtyEmail] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveErr, setSaveErr] = useState('');
  const [toast, setToast] = useState('');
  const [leaveOpen, setLeaveOpen] = useState(false);
  const dirty = dirtyConteos || dirtyEmail;

  const onDirtyConteos = useCallback((d: boolean) => setDirtyConteos(d), []);
  const onDirtyEmail = useCallback((d: boolean) => setDirtyEmail(d), []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(''), 3000);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Leaving with unsaved changes: the app's dialog for links, the browser's for reload or close.
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    if (blocker.state === 'blocked') setLeaveOpen(true);
  }, [blocker.state]);
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  /** Saves both sections. True when nothing failed. */
  async function saveAll(): Promise<boolean> {
    setSaving(true);
    setSaveErr('');
    setToast('');
    try {
      const errors = [await conteos.current?.save(), await email.current?.save()].filter(Boolean);
      if (errors.length) {
        setSaveErr(errors.join(' '));
        return false;
      }
      setToast('Cambios guardados');
      return true;
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="text-page text-text">Conteos y email</h1>
      <ConteosSection ref={conteos} onDirty={onDirtyConteos} />
      <EmailSection ref={email} onDirty={onDirtyEmail} />

      {/* One Guardar for the page: sticky at the bottom on phones. */}
      <div
        className="sticky bottom-0 z-20 -mx-4 space-y-2 border-t border-border bg-sal px-4 py-3 sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0"
        data-testid="guardar-barra"
      >
        {saveErr ? (
          <p className="text-secondary text-rejected-text" role="alert">
            {saveErr}
          </p>
        ) : null}
        <Button onClick={() => void saveAll()} loading={saving} disabled={!dirty || saving} className="w-full sm:w-auto">
          Guardar
        </Button>
      </div>
      <UltimosEnvios />
      {toast ? <Toast tone="success" message={toast} className="fixed bottom-20 left-1/2 z-50 -translate-x-1/2 sm:bottom-4" /> : null}

      <Dialog
        open={leaveOpen}
        title="Tienes cambios sin guardar"
        onClose={() => {
          setLeaveOpen(false);
          if (blocker.state === 'blocked') blocker.reset();
        }}
        stackedActions={[
          {
            label: 'Guardar y salir',
            variant: 'primary',
            loading: saving,
            disabled: saving,
            onClick: () => {
              void (async () => {
                const ok = await saveAll();
                setLeaveOpen(false);
                if (blocker.state !== 'blocked') return;
                // Saved: go where the person was going. A failed save stays here, with its error.
                if (ok) blocker.proceed();
                else blocker.reset();
              })();
            },
          },
          {
            label: 'Seguir editando',
            variant: 'secondary',
            disabled: saving,
            onClick: () => {
              setLeaveOpen(false);
              if (blocker.state === 'blocked') blocker.reset();
            },
          },
          {
            label: 'Salir sin guardar',
            variant: 'ghost',
            disabled: saving,
            onClick: () => {
              setLeaveOpen(false);
              if (blocker.state === 'blocked') blocker.proceed();
            },
          },
        ]}
      >
        <p className="text-body text-text">
          {dirtyConteos && dirtyEmail ? 'Conteos y email.' : dirtyConteos ? 'Conteos.' : 'Email.'}
        </p>
      </Dialog>
    </div>
  );
}
