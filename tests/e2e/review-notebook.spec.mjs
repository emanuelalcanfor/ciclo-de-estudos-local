import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

const initialStudy = async (page, customize = () => {}) => {
  const [markup, bootstrap] = await Promise.all([
    readFile('.generated/study.html', 'utf8'),
    readFile('.generated/study-bootstrap.js', 'utf8'),
  ]);
  const user = { id: '10000000-0000-4000-8000-000000000001', name: 'Pessoa de Teste', email: 'review@example.test' };
  const filters = [
    { label: 'Várias bancas', url: 'https://questions.example.test/?subject=1' },
    { label: 'FGV', url: 'https://questions.example.test/?subject=1&board=FGV' },
  ];
  const model = {
    user, revision: 0, admin: false, mfa: false,
    body: { preferences: { theme: 'light' }, state: {
      version: 2,
      subjects: [{ id: 'bancos', name: 'Conhecimentos Bancários', weight: 1 }],
      cycle: ['bancos'],
      history: [],
      reviews: [
        { id: 'review-one', groupId: 'group', lessonTitle: 'SFN', subjectId: 'bancos', intervalDays: 1, dueDate: '2025-01-02',
          links: filters, progressLocation: 'Página 12 do PDF', progressQuestion: 7 },
        { id: 'review-two', groupId: 'group', lessonTitle: 'SFN', subjectId: 'bancos', intervalDays: 3, dueDate: '2025-01-04',
          links: filters },
      ],
    } },
  };
  customize(model.body.state);
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/estudos') return route.fulfill({
      contentType: 'text/html; charset=utf-8', body: markup.replaceAll('@@NONCE@@', 'synthetic'),
    });
    if (url.pathname === '/api/bootstrap.js') return route.fulfill({
      contentType: 'text/javascript; charset=utf-8', body: `(() => { const initial = ${JSON.stringify(model)};\n${bootstrap}\n})();`,
    });
    if (url.pathname === '/api/study') {
      const { revision, document } = route.request().postDataJSON();
      expect(revision).toBe(model.revision);
      model.body = document;
      return route.fulfill({ json: { revision: ++model.revision } });
    }
    if (url.pathname === '/api/access') return route.fulfill({ json: { id: user.id, status: 'approved' } });
    return route.abort();
  });
  await page.goto('https://ciclo.local.test/estudos');
  return model;
};

const openReview = (page, id = 'review-one') => page.locator(`#pendingReviewsList button[data-open-review="${id}"]`).click();
const savedReview = (model, id) => model.body.state.reviews.find(item => item.id === id);

test('preserva o ponto anterior e sincroniza dois filtros separadamente', async ({ page }) => {
  const model = await initialStudy(page);
  await openReview(page);
  const modal = page.locator('#reviewModalHost');
  const mixed = modal.getByLabel('Onde parei · Várias bancas', { exact: true });
  const fgv = modal.getByLabel('Onde parei · FGV', { exact: true });
  await expect(modal.getByLabel('Onde parei', { exact: true })).toHaveValue('Página 12 do PDF');
  await expect(fgv).toHaveValue('');
  await mixed.fill('Questão 31');
  await fgv.fill('Página 2, questão 16');
  await fgv.press('Enter');
  await expect(modal.getByLabel('Onde parei', { exact: true })).toBeFocused();
  await modal.getByRole('button', { name: 'Salvar progresso' }).click();
  await expect.poll(() => savedReview(model, 'review-one').linkProgress?.map(item => item.point)).toEqual(['Questão 31', 'Página 2, questão 16']);
  expect(savedReview(model, 'review-one').completedAt).toBeNull();
  expect(savedReview(model, 'review-one').progressLocation).toBe('Página 12 do PDF');
  expect(savedReview(model, 'review-one').progressQuestion).toBe(7);

  await page.reload();
  await openReview(page);
  await expect(fgv).toHaveValue('Página 2, questão 16');
  await modal.getByRole('button', { name: 'Editar sequência' }).click();
  // Renomear o filtro conserva a retomada da mesma URL.
  await modal.locator('[name="linkLabel"]').nth(1).fill('Questões FGV');
  await modal.getByRole('button', { name: 'Salvar sequência' }).click();
  await expect.poll(() => savedReview(model, 'review-one').links[1].label).toBe('Questões FGV');

  await openReview(page);
  await modal.getByRole('button', { name: 'Marcar concluída' }).click();
  await expect.poll(() => savedReview(model, 'review-one').completedAt).toBeTruthy();
  await page.clock.setFixedTime(new Date(Date.now() + 4 * 86400000));
  await page.reload();
  await openReview(page, 'review-two');
  await expect(modal.getByLabel('Onde parei · Questões FGV')).toHaveValue('Página 2, questão 16');
  await expect(mixed).toHaveValue('Questão 31');
  await modal.getByLabel('Onde parei · Questões FGV').fill('Questão 25');
  await modal.getByRole('button', { name: 'Marcar concluída' }).click();
  await expect.poll(() => savedReview(model, 'review-two').linkProgress?.[0]?.point).toBe('Questão 25');
  expect(savedReview(model, 'review-two').completedAt).toBeTruthy();
  expect(savedReview(model, 'review-one').linkProgress[1].point).toBe('Página 2, questão 16');
});

