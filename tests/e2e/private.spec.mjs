import { createHmac } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const password = process.env.CICLO_TEST_PASSWORD;
const area = /\/estudos$/;
const alias = name => `${name}@ciclo.example.net`;

async function login(page, name, remember = false) {
  await page.goto('/');
  await page.locator('#demoEmail').fill(alias(name));
  await page.locator('#demoPassword').fill(password);
  if (remember) await page.locator('#localRemember').check();
  await page.locator('#localAuthForm button[type=submit]').click();
}

async function step(page, view) {
  await page.locator(`.nav [data-view=${view}]`).first().click();
  await expect(page.locator(`#appRoot #${view}View`).first()).toBeVisible();
}

function token(secret) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const char of secret.replaceAll('=', '').toUpperCase()) bits += alphabet.indexOf(char).toString(2).padStart(5, '0');
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map(value => parseInt(value, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const hash = createHmac('sha1', key).update(counter).digest();
  const number = hash.readUInt32BE(hash.at(-1) & 15) & 0x7fffffff;
  return String(number % 1_000_000).padStart(6, '0');
}

test('entrada, teclado, recuperação e acesso direto de visitante', async ({ page, request }, info) => {
  const response = await page.goto('/');
  expect(response.headers()['content-security-policy']).toContain("script-src-attr 'none'");
  expect(response.headers()['cache-control']).toContain('no-store');
  await expect(page.getByRole('heading', { name: 'Entre na sua conta' })).toBeVisible();
  await expect(page.getByText('Acesso local', { exact: false })).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('login-desktop.png') });
  const toggler = page.getByRole('button', { name: 'Mostrar senha' });
  await toggler.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#demoPassword')).toHaveAttribute('type', 'text');
  await page.getByRole('button', { name: 'Esqueceu sua senha?' }).click();
  await expect(page.getByRole('heading', { name: 'Recuperar senha' })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  const a11y = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(a11y.violations.map(item => item.id)).toEqual([]);
  const legacy = await request.get('/estudos.html', { maxRedirects: 0 });
  expect(legacy.headers().location).toBe('/');
  const bootstrap = await request.get('/api/bootstrap.js');
  expect(bootstrap.status()).toBe(403);
  expect((await request.post('/api/auth/logout', { data: {} })).status()).toBe(403);
});

test('link antigo, conexão e limite de reenvio mantêm opções de recuperação acessíveis', async ({ page }) => {
  await page.goto('/auth/callback?error_code=otp_expired');
  await expect(page.getByRole('heading', { name: 'Entre na sua conta' })).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('Link inválido, expirado ou já usado.');
  await page.getByRole('button', { name: 'Confirmar e-mail' }).click();
  await page.getByLabel('E-mail', { exact: true }).fill('piloto@example.test');
  const resend = page.getByRole('button', { name: 'Reenviar e-mail' });
  await page.route('**/api/auth/resend', route => route.abort('internetdisconnected'), { times: 1 });
  await resend.click();
  await expect(page.getByRole('alert')).toContainText('Falha de conexão');
  let sends = 0;
  await page.route('**/api/auth/resend', route => {
    sends++;
    return route.fulfill({ status: 429, json: { message: 'O serviço limitou os envios.', retryAfter: 83 } });
  });
  await resend.click();
  await expect(page.getByRole('alert')).toContainText('O serviço limitou os envios.');
  await expect(page.getByRole('button', { name: /Reenviar em 8[0-3] s/ })).toBeDisabled();
  expect(sends).toBe(1);
  await page.getByRole('button', { name: 'Voltar à entrada' }).click();
  await expect(page.getByRole('heading', { name: 'Entre na sua conta' })).toBeVisible();
});

