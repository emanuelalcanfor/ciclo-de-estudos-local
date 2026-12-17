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
  const administrator = { ...account, user_id: user.id, name: user.name, email: user.email, is_admin: true };
  let accounts = [administrator, account];
  const history = Array.from({ length: 15 }, (_, index) => ({
    actor: administrator.name,
    target: `Conta ${index + 1}`,
    operation: ['decision', 'revoke_sessions', 'delete_account'][index % 3],
    previous: 'pending', current: 'approved',
    reason: index === 0 ? 'Documentação conferida' : null,
    created_at: new Date(Date.UTC(2026, 11, 12, 12 - index)).toISOString(),
  }));
  await page.route('**/estudos?**', route => route.fulfill({
    contentType: 'text/html; charset=utf-8', body: markup.replaceAll('@@NONCE@@', 'synthetic'),
  }));
  await page.route('**/api/**', route => {
    const { pathname, searchParams } = new URL(route.request().url());
    if (pathname === '/api/bootstrap.js') return route.fulfill({
      contentType: 'text/javascript; charset=utf-8', body: `(() => { const initial = ${JSON.stringify(model)};\n${script}\n})();`,
    });
    if (pathname === '/api/admin') {
      const query = searchParams.get('q') || '';
      const status = searchParams.get('status');
      const offset = Number(searchParams.get('offset'));
      const matches = accounts.filter(row => (!status || row.status === status) &&
        (row.name.includes(query) || row.email.includes(query)));
      const administratorIndex = matches.findIndex(row => row.user_id === user.id);
      return route.fulfill({ json: {
        accounts: matches.slice(offset, offset + 26), matchedCount: matches.length,
        administratorIndex: administratorIndex < 0 ? null : administratorIndex,
        counts: { approved: 1 }, activeCount: 1, newCount: 1, history,
      } });
    }
    return route.fulfill({ json: { id: user.id, status: 'approved', revision: 1 } });
  });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/estudos?view=profile&tab=administracao');
  await expect(page.locator('[data-account-tab=administracao]')).toHaveAttribute('aria-pressed', 'true');
  const accountsTab = page.getByRole('button', { name: 'Contas', exact: true });
  await accountsTab.click();
  expect(await accountsTab.evaluate(button => getComputedStyle(button).transitionProperty)).toBe('box-shadow, opacity, filter, translate, scale');
  await expect(page.getByRole('button', { name: 'Pesquisar' })).toHaveCSS('transition-property', 'box-shadow, opacity, filter, translate, scale');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.getByText(account.email, { exact: true })).toBeVisible();
  await expect(page.locator('.cloud-admin-pinned article')).toContainText('Administrador');
  await expect(page.locator('.cloud-admin-pinned article')).not.toContainText('Autorizado');
  const pages = page.getByRole('navigation', { name: 'Páginas de resultados' });
  const pageButton = number => pages.getByRole('button', { name: `Página ${number}`, exact: true });
  await expect(pages.getByRole('button')).toHaveCount(1);
  await expect(pageButton(1)).toHaveAttribute('aria-current', 'page');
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
    await page.locator('[data-accent-theme-option="blue"]').first().evaluate(button => button.click());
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

  const rows = page.locator('.cloud-accounts article');
  const pending = Array.from({ length: 12 }, (_, index) => ({
    ...account, user_id: `pending-${index}`, name: `Pessoa ${index + 1}`, email: `pessoa${index + 1}@example.test`, status: 'pending',
  }));
  accounts = [account, ...pending.slice(0, 4), administrator, ...pending.slice(4)];
  await page.getByRole('button', { name: 'Solicitações', exact: true }).click();
  await expect(rows).toHaveCount(5);
  await expect(rows.locator('[data-status=pending]')).toHaveCount(5);
  await expect(page.locator('.cloud-admin-pinned')).toBeHidden();
  await expect(pageButton(2)).toBeVisible();
  await expect(pageButton(3)).toBeVisible();
  await page.getByRole('button', { name: 'Próxima página' }).click();
  await expect(pageButton(2)).toHaveAttribute('aria-current', 'page');
  await expect(rows.first()).toContainText('pessoa6@example.test');
  await pageButton(3).click();
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText('pessoa11@example.test');
  await page.getByRole('button', { name: 'Contas', exact: true }).click();
  await expect(rows).toHaveCount(5);
  await expect(page.locator('.cloud-admin-pinned article')).toContainText(user.email);
  await pageButton(3).click();
  await expect(rows).toHaveCount(3);
  await expect(rows.first()).toContainText('pessoa10@example.test');
  await expect(pageButton(3)).toHaveAttribute('aria-current', 'page');
  await page.getByRole('button', { name: 'Página anterior' }).click();
  await expect(rows.first()).toContainText('pessoa5@example.test');
  await expect(page.locator('.cloud-admin-pinned article')).toContainText('Administrador');
  await page.locator('.cloud-admin-profile .v433-pagination').scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath('admin-paginacao-celular.png') });
  await pageButton(1).click();
  await expect(rows.first()).toContainText(account.email);
  await expect(page.locator('#cloudAccountsTitle').locator('..').getByText(user.email, { exact: true })).toHaveCount(1);
  await page.getByRole('button', { name: 'Solicitações', exact: true }).click();
  await page.locator('#adminSearch').fill('pessoa');
  accounts = [administrator, ...pending.slice(0, 8)];
  await page.getByRole('button', { name: 'Pesquisar' }).click();
  await expect(pageButton(2)).toBeVisible();
  await expect(pageButton(3)).toHaveCount(0);
  await pageButton(2).click();
  await expect(rows).toHaveCount(3);
  await expect(pageButton(2)).toHaveAttribute('aria-current', 'page');

  await page.getByRole('button', { name: 'Histórico', exact: true }).click();
  const recent = page.getByRole('region', { name: 'Atividade recente' });
  const entries = recent.getByRole('listitem');
  await expect(entries).toHaveCount(12);
  await expect(entries.first()).toContainText('Documentação conferida');
  await expect(entries.first().locator('[data-status=approved]')).toHaveText('Autorizado');
  await expect(entries.nth(1)).toContainText('Revogação de sessões');
  await expect(entries.nth(2)).toContainText('Exclusão de conta');
  expect(await entries.locator('time').evaluateAll(times => times.map(time => time.dateTime)))
    .toEqual(history.slice(0, 12).map(item => item.created_at));
  for (const [label, width, height] of [['celular', 390, 844], ['desktop', 1440, 900]]) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await entries.first().evaluate(entry => entry.scrollIntoView({ block: 'center' }));
    await page.screenshot({ path: info.outputPath(`admin-historico-${label}.png`) });
  }
  expect(errors).toEqual([]);
});

