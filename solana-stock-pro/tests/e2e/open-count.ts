import type { Page } from '@playwright/test';

/**
 * Conteo shows no "Empezar conteo" while today's count is sent (Conteo v3), so a spec that needs
 * an open count after another spec sent one opens it through the API, then reloads Conteo.
 */
export async function ensureOpenCount(page: Page) {
  const open = await (await page.request.get('/api/stock/counts/sessions/open')).json();
  if (open.session?.id) return;
  const started = await page.request.post('/api/stock/counts/sessions', { data: {} });
  if (!started.ok()) throw new Error(`could not open a count: ${started.status()}`);
  await page.reload();
}
