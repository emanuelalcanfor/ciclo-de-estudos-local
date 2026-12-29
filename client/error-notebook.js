const ERROR_NOTEBOOK_ID = 'ciclo-caderno-de-erros';
const ERROR_CAUSES = new Map([
  ['concept', 'Confundi um conceito ou uma regra'],
  ['detail', 'Esqueci um detalhe ou uma exceção'],
  ['reading', 'Interpretei mal o enunciado'],
  ['new', 'Aprendi o conteúdo depois da questão'],
  ['other', 'Outro motivo'],
]);
let notebookPage = null;
let errorEditorGroup = '';
const NOTEBOOK_UNASSIGNED = 'unassigned';

function normalizeErrorContext(context) {
  if (!context || typeof context !== 'object') return null;
  const text = (key, limit) => typeof context[key] === 'string' ? context[key].trim().slice(0, limit) : '';
  const data = {
    cause: ERROR_CAUSES.has(context.cause) ? context.cause : '',
    source: text('source', 1000),
    details: text('details', 4000),
    topic: text('topic', 180),
    sessionId: text('sessionId', 160),
    reviewGroupId: text('reviewGroupId', 160),
    reviewedStages: Array.isArray(context.reviewedStages) ? [...new Set(context.reviewedStages.filter(id => typeof id === 'string' && id.length > 0 && id.length <= 160))].slice(-100) : [],
    studiedOn: isValidDateKey(context.studiedOn) ? String(context.studiedOn) : '',
  };
  return Object.values(data).some(value => Array.isArray(value) ? value.length : value) ? data : null;
}