test('acesso em análise exibe o PNG completo da entrada em desktop e celular', async ({ page }, info) => {
  const [markup, login] = await Promise.all([
    readFile('.generated/account.html', 'utf8'), readFile('.generated/login.html', 'utf8'),
  ]);
  const original = login.match(/const BRAND_IMAGES=\{"blue":"([^"]+)"/)[1];
  await page.route('**/acesso', route => route.fulfill({
    contentType: 'text/html; charset=utf-8',
    body: markup.replace('@@MODEL@@', '{"status":"pending"}'),
  }));
  await page.goto('/acesso');
  await expect(page.getByRole('heading', { name: 'Acesso em análise' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ciclo de Estudos' })).toHaveAttribute('href', '/estudos');
  const logo = page.getByRole('img', { name: 'Ciclo de Estudos', exact: true });
  await expect(logo).toHaveAttribute('src', original);
  for (const [label, width, height] of [['desktop', 1440, 900], ['celular', 390, 844]]) {
    await page.setViewportSize({ width, height });
    await logo.evaluate(img => img.decode());
    expect(await logo.evaluate(img => Math.abs(img.width / img.height - img.naturalWidth / img.naturalHeight))).toBeLessThan(.1);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.screenshot({ path: info.outputPath(`acesso-${label}.png`) });
  }
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.screenshot({ path: info.outputPath('acesso-escuro.png') });
});

test('menu da conta, controle de senha e saída usam os fluxos existentes', async ({ page }, info) => {
  const [markup, script] = await Promise.all([
    readFile('.generated/study.html', 'utf8'), readFile('.generated/study-bootstrap.js', 'utf8'),
  ]);
  const id = '10000000-0000-4000-8000-000000000001';
  const model = { user: { id, name: 'Conta Visual', email: 'visual@example.test' }, revision: 0, body: { state: null, preferences: {} } };
  let revision = 0;
  let logouts = 0;
  await page.route('**/estudos', route => route.fulfill({ contentType: 'text/html', body: markup }));
  await page.route('**/api/**', route => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/api/bootstrap.js') return route.fulfill({
      contentType: 'text/javascript', body: `(() => { const initial = ${JSON.stringify(model)};\n${script}\n})();`,
    });
    if (pathname === '/api/auth/logout') {
      logouts++;
      return route.fulfill({ json: { next: '/' } });
    }
    if (pathname === '/api/study') return route.fulfill({ json: { revision: ++revision } });
    return route.fulfill({ json: { id, status: 'approved' } });
  });
  await page.goto('/estudos');
  const trigger = page.getByRole('button', { name: 'Menu da conta' });
  const chevron = trigger.locator('.v441-profile-chevron');
  const menu = page.locator('#cloudProfileMenu');
  const security = page.locator('[data-account-pane=seguranca]');
  const passwords = security.locator('.cloud-password');
  for (const [label, width, height] of [['desktop', 1440, 900], ['celular', 390, 844]]) {
    await page.setViewportSize({ width, height });
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await expect(chevron).toBeVisible();
    await expect(chevron).toHaveCSS('transform', 'matrix(0, 1, -1, 0, 0, 0)');
    await trigger.click();
    await expect(menu).toBeVisible();
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await expect(chevron).toHaveCSS('transition-property', 'transform');
    await expect(chevron).toHaveCSS('transform', 'matrix(0, -1, 1, 0, 0, 0)');
    await expect(menu.locator('svg[fill=currentColor]')).toHaveCount(2);
    await menu.screenshot({ path: info.outputPath(`menu-${label}.png`) });
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await expect(chevron).toHaveCSS('transform', 'matrix(0, 1, -1, 0, 0, 0)');
    await trigger.click();
    await menu.getByRole('button', { name: 'Meu perfil' }).click();
    await page.getByRole('button', { name: 'Segurança', exact: true }).click();
    await expect(security).toBeVisible();
    await expect(passwords).toHaveCount(3);
    for (const row of await passwords.all()) {
      const toggle = row.getByRole('button', { name: 'Mostrar senha' });
      expect(await toggle.evaluate(button => getComputedStyle(button).borderTopWidth)).toBe('0px');
      await toggle.hover();
      expect(await toggle.evaluate(button => getComputedStyle(button).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
      await toggle.click();
      await expect(row.locator('input')).toHaveAttribute('type', 'text');
      const hide = row.getByRole('button', { name: 'Ocultar senha' });
      expect(await hide.evaluate(button => ({
        background: getComputedStyle(button).backgroundColor, transition: getComputedStyle(button).transitionDuration,
      }))).toEqual({ background: 'rgba(0, 0, 0, 0)', transition: '0s' });
      await hide.click();
      await expect(row.locator('input')).toHaveAttribute('type', 'password');
      expect(await toggle.evaluate(button => {
        const bounds = button.getBoundingClientRect();
        return [...document.querySelectorAll('.v470-ink-layer')].some(layer =>
          parseFloat(layer.style.left) === bounds.left && parseFloat(layer.style.top) === bounds.top);
      })).toBe(false);
    }
    const [old, next, confirm] = await Promise.all((await passwords.all()).map(row => row.boundingBox()));
    expect(confirm.x).toBeCloseTo(next.x, 0);
    if (label === 'desktop') {
      expect(next.x).toBeGreaterThan(old.x);
      expect(next.y).toBeCloseTo(old.y, 0);
    } else {
      expect(next.x).toBeCloseTo(old.x, 0);
      expect(next.y).toBeGreaterThan(old.y);
    }
    expect(confirm.y).toBeGreaterThan(next.y);
    await expect(page.locator('#localLogout svg[fill=currentColor]')).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.mouse.move(0, 0);
    await page.locator('#localPasswordForm').screenshot({ path: info.outputPath(`seguranca-${label}.png`) });
    const logout = page.locator('#localLogout');
    await logout.evaluate(button => button.scrollIntoView({ block: 'center' }));
    await logout.click({ trial: true });
    await logout.screenshot({ path: info.outputPath(`sair-${label}.png`) });
  }
  for (const theme of ['dark', 'black']) {
    await page.locator(`[data-theme-mode-option="${theme}"]`).first().evaluate(button => button.click());
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await page.locator('#localPasswordForm').screenshot({ path: info.outputPath(`seguranca-${theme}.png`) });
    await trigger.click();
    await expect(menu).toBeVisible();
    await menu.screenshot({ path: info.outputPath(`menu-${theme}.png`) });
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
  }
  await trigger.click();
  await expect(menu).toBeVisible();
  await menu.getByRole('button', { name: 'Sair', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  expect(logouts).toBe(1);
});
