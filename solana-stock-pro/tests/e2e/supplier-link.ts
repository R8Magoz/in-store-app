import { expect, type Page } from '@playwright/test';

/**
 * Every product needs a supplier (POST /api/products rejects one without): the link for a test
 * product, to one shared test supplier ("Proveedor de pruebas", created once).
 */
export async function supplierLinks(page: Page) {
  const name = 'Proveedor de pruebas';
  const list = (await (await page.request.get('/api/suppliers')).json()).suppliers as { id: string; name: string; isActive?: boolean }[];
  let id = list.find((s) => s.name === name && s.isActive !== false)?.id;
  if (!id) {
    const created = await page.request.post('/api/suppliers', { data: { name } });
    expect(created.ok(), `create ${name}`).toBeTruthy();
    id = (await created.json()).supplier.id as string;
  }
  return [{ supplierId: id, conversionToBase: 1, isPreferred: true }];
}
