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

test('liga plano, questões, revisões e fontes sem incluir o bloco Próximo passo no Painel', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-31T14:00:00Z'));
  const model = await initialStudy(page, state => {
    state.studyPlans = [{ id: 'bnb', name: 'BNB', subjects: [
      { id: 'plan-bancos', name: 'Conhecimentos Bancários', linkedSubjectId: 'bancos', topics: [
        { id: 'sfn', name: 'Sistema Financeiro Nacional', aliases: ['SFN'], priority: 'high', done: true },
        { id: 'credito', name: 'Crédito', priority: 'medium' },
      ] },
    ] }];
    state.activeStudyPlanId = 'bnb';
    state.history = [{ id: 'sfn-session', subjectId: 'bancos', planTopicId: 'sfn',
      studiedAt: '2026-12-30T14:00:00.000Z', durationMinutes: 30, questionEntries: [
        { id: 'sfn-1', topic: 'SFN', questions: 20, correct: 11 },
        { id: 'sfn-2', topic: 'Sistema Financeiro Nacional', questions: 20, correct: 11 },
        { id: 'credito-1', topic: 'Credito', questions: 1, correct: 0 },
      ] }];
    state.reviews[0].sourceSessionId = 'sfn-session';
    state.reviews[0].dueDate = '2026-12-31';
    state.reviews[1].sourceSessionId = 'sfn-session';
    state.reviews[1].dueDate = '2027-01-04';
    state.flashcardDecks = [{ id: 'ciclo-caderno-de-erros', name: 'Caderno de erros', cards: [
      { id: 'sfn-error', subjectId: 'bancos', front: 'Competência do CMN?', back: 'É órgão normativo.',
        errorContext: { topic: 'SFN', reviewGroupId: 'group' } },
    ] }];
  });
  const nav = view => page.locator('#mainNavigation [data-view="' + view + '"]').evaluate(button => button.click());
  await expect(page.locator('#studyTopicDashboard')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Próximo passo' })).toHaveCount(0);
  await nav('studyPlans');
  await page.getByRole('button', { name: 'Ver ficha de Sistema Financeiro Nacional' }).click();
  const sheet = page.getByRole('dialog', { name: 'Sistema Financeiro Nacional' });
  await expect(sheet).toContainText('22 de 40 acertos');
  await expect(sheet).toContainText('Competência do CMN?');
  await sheet.getByLabel('Onde parei').fill('Página 24');
  await sheet.getByLabel('Link do material').fill('https://study.example.test/sfn.pdf#page=24');
  await sheet.getByLabel('Link do filtro ou caderno do Gran').fill('https://questoes.grancursosonline.com.br/questoes?filtro=sfn');
  await sheet.getByRole('button', { name: 'Salvar ponto e fontes' }).click();
  await expect(sheet.getByRole('link', { name: 'Continuar no material' })).toHaveAttribute('href', 'https://study.example.test/sfn.pdf#page=24');
  await expect.poll(() => model.body.state.studyPlans[0].subjects[0].topics[0].resume).toBe('Página 24');

  await sheet.getByRole('button', { name: 'Registrar sessão' }).click();
  const sessionForm = page.locator('#sessionForm');
  await expect(sessionForm.getByLabel('Assunto do plano')).toHaveValue('sfn');
  await sessionForm.locator('[name=durationMinutes]').fill('15');
  await sessionForm.locator('button[data-advance=false]').click();
  await expect.poll(() => model.body.state.history[0].planTopicId).toBe('sfn');
  await page.getByRole('button', { name: 'Registrar sem criar revisões' }).click();
  await page.reload();
  await nav('questionPerformance');
  const ranking = page.locator('section[aria-labelledby=topicRankingHeading]');
  await expect(ranking.locator('tbody tr').first()).toContainText('Sistema Financeiro Nacional');
  await expect(ranking.locator('tbody tr').nth(1)).toContainText('Amostra pequena');
  await ranking.getByRole('button', { name: 'Sistema Financeiro Nacional' }).click();
  await expect(sheet).toContainText('45 min');
  await expect(sheet.getByRole('link', { name: 'Abrir lista de questões' })).toHaveAttribute('href', 'https://questoes.grancursosonline.com.br/questoes?filtro=sfn');
  await sheet.getByRole('button', { name: 'Registrar questões' }).click();
  await expect(page.locator('#sessionQuestionManagerOverlay input').first()).toHaveValue('Sistema Financeiro Nacional');
});