test('caderno guarda a resposta curta, a explicação clicável e a sessão de origem', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-28T14:00:00Z'));
  const model = await initialStudy(page, state => {
    state.history.push({ id: 'session-banking', subjectId: 'bancos', studiedAt: '2026-12-24T14:20:00Z' });
    state.reviews[0].sourceSessionId = 'session-banking';
  });
  await openReview(page);
  const modal = page.locator('#reviewModalHost');
  await modal.getByLabel('Onde parei · FGV').fill('Questão 42');
  await modal.getByRole('button', { name: 'Anotar erro no caderno' }).click();
  const dialog = page.getByRole('dialog', { name: 'Anotar erro' });
  await expect(dialog.locator('#v451CardSubject')).toHaveValue('bancos');
  await expect(dialog.locator('#v451ErrorSession')).toHaveValue('session-banking');
  await expect(dialog.locator('#v451ErrorDate')).toHaveValue('2026-12-24');
  await expect(dialog.locator('#v451ErrorTopic')).toHaveValue('SFN');
  await dialog.getByLabel('Frente · pergunta').fill('Qual conceito a banca trocou?');
  await dialog.getByLabel('Resposta curta do flashcard').fill('Confundi diretriz e execução.');
  await dialog.getByLabel('Explicação detalhada (opcional)').fill('Separar o papel de cada instituição.');
  await dialog.getByLabel('Referência clicável (opcional)').fill('Questão 42: https://questions.example.test/42');
  await dialog.locator('#v451ErrorCause').selectOption('concept', { force: true });
  await dialog.getByRole('button', { name: 'Salvar carta' }).click();
  const card = () => model.body.state.flashcardDecks?.find(item => item.name === 'Caderno de erros')?.cards[0];
  await expect.poll(() => card()?.errorContext).toEqual({
    cause: 'concept', source: 'Questão 42: https://questions.example.test/42',
    details: 'Separar o papel de cada instituição.', topic: 'SFN', sessionId: 'session-banking', studiedOn: '2026-12-24',
  });
  expect(card().dueAt).toMatch(/^2026-12-29/);
  await expect(modal.getByLabel('Onde parei · FGV')).toHaveValue('Questão 42');
  await page.keyboard.press('Escape');

  await page.locator('#dashboardView [data-error-session="session-banking"]:visible').first().click();
  await expect(dialog.locator('#v451ErrorSession')).toHaveValue('session-banking');
  await dialog.getByRole('button', { name: 'Cancelar' }).click();

  await page.reload();
  await page.locator('#dashboardView [data-open-error-notebook]').click();
  await expect(page.locator('#v451DeckDetailTitle')).toHaveText('Caderno de erros');
  await expect(page.locator('#v451StartReview')).toBeDisabled();

  await page.clock.setFixedTime(new Date('2026-12-29T15:00:00Z'));
  await page.reload();
  await page.locator('#openReviewCalendarBtn').click();
  await expect(page.locator('[data-select-review-date="2026-12-29"]')).toContainText('1 erro');
  await page.locator('#errorNotebookCalendarDay').click();
  await expect(page.locator('#errorDueFilter')).toHaveValue('2026-12-29');
  await page.locator('#v451StartReview').click();
  await expect(page.locator('#v451FlashcardFront')).toHaveText('Qual conceito a banca trocou?');
  await expect(page.locator('#errorStudyExplanation')).toBeHidden();
  await page.locator('#v451FlipCard').click();
  await expect(page.locator('#v451FlashcardBack')).toHaveText('Confundi diretriz e execução.');
  const panel = page.locator('#errorStudyExplanation');
  const reference = panel.getByRole('link', { name: 'https://questions.example.test/42' });
  await expect(reference).toBeHidden();
  await panel.locator('summary').press('Space');
  await expect(panel).toContainText('Separar o papel de cada instituição.');
  await expect(reference).toHaveAttribute('href', 'https://questions.example.test/42');
  await expect(reference).toHaveAttribute('target', '_blank');
  await expect(reference).toBeVisible();
  await page.locator('#v451RatingGood').click();
  await expect.poll(() => card()?.reviews).toBe(1);
  expect(card().dueAt).toMatch(/^2026-12-30/);
});

