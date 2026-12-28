import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

const initialStudy = async (page) => {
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

test('caderno recupera o erro na revisão e agenda a próxima lembrança', async ({ page }) => {
  const model = await initialStudy(page);
  await openReview(page);
  const modal = page.locator('#reviewModalHost');
  await modal.getByLabel('Onde parei · FGV').fill('Questão 42');
  await modal.getByRole('button', { name: 'Anotar erro no caderno' }).click();
  const dialog = page.getByRole('dialog', { name: 'Anotar erro' });
  await expect(dialog.locator('#v451CardSubject')).toHaveValue('bancos');
  await expect(dialog.locator('#v451ErrorSource')).toHaveValue('SFN');
  await dialog.getByLabel('Frente · pergunta').fill('Qual conceito a banca trocou?');
  await dialog.getByLabel('Verso · resposta').fill('Uma explicação escrita de memória.');
  await dialog.locator('#v451ErrorCause').selectOption('concept', { force: true });
  await dialog.getByRole('button', { name: 'Salvar carta' }).click();
  const notebook = () => model.body.state.flashcardDecks?.find(item => item.name === 'Caderno de erros');
  await expect.poll(() => notebook()?.cards[0]?.errorContext).toEqual({ cause: 'concept', source: 'SFN' });
  await expect(modal.getByLabel('Onde parei · FGV')).toHaveValue('Questão 42');
  await page.keyboard.press('Escape');

  await page.reload();
  await page.locator('#dashboardView [data-open-error-notebook]').click();
  await expect(page.locator('#v451DeckDetailTitle')).toHaveText('Caderno de erros');
  await page.locator('#v451StartReview').click();
  await expect(page.locator('#v451FlashcardFront')).toHaveText('Qual conceito a banca trocou?');
  await expect(page.locator('#v451FlipCard')).not.toHaveClass(/is-flipped/);
  await page.locator('#v451FlipCard').click();
  await expect(page.locator('#v451FlashcardBack')).toContainText('Referência: SFN');
  await page.locator('#v451RatingGood').click();
  await expect.poll(() => notebook()?.cards[0]?.reviews).toBe(1);
  expect(Date.parse(notebook().cards[0].dueAt)).toBeGreaterThan(Date.now());

  await page.reload();
  await page.locator('#dashboardView [data-open-error-notebook]').click();
  await expect(page.locator('#v451StartReview')).toBeDisabled();
  await expect(page.locator('#v451CardList')).toContainText('Qual conceito a banca trocou?');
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
