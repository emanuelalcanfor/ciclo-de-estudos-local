const ERROR_NOTEBOOK_ID = 'ciclo-caderno-de-erros';
const ERROR_CAUSES = new Map([
  ['concept', 'Confundi um conceito ou uma regra'],
  ['detail', 'Esqueci um detalhe ou uma exceção'],
  ['reading', 'Interpretei mal o enunciado'],
  ['new', 'Aprendi o conteúdo depois da questão'],
  ['uncertain', 'Fiquei em dúvida entre duas ou mais alternativas'],
  ['other', 'Outro motivo'],
]);
let notebookPage = null;
let errorEditorGroup = '';
let errorNotebookFreeReview = false;
const NOTEBOOK_UNASSIGNED = 'unassigned';
const NOTEBOOK_ICON_KEY = 'error-book';
const ERROR_HIGHLIGHTS = /\*\*([^*\r\n]+)\*\*/g;

function normalizeNotebookSubjectIcons(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([id, key]) => id && typeof key === 'string' && key.length <= 40));
}

function normalizeErrorContext(context) {
  if (!context || typeof context !== 'object') return null;
  const text = (key, limit) => typeof context[key] === 'string' ? context[key].trim().slice(0, limit) : '';
  const data = {
    cause: ERROR_CAUSES.has(context.cause) ? context.cause : '',
    source: text('source', 1000),
    details: text('details', 4000),
    topic: text('topic', 180),
    ...(normalizePlanTopicId(context.planTopicId) ? { planTopicId: normalizePlanTopicId(context.planTopicId) } : {}),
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

function notebookSubjectIconKey(id) {
  const key = state.notebookSubjectIcons?.[id];
  return V469_VALID_DECK_ICONS.has(key) ? key : NOTEBOOK_ICON_KEY;
}

function renderNotebookSubjectIcon(button, id) {
  button.querySelector('.error-subject-icon').innerHTML = v469DeckIconSvg(notebookSubjectIconKey(id));
}

function editNotebookSubjectIcon(button) {
  const id = button.dataset.errorSubjectIcon;
  const workspace = state.activeWorkspaceId;
  let selected = notebookSubjectIconKey(id);
  showReviewModal(`<h2 id="notebookIconTitle">Símbolo de ${escapeHtml(notebookSubjectName(id))}</h2>
    <div id="notebookIconPicker"><div class="v469-deck-icon-grid" role="group" aria-labelledby="notebookIconTitle">
      ${v469DeckIconOptions(selected)}
    </div></div>
    <div class="action-confirm-footer">
      <button type="button" class="secondary-btn" id="cancelNotebookIcon">Cancelar</button>
      <button type="button" class="primary-btn" id="saveNotebookIcon">Salvar símbolo</button>
    </div>`);
  $('#reviewModalHost .review-modal').setAttribute('aria-labelledby', 'notebookIconTitle');
  const grid = $('#notebookIconPicker .v469-deck-icon-grid');
  grid.addEventListener('click', event => {
    const choice = event.target.closest('[data-v469-icon]');
    if (!choice) return;
    selected = choice.dataset.v469Icon;
    v469SelectDeckIcon(grid, selected);
  });
  $('#cancelNotebookIcon').onclick = closeReviewModal;
  $('#saveNotebookIcon').onclick = () => {
    if (state.activeWorkspaceId !== workspace || selected === notebookSubjectIconKey(id)) return closeReviewModal();
    const previous = state.notebookSubjectIcons;
    rememberUndo('alterar símbolo do caderno de erros');
    state.notebookSubjectIcons = { ...previous, [id]: selected };
    if (selected === NOTEBOOK_ICON_KEY) delete state.notebookSubjectIcons[id];
    if (!saveState()) {
      state.notebookSubjectIcons = previous;
      return;
    }
    const current = [...$('#errorNotebookDecks').querySelectorAll('[data-error-subject-icon]')]
      .find(candidate => candidate.dataset.errorSubjectIcon === id);
    if (current) renderNotebookSubjectIcon(current, id);
    closeReviewModal();
    current?.focus({ preventScroll: true });
    showToast('Símbolo salvo.');
  };
}

function openErrorNotebook(subject = '', stage = null) {
  migrateErrorNotebookSchedule(v451DeckById(ERROR_NOTEBOOK_ID));
  notebookPage = { workspace: state.activeWorkspaceId, subject, reviewId: stage?.id || '' };
  setView('flashcards', true);
  if (subject) v451OpenDeck(ERROR_NOTEBOOK_ID);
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
  const totals = new Map();
  for (const card of deck?.cards || []) {
    const key = card.subjectId || NOTEBOOK_UNASSIGNED;
    const count = totals.get(key) || { all: 0, due: 0 };
    count.all++;
    if (errorCardIsDue(card)) count.due++;
    totals.set(key, count);
  }
  const subjects = active.map(subject => subject.id);
  const archived = [...totals.keys()].filter(id => !active.some(subject => subject.id === id));
  const shelf = $('#errorNotebookDecks');
  shelf.innerHTML = [...subjects, ...archived].map(id => {
    const count = totals.get(id) || { all: 0, due: 0 };
    return `<article class="panel error-subject-deck">
      <button type="button" class="error-subject-symbol" data-error-subject-icon="${escapeHtml(id)}" aria-haspopup="dialog" aria-label="Alterar símbolo de ${escapeHtml(notebookSubjectName(id))}" title="Alterar símbolo">
        <span class="error-subject-icon" aria-hidden="true">${v469DeckIconSvg(notebookSubjectIconKey(id))}</span>
        <svg class="error-subject-edit-glyph" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="m4 16 10.7-10.7 4 4L8 20l-4.7.7L4 16Zm12-12 1.15-1.15a2.15 2.15 0 0 1 3.04 0l.96.96a2.15 2.15 0 0 1 0 3.04L20 8Z"/></svg>
      </button>
      <h3>${escapeHtml(notebookSubjectName(id))}</h3>
      <p>${archived.includes(id) ? 'Fora do ciclo ativo · ' : ''}${count.all} ${count.all === 1 ? 'anotação' : 'anotações'} · ${count.due} para revisar</p>
      <button type="button" class="primary-btn error-open-deck" data-error-subject="${escapeHtml(id)}" aria-label="Abrir baralho de ${escapeHtml(notebookSubjectName(id))}">Abrir baralho <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10h12m-5-5 5 5-5 5"/></svg></button>
    </article>`;
  }).join('') || '<p>Adicione matérias ao ciclo ativo para começar.</p>';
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
  const dialog = $('#v451CardDialog');
  dialog.classList.toggle('error-card-editor', isError);
  $('#v451ErrorContext').hidden = !isError;
  $('#v451CardSubjectField').hidden = isError;
  $('#v451CardSidesTitle').hidden = !isError;
  $('#v451CardFrontInput').closest('label').firstChild.textContent = isError ? 'Frente · Pergunta' : 'Frente · pergunta';
  $('#v451CardBackInput').closest('label').firstChild.textContent = isError ? 'Verso · Resposta' : 'Verso · resposta';
  if (!isError) return true;

  const requestedSubject = context?.subjectId || notebookPage?.subject;
  const subjectId = card ? card.subjectId : subjectById(requestedSubject)?.id;
  if (!card && !subjectId) {
    showToast('Abra o baralho de uma matéria para anotar um erro.');
    return false;
  }
  const subject = $('#v451CardSubject');
  if (subjectId && ![...subject.options].some(option => option.value === subjectId)) {
    subject.add(new Option(notebookSubjectName(subjectId), subjectId));
  }
  subject.value = subjectId || '';

  const previous = card?.errorContext;
  const sessionSelect = $('#v451ErrorSession');
  $('#v451CardDialogTitle').textContent = card ? 'Editar anotação de erro' : 'Anotar erro';
  $('#v451ErrorCause').value = previous?.cause || '';
  $('#v451ErrorSource').value = previous?.source || context?.source || '';
  $('#v451ErrorDetails').value = previous?.details || '';
  $('#v451ErrorTopic').value = previous?.topic || context?.topic || '';
  $('#v451ErrorDate').value = previous?.studiedOn || notebookDate(card?.createdAt) || dateKey();
  errorEditorGroup = context?.reviewGroupId || '';

  const initialId = previous?.sessionId || context?.sessionId || '';
  const sessions = state.history.filter(item => item.subjectId === subjectId && notebookDate(item.studiedAt));
  const options = sessions.sort((a, b) => Date.parse(b.studiedAt) - Date.parse(a.studiedAt))
    .slice(0, 100).map(item => [item.id, notebookSessionLabel(item)]);
  if (initialId && !options.some(([id]) => id === initialId)) {
    const session = sessions.find(item => item.id === initialId);
    options.unshift([initialId, session ? notebookSessionLabel(session) : 'Sessão vinculada anteriormente']);
  }
  setNotebookOptions(sessionSelect, [['', 'Informar apenas a data'], ...options], initialId);
  const topicPicker = $('#errorNotePlanTopic');
  const initialTopic = previous?.planTopicId || (previous?.topic ? '' : sessions.find(item => item.id === initialId)?.planTopicId);
  fillStudyTopicPicker(topicPicker, subjectId, initialTopic);
  sessionSelect.onchange = () => {
    errorEditorGroup = '';
    if (!topicPicker.value) fillStudyTopicPicker(topicPicker, subjectId, sessions.find(item => item.id === sessionSelect.value)?.planTopicId);
  };
  return true;
}

function readErrorCardContext() {
  return normalizeErrorContext({
    cause: $('#v451ErrorCause').value, source: $('#v451ErrorSource').value,
    details: $('#v451ErrorDetails').value, topic: $('#v451ErrorTopic').value,
    planTopicId: $('#errorNotePlanTopic').value,
    sessionId: $('#v451ErrorSession').value, studiedOn: $('#v451ErrorDate').value || dateKey(),
  });
}

function highlightErrorSelection() {
  const field = $('#v451ErrorDetails');
  const { value, selectionStart, selectionEnd } = field;
  const selection = value.slice(selectionStart, selectionEnd);
  const term = selection.trim();
  field.focus();
  if (!term || /[\r\n*]/.test(term)) return showToast('Selecione um trecho de uma linha para destacar.');

  const start = selectionStart + selection.indexOf(term);
  const end = start + term.length;
  if (value.slice(start - 2, start) === '**' && value.slice(end, end + 2) === '**') {
    field.setRangeText(term, start - 2, end + 2, 'select');
  } else {
    if (value.length + 4 > field.maxLength) return showToast('A explicação atingiu o limite de caracteres.');
    field.setRangeText(`**${term}**`, start, end);
    field.setSelectionRange(start + 2, end + 2);
  }
}

function formatErrorExplanation(value) {
  const ranges = [];
  let text = '';
  let sourceOffset = 0;
  for (const match of value.matchAll(ERROR_HIGHLIGHTS)) {
    text += value.slice(sourceOffset, match.index);
    const start = text.length;
    text += match[1];
    ranges.push([start, text.length]);
    sourceOffset = match.index + match[0].length;
  }
  text += value.slice(sourceOffset);
  return linkifyText(text, (segment, offset) => {
    const limit = offset + segment.length;
    let html = '';
    let cursor = offset;
    for (const [from, to] of ranges) {
      const start = Math.max(from, cursor);
      const end = Math.min(to, limit);
      if (start >= end) continue;
      html += escapeHtml(text.slice(cursor, start)) + `<strong class="error-note-highlight">${escapeHtml(text.slice(start, end))}</strong>`;
      cursor = end;
    }
    return html + escapeHtml(text.slice(cursor, limit));
  });
}

function errorDetailsMarkup(card) {
  const context = card.errorContext;
  const sections = [
    ['Explicação detalhada e referências', context?.details ? formatErrorExplanation(context.details) : ''],
    ['Motivo do erro', context?.cause ? escapeHtml(ERROR_CAUSES.get(context.cause)) : ''],
    ['Referência', context?.source ? linkifyText(context.source) : ''],
  ];
  return sections.filter(([, content]) => content)
    .map(([title, content]) => `<section class="error-note-section"><h3>${title}</h3><p>${content}</p></section>`).join('');
}

function syncErrorExplanation(flipped) {
  const context = flipped && v451ActiveDeckId === ERROR_NOTEBOOK_ID ? currentErrorStudyCard()?.errorContext : null;
  $('#errorStudyExplanation').hidden = !(context?.details || context?.cause || context?.source);
}

function currentErrorStudyCard() {
  return v451DeckById(ERROR_NOTEBOOK_ID)?.cards.find(card => card.id === v451ReviewCardId);
}

function openErrorCardDetails(card) {
  if (!card) return;
  showReviewModal(`<h2 id="errorNoteHeading">${escapeHtml(card.front)}</h2>
    <div class="error-notebook-copy error-note-sections">
      <section class="error-note-section"><h3>Resposta curta</h3><p>${escapeHtml(card.back)}</p></section>
      ${errorDetailsMarkup(card)}
    </div>`);
  $('#reviewModalHost .review-modal').setAttribute('aria-labelledby', 'errorNoteHeading');
}

function notebookPageCards(deck) {
  const subject = notebookPage?.subject;
  const reviewId = notebookPage?.reviewId;
  const term = $('#v451CardSearch').value.trim().toLocaleLowerCase('pt-BR');
  return deck.cards.filter(card => {
    const note = card.errorContext;
    return (card.subjectId || NOTEBOOK_UNASSIGNED) === subject &&
      (!reviewId || reviewStagesForCard(card)?.id === reviewId) &&
      (!term || [card.front, card.back, note?.details?.replace(ERROR_HIGHLIGHTS, '$1'), note?.topic, note?.source].join(' ').toLocaleLowerCase('pt-BR').includes(term));
  });
}

function notebookCardStatus(card) {
  if (!card.errorContext?.reviewGroupId) return 'Sem vínculo com uma revisão';
  if (errorCardIsDue(card)) return 'Para revisar';
  const due = notebookDueDate(card);
  return due ? 'Em ' + formatDueDate(due) : 'Sem revisão pendente';
}

function configureNotebookStageRatings(deck, card) {
  const isNotebook = deck.id === ERROR_NOTEBOOK_ID;
  for (const level of ['Again', 'Hard', 'Good', 'Easy']) {
    const indicator = $('#v451Rating' + level);
    const button = indicator.closest('button');
    button.hidden = isNotebook && (level === 'Hard' || level === 'Easy');
    if (level === 'Again') button.querySelector('strong').textContent = isNotebook ? 'Não lembrei' : 'Muito difícil';
    if (level === 'Good') button.querySelector('strong').textContent = isNotebook ? 'Lembrei' : 'Bom';
    if (isNotebook) {
      const repeat = errorNotebookFreeReview && level === 'Again' && v492RepeatRule('again', v492Repetitions.get(card.id) || 0);
      indicator.textContent = repeat ? 'Nesta sessão' : errorNotebookFreeReview ? 'Revisão livre' : 'Na sequência de revisões';
      button.title = errorNotebookFreeReview ? 'Revisão livre, sem alterar o calendário' : 'A data acompanha esta sequência de revisões';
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
  $('#openFreeErrorReview').onclick = () => v451StartReview(true);
  $('#errorStudyExplanation').onclick = () => openErrorCardDetails(currentErrorStudyCard());
  $('#highlightErrorDetails').onclick = highlightErrorSelection;
  $('#v451ErrorDetails').addEventListener('keydown', event => {
    if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'b') return;
    event.preventDefault();
    highlightErrorSelection();
  });
  document.addEventListener('click', event => {
    if (event.target.closest('[data-open-error-notebook]')) openErrorNotebook();
    const trigger = event.target.closest('[data-error-session]');
    if (!trigger) return;
    const session = state.history.find(item => item.id === trigger.dataset.errorSession);
    if (session) v451CardEditor(null, { subjectId: session.subjectId, sessionId: session.id });
  });
  $('#errorNotebookShelfBack').onclick = () => {
    notebookPage = null;
    renderFlashcardsPage();
    $('#openFlashcardsNotebook').focus();
  };
  $('#errorNotebookDecks').addEventListener('click', event => {
    const iconButton = event.target.closest('[data-error-subject-icon]');
    if (iconButton) return editNotebookSubjectIcon(iconButton);
    const button = event.target.closest('[data-error-subject]');
    if (button) openErrorNotebook(button.dataset.errorSubject);
  });
}
