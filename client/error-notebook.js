const ERROR_NOTEBOOK_ID = 'ciclo-caderno-de-erros';
const ERROR_CAUSES = new Map([
  ['concept', 'Confundi um conceito ou uma regra'],
  ['detail', 'Esqueci um detalhe ou uma exceção'],
  ['reading', 'Interpretei mal o enunciado'],
  ['new', 'Aprendi o conteúdo depois da questão'],
  ['other', 'Outro motivo'],
]);
let notebookFilterWorkspace = null;
let notebookFilters = { subject: '', origin: '', due: '' };

function normalizeErrorContext(context) {
  if (!context || typeof context !== 'object') return null;
  const text = (key, limit) => typeof context[key] === 'string' ? context[key].trim().slice(0, limit) : '';
  const data = {
    cause: ERROR_CAUSES.has(context.cause) ? context.cause : '',
    source: text('source', 1000),
    details: text('details', 4000),
    topic: text('topic', 180),
    sessionId: text('sessionId', 160),
    studiedOn: isValidDateKey(context.studiedOn) ? String(context.studiedOn) : '',
  };
  return Object.values(data).some(Boolean) ? data : null;
}

function errorNotebookDeck() {
  return v451DeckById(ERROR_NOTEBOOK_ID) || {
    id: ERROR_NOTEBOOK_ID,
    name: 'Caderno de erros',
    description: 'Organize seus erros por matéria e sessão de estudo.',
    iconKey: 'cards',
    cards: [],
    createdAt: new Date().toISOString(),
  };
}

function notebookDate(value) {
  return Number.isFinite(Date.parse(value)) ? dateKey(new Date(value)) : '';
}

function notebookOrigin(card) {
  const context = card.errorContext;
  const day = context?.studiedOn || notebookDate(card.createdAt);
  const sessionId = context?.sessionId;
  return { key: sessionId ? 'session:' + sessionId : 'day:' + day, day, sessionId };
}

function notebookDueDate(card) {
  return notebookDate(card.dueAt) || dateKey();
}

function notebookFirstDue() {
  const tomorrow = new Date();
  tomorrow.setHours(0, 0, 0, 0);
  tomorrow.setDate(tomorrow.getDate() + 1);
  return tomorrow.toISOString();
}

function openErrorNotebook(due = '') {
  const deck = v451DeckById(ERROR_NOTEBOOK_ID);
  if (!deck) {
    v451CardEditor(null, {});
    return;
  }
  notebookFilterWorkspace = state.activeWorkspaceId;
  notebookFilters = { subject: '', origin: '', due };
  setView('flashcards');
  v451OpenDeck(deck.id);
  $('#v451DeckDetailTitle').setAttribute('tabindex', '-1');
  $('#v451DeckDetailTitle').focus({ preventScroll: true });
}

function setNotebookOptions(select, options, value) {
  // Reaproveita o seletor durante a atualização periódica de Flashcards.
  const signature = JSON.stringify(options);
  if (select.dataset.optionSignature !== signature) {
    select.replaceChildren(...options.map(([id, label]) => new Option(label, id)));
    select.dataset.optionSignature = signature;
  }
  select.value = value;
}

