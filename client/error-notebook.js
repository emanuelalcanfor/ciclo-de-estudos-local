const ERROR_NOTEBOOK_ID = 'ciclo-caderno-de-erros';
const ERROR_CAUSES = new Map([
  ['concept', 'Confundi um conceito ou uma regra'],
  ['detail', 'Esqueci um detalhe ou uma exceção'],
  ['reading', 'Interpretei mal o enunciado'],
  ['new', 'Aprendi o conteúdo depois da questão'],
  ['other', 'Outro motivo'],
]);

function normalizeErrorContext(context) {
  const cause = ERROR_CAUSES.has(context?.cause) ? context.cause : '';
  const source = typeof context?.source === 'string' ? context.source.trim().slice(0, 1000) : '';
  return cause || source ? { cause, source } : null;
}

function errorNotebookDeck() {
  return v451DeckById(ERROR_NOTEBOOK_ID) || {
    id: ERROR_NOTEBOOK_ID,
    name: 'Caderno de erros',
    description: 'Tente responder de memória, confira a explicação e avalie o que lembrou.',
    iconKey: 'cards',
    cards: [],
    createdAt: new Date().toISOString(),
  };
}

function openErrorNotebook() {
  if (v451DeckById(ERROR_NOTEBOOK_ID)) {
    setView('flashcards');
    v451OpenDeck(ERROR_NOTEBOOK_ID);
    $('#v451DeckDetailTitle').setAttribute('tabindex', '-1');
    $('#v451DeckDetailTitle').focus({ preventScroll: true });
  } else {
    v451CardEditor(null, {});
  }
}

function prepareErrorCardEditor(card, deck, context) {
  const isError = deck.id === ERROR_NOTEBOOK_ID;
  $('#v451ErrorContext').hidden = !isError;
  $('#v451ErrorCause').value = card?.errorContext?.cause || '';
  $('#v451ErrorSource').value = card?.errorContext?.source || context?.source || '';
  if (isError) {
    $('#v451CardDialogTitle').textContent = card ? 'Editar anotação de erro' : 'Anotar erro';
    if (!card && context?.subjectId && subjectById(context.subjectId)) {
      $('#v451CardSubject').value = context.subjectId;
    }
  }
}

function renderErrorCardAnswer(card) {
  const context = card.errorContext;
  const details = [
    context?.cause ? `Motivo: ${ERROR_CAUSES.get(context.cause)}` : '',
    context?.source ? `Referência: ${context.source}` : '',
  ].filter(Boolean);
  $('#v451FlashcardBack').textContent = [card.back, ...details].join('\n\n');
}