test('iguala os cartões lado a lado e usa divisórias retas no anel do ciclo', async ({ page }) => {
  await initialStudy(page, state => {
    state.subjects.push(
      { id: 'portugues', name: 'Língua Portuguesa' },
      { id: 'matematica', name: 'Matemática' },
      { id: 'logica', name: 'Raciocínio Lógico' },
    );
    state.cycle.push('portugues', 'matematica', 'logica');
    state.studyPlans = [{
      id: 'bnb', name: 'BNB', subjects: [{
        id: 'plano-bancos', name: 'Conhecimentos Bancários', linkedSubjectId: 'bancos',
        topics: [{ id: 'sfn', name: 'Sistema Financeiro Nacional' }],
      }],
    }];
    state.activeStudyPlanId = 'bnb';
  });
  const cycle = page.locator('#dashboardContent .current-card');
  const session = page.locator('#dashboardContent .dashboard-session-panel');
  const measure = async () => Promise.all([cycle.boundingBox(), session.boundingBox()]);
  await expect(session.locator('label', { hasText: 'Assunto do plano' })).toBeVisible();
  let [left, right] = await measure();
  expect(left.y).toBeCloseTo(right.y);
  expect(left.height).toBeCloseTo(right.height);
  expect((await cycle.locator('#progressInput').boundingBox()).height).toBeLessThanOrEqual(152);

  const segments = cycle.locator('.cycle-ring-segment');
  await expect(segments).toHaveCount(4);
  await expect(cycle.locator('.cycle-ring-segment.is-filled')).toHaveCount(1);
  const distances = await segments.evaluateAll(paths => {
    const coordinates = paths.map(path => path.getAttribute('d').match(/-?\d+(?:\.\d+)?/g).map(Number));
    return coordinates.map((segment, index) => {
      const next = coordinates[(index + 1) % coordinates.length];
      return {
        outer: Math.hypot(next[0] - segment[7], next[1] - segment[8]),
        inner: Math.hypot(next[16] - segment[9], next[17] - segment[10]),
      };
    });
  });
  for (const { inner, outer } of distances) {
    expect(inner).toBeCloseTo(outer, 3);
    expect(outer).toBeCloseTo(3.1, 3);
  }

  await session.locator('[name="subjectId"]').selectOption('portugues', { force: true });
  [left, right] = await measure();
  expect(left.height).toBeCloseTo(right.height);
  await page.setViewportSize({ width: 390, height: 844 });
  [left, right] = await measure();
  expect(right.y).toBeGreaterThanOrEqual(left.y + left.height);
  await expect(session.getByRole('button', { name: 'Registrar sessão', exact: true })).toBeVisible();
});