function notebookSessionLabel(session) {
  const time = new Date(session.studiedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const topic = session.questionEntries?.find(entry => entry.topic)?.topic;
  return [formatDueDate(notebookDate(session.studiedAt)), time, topic].filter(Boolean).join(' · ');
}

function prepareErrorCardEditor(card, deck, context) {
  const isError = deck.id === ERROR_NOTEBOOK_ID;
  $('#v451ErrorContext').hidden = !isError;
  $('#v451CardBackInput').closest('label').firstChild.textContent = isError ? 'Resposta curta do flashcard' : 'Verso · resposta';
  if (!isError) return;
  const previous = card?.errorContext;
  const subject = $('#v451CardSubject');
  const sessionSelect = $('#v451ErrorSession');
  const dayInput = $('#v451ErrorDate');
  $('#v451CardDialogTitle').textContent = card ? 'Editar anotação de erro' : 'Anotar erro';
  $('#v451ErrorCause').value = previous?.cause || '';
  $('#v451ErrorSource').value = previous?.source || context?.source || '';
  $('#v451ErrorDetails').value = previous?.details || '';
  $('#v451ErrorTopic').value = previous?.topic || context?.topic || '';
  if (!card && context?.subjectId && subjectById(context.subjectId)) subject.value = context.subjectId;

  function updateSessions(id) {
    const sessions = state.history.filter(item => (!subject.value || item.subjectId === subject.value) && notebookDate(item.studiedAt));
    const options = sessions.slice().reverse().sort((a, b) => Date.parse(b.studiedAt) - Date.parse(a.studiedAt))
      .slice(0, 100).map(item => [item.id, notebookSessionLabel(item)]);
    if (id && !options.some(([value]) => value === id)) {
      const session = sessions.find(item => item.id === id);
      options.unshift([id, session ? notebookSessionLabel(session) : 'Sessão vinculada anteriormente']);
    }
    setNotebookOptions(sessionSelect, [['', 'Informar apenas a data'], ...options], id);
  }

  const initialId = previous?.sessionId || context?.sessionId || '';
  const initialDay = previous?.studiedOn || context?.studiedOn || notebookDate(card?.createdAt) || dateKey();
  function updateDate() {
    const session = state.history.find(item => item.id === sessionSelect.value);
    dayInput.value = notebookDate(session?.studiedAt) || dayInput.value || initialDay;
    dayInput.readOnly = !!session;
  }
  dayInput.value = initialDay;
  updateSessions(initialId);
  updateDate();
  subject.onchange = () => {
    const session = state.history.find(item => item.id === sessionSelect.value && item.subjectId === subject.value);
    updateSessions(session?.id || '');
    updateDate();
  };
  sessionSelect.onchange = () => {
    const session = state.history.find(item => item.id === sessionSelect.value);
    if (!subject.value && session && subjectById(session.subjectId)) subject.value = session.subjectId;
    updateDate();
  };
}

function readErrorCardContext() {
  return normalizeErrorContext({
    cause: $('#v451ErrorCause').value, source: $('#v451ErrorSource').value,
    details: $('#v451ErrorDetails').value, topic: $('#v451ErrorTopic').value,
    sessionId: $('#v451ErrorSession').value, studiedOn: $('#v451ErrorDate').value || dateKey(),
  });
}

function errorDetailsMarkup(card) {
  const context = card.errorContext;
  return [
    context?.details ? `<p>${linkifyText(context.details)}</p>` : '',
    context?.cause ? `<p><strong>Motivo do erro</strong><br>${escapeHtml(ERROR_CAUSES.get(context.cause))}</p>` : '',
    context?.source ? `<p><strong>Referência</strong><br>${linkifyText(context.source)}</p>` : '',
  ].join('');
}

function renderErrorCardAnswer(card, deck) {
  $('#v451FlashcardBack').textContent = card.back;
  const panel = $('#errorStudyExplanation');
  panel.open = false;
  panel.hidden = true;
  $('#errorStudyExplanationBody').innerHTML = deck.id === ERROR_NOTEBOOK_ID ? errorDetailsMarkup(card) : '';
}

function syncErrorExplanation(flipped) {
  const panel = $('#errorStudyExplanation');
  panel.hidden = !flipped || !$('#errorStudyExplanationBody').hasChildNodes();
  if (panel.hidden) panel.open = false;
}

function openErrorCardDetails(card) {
  if (!card) return;
  const details = errorDetailsMarkup(card);
  showReviewModal(`<h2>${escapeHtml(card.front)}</h2>
    <div class="error-notebook-copy"><p><strong>Resposta curta</strong><br>${escapeHtml(card.back)}</p>
      ${details ? '<h3>Explicação detalhada e referências</h3>' + details : ''}
    </div>`);
}

function renderNotebookFilters(deck, subjectNames) {
  const panel = $('#errorNotebookFilters');
  panel.hidden = deck.id !== ERROR_NOTEBOOK_ID;
  if (panel.hidden) return;
  if (notebookFilterWorkspace !== state.activeWorkspaceId) {
    notebookFilterWorkspace = state.activeWorkspaceId;
    notebookFilters = { subject: '', origin: '', due: '' };
  }

  const subjects = [...new Set(deck.cards.map(card => card.subjectId))];
  if (!subjects.some(id => (id || 'unassigned') === notebookFilters.subject)) notebookFilters.subject = '';
  setNotebookOptions($('#errorSubjectFilter'), [
    ['', 'Todas as matérias'],
    ...subjects.map(id => [id || 'unassigned', subjectNames.get(id) || (id ? 'Matéria removida' : 'Sem matéria')])
      .sort((a, b) => a[1].localeCompare(b[1], 'pt-BR')),
  ], notebookFilters.subject);

  const origins = new Map();
  const sessions = new Map(state.history.map(session => [session.id, session]));
  for (const card of deck.cards) {
    if (!matchesNotebookSubject(card)) continue;
    const origin = notebookOrigin(card);
    if (origins.has(origin.key)) continue;
    const session = sessions.get(origin.sessionId);
    const label = session && notebookDate(session.studiedAt) ? notebookSessionLabel(session) :
      (origin.day ? formatDueDate(origin.day) : 'Sem data') + (origin.sessionId ? ' · sessão vinculada' : ' · por dia');
    origins.set(origin.key, { day: origin.day, label });
  }
  if (!origins.has(notebookFilters.origin)) notebookFilters.origin = '';
  setNotebookOptions($('#errorOriginFilter'), [
    ['', 'Todas as sessões e dias'],
    ...[...origins].sort((a, b) => b[1].day.localeCompare(a[1].day) || a[1].label.localeCompare(b[1].label, 'pt-BR'))
      .map(([key, origin]) => [key, origin.label]),
  ], notebookFilters.origin);
  $('#errorDueFilter').value = notebookFilters.due;
}

function matchesNotebookSubject(card) {
  return !notebookFilters.subject || (card.subjectId || 'unassigned') === notebookFilters.subject;
}

function filteredNotebookCards(deck, subjectNames) {
  const term = $('#v451CardSearch').value.trim().toLocaleLowerCase('pt-BR');
  return deck.cards.filter(card => {
    const context = card.errorContext;
    return matchesNotebookSubject(card) &&
      (!notebookFilters.origin || notebookOrigin(card).key === notebookFilters.origin) &&
      (!notebookFilters.due || notebookDueDate(card) === notebookFilters.due) &&
      (!term || [card.front, card.back, context?.details, context?.topic, context?.source, subjectNames.get(card.subjectId)]
        .join(' ').toLocaleLowerCase('pt-BR').includes(term));
  });
}

function notebookCardMetadata(card) {
  const { day, sessionId } = notebookOrigin(card);
  const session = sessionId ? state.history.find(item => item.id === sessionId) : null;
  const origin = session && notebookDate(session.studiedAt) ? notebookSessionLabel(session) : day ? formatDueDate(day) : '';
  return [card.errorContext?.topic, origin ? 'Estudo em ' + origin : ''].filter(Boolean).join(' · ');
}

function renderErrorNotebookCalendar(grid, selected) {
  const counts = new Map();
  for (const card of v451DeckById(ERROR_NOTEBOOK_ID)?.cards || []) {
    const day = notebookDueDate(card);
    counts.set(day, (counts.get(day) || 0) + 1);
  }
  for (const button of grid.querySelectorAll('[data-select-review-date]')) {
    const count = counts.get(button.dataset.selectReviewDate);
    if (!count) continue;
    const marker = document.createElement('span');
    marker.className = 'error-calendar-marker';
    marker.textContent = count + ' ' + (count === 1 ? 'erro' : 'erros');
    marker.setAttribute('aria-hidden', 'true');
    button.append(marker);
    button.setAttribute('aria-label', (button.getAttribute('aria-label') || button.dataset.selectReviewDate) +
      ' · ' + count + (count === 1 ? ' anotação do caderno' : ' anotações do caderno'));
  }
  const button = $('#errorNotebookCalendarDay');
  const count = counts.get(selected) || 0;
  button.hidden = !count;
  button.textContent = `Caderno de erros · ${count} ${count === 1 ? 'anotação' : 'anotações'}`;
  button.onclick = () => openErrorNotebook(selected);
}

function initializeErrorNotebook() {
  for (const [value, label] of ERROR_CAUSES) $('#v451ErrorCause').add(new Option(label, value));
  document.addEventListener('click', event => {
    if (event.target.closest('[data-open-error-notebook]')) openErrorNotebook();
    const trigger = event.target.closest('[data-error-session]');
    if (!trigger) return;
    const session = state.history.find(item => item.id === trigger.dataset.errorSession);
    if (session) v451CardEditor(null, { subjectId: session.subjectId, sessionId: session.id, studiedOn: notebookDate(session.studiedAt) });
  });
  $('#errorNotebookFilters').addEventListener('change', event => {
    const key = event.target.dataset.notebookFilter;
    if (!key) return;
    notebookFilters[key] = event.target.value;
    if (key === 'subject') notebookFilters.origin = '';
    v454SelectedCards.clear();
    v433Page.flashcards = 1;
    renderFlashcardsPage();
  });
}