test.describe('Supabase real de homologação', () => {
  test.skip(!password, 'Requer as contas sintéticas e a senha de homologação.');

  test('sessão persistente retoma o acesso após recarga, troca de modo e reabertura', async ({ browser, baseURL }, info) => {
    const profile = await mkdtemp(join(tmpdir(), 'ciclo-browser-'));
    const launch = () => browser.browserType().launchPersistentContext(profile, {
      baseURL, channel: info.project.use.channel, viewport: { width: 390, height: 844 },
    });
    let context;
    try {
      context = await launch();
      let page = context.pages()[0];
      const cdp = await context.newCDPSession(page);
      const desktopAgent = await page.evaluate(() => navigator.userAgent);
      await cdp.send('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/130.0.0.0 Mobile Safari/537.36' });
      await login(page, 'alpha', true);
      await expect(page).toHaveURL(area);
      await page.reload();
      await expect(page.locator('#dashboardView')).toBeVisible();
      const sessionCookies = (await context.cookies()).filter(cookie => /^(?:__Host-)?ciclo-(?:session(?:\.\d+)?|remember)$/.test(cookie.name));
      expect(sessionCookies.some(cookie => cookie.name.endsWith('-remember'))).toBe(true);
      expect(sessionCookies.some(cookie => cookie.name.includes('-session'))).toBe(true);
      for (const cookie of sessionCookies) {
        expect(cookie.httpOnly).toBe(true);
        expect(cookie.expires).toBeGreaterThan(Date.now() / 1000);
      }
      await cdp.send('Emulation.setUserAgentOverride', { userAgent: desktopAgent });
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('/');
      await expect(page).toHaveURL(area);
      await context.close();

      context = await launch();
      page = context.pages()[0];
      await page.goto('/');
      await expect(page).toHaveURL(area);
      await expect(page.locator('#dashboardView')).toBeVisible();
      await page.getByRole('button', { name: 'Configurar meu ciclo de estudos', exact: true }).click();
      await expect(page.locator('#settingsView')).toBeVisible();
      for (const id of ['newCycleBtn', 'resetCounterBtn', 'recoveryCenterBtn']) {
        const icon = page.locator(`#${id} > svg`);
        await expect(icon).toBeVisible();
        await expect(icon).toHaveAttribute('viewBox', '0 0 24 24');
        const bounds = await icon.boundingBox();
        const button = await icon.locator('..').boundingBox();
        expect(bounds.width).toBeCloseTo(bounds.height);
        expect(bounds.y + bounds.height / 2).toBeCloseTo(button.y + button.height / 2, 1);
      }
      await page.locator('.settings-maintenance').screenshot({ path: info.outputPath('manutencao-movel.png') });
    } finally {
      await context?.close();
      await rm(profile, { recursive: true, force: true });
    }
  });

  test('e-mail não confirmado e conta pendente ficam fora dos estudos', async ({ page }, info) => {
    await login(page, 'unconfirmed');
    await expect(page.locator('#localAuthFeedback')).toContainText('E-mail ou senha inválidos.');
    await expect(page).toHaveURL(/\/$/);
    await login(page, 'pending');
    await expect(page.getByRole('heading', { name: 'Acesso em análise' })).toBeVisible();
    await page.screenshot({ path: info.outputPath('acesso-pendente.png') });
    await page.goto('/estudos.html');
    await expect(page).toHaveURL(/\/acesso$/);
    expect((await page.request.get('/api/admin')).status()).toBe(403);
    expect((await page.request.get('/api/bootstrap.js')).status()).toBe(403);
  });

  test('módulos, temas, persistência entre dispositivos e proteção administrativa', async ({ page, browser }, info) => {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.text().includes('Content Security Policy')) errors.push(message.text()); });
    await login(page, 'alpha');
    await expect(page).toHaveURL(area);
    const sessionCookies = (await page.context().cookies()).filter(cookie => /^(?:__Host-)?ciclo-session(?:\.\d+)?$/.test(cookie.name));
    expect(sessionCookies.length).toBeGreaterThan(0);
    expect(sessionCookies.every(cookie => cookie.expires === -1)).toBe(true);
    expect((await page.request.get('/', { maxRedirects: 0 })).status()).toBe(200);
    await expect(page.locator('#dashboardView')).toBeVisible();
    await step(page, 'settings');
    const name = 'Revisão ' + Date.now();
    await page.locator('#newSubjectName').fill(name);
    const persisted = page.waitForResponse(response => response.url().endsWith('/api/study') && response.ok());
    await page.locator('#addSubjectForm button[type=submit]').click();
    await persisted;
    const copy = await browser.newContext();
    try {
      const second = await copy.newPage();
      await login(second, 'alpha');
      await expect(second).toHaveURL(area);
      await step(second, 'settings');
      await expect(second.locator('.subject-row-name').filter({ hasText: name })).toBeVisible();
      await page.locator('#newSubjectName').fill('Na nuvem ' + Date.now());
      const firstWrite = page.waitForResponse(response => response.url().endsWith('/api/study') && response.ok());
      await page.locator('#addSubjectForm button[type=submit]').click();
      await firstWrite;
      await second.locator('#newSubjectName').fill('Rascunho ' + Date.now());
      await second.locator('#addSubjectForm button[type=submit]').click();
      await expect(second.locator('.cloud-sync [role=status]')).toContainText('Outro dispositivo');
      const draft = second.waitForEvent('download');
      await second.getByRole('button', { name: 'Baixar rascunho' }).click();
      expect((await draft).suggestedFilename()).toBe('ciclo-alteracoes-pendentes.json');
    } finally {
      await copy.close();
    }
    for (const view of ['studyPlans', 'calendar', 'reviewCalendar', 'contests', 'questionPerformance', 'flashcards']) await step(page, view);
    for (const theme of ['light', 'dark', 'black']) {
      await step(page, 'themes');
      await page.locator(`[data-theme-mode-option=${theme}]`).first().click();
      await step(page, 'dashboard');
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      await page.screenshot({ path: info.outputPath('painel-' + theme + '.png') });
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    await page.screenshot({ path: info.outputPath('painel-celular.png') });
    expect((await page.request.get('/admin')).status()).toBe(403);
    expect((await page.request.get('/api/admin')).status()).toBe(403);
    await page.goto('/estudos?view=profile&tab=administracao');
    await expect(page.locator('#profileView')).toBeVisible();
    await expect(page.locator('[data-account-tab=administracao]')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('backup JSON antigo exige confirmação e persiste a migração', async ({ page }) => {
    await login(page, 'beta');
    await expect(page).toHaveURL(area);
    await step(page, 'settings');
    const name = 'História sintética';
    const backup = { version: 1, subjects: [{ id: 'legacy-subject', name }], cycle: ['legacy-subject'] };
    await page.locator('#importFile').setInputFiles({
      name: 'ciclo-v1-teste.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)),
    });
    await expect(page.getByText('Substituir os dados atuais?', { exact: true })).toBeVisible();
    const withoutCopy = page.locator('#actionConfirmNoCopyAccept');
    if (await withoutCopy.isVisible()) await withoutCopy.check();
    const synced = page.waitForResponse(response => response.url().endsWith('/api/study') && response.ok());
    await page.getByRole('button', { name: 'Importar backup', exact: true }).last().click();
    await synced;
    await page.reload();
    await step(page, 'settings');
    await expect(page.locator('.subject-row-name').filter({ hasText: name })).toBeVisible();
    const download = page.waitForEvent('download');
    await page.locator('#exportBtn').click();
    expect((await download).suggestedFilename()).toMatch(/^backup-ciclo-de-estudos/);
  });

  test('sincronização reenvia a mesma alteração após interrupção de rede', async ({ page }) => {
    await login(page, 'alpha');
    await expect(page).toHaveURL(area);
    await step(page, 'settings');
    const sidebar = page.locator('#sidebarCompactBtn');
    const sidebarSaved = page.waitForResponse(response => response.url().endsWith('/api/study') && response.ok());
    await sidebar.click();
    await sidebarSaved;
    await expect(page.locator('.cloud-sync [role=status]')).toContainText('Alterações sincronizadas');
    await sidebar.evaluate(button => { button.click(); button.click(); });
    await expect(page.locator('.cloud-sync')).toBeHidden();
    await sidebar.click();
    await expect(page.locator('.cloud-sync [role=status]')).toContainText('Alterações sincronizadas');
    await page.setViewportSize({ width: 390, height: 844 });
    let mutation;
    const studyEndpoint = /\/api\/study$/;
    await page.route(studyEndpoint, async route => {
      mutation = route.request().postDataJSON().mutation;
      await route.abort('internetdisconnected');
    });
    const subject = 'Reconexão ' + Date.now();
    await page.locator('#newSubjectName').fill(subject);
    await page.locator('#addSubjectForm button[type=submit]').click();
    await expect(page.locator('.cloud-sync [role=status]')).toContainText('Sincronização pendente');
    const notice = await page.locator('.cloud-sync').boundingBox();
    const navigation = await page.locator('#cicloMobileNavigation').boundingBox();
    expect(notice).not.toBeNull();
    expect(navigation).not.toBeNull();
    const clearance = navigation.y - (notice.y + notice.height);
    expect(clearance).toBeGreaterThanOrEqual(0);
    expect(clearance).toBeLessThanOrEqual(32);
    const toast = page.locator('#toast.show');
    await expect(toast).toBeVisible();
    await expect.poll(async () => {
      const box = await toast.boundingBox();
      return box ? notice.y - (box.y + box.height) : -1;
    }).toBeGreaterThanOrEqual(0);
    expect(mutation).toBeTruthy();
    await page.unroute(studyEndpoint);
    const outgoing = page.waitForRequest(request => studyEndpoint.test(request.url()) && request.method() === 'POST');
    const saved = page.waitForResponse(response => studyEndpoint.test(response.url()) && response.ok());
    await page.getByRole('button', { name: 'Tentar novamente' }).click();
    expect((await outgoing).postDataJSON().mutation).toBe(mutation);
    await saved;
    await expect(page.locator('.cloud-sync [role=status]')).toContainText('Alterações sincronizadas');
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.reload();
    await step(page, 'settings');
    await expect(page.locator('.subject-row-name').filter({ hasText: subject })).toHaveCount(1);
  });

  test('plano, calendário e flashcards confirmam alterações no banco', async ({ page }) => {
    await login(page, 'beta');
    await expect(page).toHaveURL(area);
    const tag = Date.now().toString();
    const persisted = async action => {
      const write = page.waitForResponse(response => response.url().endsWith('/api/study') && response.ok(), { timeout: 12_000 });
      await action();
      await write;
    };
    await step(page, 'studyPlans');
    await page.locator('#spNewPlanBtn').click();
    await page.locator('#spPlanModalForm input[name=name]').fill('Plano ' + tag);
    await persisted(() => page.locator('#spPlanModalForm button[type=submit]').click());
    await expect(page.locator('#v463PlanName')).toContainText(tag);
    await page.locator('#spEditPlanBtn').click();
    await page.locator('#spPlanModalForm input[name=name]').fill('Plano editado ' + tag);
    await persisted(() => page.locator('#spPlanModalForm button[type=submit]').click());
    await expect(page.locator('#v463PlanName')).toContainText('Plano editado');

    await step(page, 'calendar');
    const event = page.locator('#calendarEventForm');
    if (!await event.isVisible()) await page.locator('#toggleCalendarEventFormBtn').click();
    await event.locator('[name=title]').fill('Evento ' + tag);
    const date = event.locator('#v494EventDateText');
    await date.fill(await page.evaluate(() => new Intl.DateTimeFormat('pt-BR').format(new Date())));
    await date.press('Tab');
    await persisted(() => page.locator('#saveCalendarEventBtn').click());
    await expect(page.locator('#selectedDateEvents')).toContainText(tag);
    const calendarItem = page.locator('#selectedDateEvents').locator('[data-open-calendar-event]').filter({ hasText: tag });
    await calendarItem.locator('[data-edit-calendar-event]').click();
    await event.locator('[name=title]').fill('Evento editado ' + tag);
    await persisted(() => page.locator('#saveCalendarEventBtn').click());
    await expect(page.locator('#selectedDateEvents')).toContainText('Evento editado ' + tag);
    await calendarItem.locator('[data-delete-calendar-event]').click();
    const accept = page.locator('#actionConfirmNoCopyAccept');
    if (await accept.isVisible()) await accept.check();
    await persisted(() => page.locator('#actionConfirmProceedBtn').click());
    await expect(calendarItem).toHaveCount(0);

    await step(page, 'flashcards');
    await page.locator('#v451NewDeck').click();
    await page.locator('#v451DeckName').fill('Baralho ' + tag);
    await persisted(() => page.locator('#v451DeckForm [type=submit]').click());
    const deck = page.locator('.v451-deck-card').filter({ hasText: tag });
    await deck.getByRole('button', { name: 'Abrir baralho' }).click();
    await page.locator('#v451AddCard').click();
    await page.locator('#v451CardFrontInput').fill('O que revisar?');
    await page.locator('#v451CardBackInput').fill('História.');
    await persisted(() => page.locator('#v451CardForm [type=submit]').click());
    await expect(page.locator('#v451CardList')).toContainText('O que revisar?');
    await page.locator('#v451StartReview').click();
    await page.locator('#v451FlipCard').click();
    await persisted(() => page.locator('#v451RatingGood').click());
    await page.reload();
    await step(page, 'flashcards');
    await expect(deck).toBeVisible();
  });

  test('provas e simulados são gravados e retornam na lista correta', async ({ page }) => {
    await login(page, 'alpha');
    await expect(page).toHaveURL(area);
    const tag = Date.now().toString();
    const localDate = await page.evaluate(() => new Date().toLocaleDateString('en-CA'));
    for (const mode of ['contests', 'simulations']) {
      await step(page, 'contests');
      const switcher = page.locator(`[data-assessment-mode=${mode}]`);
      await switcher.click();
      await page.locator('#showContestCreateBtn').click();
      const form = page.locator('#contestCreateForm');
      const label = `Avaliação ${mode} ${tag}`;
      await form.locator('input[name=name]').fill(label);
      await form.locator('input[name=cargo]').fill('Cargo sintético');
      await form.locator('input[name=board]').fill('Banca sintética');
      const date = form.locator('input[name=date]');
      if (!await date.inputValue()) {
        const picker = form.locator('.v480-date-trigger').first();
        if (await picker.isVisible()) {
          await picker.click();
          await page.locator(`.v480-popup button[data-date="${localDate}"]`).click();
          await page.locator('.v480-popup button[data-apply]').click();
        } else {
          await date.fill(localDate);
        }
      }
      await form.locator('#contestDraftTotal').fill('2');
      await form.locator('[data-contest-draft-field=name]').fill('História');
      await form.locator('[data-contest-draft-field=count]').fill('2');
      const write = page.waitForResponse(response => response.url().endsWith('/api/study') && response.ok(), { timeout: 12_000 });
      await form.locator('button[type=submit]').click();
      await write;
      await page.reload();
      await step(page, 'contests');
      await page.locator(`[data-assessment-mode=${mode}]`).click();
      await expect(page.locator('#contestsContent')).toContainText(label);
    }
  });

  test('cronômetro e sessão lançam questões nas estatísticas', async ({ page }) => {
    await login(page, 'beta');
    await expect(page).toHaveURL(area);
    const form = page.locator('#appRoot #sessionForm').first();
    const timer = form.locator('[data-study-timer-toggle]');
    await timer.click();
    await expect(timer).toHaveAttribute('data-timer-state', 'running');
    await timer.click();
    await expect(timer).not.toHaveAttribute('data-timer-state', 'running');
    await form.locator('[name=durationMinutes]').fill('25');
    await form.locator('#openSessionQuestionManagerBtn').click();
    const row = page.locator('[data-qmanager-row]').first();
    const topic = 'Revoluções ' + Date.now();
    const topicField = row.locator('[data-question-topic]');
    if (!await topicField.isVisible()) await page.locator('[data-qmanager-add]').click();
    await topicField.fill(topic);
    await row.locator('[data-question-count]').fill('10');
    await row.locator('[data-question-correct]').fill('7');
    await page.locator('[data-qmanager-confirm]').click();
    const write = page.waitForResponse(response => response.url().endsWith('/api/study') && response.ok(), { timeout: 12_000 });
    await form.locator('[data-advance=false][type=submit]').click();
    await write;
    await page.locator('#reviewAskYes').click();
    await page.locator('#wizardIntervals').fill('1');
    await page.locator('#reviewIntervalsContinue').click();
    const review = page.locator('#reviewCreateForm');
    await review.locator('[name=lessonTitle]').fill(topic);
    const reviewWrite = page.waitForResponse(response => response.url().endsWith('/api/study') && response.ok(), { timeout: 12_000 });
    await review.locator('button[type=submit]').click();
    await reviewWrite;
    await step(page, 'questionPerformance');
    await expect(page.locator('#questionPerformanceContent')).toContainText(topic);
    await step(page, 'reviewCalendar');
    const tomorrow = await page.evaluate(() => {
      const day = new Date();
      day.setDate(day.getDate() + 1);
      return day.toLocaleDateString('en-CA');
    });
    await page.locator(`#reviewCalendarGrid [data-select-review-date="${tomorrow}"]`).click();
    await expect(page.locator('#reviewCalendarDayList')).toContainText(topic);
  });

  test('TOTP administrativo, revogação em duas sessões e restauração', async ({ page, browser }, info) => {
    test.setTimeout(150_000);
    const other = await browser.newContext();
    try {
      const student = await other.newPage();
      await login(student, 'beta');
      await expect(student).toHaveURL(area);
      const secondStudent = await browser.newContext();
      try {
        const parallel = await secondStudent.newPage();
        await login(parallel, 'beta');
        await expect(parallel).toHaveURL(area);
        await login(page, 'admin');
        await expect(page).toHaveURL(area);
        await page.goto('/admin');
        await expect(page).toHaveURL(/\/estudos\?view=profile&tab=administracao$/);
        expect((await page.request.get('/api/admin')).status()).toBe(403);
        await page.getByRole('button', { name: 'Abrir autenticação' }).click();
        const code = page.getByLabel('Código do autenticador');
        await expect(code).toBeVisible();
        const secret = process.env.CICLO_TEST_TOTP || await page.locator('.cloud-totp-key').textContent({ timeout: 5000 });
        await code.fill(token(secret.trim()));
        await page.getByRole('button', { name: 'Verificar código' }).click();
        await expect(page.getByRole('button', { name: 'Contas', exact: true })).toBeVisible();
        await page.getByRole('button', { name: 'Contas', exact: true }).click();
        await expect(page.getByRole('heading', { name: 'Contas' })).toBeVisible();
        await expect(page.getByText(alias('beta'), { exact: true })).toBeVisible();
        for (const theme of ['light', 'dark', 'black']) {
          await page.goto('/estudos');
          await step(page, 'themes');
          const toggle = page.locator(`[data-theme-mode-option=${theme}]`).first();
          if (await page.locator('html').getAttribute('data-theme') !== theme) {
            const saved = page.waitForResponse(response => response.url().endsWith('/api/study') && response.ok());
            await toggle.click();
            await saved;
          }
          await page.goto('/admin');
          await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
          await page.getByRole('button', { name: 'Contas', exact: true }).click();
          await expect(page.getByText(alias('beta'), { exact: true })).toBeVisible();
          const results = await new AxeBuilder({ page }).include('.cloud-admin-profile').withTags(['wcag2a', 'wcag2aa']).analyze();
          expect(results.violations.map(violation => ({ id: violation.id, elements: violation.nodes.map(node => node.target) }))).toEqual([]);
          await page.screenshot({ path: info.outputPath(`admin-${theme}.png`) });
        }
        await page.setViewportSize({ width: 390, height: 844 });
        await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
        await page.screenshot({ path: info.outputPath('admin-black-celular.png') });
        await page.setViewportSize({ width: 1440, height: 900 });
        const nextPage = page.getByRole('button', { name: 'Próxima página' });
        if (await nextPage.isVisible()) {
          await nextPage.click();
          await page.getByRole('button', { name: 'Página anterior' }).click();
        }
        const search = page.locator('#adminSearch');
        await search.fill('inexistente-' + Date.now());
        await page.getByRole('button', { name: 'Pesquisar' }).click();
        await expect(page.getByText('Nenhuma conta encontrada.')).toBeVisible();
        await page.screenshot({ path: info.outputPath('admin-vazio.png') });
        const adminApi = /\/api\/admin\?/;
        await page.route(adminApi, route => route.fulfill({
          status: 503, json: { message: 'Falha simulada para verificar a interface.' },
        }));
        await page.getByRole('button', { name: 'Pesquisar' }).click();
        await expect(page.getByText('Não foi possível carregar as contas.')).toBeVisible();
        await page.screenshot({ path: info.outputPath('admin-erro.png') });
        await page.unroute(adminApi);
        await search.fill('');
        await page.getByRole('button', { name: 'Pesquisar' }).click();
        const row = page.locator('article').filter({ hasText: alias('beta') });
        await row.locator('summary').focus();
        await page.keyboard.press('Enter');
        await expect(row.getByRole('button', { name: 'Suspender', exact: true })).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(row.locator('summary')).toBeFocused();
        await row.locator('summary').click();
        await row.getByRole('button', { name: 'Suspender', exact: true }).click();
        await page.getByRole('dialog').getByRole('button', { name: 'Suspender', exact: true }).click();
        await expect(row.locator('[data-status=suspended]')).toBeVisible();
        expect((await student.request.get('/api/bootstrap.js')).status()).toBe(403);
        await login(student, 'beta');
        await expect(student.getByRole('heading', { name: 'Acesso suspenso' })).toBeVisible();
        await row.locator('summary').click();
        await row.getByRole('button', { name: 'Reativar', exact: true }).click();
        await page.getByRole('dialog').getByRole('button', { name: 'Reativar', exact: true }).click();
        await expect(row.locator('[data-status=approved]')).toBeVisible();
        await login(student, 'beta');
        await expect(student).toHaveURL(area);
        await login(parallel, 'beta');
        await expect(parallel).toHaveURL(area);
        await row.locator('summary').click();
        await row.getByRole('button', { name: 'Revogar', exact: true }).click();
        await page.getByRole('dialog').getByRole('button', { name: 'Revogar' }).click();
        await expect(row.locator('[data-status=revoked]')).toBeVisible();
        expect((await student.request.get('/api/bootstrap.js')).status()).toBe(403);
        expect((await parallel.request.get('/api/bootstrap.js')).status()).toBe(403);
        await login(student, 'beta');
        await expect(student.getByRole('heading', { name: 'Acesso revogado' })).toBeVisible();
        await row.locator('summary').click();
        await row.getByRole('button', { name: 'Restaurar acesso' }).click();
        await page.getByRole('dialog').getByRole('button', { name: 'Restaurar acesso' }).click();
        await expect(row.locator('[data-status=approved]')).toBeVisible();
        await login(student, 'beta');
        await expect(student).toHaveURL(area);
      } finally {
        await secondStudent.close();
      }
    } finally {
      await other.close();
    }
  });
});
