import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test('administração integrada em três temas e nove paletas com dados sintéticos', async ({ page }, info) => {
  test.setTimeout(120_000);
  const [markup, script] = await Promise.all([
    readFile('.generated/study.html', 'utf8'), readFile('.generated/study-bootstrap.js', 'utf8'),
  ]);
  const user = { id: '10000000-0000-4000-8000-000000000001', name: 'Admin de Teste', email: 'admin@example.test' };
  const model = { user, revision: 0, body: { state: null, preferences: {} }, admin: true, mfa: true };
  const account = {
    user_id: '10000000-0000-4000-8000-000000000002', name: 'Ana de Teste',
    email: 'ana@example.test', status: 'approved', is_admin: false, session_count: 2,
    created_at: '2026-12-01T10:00:00Z', email_confirmed_at: '2026-12-01T10:00:00Z',
  };
  await page.route('**/estudos?**', route => route.fulfill({
    contentType: 'text/html; charset=utf-8', body: markup.replaceAll('@@NONCE@@', 'synthetic'),
  }));
  await page.route('**/api/**', route => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/api/bootstrap.js') return route.fulfill({
      contentType: 'text/javascript; charset=utf-8', body: `(() => { const initial = ${JSON.stringify(model)};\n${script}\n})();`,
    });
    if (pathname === '/api/admin') return route.fulfill({
      json: { accounts: [account], counts: { approved: 1 }, activeCount: 1, newCount: 1, history: [] },
    });
    return route.fulfill({ json: { id: user.id, status: 'approved', revision: 1 } });
  });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/estudos?view=profile&tab=administracao');
  await expect(page.locator('[data-account-tab=administracao]')).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Contas', exact: true }).click();
  await expect(page.getByText(account.email, { exact: true })).toBeVisible();
  await page.mouse.move(0, 0);

  const palettes = await page.locator('[data-accent-theme-option]').evaluateAll(
    options => Array.from(new Set(options.map(option => option.dataset.accentThemeOption))),
  );
  expect(palettes).toHaveLength(9);
  for (const theme of ['light', 'dark', 'black']) {
    await page.locator(`[data-theme-mode-option="${theme}"]`).first().evaluate(button => button.click());
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    for (const palette of palettes) {
      await page.locator(`[data-accent-theme-option="${palette}"]`).first().evaluate(button => button.click());
      await expect(page.locator('html')).toHaveAttribute('data-accent-theme', palette);
      const result = await new AxeBuilder({ page }).include('.cloud-admin-profile')
        .withTags(['wcag2a', 'wcag2aa']).analyze();
      expect(result.violations.map(violation => ({
        id: violation.id, elements: violation.nodes.map(node => ({ target: node.target, detail: node.failureSummary })),
      })), `${theme} / ${palette}`).toEqual([]);
    }
    await page.screenshot({ path: info.outputPath(`admin-local-${theme}.png`) });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await expect.poll(() => page.locator('.cloud-admin-search').evaluate(box => {
    const center = element => {
      const rect = element.getBoundingClientRect();
      return rect.y + rect.height / 2;
    };
    return Math.abs(center(box.querySelector('input')) - center(box.querySelector('svg')));
  })).toBeLessThan(1);
  const opener = page.locator('.cloud-account-menu summary');
  await opener.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Suspender', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(opener).toBeFocused();
  await page.screenshot({ path: info.outputPath('admin-local-celular.png') });
  expect(errors).toEqual([]);
});
