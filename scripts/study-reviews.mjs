import { readFile } from 'node:fs/promises';

const closeIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M4.5 4.5 19.5 19.5M19.5 4.5 4.5 19.5"/></svg>';
const notebookButton = '<button type="button" class="secondary-btn" data-open-error-notebook>Caderno de erros</button>';

export async function prepareStudyReviews(study, required) {
  const [reviewDetail, notebook] = await Promise.all([
    readFile('client/review-detail.js', 'utf8'),
    readFile('client/error-notebook.js', 'utf8'),
  ]);
  const replace = (needle, replacement) => { study = required(study, needle, replacement); };

  replace(/function openReviewDetail\(id\)\{[\s\S]*?(?=      async function deleteReviewSequence)/, () => reviewDetail + '\n');
  replace('let state = loadState();', () => notebook + '\n      let state = loadState();');
  replace('progressPage: validNullableNumber(item.progressPage,1,1000000)',
    'linkProgress: normalizeReviewLinkProgress(item.linkProgress), progressPage: validNullableNumber(item.progressPage,1,1000000)');
  replace("item.links.slice(0,10).map(link => ({label:String(link.label || 'Questões').slice(0,80), url:String(link.url || '').slice(0,1000)}))",
    "item.links.filter(link => link && typeof link === 'object').map(link => ({label:String(link.label || 'Questões').slice(0,80), url:String(link.url || '')}))");
  // Uma etapa nova não herda um ponto como se tivesse sido gravado nela.
  replace('...(old || {}),\n              id: old?.id || uid(),',
    `...(old || { linkProgress: undefined, progressLocation: '', progressPage: null, progressQuestion: null, progressUpdatedAt: null }),
              id: old?.id || uid(),`);

  for (const className of ['review-modal-close', 'question-manager-close', 'context-help-close']) {
    const button = new RegExp(`(<button\\b[^>]*class=")(${className}\\b[^"]*)("[^>]*>)(?:<svg\\b[^>]*>[\\s\\S]*?<\\/svg>|<span class="modal-close-glyph"[^>]*>[^<]*<\\/span>)`, 'g');
    replace(button, (_, start, classes, end) => `${start}${classes} ciclo-modal-x${end}${closeIcon}`);
  }
  // O editor de cartas é um dialog nativo e pode ficar por cima dos detalhes da revisão.
  replace("return document.querySelector('#actionConfirmHost .action-confirm-dialog')",
    "return document.querySelector('#v451CardDialog:modal') || document.querySelector('#actionConfirmHost .action-confirm-dialog')");

  replace(/(<p id="pendingReviewsSummary"[^>]*>[^<]*<\/p><\/div>)(<button[^>]*id="openReviewCalendarBtn"[\s\S]*?<\/button>)/,
    (_, heading, calendar) => `${heading}<div class="ciclo-notebook-actions">${notebookButton}${calendar}</div>`);
  replace(/(<button[^>]*id="reviewSessionToggleBtn"[^>]*>[^<]*<\/button>)/, '$1' + notebookButton);
  replace(/(<span class="v494-launch-count"[^>]*>[^<]*<\/span>)/,
    `<div class="ciclo-notebook-actions">${notebookButton}$1</div>`);
  replace('<div class="v451-deck-grid" id="v451DeckGrid"></div>',
    `<div class="ciclo-notebook-entry">${notebookButton}</div><div class="v451-deck-grid" id="v451DeckGrid"></div>`);
  replace('function v451InitializeFlashcards(){',
    `function v451InitializeFlashcards(){
        for (const [value, label] of ERROR_CAUSES) $('#v451ErrorCause').add(new Option(label, value));
        document.addEventListener('click', event => {
          if (event.target.closest('[data-open-error-notebook]')) openErrorNotebook();
        });`);

  replace(/(<label>Verso · resposta<textarea id="v451CardBackInput"[^>]*><\/textarea><\/label>)/, `$1
    <fieldset id="v451ErrorContext" hidden>
      <label>Por que errei? <select id="v451ErrorCause"><option value="">Opcional</option></select></label>
      <label>Referência (opcional)<input type="text" id="v451ErrorSource" data-no-capitalize maxlength="1000" placeholder="Link, número da questão ou página do material"></label>
    </fieldset>`.replaceAll('\n', ' '));

  replace("front:String(c.front).slice(0,900),back:String(c.back).slice(0,1300),",
    "front:String(c.front).slice(0,900),back:String(c.back).slice(0,1300),\n            ...(c.errorContext ? { errorContext: normalizeErrorContext(c.errorContext) } : {}),");
  replace('function v451CardEditor(id=null){\n        const deck=v451DeckById(v451ActiveDeckId);if(!deck)return;',
    `let v451CardEditorDeckId = null;
      function v451CardEditor(id=null, errorContext=null){
        const deck = errorContext ? errorNotebookDeck() : v451DeckById(v451ActiveDeckId);
        if (!deck) return;
        v451CardEditorDeckId = deck.id;`);
  replace("document.getElementById('v451CardDialog').showModal();",
    "prepareErrorCardEditor(card, deck, errorContext);\n        document.getElementById('v451CardDialog').showModal();");
  replace("event.preventDefault();const deck=v451DeckById(v451ActiveDeckId);if(!deck)return;",
    `event.preventDefault();
        const savedDeck = v451DeckById(v451CardEditorDeckId);
        const isNotebook = v451CardEditorDeckId === ERROR_NOTEBOOK_ID;
        if (!savedDeck && !isNotebook) return;
        const deck = savedDeck || errorNotebookDeck();
        if (!savedDeck && state.flashcardDecks.length >= 100) return showToast('O limite de 100 baralhos foi atingido nesta preparação.');`);
  replace("rememberUndo(card?'editar carta':'criar carta');",
    `rememberUndo(card?'editar carta':'criar carta');
        if (!savedDeck) state.flashcardDecks.push(deck);`);
  replace("if(!saveState()){deck.cards=JSON.parse(old);return;}\n        document.getElementById('v451CardDialog').close();renderFlashcardsPage();showToast('Carta salva.');",
    `if (isNotebook) {
          const entry = card || deck.cards.at(-1);
          entry.errorContext = normalizeErrorContext({ cause: $('#v451ErrorCause').value, source: $('#v451ErrorSource').value });
        }
        if (!saveState()) {
          if (savedDeck) deck.cards = JSON.parse(old);
          else state.flashcardDecks = state.flashcardDecks.filter(item => item !== deck);
          return;
        }
        document.getElementById('v451CardDialog').close();
        if (isNotebook && !getTopModalDialog()) openErrorNotebook();
        else renderFlashcardsPage();
        showToast(isNotebook ? 'Anotação salva no caderno.' : 'Carta salva.');`);
  replace("document.getElementById('v451FlashcardBack').textContent=card.back;", 'renderErrorCardAnswer(card);');
  replace('const dueIds=new Set(dueCards.map(card=>card.id));',
    'if (deck?.id === ERROR_NOTEBOOK_ID) return dueCards.map(card => card.id);\n        const dueIds=new Set(dueCards.map(card=>card.id));');
  replace("if(!v452ReviewQueue.length)return showToast('Adicione pelo menos uma carta para começar.');",
    "if(!v452ReviewQueue.length)return showToast('Nenhuma anotação está prevista para revisar agora.');");
  replace("(d.cards.length?'Sem revisões vencidas. Você ainda pode estudar este baralho agora.':'Nenhuma carta cadastrada neste baralho')",
    "(d.cards.length?(d.id === ERROR_NOTEBOOK_ID ? 'Nenhuma anotação está prevista para revisar agora.' : 'Sem revisões vencidas. Você ainda pode estudar este baralho agora.'):'Nenhuma carta cadastrada neste baralho')");
  replace("document.getElementById('v451StartReview').disabled=!d.cards.length;",
    "document.getElementById('v451StartReview').disabled = d.id === ERROR_NOTEBOOK_ID ? !pending : !d.cards.length;");

  return study;
}