function errorNotebookDeck() {
  return v451DeckById(ERROR_NOTEBOOK_ID) || {
    id: ERROR_NOTEBOOK_ID,
    name: 'Caderno de erros',
    description: 'Organize seus erros por matéria e sessão de estudo.',
    iconKey: 'cards',
    cards: [],
    notebookSubjects: [],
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

function activeNotebookSubjects() {
  return [...new Set(state.cycle)].map(id => subjectById(id)).filter(Boolean);
}

function notebookSubjectName(id) {
  return subjectById(id)?.name || (id === NOTEBOOK_UNASSIGNED ? 'Sem matéria' : 'Matéria removida');
}

function openErrorNotebook(subject = '', stage = null) {
  migrateErrorNotebookSchedule(v451DeckById(ERROR_NOTEBOOK_ID));
  notebookPage = { workspace: state.activeWorkspaceId, subject, reviewId: stage?.id || '' };
  setView('flashcards', true);
  if (subject && v451DeckById(ERROR_NOTEBOOK_ID)) v451OpenDeck(ERROR_NOTEBOOK_ID);
  else {
    v451ActiveDeckId = null;
    v451SessionMode = false;
    renderFlashcardsPage();
  }
  const heading = $(subject ? '#v451DeckDetailTitle' : '#errorNotebookTitle');
  heading.setAttribute('tabindex', '-1');
  heading.focus({ preventScroll: true });
}

function renderNotebookShelf(deck) {
  const active = activeNotebookSubjects();
  const configured = new Set(deck?.notebookSubjects || []);
  const totals = new Map();
  for (const card of deck?.cards || []) {
    const key = card.subjectId || NOTEBOOK_UNASSIGNED;
    const count = totals.get(key) || { all: 0, due: 0 };
    count.all++;
    if (errorCardIsDue(card)) count.due++;
    totals.set(key, count);
  }
  const subjects = active.map(subject => subject.id).filter(id => configured.has(id) || totals.has(id));
  const archived = [...totals.keys()].filter(id => !active.some(subject => subject.id === id));
  const shelf = $('#errorNotebookDecks');
  shelf.innerHTML = [...subjects, ...archived].map(id => {
    const count = totals.get(id) || { all: 0, due: 0 };
    return `<article class="panel error-subject-deck">
      <h3>${escapeHtml(notebookSubjectName(id))}</h3>
      <p>${archived.includes(id) ? 'Fora do ciclo ativo · ' : ''}${count.all} ${count.all === 1 ? 'anotação' : 'anotações'} · ${count.due} para revisar</p>
      <button type="button" class="secondary-btn" data-error-subject="${escapeHtml(id)}" aria-label="Abrir baralho de ${escapeHtml(notebookSubjectName(id))}">Abrir baralho</button>
    </article>`;
  }).join('') || '<p>Adicione as matérias do ciclo para criar seus baralhos.</p>';
}

function addNotebookSubjects() {
  const notebook = errorNotebookDeck();
  const configured = new Set(notebook.notebookSubjects || []);
  const existing = new Set([...configured, ...notebook.cards.map(card => card.subjectId)]);
  const subjects = activeNotebookSubjects().filter(subject => !existing.has(subject.id));
  if (!subjects.length) return showToast('Todas as matérias do ciclo ativo já estão no caderno.');
  showReviewModal(`<h2>Adicionar baralhos por matéria</h2><form id="errorNotebookSubjectsForm">
    <fieldset class="error-subject-options"><legend>Matérias do ciclo ativo</legend>
    ${subjects.map(subject => `<label><input type="checkbox" name="subject" value="${escapeHtml(subject.id)}"> ${escapeHtml(subject.name)}</label>`).join('')}
    </fieldset><button type="submit" class="primary-btn">Adicionar baralhos</button>
  </form>`);
  $('#errorNotebookSubjectsForm').onsubmit = event => {
    event.preventDefault();
    const selected = new FormData(event.currentTarget).getAll('subject');
    if (!selected.length) return showToast('Selecione pelo menos uma matéria do ciclo.');
    const deck = errorNotebookDeck();
    const old = deck.notebookSubjects;
    const created = !v451DeckById(deck.id);
    if (created && state.flashcardDecks.length >= 100) return showToast('O limite de baralhos desta preparação foi atingido.');
    rememberUndo('adicionar baralhos de erros');
    if (created) state.flashcardDecks.push(deck);
    deck.notebookSubjects = [...new Set([...configured, ...selected])];
    if (!saveState()) {
      deck.notebookSubjects = old;
      if (created) state.flashcardDecks = state.flashcardDecks.filter(item => item !== deck);
      return;
    }
    closeReviewModal();
    renderFlashcardsPage();
  };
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
  const subject = $('#v451CardSubject');
  subject.required = isError && !card;
  subject.onchange = null;
  if (!isError) return;
  const previous = card?.errorContext;
  const sessionSelect = $('#v451ErrorSession');
  const dayInput = $('#v451ErrorDate');
  $('#v451CardDialogTitle').textContent = card ? 'Editar anotação de erro' : 'Anotar erro';
  $('#v451ErrorCause').value = previous?.cause || '';
  $('#v451ErrorSource').value = previous?.source || context?.source || '';
  $('#v451ErrorDetails').value = previous?.details || '';
  $('#v451ErrorTopic').value = previous?.topic || context?.topic || '';
  const subjects = activeNotebookSubjects().map(item => [item.id, item.name]);
  const requestedSubject = context?.subjectId || notebookPage?.subject;
  const initialSubject = card ? card.subjectId : subjects.some(([id]) => id === requestedSubject) ? requestedSubject : '';
  if (card && initialSubject && initialSubject !== NOTEBOOK_UNASSIGNED && !subjects.some(([id]) => id === initialSubject)) {
    subjects.push([initialSubject, notebookSubjectName(initialSubject)]);
  }
  subject.replaceChildren(new Option(card ? 'Sem matéria' : 'Selecione a matéria', ''),
    ...subjects.map(([id, label]) => new Option(label, id)));
  subject.value = initialSubject === NOTEBOOK_UNASSIGNED ? '' : initialSubject;
  errorEditorGroup = context?.reviewGroupId || '';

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
    errorEditorGroup = '';
    const session = state.history.find(item => item.id === sessionSelect.value && item.subjectId === subject.value);
    updateSessions(session?.id || '');
    updateDate();
  };
  dayInput.onchange = () => { errorEditorGroup = ''; };
  sessionSelect.onchange = () => {
    errorEditorGroup = '';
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

function notebookPageCards(deck) {
  const subject = notebookPage?.subject;
  const reviewId = notebookPage?.reviewId;
  const term = $('#v451CardSearch').value.trim().toLocaleLowerCase('pt-BR');
  return deck.cards.filter(card => {
    const note = card.errorContext;
    return (card.subjectId || NOTEBOOK_UNASSIGNED) === subject &&
      (!reviewId || reviewStagesForCard(card)?.id === reviewId) &&
      (!term || [card.front, card.back, note?.details, note?.topic, note?.source].join(' ').toLocaleLowerCase('pt-BR').includes(term));
  });
}

function notebookCardStatus(card) {
  if (!card.errorContext?.reviewGroupId) return 'Sem vínculo com uma revisão';
  if (errorCardIsDue(card)) return 'Para revisar';
  const due = notebookDueDate(card);
  return due ? 'Em ' + formatDueDate(due) : 'Sem revisão pendente';
}

function configureNotebookStageRatings(deck) {
  const isNotebook = deck.id === ERROR_NOTEBOOK_ID;
  for (const level of ['Again', 'Hard', 'Good', 'Easy']) {
    const indicator = $('#v451Rating' + level);
    const button = indicator.closest('button');
    button.hidden = isNotebook && (level === 'Hard' || level === 'Easy');
    if (level === 'Again') button.querySelector('strong').textContent = isNotebook ? 'Não lembrei' : 'Muito difícil';
    if (level === 'Good') button.querySelector('strong').textContent = isNotebook ? 'Lembrei' : 'Bom';
    if (isNotebook) {
      indicator.textContent = 'Na sequência de revisões';
      button.title = 'A data acompanha esta sequência de revisões';
    }
  }
}

function notebookCardMetadata(card) {
  const { day, sessionId } = notebookOrigin(card);
  const session = sessionId ? state.history.find(item => item.id === sessionId) : null;
  const origin = session && notebookDate(session.studiedAt) ? notebookSessionLabel(session) : day ? formatDueDate(day) : '';
  return [card.errorContext?.topic, origin ? 'Estudo em ' + origin : ''].filter(Boolean).join(' · ');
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
  $('#errorNotebookShelfBack').onclick = () => {
    notebookPage = null;
    renderFlashcardsPage();
  };
  $('#errorNotebookConfigure').onclick = addNotebookSubjects;
  $('#errorNotebookDecks').addEventListener('click', event => {
    const button = event.target.closest('[data-error-subject]');
    if (button) openErrorNotebook(button.dataset.errorSubject);
  });
}