test('Novo ciclo apaga as metas da preparação ativa mesmo sem sessões ou etapas', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-31T14:00:00Z'));
  const model = await initialStudy(page, state => {
    state.cycle = [];
    state.reviews = [];
    state.weeklyGoalWeekday = 1;
    state.weeklyGoalMinutes = 480;
    state.weeklyGoalChanges = [{ week: '2026-12-07', minutes: 300 }, { week: '2026-12-28', minutes: 480 }];
    state.weeklyGoalSchedule = state.weeklyGoalChanges.map(item => ({ ...item, weekday: 1 }));
    state.activeWorkspaceId = 'bnb';
    state.workspaces = [
      { id: 'bnb', name: 'Banco do Nordeste', data: { subjects: state.subjects, cycle: [] } },
      { id: 'outro', name: 'Outra preparação', data: {
        subjects: state.subjects, cycle: [], weeklyGoalMinutes: 90, weeklyGoalChanges: [{ week: '2026-12-27', minutes: 90 }],
      } },
    ];
  });
  const nav = view => page.locator('#mainNavigation [data-view="' + view + '"]').evaluate(button => button.click());
  await expect(page.locator('#weeklyGoalPanel')).toContainText('8 h');
  await nav('settings');
  const resetIcon = page.locator('#resetCounterBtn > svg');
  const recoveryIcon = page.locator('#recoveryCenterBtn > svg');
  await expect(resetIcon.locator('path')).toHaveCount(1);
  await expect(recoveryIcon.locator('path')).toHaveCount(2);
  await expect(recoveryIcon.locator('path').first()).toHaveAttribute('d', await resetIcon.locator('path').getAttribute('d'));

  const start = page.getByRole('button', { name: 'Novo ciclo (manter matérias)' });
  const confirmation = page.getByRole('dialog', { name: 'Iniciar novo ciclo?' });
  await start.click();
  await expect(confirmation).toContainText('A meta semanal atual e todo o histórico de metas serão apagados.');
  await confirmation.getByRole('button', { name: 'Cancelar' }).click();
  expect(model.body.state.weeklyGoalChanges).toHaveLength(2);

  await start.click();
  await confirmation.getByRole('button', { name: 'Iniciar novo ciclo', exact: true }).click();
  await expect.poll(() => model.body.state.weeklyGoalChanges).toEqual([]);
  expect(model.body.state.weeklyGoalMinutes).toBeNull();
  expect(model.body.state.weeklyGoalSchedule).toEqual([]);
  expect(model.body.state.weeklyGoalWeekday).toBe(0);
  expect(model.body.state.subjects.map(item => item.id)).toEqual(['bancos']);
  expect(model.body.state.workspaces.find(item => item.id === 'outro').data.weeklyGoalMinutes).toBe(90);
  await page.reload();
  await nav('dashboard');
  await expect(page.getByRole('button', { name: 'Ativar meta' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ver histórico' })).toHaveCount(0);
});

test('exibe o histórico semanal em modal responsivo e só aplica a sugestão após salvar', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-31T14:00:00Z'));
  const model = await initialStudy(page, state => {
    state.weeklyGoalWeekday = 0;
    state.weeklyGoalChanges = [{ week: '2026-11-29', minutes: 300 }, { week: '2026-12-27', minutes: 480 }];
    state.history = [
      ['2026-11-30', 120],
      ['2026-12-07', 315],
      ['2026-12-15', 180],
      ['2026-12-22', 165],
      ['2026-12-29', 420],
    ].map(([day, durationMinutes], index) => ({ id: 'goal-' + index, subjectId: 'bancos', studiedAt: day + 'T14:00:00Z', durationMinutes }));
  });
  const button = page.getByRole('button', { name: 'Ver histórico' });
  const dialog = page.getByRole('dialog', { name: 'Histórico da meta semanal' });
  await expect(dialog).toBeHidden();
  await button.click();
  const table = dialog.getByRole('table');
  const rows = table.locator('tbody tr');
  await expect(rows).toHaveCount(4);
  await expect(rows.first()).toContainText('20/12 a 26/12/2026');
  await expect(rows.first()).toContainText('2 h 45 min');
  await expect(rows.first()).toContainText('5 h');
  await expect(rows.first()).toContainText('Não cumprida');
  await expect(rows.filter({ hasText: /\bCumprida\b/ })).toHaveCount(1);
  expect((await dialog.boundingBox()).width).toBeGreaterThan(720);
  await page.keyboard.press('Escape');
  await expect(button).toBeFocused();

  await page.setViewportSize({ width: 390, height: 844 });
  await button.click();
  const tableRect = await table.boundingBox();
  const suggestion = dialog.locator('.weekly-history-suggestion');
  expect((await suggestion.boundingBox()).y).toBeGreaterThanOrEqual(tableRect.y + tableRect.height);
  expect(await dialog.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  const dates = await rows.first().locator('time').evaluateAll(items => items.map(item => item.getBoundingClientRect().top));
  expect(dates[0]).toBeCloseTo(dates[1]);
  await expect(dialog).toContainText('Reduzir a meta para 3 h 15 min por semana');
  await dialog.getByRole('button', { name: 'Revisar sugestão' }).click();
  const editor = page.getByRole('dialog', { name: 'Meta semanal de estudos' });
  await expect(editor.locator('#weeklyGoalHours')).toHaveValue('3');
  await expect(editor.locator('#weeklyGoalMinutes')).toHaveValue('15');
  expect(model.body.state.weeklyGoalChanges.at(-1).minutes).toBe(480);
  await editor.getByRole('button', { name: 'Salvar meta' }).click();
  await expect.poll(() => model.body.state.weeklyGoalChanges.at(-1).minutes).toBe(195);
  expect(model.body.state.weeklyGoalChanges[0].minutes).toBe(300);
  expect(model.body.state.history).toHaveLength(5);
});

test('usa o mesmo livro nos atalhos e no catálogo e guarda um símbolo por matéria e preparação', async ({ page }) => {
  const model = await initialStudy(page, state => {
    state.subjects.push({ id: 'portugues', name: 'Língua Portuguesa', weight: 1 });
    state.cycle.push('portugues');
    state.history.push({ id: 'historico', subjectId: 'bancos', studiedAt: '2026-12-20T14:00:00Z', durationMinutes: 30 });
    const subjects = structuredClone(state.subjects);
    const cycle = [...state.cycle];
    state.activeWorkspaceId = 'bnb';
    state.workspaces = [
      { id: 'bnb', name: 'Banco do Nordeste', data: { subjects, cycle } },
      { id: 'outro', name: 'Outra preparação', data: { subjects, cycle } },
    ];
  });
  await expect(page.locator('#dashboardView [data-open-error-notebook] [data-notebook-book]')).toHaveCount(1);
  await expect(page.locator('button[data-error-session="historico"] [data-notebook-book]')).toHaveCount(1);
  await expect(page.locator('#reviewCalendarView [data-open-error-notebook] [data-notebook-book]').first()).toHaveCount(1);
  await page.locator('#dashboardView [data-open-error-notebook]').click();
  const banking = page.getByRole('button', { name: 'Alterar símbolo de Conhecimentos Bancários' });
  const portuguese = page.getByRole('button', { name: 'Alterar símbolo de Língua Portuguesa' });
  await expect(banking.locator('[data-notebook-book]')).toBeVisible();
  await banking.click();
  const picker = page.getByRole('dialog', { name: 'Símbolo de Conhecimentos Bancários' });
  await expect(picker.getByRole('button', { name: 'Símbolo Caderno de erros', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await picker.getByRole('button', { name: 'Símbolo Cartas', exact: true }).click();
  await picker.getByRole('button', { name: 'Salvar símbolo' }).click();
  await expect(banking).toBeFocused();
  await expect(banking.locator('.v455-flashcard-icon')).toBeVisible();
  await expect(portuguese.locator('[data-notebook-book]')).toBeVisible();
  await expect.poll(() => model.body.state.notebookSubjectIcons?.bancos).toBe('cards');
  expect(model.body.state.flashcardDecks).toHaveLength(0);

  await page.reload();
  await page.locator('#dashboardView [data-open-error-notebook]').click();
  await expect(banking.locator('.v455-flashcard-icon')).toBeVisible();
  const switcher = page.locator('#v455WorkspaceTrigger');
  await switcher.click();
  await page.getByRole('option', { name: 'Outra preparação' }).click();
  await page.locator('#openFlashcardsNotebook').click();
  await expect(banking.locator('[data-notebook-book]')).toBeVisible();
  await page.locator('#errorNotebookShelfBack').click();
  await expect(page.locator('.ciclo-notebook-entry .v451-deck-icon [data-notebook-book]')).toBeVisible();
  await page.locator('#v451NewDeck').click();
  const deck = page.getByRole('dialog', { name: 'Novo baralho' });
  await deck.getByLabel('Nome do baralho').fill('Concurso BNB');
  await deck.getByRole('button', { name: 'Símbolo Caderno de erros', exact: true }).click();
  await deck.getByRole('button', { name: 'Salvar baralho' }).click();
  await expect(page.locator('#v451DeckGrid [data-notebook-book]')).toBeVisible();
  await expect.poll(() => model.body.state.flashcardDecks?.[0]?.iconKey).toBe('error-book');
});

test('preserva o ponto anterior e sincroniza dois filtros separadamente', async ({ page }) => {
  const model = await initialStudy(page);
  await openReview(page);
  const modal = page.locator('#reviewModalHost');
  const mixed = modal.getByLabel('Onde parei · Várias bancas', { exact: true });
  const fgv = modal.getByLabel('Onde parei · FGV', { exact: true });
  await modal.getByText('Registro anterior sem filtro', { exact: true }).click();
  await expect(modal.getByLabel('Onde parei · Material da revisão', { exact: true })).toHaveValue('Página 12 do PDF');
  await expect(fgv).toHaveValue('');
  await mixed.fill('Página 4');
  await modal.getByLabel('Questão · Várias bancas', { exact: true }).fill('31');
  await fgv.fill('Página 2');
  await modal.getByLabel('Questão · FGV', { exact: true }).fill('16');
  await modal.getByRole('button', { name: 'Salvar progresso' }).click();
  await expect.poll(() => savedReview(model, 'review-one').linkProgress?.map(item => [item.point, item.question])).toEqual([['Página 4', '31'], ['Página 2', '16']]);
  expect(savedReview(model, 'review-one').completedAt).toBeNull();
  expect(savedReview(model, 'review-one').progressLocation).toBe('Página 12 do PDF');
  expect(savedReview(model, 'review-one').progressQuestion).toBe(7);

  await page.reload();
  await openReview(page);
  await expect(fgv).toHaveValue('Página 2');
  await modal.getByText('Gerenciar sequência', { exact: true }).click();
  await modal.getByRole('button', { name: 'Editar sequência' }).click();
  // Renomear o filtro conserva a retomada da mesma URL.
  await modal.locator('[name="linkLabel"]').nth(1).fill('Questões FGV');
  await modal.getByRole('button', { name: 'Salvar sequência' }).click();
  await expect.poll(() => savedReview(model, 'review-one').links[1].label).toBe('Questões FGV');

  await openReview(page);
  await modal.getByRole('button', { name: 'Concluir revisão' }).click();
  await expect.poll(() => savedReview(model, 'review-one').completedAt).toBeTruthy();
  await page.clock.setFixedTime(new Date(Date.now() + 4 * 86400000));
  await page.reload();
  await openReview(page, 'review-two');
  await expect(modal.getByLabel('Onde parei · Questões FGV')).toHaveValue('Página 2');
  await expect(mixed).toHaveValue('Página 4');
  await modal.getByLabel('Questão · Questões FGV', { exact: true }).fill('25');
  await modal.getByRole('button', { name: 'Concluir revisão' }).click();
  await expect.poll(() => savedReview(model, 'review-two').linkProgress?.[0]?.question).toBe('25');
  expect(savedReview(model, 'review-two').completedAt).toBeTruthy();
  expect(savedReview(model, 'review-one').linkProgress[1].question).toBe('16');
});

test('mantém uma linha independente por botão de questões, inclusive com URL repetida', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const model = await initialStudy(page, state => {
    state.reviews.forEach(review => { review.links = [{ label: 'Teste 1', url: 'https://questions.example.test/lista' }]; });
    state.reviews[0].linkProgress = [{ url: 'https://questions.example.test/lista', point: 'Página 7', question: '19' }];
  });
  await openReview(page);
  const modal = page.locator('#reviewModalHost');
  const manager = modal.getByRole('button', { name: 'Gerenciar sequência' });
  const measure = async () => [await manager.boundingBox(), await modal.locator('.review-detail-footer').boundingBox()];
  const settle = () => modal.locator('.review-modal').evaluate(element =>
    Promise.all(element.getAnimations().map(animation => animation.finished.catch(() => {}))));
  await settle();
  const [initialTrigger, initialFooter] = await measure();
  await manager.click();
  await page.mouse.move(0, 0);
  await settle();
  const [openTrigger, openFooter] = await measure();
  expect(openFooter.height).toBeCloseTo(initialFooter.height, 0);
  expect(openTrigger.y - openFooter.y).toBeCloseTo(initialTrigger.y - initialFooter.y, 0);
  const edit = modal.getByRole('button', { name: 'Editar sequência', exact: true });
  await edit.click();
  await modal.locator('#editAddReviewLinkBtn').click();
  const editLinks = modal.locator('.edit-review-link-tools');
  await expect(editLinks.locator('button')).toHaveText(['Adicionar outro link', 'Remover último link']);
  await modal.locator('[name="linkLabel"]').nth(1).fill('Teste 2');
  await modal.locator('[name="linkUrl"]').nth(1).fill('https://questions.example.test/lista');
  await modal.getByRole('button', { name: 'Salvar sequência' }).click();
  await expect.poll(() => savedReview(model, 'review-one').links.length).toBe(2);

  await openReview(page);
  const progress = modal.locator('.review-progress-table').first();
  await expect(progress.locator('tbody > tr')).toHaveCount(2);
  await expect(progress.getByLabel('Onde parei · Teste 1', { exact: true })).toHaveValue('Página 7');
  const second = progress.getByLabel('Onde parei · Teste 2', { exact: true });
  await expect(second).toHaveValue('');
  await second.fill('Página 12');
  await progress.getByLabel('Questão · Teste 2', { exact: true }).fill('31');
  await modal.getByRole('button', { name: 'Salvar progresso' }).click();
  await expect.poll(() => savedReview(model, 'review-one').linkProgress?.map(point => point.question)).toEqual(['19', '31']);
  await page.reload();
  await openReview(page);
  await expect(second).toHaveValue('Página 12');
  await expect(progress.getByLabel('Questão · Teste 1', { exact: true })).toHaveValue('19');
  await manager.click();
  await edit.click();
  await modal.locator('[name="linkLabel"]').first().clear();
  await modal.locator('[name="linkUrl"]').first().clear();
  await modal.getByRole('button', { name: 'Salvar sequência' }).click();
  await expect.poll(() => savedReview(model, 'review-one').links.map(link => link.label)).toEqual(['Teste 2']);
  await openReview(page);
  await expect(progress.locator('tbody > tr')).toHaveCount(1);
  await expect(second).toHaveValue('Página 12');
  await modal.getByText('Progresso de links removidos', { exact: true }).click();
  await expect(modal.locator('li').filter({ hasText: 'Teste 1' })).toContainText('Questão 19');
});

test('baralho automático vazio abre e recebe a primeira anotação', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-29T14:00:00Z'));
  const model = await initialStudy(page);
  await page.locator('#dashboardView [data-open-error-notebook]').click();
  await expect(page.locator('#notebookPageEyebrow')).toHaveText('Revisão inteligente');
  await expect(page.locator('#notebookPageEyebrow')).toBeVisible();
  await expect(page.locator('#notebookPageDescription')).toBeVisible();
  await page.getByRole('button', { name: 'Abrir baralho de Conhecimentos Bancários' }).click();
  await expect(page.locator('#v451CardList article')).toHaveCount(0);
  await page.locator('#v451AddCard').click();
  const dialog = page.getByRole('dialog', { name: 'Anotar erro' });
  await expect(dialog.locator('#v451CardSubjectField')).toBeHidden();
  await expect(dialog.locator('#v451CardSubject')).toHaveValue('bancos');
  await expect(dialog.locator('#v451CardSides')).toHaveCSS('border-top-width', '1px');
  await expect(dialog.locator('#v451ErrorDetails')).toHaveCSS('resize', 'none');
  await expect(dialog.locator('#v451ErrorDate')).toHaveValue('2026-12-29');
  await expect(dialog.locator('#v451ErrorDate')).toBeEditable();
  await expect(dialog.locator('.v451-dialog-actions')).toHaveCSS('border-top-width', '1px');
  await expect(dialog.locator('#v451ErrorCause option[value="uncertain"]')).toHaveText('Fiquei em dúvida entre duas ou mais alternativas');
  const boundsEditor = await dialog.boundingBox();
  expect(boundsEditor.width).toBeGreaterThan(700);
  await dialog.getByLabel('Frente · Pergunta').fill('O que devo revisar?');
  await dialog.getByLabel('Verso · Resposta').fill('O conceito da sessão.');
  await dialog.getByRole('button', { name: 'Salvar carta' }).click();
  await expect.poll(() => model.body.state.flashcardDecks?.[0]?.cards.length).toBe(1);
  const elements = [
    page.locator('.v454-card-list-title h2'), page.locator('#v451CardSearch'),
    page.locator('.v454-card-bulk-toggle'), page.locator('#v454BulkDeleteCards'),
  ];
  const bounds = await Promise.all(elements.map(element => element.boundingBox()));
  for (const rect of bounds.slice(1)) expect(rect.y).toBeCloseTo(bounds[0].y, 0);
  const row = await page.locator('#v451CardList article').first().boundingBox();
  expect(row.y - Math.max(...bounds.map(rect => rect.y + rect.height))).toBeGreaterThanOrEqual(16);
});

test('os erros acompanham a revisão existente e preservam o progresso do modal', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-28T14:00:00Z'));
  const model = await initialStudy(page, state => {
    state.history.push({ id: 'session-banking', subjectId: 'bancos', studiedAt: '2026-12-24T14:20:00Z' });
    for (const stage of state.reviews) {
      stage.sourceSessionId = 'session-banking';
      stage.sequenceStartDate = '2026-12-24';
    }
    state.reviews[0].dueDate = '2026-12-28';
    state.reviews[1].dueDate = '2026-12-30';
  });
  await openReview(page);
  const modal = page.locator('#reviewModalHost');
  await modal.getByLabel('Questão · FGV', { exact: true }).fill('42');
  await modal.getByRole('button', { name: 'Anotar erro', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Anotar erro' });
  await expect(dialog.locator('#v451ErrorSession')).toHaveValue('session-banking');
  await expect(dialog.locator('#v451ErrorDate')).toHaveValue('2026-12-28');
  await dialog.locator('#v451ErrorDate').fill('2026-12-26');
  await dialog.getByLabel('Frente · Pergunta').fill('Qual conceito a banca trocou?');
  await dialog.getByLabel('Verso · Resposta').fill('Confundi diretriz e execução.');
  await dialog.getByLabel('Explicação detalhada (opcional)').fill('Separar o papel de cada instituição.');
  await dialog.getByLabel('Referência clicável (opcional)').fill('Questão 42: https://questions.example.test/42');
  await dialog.getByRole('button', { name: 'Salvar carta' }).click();
  const card = () => model.body.state.flashcardDecks?.[0]?.cards[0];
  await expect.poll(() => card()?.errorContext?.reviewGroupId).toBe('group');
  expect(card().errorContext.studiedOn).toBe('2026-12-26');
  expect(model.body.state.reviews).toHaveLength(2);
  await expect(modal.getByLabel('Questão · FGV', { exact: true })).toHaveValue('42');
  await modal.getByRole('button', { name: 'Revisar anotações', exact: true }).click();
  await expect(page.locator('#v451FlashcardFront')).toHaveText('Qual conceito a banca trocou?');
  const explanation = page.getByRole('button', { name: 'Ver explicação detalhada' });
  await expect(explanation).toBeHidden();
  await page.locator('#v451FlipCard').click();
  await expect(page.locator('#v451FlashcardBack')).toHaveText('Confundi diretriz e execução.');
  await explanation.press('Space');
  const details = page.getByRole('dialog', { name: 'Qual conceito a banca trocou?' });
  await expect(details).toContainText('Separar o papel de cada instituição.');
  await expect(details.getByRole('link', { name: 'https://questions.example.test/42' })).toHaveAttribute('target', '_blank');
  await page.keyboard.press('Escape');
  await expect(explanation).toBeFocused();
  await page.locator('#v451RatingGood').click();
  await expect.poll(() => card()?.errorContext?.reviewedStages).toEqual(['review-one']);
  expect(savedReview(model, 'review-one').completedAt).toBeNull();
  expect(savedReview(model, 'review-one').linkProgress[0].question).toBe('42');
  await page.getByRole('button', { name: 'Voltar à revisão' }).click();
  await expect(modal.getByRole('button', { name: 'Revisar anotações', exact: true })).toBeHidden();
  await modal.getByRole('button', { name: 'Concluir revisão' }).click();
  await expect.poll(() => savedReview(model, 'review-two').dueDate).toBe('2026-12-31');
  await page.clock.setFixedTime(new Date('2026-12-31T15:00:00Z'));
  await page.reload();
  await openReview(page, 'review-two');
  await expect(modal.getByRole('button', { name: 'Revisar anotações', exact: true })).toBeVisible();
});

test('revisão livre abre cartas futuras e antigas sem gravar avaliações ou mexer no calendário', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date('2026-12-28T14:00:00Z'));
  const model = await initialStudy(page, state => {
    state.reviews[0].dueDate = '2026-12-30';
    state.reviews[1].dueDate = '2027-01-02';
    state.flashcardDecks = [{ id: 'ciclo-caderno-de-erros', name: 'Caderno de erros', cards: [
      { id: 'futura', subjectId: 'bancos', front: 'Atribuições do CMN', back: 'Formula as diretrizes.',
        errorContext: { reviewGroupId: 'group', studiedOn: '2026-12-24' } },
      { id: 'antiga', subjectId: 'bancos', front: 'Bancos e supervisão', back: 'Depende da instituição.',
        errorContext: { reviewGroupId: 'sequencia-concluida', studiedOn: '2026-12-24' } },
    ] }];
  });
  const openDeck = async () => {
    await page.locator('#dashboardView [data-open-error-notebook]').click();
    await page.getByRole('button', { name: 'Abrir baralho de Conhecimentos Bancários' }).click();
  };
  await openDeck();
  await expect(page.locator('#v451StartReview')).toBeDisabled();

  await page.locator('[data-card-id="futura"] [data-fc-action="edit-card"]').click();
  const editor = page.getByRole('dialog', { name: 'Editar anotação de erro' });
  const field = editor.getByLabel('Explicação detalhada (opcional)');
  await field.fill('Atenção às diretrizes.\nVeja https://questions.example.test/sfn');
  const highlight = editor.getByRole('button', { name: 'Destacar trecho' });
  await field.evaluate(input => input.setSelectionRange(0, 'Atenção'.length));
  await highlight.click();
  await expect(field).toHaveValue('**Atenção** às diretrizes.\nVeja https://questions.example.test/sfn');
  await highlight.click();
  await expect(field).toHaveValue('Atenção às diretrizes.\nVeja https://questions.example.test/sfn');
  await highlight.click();
  await field.evaluate(input => {
    const start = input.value.lastIndexOf('/sfn') + 1;
    input.setSelectionRange(start, start + 3);
  });
  await field.press('Control+b');
  await editor.getByRole('button', { name: 'Salvar carta' }).click();
  await expect.poll(() => model.body.state.flashcardDecks[0].cards[0].errorContext.details).toBe('**Atenção** às diretrizes.\nVeja https://questions.example.test/**sfn**');
  await page.reload();
  await openDeck();
  await page.locator('[data-card-id="futura"] [data-fc-action="read-error"]').click();
  const details = page.getByRole('dialog', { name: 'Atribuições do CMN' });
  await expect(details.locator('strong.error-note-highlight')).toHaveText(['Atenção', 'sfn']);
  await expect(details.getByRole('link')).toHaveAttribute('href', 'https://questions.example.test/sfn');
  await details.getByRole('button', { name: 'Fechar janela' }).click();

  const before = JSON.stringify(model.body.state);
  const revision = model.revision;
  await page.getByRole('button', { name: 'Revisão livre' }).click();
  await expect(page.locator('#v451SessionCounter')).toContainText('Revisão livre');
  await expect(page.locator('#v451FlashcardFront')).toHaveText('Atribuições do CMN');
  await page.locator('#v451FlipCard').click();
  await page.getByRole('button', { name: 'Ver explicação detalhada' }).click();
  await expect(details.locator('strong.error-note-highlight').first()).toHaveText('Atenção');
  await page.keyboard.press('3');
  await expect(details).toBeVisible();
  await page.keyboard.press('Escape');
  await page.locator('#v451RatingGood').click();
  await expect(page.locator('#v451FlashcardFront')).toHaveText('Bancos e supervisão');
  await page.locator('#v451FlipCard').click();
  await expect(page.getByRole('button', { name: 'Ver explicação detalhada' })).toBeHidden();
  await page.locator('#v451RatingGood').click();
  await expect(page.getByRole('heading', { name: 'Revisão livre concluída' })).toBeVisible();
  await page.getByRole('button', { name: 'Ver cartas deste baralho' }).click();
  await expect(page.locator('#v451StartReview')).toBeDisabled();
  expect(JSON.stringify(model.body.state)).toBe(before);
  expect(model.revision).toBe(revision);
});

test('cria baralhos só para matérias do ciclo e mantém as anotações antigas separadas', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date('2026-12-28T14:00:00Z'));
  const model = await initialStudy(page, state => {
    state.subjects.push(
      { id: 'portugues', name: 'Língua Portuguesa', weight: 1 },
      { id: 'matematica', name: 'Matemática', weight: 1 },
      { id: 'historico', name: 'História cadastrada', weight: 1 },
    );
    state.cycle.push('portugues', 'matematica');
    state.reviewIntervals = [2, 5];
    state.history.push({ id: 'session-a', subjectId: 'bancos', studiedAt: '2026-12-24T14:20:00Z' });
    state.flashcardDecks = [{
      id: 'ciclo-caderno-de-erros', name: 'Caderno de erros', cards: [
        { id: 'a', subjectId: 'bancos', front: 'Papel do CMN?', back: 'Resposta A', errorContext: { sessionId: 'session-a', studiedOn: '2026-12-24' } },
        { id: 'b', subjectId: 'portugues', front: 'Quando usar crase?', back: 'Resposta B', createdAt: '2026-12-24T19:20:00Z',
          errorContext: { details: 'A crase reúne duas vogais no contexto correto.', source: 'https://questions.example.test/crase', cause: 'detail' } },
      ],
    }];
  });
  await page.locator('#dashboardView [data-open-error-notebook]').click();
  await expect(page.locator('#v451FlashcardsHeading')).toHaveText('Caderno de erros');
  await expect(page.locator('#errorNotebookTitle')).toHaveText('Baralhos por matéria');
  await expect(page.locator('#notebookPageDescription')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Abrir baralho de História cadastrada' })).toHaveCount(0);
  const emptyDeck = page.getByRole('button', { name: 'Abrir baralho de Matemática' });
  await expect(emptyDeck).toBeVisible();
  await expect(emptyDeck.locator('..').locator('.error-subject-symbol [data-notebook-book]')).toHaveCount(1);
  await emptyDeck.click();
  await expect(page.locator('#v451DeckDetailTitle')).toHaveText('Matemática');
  await expect(page.locator('#v451CardList article')).toHaveCount(0);
  await page.locator('#v451AddCard').click();
  const editor = page.getByRole('dialog', { name: 'Anotar erro' });
  await expect(editor.locator('#v451CardSubject')).toHaveValue('matematica');
  await expect(editor.locator('#v451CardSubjectField')).toBeHidden();
  expect((await editor.boundingBox()).width).toBeLessThan(390);
  await expect(editor.locator('#v451ErrorContext')).toHaveCSS('grid-template-columns', /^[0-9.]+px$/);
  await editor.getByRole('button', { name: 'Cancelar' }).click();
  await page.locator('#v451DeckBack').click();
  await expect.poll(() => model.body.state.flashcardDecks[0].cards.length).toBe(2);
  const session = model.body.state.reviews.filter(stage => stage.sourceSessionId === 'session-a');
  expect(session.map(stage => [stage.intervalDays, stage.dueDate])).toEqual([[2, '2026-12-26'], [5, '2026-12-29']]);

  await page.getByRole('button', { name: 'Abrir baralho de Língua Portuguesa' }).click();
  await expect(page.locator('#v451DeckDetailTitle')).toHaveText('Língua Portuguesa');
  await expect(page.locator('#errorDueFilter')).toHaveCount(0);
  await expect(page.locator('#v451CardSearch')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(page.locator('.v454-card-bulk-toggle')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  const list = page.locator('#v451CardList');
  await expect(list.locator('article')).toHaveCount(1);
  await list.getByRole('button', { name: 'Ver anotação' }).click();
  const details = page.locator('#reviewModalHost .error-note-section');
  await expect(details.locator('h3')).toHaveText(['Resposta curta', 'Explicação detalhada e referências', 'Motivo do erro', 'Referência']);
  await expect(details.first()).toHaveCSS('border-top-width', '0px');
  for (const detail of (await details.all()).slice(1)) await expect(detail).toHaveCSS('border-top-width', '1px');
  await expect(page.locator('#reviewModalHost').getByRole('link', { name: 'https://questions.example.test/crase' })).toBeVisible();
  await page.locator('#reviewModalCloseBtn').click();
  await expect(page.locator('body')).toHaveJSProperty('scrollWidth', 390);
});

test('anotar erros de uma sessão avulsa reaproveita a sequência que já foi criada', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-28T14:00:00Z'));
  const model = await initialStudy(page, state => {
    state.reviewIntervals = [2, 5];
    state.history.push({ id: 'session-x', subjectId: 'bancos', studiedAt: '2026-12-28T12:20:00Z' });
  });
  const capture = page.locator('#dashboardView [data-error-session="session-x"]:visible').first();
  const dialog = page.getByRole('dialog', { name: 'Anotar erro' });
  const edit = page.locator('#dashboardView [data-edit-session="session-x"]:visible').first();
  for (const button of [capture, edit]) {
    await expect(button.locator('svg path')).toHaveCount(1);
    await expect(button.locator('svg')).toHaveCSS('width', '19px');
    await expect(button.locator('svg')).toHaveCSS('stroke', 'none');
  }
  for (const question of ['Pergunta avulsa A', 'Pergunta avulsa B']) {
    await capture.click();
    await expect(dialog.locator('#v451ErrorSession')).toHaveValue('session-x');
    await dialog.getByLabel('Frente · Pergunta').fill(question);
    await dialog.getByLabel('Verso · Resposta').fill('Uma resposta curta.');
    await dialog.getByRole('button', { name: 'Salvar carta' }).click();
    await expect.poll(() => model.body.state.flashcardDecks?.[0]?.cards.map(card => card.front)).toContain(question);
    await page.locator('[data-top-action="home"]:visible').first().click();
  }
  const stages = model.body.state.reviews.filter(stage => stage.sourceSessionId === 'session-x');
  expect(stages.map(stage => stage.dueDate)).toEqual(['2026-12-30', '2027-01-02']);
  expect(new Set(model.body.state.flashcardDecks[0].cards.map(card => card.errorContext.reviewGroupId))).toEqual(new Set([stages[0].groupId]));
});

test('aplica a superfície dos dias do calendário aos cards indicados nos três temas', async ({ page }) => {
  test.setTimeout(75_000);
  await page.clock.setFixedTime(new Date('2026-12-28T14:00:00Z'));
  await initialStudy(page, state => {
    state.history.push({ id: 'sample', subjectId: 'bancos', studiedAt: '2026-12-28T12:00:00Z',
      questionEntries: [{ topic: 'SFN', questions: 20, correct: 9 }] });
    state.calendarEvents = [{ id: 'program', title: 'Evento do dia', date: '2026-12-28' }];
    const scored = { totalQuestions: 1, questions: [{ marked: 'A', key: 'B' }] };
    state.contests = [{ ...scored, id: 'contest', name: 'Prova cadastrada' }];
    state.simulations = [{ ...scored, id: 'mock', name: 'Simulado cadastrado' }];
  });
  const goTo = async (view) => page.locator('#mainNavigation [data-view="' + view + '"]').evaluate(button => button.click());
  for (const theme of ['light', 'dark', 'black']) {
    await page.locator('[data-theme-mode-option="' + theme + '"]').first().evaluate(button => button.click());
    await goTo('reviewCalendar');
    const reference = page.locator('#reviewCalendarGrid .calendar-day:not(.is-today, .is-selected, .outside-month)').first();
    const color = await reference.evaluate(cell => getComputedStyle(cell).backgroundColor);
    const confirm = async (selector) => expect(page.locator(selector).first()).toHaveCSS('background-color', color);
    await confirm('#reviewCalendarView .review-calendar-day-card');
    await goTo('calendar');
    await confirm('#calendarView .calendar-event-card');
    await goTo('dashboard');
    await confirm('#dashboardView [aria-labelledby="metricsHeading"] .metric-card');
    await confirm('#dashboardView .calendar-dashboard-event');
    await confirm('#dashboardView #pendingReviewsList .review-row');
    await goTo('questionPerformance');
    await confirm('#questionPerformanceView [aria-labelledby="questionLogHeading"] .question-summary-metric');
    await confirm('#questionPerformanceView .question-recommendation-card');
    await confirm('#v451StrategyPanel .v451-strategy-item');
    await goTo('contests');
    await page.locator('[data-assessment-mode="contests"]').click();
    await confirm('#contestsView .contest-list-panel .contest-card');
    await page.locator('[data-assessment-mode="simulations"]').click();
    await confirm('#contestsView .contest-list-panel .contest-card');
  }
});

test('calendário de revisão mantém as dimensões dos botões ao alternar a sessão', async ({ page }) => {
  await initialStudy(page);
  await page.locator('#openReviewCalendarBtn').click();
  const toggle = page.locator('#reviewSessionToggleBtn');
  const notebook = page.locator('#reviewCalendarView [data-open-error-notebook]');
  await expect(toggle).toHaveText('Registrar sessão');
  const layoutSize = locator => locator.evaluate(button => ({ width: button.offsetWidth, height: button.offsetHeight }));
  const before = await layoutSize(toggle);
  expect(before.height).toBe((await layoutSize(notebook)).height);
  await toggle.click();
  await expect(toggle).toHaveText('Ver calendário');
  expect(await layoutSize(toggle)).toEqual(before);
});

test('modal inicial de revisão ganha marcadores e preserva o detalhe simples do evento', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-29T14:00:00Z'));
  await initialStudy(page, state => {
    state.calendarEvents = [{ id: 'future', title: 'Compromisso', date: '2026-12-29' }];
  });
  await page.locator('[data-open-calendar-event="future"]:visible').first().click();
  const modal = page.locator('#reviewModalHost');
  await expect(modal.locator('.review-modal-actions')).toHaveCSS('border-top-width', '0px');
  await modal.locator('#reviewModalCloseBtn').click();
  const form = page.locator('#sessionForm');
  await form.locator('[name=durationMinutes]').fill('25');
  await form.locator('[data-advance=false][type=submit]').click();
  const hints = modal.locator('.review-decision-notes');
  await expect(hints.locator('li')).toHaveCount(2);
  await expect(hints.locator('li').first()).toContainText('Sessão registrada com sucesso!');
  await expect(hints).toHaveCSS('list-style-type', 'disc');
  await expect(modal.locator('.review-ask-actions')).toHaveCSS('border-top-width', '1px');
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
