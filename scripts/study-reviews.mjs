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
    'function v451InitializeFlashcards(){\n        initializeErrorNotebook();');

  replace(/(<label>Verso · resposta<textarea id="v451CardBackInput"[^>]*><\/textarea><\/label>)/, `$1
    <fieldset id="v451ErrorContext" hidden>
      <label>Explicação detalhada (opcional)<textarea id="v451ErrorDetails" rows="5" maxlength="4000" placeholder="O que confundi? Qual é a regra ou o detalhe que preciso lembrar?"></textarea></label>
      <label>Por que errei? <select id="v451ErrorCause"><option value="">Opcional</option></select></label>
      <label>Referência clicável (opcional)<input type="text" id="v451ErrorSource" data-no-capitalize maxlength="1000" placeholder="Cole um endereço https:// ou anote a fonte"></label>
      <label>Assunto (opcional)<input type="text" id="v451ErrorTopic" maxlength="180" placeholder="Ex.: Sistema Financeiro Nacional"></label>
      <label>Sessão de origem <select id="v451ErrorSession"></select></label>
      <label>Data do estudo <input type="date" id="v451ErrorDate"></label>
    </fieldset>`.replaceAll('\n', ' '));

  replace('<section class="panel v451-deck-review-panel">', `<div class="panel error-notebook-filters" id="errorNotebookFilters" hidden>
    <label>Matéria <select id="errorSubjectFilter" data-notebook-filter="subject"></select></label>
    <label>Sessão ou dia do estudo <select id="errorOriginFilter" data-notebook-filter="origin"></select></label>
    <label>Data da próxima revisão <input type="date" id="errorDueFilter" data-notebook-filter="due"></label>
  </div><section class="panel v451-deck-review-panel">`);
  replace('<nav class="v452-review-navigation"', `<details id="errorStudyExplanation" class="panel error-study-explanation" hidden>
    <summary>Ver explicação detalhada e referências</summary><div class="error-notebook-copy" id="errorStudyExplanationBody"></div>
  </details><nav class="v452-review-navigation"`);
  replace('<div id="reviewCalendarDayList"', '<button type="button" class="secondary-btn" id="errorNotebookCalendarDay" hidden></button><div id="reviewCalendarDayList"');
  replace("grid.innerHTML=cells.join('');\n         const pending=visiblePendingReviewsDueUpTo",
    "grid.innerHTML=cells.join('');\n         renderErrorNotebookCalendar(grid, selectedReviewDate);\n         const pending=visiblePendingReviewsDueUpTo");
  replace('<div class="history-actions"><button type="button" class="secondary-btn history-icon-btn" data-edit-session=',
    `<div class="history-actions"><button type="button" class="secondary-btn history-icon-btn" data-error-session="${'${escapeHtml(item.id)}'}" title="Anotar erro desta sessão" aria-label="Anotar erro desta sessão"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4h12a2 2 0 0 1 2 2v14H6a2 2 0 0 1 0-4h13M7 4v12m4-8h4m-2-2v4"/></svg></button><button type="button" class="secondary-btn history-icon-btn" data-edit-session=`);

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
          entry.errorContext = readErrorCardContext();
          if (!card) entry.dueAt = notebookFirstDue();
        }
        if (!saveState()) {
          if (savedDeck) deck.cards = JSON.parse(old);
          else state.flashcardDecks = state.flashcardDecks.filter(item => item !== deck);
          return;
        }
        document.getElementById('v451CardDialog').close();
        if (isNotebook && !getTopModalDialog() && (v451ActiveDeckId !== deck.id || !$('#flashcardsView').classList.contains('active'))) openErrorNotebook();
        else renderFlashcardsPage();
        showToast(isNotebook ? 'Anotação salva no caderno.' : 'Carta salva.');`);
  replace("document.getElementById('v451FlashcardBack').textContent=card.back;", 'renderErrorCardAnswer(card, deck);');
  replace("document.getElementById('v452QuestionAgain').disabled=!flipped;",
    "document.getElementById('v452QuestionAgain').disabled=!flipped;\n        syncErrorExplanation(flipped);");
  replace("event.target.closest('input,textarea,select,dialog')", "event.target.closest('input,textarea,select,dialog,#errorStudyExplanation')");
  replace('function v463FinishReview(){\n        const deck=v451DeckById(v451ActiveDeckId);',
    `function v463FinishReview(){
        const deck=v451DeckById(v451ActiveDeckId);
        $('#v463SessionComplete h2').textContent = deck?.id === ERROR_NOTEBOOK_ID
          ? 'Revisão da seleção concluída' : 'Você terminou o baralho!';`);
  replace("document.getElementById('v451SessionSubject').textContent=state.subjects.find(s=>s.id===card.subjectId)?.name||deck?.name||'Flashcards';",
    `const subject = subjectById(card.subjectId)?.name || deck.name;
        $('#v451SessionSubject').textContent = deck.id === ERROR_NOTEBOOK_ID
          ? [subject, notebookCardMetadata(card)].filter(Boolean).join(' · ') : subject;`);
  replace('const cards=[...(deck?.cards||[])];',
    `const subjects = new Map(state.subjects.map(subject => [subject.id, subject.name]));
        const cards = deck?.id === ERROR_NOTEBOOK_ID ? filteredNotebookCards(deck, subjects) : [...(deck?.cards || [])];`);
  replace('const dueIds=new Set(dueCards.map(card=>card.id));',
    'if (deck?.id === ERROR_NOTEBOOK_ID) return dueCards.map(card => card.id);\n        const dueIds=new Set(dueCards.map(card=>card.id));');
  replace("if(!v452ReviewQueue.length)return showToast('Adicione pelo menos uma carta para começar.');",
    "if(!v452ReviewQueue.length)return showToast('Nenhuma anotação da seleção está prevista para revisar agora.');");

  const existingItems = "const items=d.cards.filter(c=>(c.front+' '+c.back+' '+(subjectNames.get(c.subjectId)||'')).toLocaleLowerCase('pt-BR').includes(filter));";
  replace(existingItems, `renderNotebookFilters(d, subjectNames);
        const isNotebook = d.id === ERROR_NOTEBOOK_ID;
        const items = isNotebook ? filteredNotebookCards(d, subjectNames) : d.cards.filter(c =>
          (c.front+' '+c.back+' '+(subjectNames.get(c.subjectId)||'')).toLocaleLowerCase('pt-BR').includes(filter));
        const action = $('#v451StartReview');
        action.textContent = isNotebook ? 'Revisar seleção' : 'Estudar agora';
        if (isNotebook) {
          const ready = items.filter(v451Due).length;
          const next = items.filter(card => !v451Due(card)).map(notebookDueDate).sort()[0];
          $('#v451DueDeckSummary').textContent = ready ? \`\${ready} \${ready === 1 ? 'anotação pronta' : 'anotações prontas'} para revisar\` :
            next ? 'Próxima revisão em ' + formatDueDate(next) : 'Nenhuma anotação corresponde aos filtros';
          action.disabled = !ready;
          $('#v451DeckCardCount').textContent = \`\${items.length} de \${d.cards.length} anotações\`;
        }
        $('#v451CardSearch').placeholder = isNotebook ? 'Buscar pergunta, assunto ou explicação' : 'Buscar pergunta ou matéria';
        const selectable = isNotebook ? items : d.cards;`);
  replace('v454PruneCardSelection(d);', 'v454PruneCardSelection({ cards: selectable });');
  replace('const selectionCount=v454SelectedCount(d.cards);', 'const selectionCount=v454SelectedCount(selectable);');
  replace('selectAll.disabled=!d.cards.length;', 'selectAll.disabled=!selectable.length;');
  replace('selectAll.checked=!!d.cards.length&&selectionCount===d.cards.length;', 'selectAll.checked=!!selectable.length&&selectionCount===selectable.length;');
  replace('selectAll.indeterminate=selectionCount>0&&selectionCount<d.cards.length;', 'selectAll.indeterminate=selectionCount>0&&selectionCount<selectable.length;');
  replace("if(event.target.checked)deck.cards.forEach(card=>v454SelectedCards.add(card.id));",
    `const subjects = new Map(state.subjects.map(subject => [subject.id, subject.name]));
          const cards = deck.id === ERROR_NOTEBOOK_ID ? filteredNotebookCards(deck, subjects) : deck.cards;
          if(event.target.checked)cards.forEach(card=>v454SelectedCards.add(card.id));`);
  replace("document.getElementById('v451CardSearch').addEventListener('input',()=>{v433Page.flashcards=1;renderFlashcardsPage();});",
    `document.getElementById('v451CardSearch').addEventListener('input', () => {
          if (v451ActiveDeckId === ERROR_NOTEBOOK_ID) v454SelectedCards.clear();
          v433Page.flashcards = 1;
          renderFlashcardsPage();
        });`);
  replace('<strong>${escapeHtml(c.front)}</strong></div><span class="v451-card-status">',
    '<strong>${escapeHtml(c.front)}</strong>${isNotebook ? `<small class="error-card-origin">${escapeHtml(notebookCardMetadata(c))}</small>` : ""}</div><span class="v451-card-status">');
  replace("${v451Due(c)?'Para revisar':'Programada'}",
    "${v451Due(c)?'Para revisar':isNotebook?'Em ' + escapeHtml(formatDueDate(notebookDueDate(c))):'Programada'}");
  replace('<div class="v451-card-buttons"><button', `<div class="v451-card-buttons">\${isNotebook ? '<button type="button" class="secondary-btn error-card-read" data-fc-action="read-error">Ver anotação</button>' : ''}<button`);
  replace("if(button.dataset.fcAction==='edit-card')v451CardEditor(id);",
    `if (button.dataset.fcAction === 'read-error') openErrorCardDetails(v451DeckById(ERROR_NOTEBOOK_ID)?.cards.find(card => card.id === id));
          if(button.dataset.fcAction==='edit-card')v451CardEditor(id);`);

  return study;
}
