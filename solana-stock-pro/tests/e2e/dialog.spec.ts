import { expect, test } from '@playwright/test';

test.describe('Dialog focus', () => {
  test('inline onClose keeps typing focus and returns focus to the trigger', async ({ page }) => {
    await page.goto('/dev/marca');
    await expect(page.getByRole('heading', { name: 'Guía de marca — Solana Stock' })).toBeVisible();

    const trigger = page.getByRole('button', { name: 'Abrir diálogo' });
    await trigger.click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.body.style.overflow)).toBe('hidden');

    const input = dialog.getByLabel('Motivo');
    await expect(input).toBeFocused();
    await input.fill('');
    await input.type('sigue aquí');
    await expect(input).toHaveValue('sigue aquí');
    await expect(input).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await expect.poll(() => page.evaluate(() => document.body.style.overflow)).not.toBe('hidden');
  });
});