test('revisa somente a matéria e a sessão escolhidas e conserva referências antigas', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date('2026-12-28T14:00:00Z'));
  const model = await initialStudy(page, state => {
    state.subjects.push({ id: 'portugues', name: 'Língua Portuguesa', weight: 1 });
    state.history.push(
      { id: 'session-a', subjectId: 'bancos', studiedAt: '2026-12-24T14:20:00Z' },
      { id: 'session-b', subjectId: 'bancos', studiedAt: '2026-12-24T19:20:00Z' },
    );
    state.flashcardDecks = [{
      id: 'ciclo-caderno-de-erros', name: 'Caderno de erros', cards: [
        { id: 'a', subjectId: 'bancos', front: 'Papel do CMN?', back: 'Resposta A', dueAt: null,
          errorContext: { sessionId: 'session-a', studiedOn: '2026-12-24' } },
        { id: 'b', subjectId: 'bancos', front: 'Papel do Bacen?', back: 'Resposta B', dueAt: null,
          errorContext: { sessionId: 'session-b', studiedOn: '2026-12-24' } },
        { id: 'c', subjectId: 'portugues', front: 'Quando usar crase?', back: 'Resposta C', dueAt: null,
          createdAt: '2026-12-24T19:20:00Z', errorContext: { source: 'https://questions.example.test/crase', cause: 'detail' } },
      ],
    }];
  });
  await page.locator('#dashboardView [data-open-error-notebook]').click();
  const subject = page.locator('#errorSubjectFilter');
  await subject.selectOption('portugues', { force: true });
  const list = page.locator('#v451CardList');
  await expect(list.locator('article')).toHaveCount(1);
  await expect(list).toContainText('Quando usar crase?');
  await list.getByRole('button', { name: 'Ver anotação' }).click();
  const oldLink = page.locator('#reviewModalHost').getByRole('link', { name: 'https://questions.example.test/crase' });
  await expect(oldLink).toHaveAttribute('href', 'https://questions.example.test/crase');
  await page.locator('#reviewModalCloseBtn').click();

  await subject.selectOption('bancos', { force: true });
  await expect(list.locator('article')).toHaveCount(2);
  await page.locator('#errorOriginFilter').selectOption('session:session-b', { force: true });
  await expect(list.locator('article')).toHaveCount(1);
  await expect(list).toContainText('Papel do Bacen?');
  await expect(page.locator('body')).toHaveJSProperty('scrollWidth', 390);
  await page.locator('#v451StartReview').click();
  await expect(page.locator('#v451FlashcardFront')).toHaveText('Papel do Bacen?');
  await page.locator('#v451FlipCard').click();
  await page.locator('#v451RatingGood').click();
  await expect(page.locator('#v463SessionComplete')).toBeVisible();
  await expect.poll(() => model.body.state.flashcardDecks[0].cards.map(c => c.reviews)).toEqual([0, 1, 0]);
});

for (const theme of ['light', 'dark', 'black']) {
  test(`fecha os modais pelo X centralizado no tema ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width: theme === 'light' ? 1440 : 390, height: 844 });
    await initialStudy(page);
    await page.locator(`[data-theme-mode-option="${theme}"]`).first().evaluate(button => button.click());
    const verifyClose = async (button) => {
      await expect(button).toHaveCSS('background-color', 'rgb(196, 30, 38)');
      await expect(button.locator('svg path')).toHaveCSS('stroke', 'rgb(255, 255, 255)');
      const centered = await button.evaluate(element => {
        const buttonRect = element.getBoundingClientRect();
        const iconRect = element.querySelector('svg').getBoundingClientRect();
        return Math.abs(buttonRect.x + buttonRect.width / 2 - iconRect.x - iconRect.width / 2) < 1 &&
          Math.abs(buttonRect.y + buttonRect.height / 2 - iconRect.y - iconRect.height / 2) < 1;
      });
      expect(centered).toBe(true);
      await button.click();
      await expect(button).toHaveCount(0);
    };
    await openReview(page);
    await verifyClose(page.locator('#reviewModalCloseBtn'));
    await page.locator('#dashboardView .question-manager-open').click();
    await verifyClose(page.locator('.question-manager-close'));
  });
}
