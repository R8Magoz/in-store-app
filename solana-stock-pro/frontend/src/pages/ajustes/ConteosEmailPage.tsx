/**
 * Admin, "Conteos y email" (`/admin/conteos-y-email`): Conteos on top (two counts a day), Email
 * below (switch, recipients, send times per weekday, Últimos envíos). The old Email diario and
 * Conteos addresses redirect here.
 */
import { ConteosSection } from './ConteosPage';
import { EmailSection } from './EmailDiarioPage';

export default function ConteosEmailPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="text-2xl text-text">Conteos y email</h1>
      <ConteosSection />
      <EmailSection />
    </div>
  );
}
