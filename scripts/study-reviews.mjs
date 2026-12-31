import { readFile } from 'node:fs/promises';

const closeIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M4.5 4.5 19.5 19.5M19.5 4.5 4.5 19.5"/></svg>';
const notebookIcon = '<svg data-notebook-book viewBox="0 0 24 24" fill="currentColor" stroke="none" aria-hidden="true" focusable="false"><path fill-rule="evenodd" d="M6.02 1H20.15Q20.9 1 20.9 1.8V17.91Q20.9 18.8 19.96 18.8V21.38H20.08a.81.81 0 0 1 0 1.62H5.94A2.84 2.84 0 0 1 3.1 20.16V3.95A2.95 2.95 0 0 1 6.02 1ZM7.93 4.82h8.14a.85.85 0 1 1 0 1.7H7.93a.85.85 0 0 1 0-1.7ZM5.99 18.8a1.29 1.29 0 0 0 0 2.58h12.33V18.8Z"/></svg>';
const notebookButton = `<button type="button" class="primary-btn notebook-entry-action" data-open-error-notebook>${notebookIcon}Caderno de erros</button>`;

export async function prepareStudyReviews(study, required) {
  const [reviewDetail, notebook, schedule, ui] = await Promise.all([
    readFile('client/review-detail.js', 'utf8'),
    readFile('client/error-notebook.js', 'utf8'),
    readFile('client/error-review-schedule.js', 'utf8'),
    readFile('client/review-ui.css', 'utf8'),
  ]);
  const replace = (needle, replacement) => { study = required(study, needle, replacement); };

  replace('function linkifyText(value) {', 'function linkifyText(value, formatText = escapeHtml) {');
  replace('result += escapeHtml(text.slice(lastIndex, match.index));', 'result += formatText(text.slice(lastIndex, match.index), lastIndex);');
  replace('${escapeHtml(trimmedUrl)}</a>${escapeHtml(suffix)}', '${formatText(trimmedUrl, match.index)}</a>${formatText(suffix, match.index + trimmedUrl.length)}');
  replace('else result += escapeHtml(rawMatch);', 'else result += formatText(rawMatch, match.index);');
  replace('return result + escapeHtml(text.slice(lastIndex));', 'return result + formatText(text.slice(lastIndex), lastIndex);');
  replace(/function openReviewDetail\(id\)\{[\s\S]*?(?=      async function deleteReviewSequence)/, () => reviewDetail + '\n');
  replace('let state = loadState();', () => 'const ERROR_NOTEBOOK_ICON = ' + JSON.stringify(notebookIcon) + ';\n' + notebook + '\n' + schedule + '\n      let state = loadState();');
  replace('flashcardDecks, workspaces, activeWorkspaceId, profileData };',
    'flashcardDecks, notebookSubjectIcons: normalizeNotebookSubjectIcons(data.notebookSubjectIcons), workspaces, activeWorkspaceId, profileData };');
  replace(/#v451DeckDialog (?=\.v469-deck-icon-(?:grid|option))/g, ':is(#v451DeckDialog, #notebookIconPicker) ');
  replace("[['cards','Cartas'],...SP_ICONS", "[['cards','Cartas'],[NOTEBOOK_ICON_KEY,'Caderno de erros'],...SP_ICONS");
  replace("return safe==='cards'?v451DeckIcon:spIconSvg(safe);",
    "return safe === NOTEBOOK_ICON_KEY ? ERROR_NOTEBOOK_ICON : safe === 'cards' ? v451DeckIcon : spIconSvg(safe);");
  replace(/        grid\.innerHTML=V469_DECK_ICONS\.map[^\n]+/, line =>
    `        grid.innerHTML = v469DeckIconOptions(hidden.value);
      }
      function v469SelectDeckIcon(grid, key) {
        grid.querySelectorAll('[data-v469-icon]').forEach(button => {
          const selected = button.dataset.v469Icon === key;
          button.classList.toggle('is-selected', selected);
          button.setAttribute('aria-pressed', String(selected));
        });
      }
      function v469DeckIconOptions(selected) {
${line.replace('grid.innerHTML=', 'return ').replaceAll('hidden.value', 'selected')}`);
  replace(/          document\.querySelectorAll\('#v469DeckIconOptions \[data-v469-icon\]'\)\.forEach\(btn=>\{[\s\S]*?          \}\);/,
    '          v469SelectDeckIcon(event.currentTarget, key);');
  replace('progressPage: validNullableNumber(item.progressPage,1,1000000)',
    'linkProgress: normalizeReviewLinkProgress(item.linkProgress), progressPage: validNullableNumber(item.progressPage,1,1000000)');
  replace("Array.isArray(item.links) ? item.links.slice(0,10).map(link => ({label:String(link.label || 'Questões').slice(0,80), url:String(link.url || '').slice(0,1000)})) : []",
    'normalizeReviewLinks(item.links)');
  replace("const linkEntry = (label = '', url = '', placeholder = 'Ex: Questões do concurso do Banco do Nordeste') => `<div class=\"review-link-entry\">",
    "const linkEntry = (label = '', url = '', placeholder = 'Ex: Questões do concurso do Banco do Nordeste', id = '') => `<div class=\"review-link-entry\"><input type=\"hidden\" name=\"linkId\" value=\"${escapeHtml(id)}\">");
  replace("linkEntry(String(x.label || ''), String(x.url || ''), 'Exemplo: Questões do concurso do Banco do Nordeste')",
    "linkEntry(String(x.label || ''), String(x.url || ''), 'Exemplo: Questões do concurso do Banco do Nordeste', x.id)");
  replace("const urls = fd.getAll('linkUrl');\n          const links", "const urls = fd.getAll('linkUrl');\n          const ids = fd.getAll('linkId');\n          const links");
  replace('links.push({ label, url });', 'links.push({ id: String(ids[i] || uid()), label, url });');
  replace('              links: links.map(x => ({ ...x })),\n              intervalDays: days,',
    '              links: links.map(x => ({ ...x })),\n              linkProgress: old?.linkProgress ? [...indexedReviewPoints(old.linkProgress, reviewLinkRows(old.links)).values()] : undefined,\n              intervalDays: days,');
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
  replace('<div id="v451FlashcardOverview">', `$&
    <section class="ciclo-notebook-entry" aria-labelledby="errorNotebookEntryTitle">
      <span class="v451-deck-icon" aria-hidden="true">${notebookIcon}</span>
      <div>
        <h2 id="errorNotebookEntryTitle">Caderno de erros</h2>
        <p>Registre seus erros e revise as anotações por matéria.</p>
      </div>
      <button type="button" class="primary-btn notebook-entry-action" id="openFlashcardsNotebook" data-open-error-notebook>
        Abrir caderno
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12h15m-6-6 6 6-6 6"/></svg>
      </button>
    </section>`);
  replace('function v451InitializeFlashcards(){',
    'function v451InitializeFlashcards(){\n        initializeErrorNotebook();');

  replace(/<label>(Matéria<select id="v451CardSubject"><\/select>)<\/label>(<label>Frente · pergunta<textarea id="v451CardFrontInput"[^>]*><\/textarea><\/label>)(<label>Verso · resposta<textarea id="v451CardBackInput"[^>]*><\/textarea><\/label>)/,
    (_, subject, front, back) => `<label id="v451CardSubjectField">${subject}</label>
      <fieldset id="v451CardSides"><legend id="v451CardSidesTitle" hidden>Flashcard</legend>${front}${back}</fieldset>
      <div id="v451ErrorContext" hidden>
        <div class="error-card-explanation-field"><div class="error-card-explanation-toolbar">
          <label for="v451ErrorDetails">Explicação detalhada (opcional)</label>
          <button type="button" class="secondary-btn" id="highlightErrorDetails" aria-controls="v451ErrorDetails">Destacar trecho</button>
        </div><textarea id="v451ErrorDetails" rows="5" maxlength="4000" aria-describedby="highlightErrorHelp" placeholder="O que confundi? Qual é a regra ou o detalhe que preciso lembrar?"></textarea>
        <small id="highlightErrorHelp">Selecione um trecho e use o botão para aplicar ou remover o destaque.</small></div>
        <label>Por que errei? <select id="v451ErrorCause"><option value="">Opcional</option></select></label>
        <label>Referência clicável (opcional)<input type="text" id="v451ErrorSource" data-no-capitalize maxlength="1000" placeholder="Cole um endereço https:// ou anote a fonte"></label>
        <label>Assunto (opcional)<input type="text" id="v451ErrorTopic" maxlength="180" placeholder="Ex.: Sistema Financeiro Nacional"></label>
        <label hidden>Assunto do plano<select id="errorNotePlanTopic"></select></label>
        <label>Sessão de origem <select id="v451ErrorSession"></select></label>
        <label>Data do estudo <input type="date" id="v451ErrorDate"></label>
      </div>`.replaceAll('\n', ' '));

  replace(/Registrar sessão aqui/g, 'Registrar sessão');
  replace('<p>Sessão registrada com sucesso. Deseja programar revisões para essa matéria?</p><p>Se esta sessão já foi uma revisão, você pode registrar sem criar uma nova sequência.</p>',
    '<ul class="review-decision-notes"><li>Sessão registrada com sucesso! Deseja programar revisões para essa matéria?</li><li>Se esta sessão já foi uma revisão, você pode registrar sem criar uma nova sequência.</li></ul>');

  replace('<section id="v451FlashcardDeckDetail"', `<section id="errorNotebookShelf" class="error-notebook-shelf" hidden aria-labelledby="errorNotebookTitle">
    <div class="error-notebook-heading">
      <button type="button" class="secondary-btn" id="errorNotebookShelfBack">Voltar aos flashcards</button>
      <h2 id="errorNotebookTitle">Baralhos por matéria</h2>
    </div><div id="errorNotebookDecks" class="v451-deck-grid"></div>
  </section><section id="v451FlashcardDeckDetail"`);
  replace('<h1 id="v451FlashcardsHeading">Flashcards.</h1>',
    '<div class="eyebrow" id="notebookPageEyebrow" hidden>Revisão inteligente</div><h1 id="v451FlashcardsHeading">Flashcards.</h1><p id="notebookPageDescription" class="lead" hidden>Organize e revise suas anotações por matéria do ciclo ativo.</p>');
  replace(/<div class="review-link-actions">(<button[^>]*id="editRemoveLastReviewLinkBtn"[^>]*>[\s\S]*?<\/button>)<\/div>(<button[^>]*id="editAddReviewLinkBtn"[^>]*>[\s\S]*?<\/button>)/,
    (_, remove, add) => `<div class="review-link-actions edit-review-link-tools">${add}${remove}</div>`);
  replace('function v451OpenDeck(id){\n        if(!v451DeckById(id))return;',
    'function v451OpenDeck(id){\n        if(id !== ERROR_NOTEBOOK_ID && !v451DeckById(id))return;');
  replace('<div><span class="eyebrow">BARALHO</span><h2 id="v451DeckDetailTitle">',
    '<div><span class="eyebrow" id="studyDeckEyebrow">BARALHO</span><h2 id="v451DeckDetailTitle">');
  replace('<button type="button" class="primary-btn" id="v451StartReview">Estudar agora</button>', `<div class="flashcard-review-actions">
    <button type="button" class="secondary-btn" id="openFreeErrorReview" hidden>Revisão livre</button>
    <button type="button" class="primary-btn" id="v451StartReview">Estudar agora</button>
  </div>`);
  replace('<nav class="v452-review-navigation"', `<div class="error-study-explanation">
    <button type="button" class="secondary-btn" id="errorStudyExplanation" aria-haspopup="dialog" hidden>Ver explicação detalhada</button>
  </div><nav class="v452-review-navigation"`);
  replace('function setView(viewName) {', `function setView(viewName, keepNotebook = false) {
        if (viewName === 'flashcards' && !keepNotebook && notebookPage) {
          notebookPage = null;
          if (v451ActiveDeckId === ERROR_NOTEBOOK_ID) { v451ActiveDeckId = null; v451SessionMode = false; }
        }`);
  replace('function saveState() {', 'function saveState() {\n        notebookScheduleCache = null;');
  replace("id:String(d.id||uid()).slice(0,100), name:String(d.name).trim().slice(0,100), description:String(d.description||'').slice(0,350),",
    `id:String(d.id||uid()).slice(0,100), name:String(d.name).trim().slice(0,100), description:String(d.description||'').slice(0,350),
          ...(d.id === ERROR_NOTEBOOK_ID ? { notebookSubjects: Array.isArray(d.notebookSubjects) ? d.notebookSubjects.filter(id => typeof id === 'string') : [] } : {}),`);
  replace("lessonTitle: String(item.lessonTitle || '').slice(0,180), links:",
    "lessonTitle: String(item.lessonTitle || '').slice(0,180), ...(item.notebookOnly === true ? { notebookOnly: true } : {}), links:");
  replace(/const today=dateKey\(new Date\(session.studiedAt\)\);const groupId=uid\(\);rememberUndo\('criar sequência de revisões'\);[^\n]+?;saveState\(\);closeReviewModal\(\);/,
    `const today = dateKey(new Date(session.studiedAt));
          rememberUndo('criar sequência de revisões');
          state.reviewIntervals = [...reviewWizardIntervals];
          appendStudyReviewSequence({ subject, day: today, sessionId: session.id, title, links, intervals: reviewWizardIntervals });
          if (!saveState()) return;
          closeReviewModal();`);
  replace('<div class="history-actions"><button type="button" class="secondary-btn history-icon-btn" data-edit-session=',
    `<div class="history-actions"><button type="button" class="secondary-btn history-icon-btn" data-error-session="${'${escapeHtml(item.id)}'}" title="Anotar erro desta sessão" aria-label="Anotar erro desta sessão">${notebookIcon}</button><button type="button" class="secondary-btn history-icon-btn" data-edit-session=`);

  replace(/(<button[^>]*data-edit-session=[^>]*>)[\s\S]*?<\/svg>/,
    '$1<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="m4 16 10.7-10.7 4 4L8 20l-4.7.7L4 16Zm12-12 1.15-1.15a2.15 2.15 0 0 1 3.04 0l.96.96a2.15 2.15 0 0 1 0 3.04L20 8Z"/></svg>');
  replace("front:String(c.front).slice(0,900),back:String(c.back).slice(0,1300),",
    "front:String(c.front).slice(0,900),back:String(c.back).slice(0,1300),\n            ...(c.errorContext ? { errorContext: normalizeErrorContext(c.errorContext) } : {}),");
  replace('function v451CardEditor(id=null){\n        const deck=v451DeckById(v451ActiveDeckId);if(!deck)return;',
    `let v451CardEditorDeckId = null;
      function v451CardEditor(id=null, errorContext=null){
        const deck = errorContext || v451ActiveDeckId === ERROR_NOTEBOOK_ID ? errorNotebookDeck() : v451DeckById(v451ActiveDeckId);
        if (!deck) return;
        v451CardEditorDeckId = deck.id;`);
  replace("document.getElementById('v451CardDialog').showModal();",
    "if (!prepareErrorCardEditor(card, deck, errorContext)) return;\n        document.getElementById('v451CardDialog').showModal();");
  replace("event.preventDefault();const deck=v451DeckById(v451ActiveDeckId);if(!deck)return;",
    `event.preventDefault();
        const savedDeck = v451DeckById(v451CardEditorDeckId);
        const isNotebook = v451CardEditorDeckId === ERROR_NOTEBOOK_ID;
        if (!savedDeck && !isNotebook) return;
        const previousReviews = state.reviews;
        const deck = savedDeck || errorNotebookDeck();
        if (!savedDeck && state.flashcardDecks.length >= 100) return showToast('O limite de 100 baralhos foi atingido nesta preparação.');`);
  replace("rememberUndo(card?'editar carta':'criar carta');",
    `const previousSubject = card?.subjectId;
        rememberUndo(card?'editar carta':'criar carta');
        if (!savedDeck) state.flashcardDecks.push(deck);`);
  replace("if(!saveState()){deck.cards=JSON.parse(old);return;}\n        document.getElementById('v451CardDialog').close();renderFlashcardsPage();showToast('Carta salva.');",
    `if (isNotebook) {
          const entry = card || deck.cards.at(-1);
          const before = card?.errorContext;
          const next = readErrorCardContext();
          const sameOrigin = before?.sessionId === next.sessionId && before?.studiedOn === next.studiedOn;
          entry.errorContext = next;
          bindErrorCardSchedule(entry, before, errorEditorGroup || (sameOrigin && previousSubject === entry.subjectId ? before?.reviewGroupId : ''));
        }
        if (!saveState()) {
          state.reviews = previousReviews;
          if (savedDeck) deck.cards = JSON.parse(old);
          else state.flashcardDecks = state.flashcardDecks.filter(item => item !== deck);
          return;
        }
        document.getElementById('v451CardDialog').close();
        if (isNotebook && !getTopModalDialog() && (v451ActiveDeckId !== deck.id || !$('#flashcardsView').classList.contains('active'))) openErrorNotebook(subjectId || NOTEBOOK_UNASSIGNED);
        else { renderFlashcardsPage(); updateReviewErrorActions(); }
        showToast(isNotebook ? 'Anotação salva no caderno.' : 'Carta salva.');`);
  replace("document.getElementById('v452QuestionAgain').disabled=!flipped;",
    "document.getElementById('v452QuestionAgain').disabled=!flipped;\n        syncErrorExplanation(flipped);");
  replace("event.target.closest('input,textarea,select,dialog'))return;", "(getTopModalDialog() || event.target.closest('input,textarea,select,dialog,#errorStudyExplanation')))return;");
  replace('function v463FinishReview(){\n        const deck=v451DeckById(v451ActiveDeckId);',
    `function v463FinishReview(){
        const deck=v451DeckById(v451ActiveDeckId);
        const notebook = deck?.id === ERROR_NOTEBOOK_ID;
        const fromReview = notebook && Boolean(notebookPage?.reviewId);
        $('#v463SessionComplete h2').textContent = notebook ? 'Anotações revisadas' : 'Você terminou o baralho!';
        $('#v463FinishBackToDecks').textContent = fromReview ? 'Voltar à revisão' : notebook ? 'Voltar ao caderno' : 'Voltar aos baralhos';
        $('#v463FinishBackToDeck').hidden = fromReview;`);
  replace("document.getElementById('v463SessionActive').hidden=true;document.getElementById('v463SessionComplete').hidden=false;", `if (errorNotebookFreeReview) {
          $('#v463SessionComplete h2').textContent = 'Revisão livre concluída';
          $('#v463FinishSummary').textContent = 'Seu calendário de revisões segue com a programação original.';
        }
        document.getElementById('v463SessionActive').hidden=true;document.getElementById('v463SessionComplete').hidden=false;`);
  replace("document.getElementById('v451SessionSubject').textContent=state.subjects.find(s=>s.id===card.subjectId)?.name||deck?.name||'Flashcards';",
    `const subject = subjectById(card.subjectId)?.name || deck.name;
        $('#v451SessionSubject').textContent = deck.id === ERROR_NOTEBOOK_ID
          ? [subject, notebookCardMetadata(card)].filter(Boolean).join(' · ') : subject;`);
  replace("document.getElementById('v451SessionCounter').textContent=`Tentativa ",
    "document.getElementById('v451SessionCounter').textContent=`${errorNotebookFreeReview ? 'Revisão livre · ' : ''}Tentativa ");
  replace('const cards=[...(deck?.cards||[])];',
    'const cards = deck?.id === ERROR_NOTEBOOK_ID ? notebookPageCards(deck) : [...(deck?.cards || [])];');
  replace('function v463BuildReviewQueue(deck){', 'function v463BuildReviewQueue(deck, freeNotebookReview){');
  replace('const dueCards=cards.filter(v451Due).sort(',
    'const dueCards=cards.filter(deck?.id === ERROR_NOTEBOOK_ID ? errorCardIsDue : v451Due).sort(');
  replace('const dueIds=new Set(dueCards.map(card=>card.id));',
    'if (deck?.id === ERROR_NOTEBOOK_ID && !freeNotebookReview) return dueCards.map(card => card.id);\n        const dueIds=new Set(dueCards.map(card=>card.id));');
  replace('function v451StartReview(){', 'function v451StartReview(free = false){');
  replace('v452ReviewQueue=v463BuildReviewQueue(deck);',
    'errorNotebookFreeReview = deck.id === ERROR_NOTEBOOK_ID && free;\n        v452ReviewQueue=v463BuildReviewQueue(deck, errorNotebookFreeReview);');
  replace(".addEventListener('click',v451StartReview);", ".addEventListener('click', () => v451StartReview());");
  replace("if(!v452ReviewQueue.length)return showToast('Adicione pelo menos uma carta para começar.');",
    "if (!v452ReviewQueue.length) return showToast(errorNotebookFreeReview ? 'Nenhuma anotação disponível nesta seleção.' : 'Nenhuma anotação da seleção está prevista para revisar agora.');");

  replace('function v451Due(card){const when=', 'function v451Due(card){if (card?.errorContext?.reviewGroupId) return errorCardIsDue(card); const when=');
  replace("const now=Date.now();\n        for(const deck of state.flashcardDecks||[]){\n          for(const card of deck.cards||[]){\n            const when=Date.parse(card?.dueAt||'');\n            if(!Number.isFinite(when)||when<=now)pending++;\n          }\n        }",
    'for (const deck of state.flashcardDecks || []) pending += deck.cards.filter(deck.id === ERROR_NOTEBOOK_ID ? errorCardIsDue : v451Due).length;');
  replace(/const timing=v451ReviewIntervals\(card\),old=JSON\.parse\(JSON\.stringify\(card\)\);[\s\S]*?if\(!saveState\(\)\)\{Object\.assign\(card,old\);return;\}/,
    `const isNotebook = deck.id === ERROR_NOTEBOOK_ID;
        if (isNotebook && answer !== 'again' && answer !== 'good') return;
        const freeNotebookReview = isNotebook && errorNotebookFreeReview;
        const stage = isNotebook && !freeNotebookReview ? reviewStagesForCard(card) : null;
        if (isNotebook && !freeNotebookReview && !stage) return;
        const previousInterval = Number(card.intervalDays) || 0;
        if (!freeNotebookReview) {
          const old = JSON.parse(JSON.stringify(card));
          rememberUndo('avaliar flashcard');
          if (!isNotebook) {
            card.intervalDays = v451ReviewIntervals(card)[answer];
            card.dueAt = new Date(Date.now() + card.intervalDays * 86400000).toISOString();
          }
          card.lastReviewedAt = new Date().toISOString();
          card.reviews = (card.reviews || 0) + 1;
          const prior = v492BaseSchedules.get(card.id);
          if (!prior) card.ease = Math.max(1.3, Math.min(3, (card.ease || 2.5) + ({ again: -.2, hard: -.12, good: 0, easy: .12 }[answer])));
          if (answer === 'again' && !prior?.failed) card.lapses = (card.lapses || 0) + 1;
          if (stage) card.errorContext.reviewedStages = [...card.errorContext.reviewedStages, stage.id];
          if (!saveState()) { Object.assign(card, old); return; }
        }`);
  replace('Math.max(0,Number(old.intervalDays)||0)', 'Math.max(0, previousInterval)');
  replace("if(v492RepeatRule(answer,repeats)){", "if((!isNotebook || freeNotebookReview) && v492RepeatRule(answer,repeats)){");
  replace("}else if(answer==='again'||answer==='hard'){", "}else if(!isNotebook && (answer==='again'||answer==='hard')){");
  replace('v452UpdateFlipUI();v452ReviewNavigation();', 'configureNotebookStageRatings(deck, card);\n        v452UpdateFlipUI();v452ReviewNavigation();');
  replace('function v463EndReview(toDecks=false){', 'function v463EndReview(toDecks=false){\n        errorNotebookFreeReview = false;');
  replace("if(toDecks){v451ActiveDeckId=null;v454SelectedCards.clear();}", `if (notebookPage?.reviewId && v451ActiveDeckId === ERROR_NOTEBOOK_ID) {
          const id = notebookPage.reviewId;
          notebookPage = null;
          v451ActiveDeckId = null;
          setView('reviewCalendar');
          openReviewDetail(id);
          return;
        }
        if (toDecks && v451ActiveDeckId === ERROR_NOTEBOOK_ID) return openErrorNotebook();
        if(toDecks){notebookPage = null;v451ActiveDeckId=null;v454SelectedCards.clear();}`);
  replace("document.getElementById('v451DeckBack').addEventListener('click',()=>{v451ActiveDeckId=null;",
    "document.getElementById('v451DeckBack').addEventListener('click',()=>{if (v451ActiveDeckId === ERROR_NOTEBOOK_ID) return openErrorNotebook();v451ActiveDeckId=null;");
  replace('if(v451SessionMode){overview.hidden=true;detail.hidden=true;session.hidden=false;return;}',
    `const shelf = $('#errorNotebookShelf');
        if (notebookPage && notebookPage.workspace !== state.activeWorkspaceId) notebookPage = null;
        const showShelf = !!notebookPage && !notebookPage.subject && !v451SessionMode;
        shelf.hidden = !showShelf;
        const notebookMode = showShelf || v451ActiveDeckId === ERROR_NOTEBOOK_ID;
        $('#flashcardsView').classList.toggle('is-error-notebook', notebookMode);
        $('#v451FlashcardsHeading').textContent = notebookMode ? 'Caderno de erros' : 'Flashcards.';
        $('#notebookPageEyebrow').hidden = !notebookMode;
        $('#notebookPageDescription').hidden = !notebookMode;
        if (showShelf) {
          overview.hidden = detail.hidden = session.hidden = true;
          renderNotebookShelf(v451DeckById(ERROR_NOTEBOOK_ID));
          return;
        }
        if(v451SessionMode){overview.hidden=true;detail.hidden=true;session.hidden=false;return;}`);
  replace('grid.innerHTML=decks.length?decks.map(d=>{', "const regularDecks = decks.filter(deck => deck.id !== ERROR_NOTEBOOK_ID);\n        grid.innerHTML=regularDecks.length?regularDecks.map(d=>{");
  replace("const d=v451DeckById(v451ActiveDeckId);\n        if(!d)", `const d = v451ActiveDeckId === ERROR_NOTEBOOK_ID ? errorNotebookDeck() : v451DeckById(v451ActiveDeckId);
        const notebookActive = d?.id === ERROR_NOTEBOOK_ID && !!notebookPage?.subject;
        $('#v451EditDeck').hidden = notebookActive;
        $('#studyDeckEyebrow').textContent = notebookActive ? 'CADERNO DE ERROS' : 'BARALHO';
        if(!d)`);
  replace("document.getElementById('v451DeckDetailTitle').textContent=d.name;",
    "document.getElementById('v451DeckDetailTitle').textContent=notebookActive ? notebookSubjectName(notebookPage.subject) : d.name;");
  const existingItems = "const items=d.cards.filter(c=>(c.front+' '+c.back+' '+(subjectNames.get(c.subjectId)||'')).toLocaleLowerCase('pt-BR').includes(filter));";
  replace(existingItems, `const isNotebook = notebookActive;
        const items = isNotebook ? notebookPageCards(d) : d.cards.filter(c =>
          (c.front+' '+c.back+' '+(subjectNames.get(c.subjectId)||'')).toLocaleLowerCase('pt-BR').includes(filter));
        const action = $('#v451StartReview');
        action.textContent = isNotebook ? 'Revisar anotações' : 'Estudar agora';
        const freeAction = $('#openFreeErrorReview');
        freeAction.hidden = !isNotebook || !!notebookPage?.reviewId;
        freeAction.disabled = !items.length;
        if (isNotebook) {
          const ready = items.filter(errorCardIsDue).length;
          const next = items.map(notebookDueDate).filter(day => day > dateKey()).sort()[0];
          $('#v451DueDeckSummary').textContent = ready ? \`\${ready} \${ready === 1 ? 'anotação pronta' : 'anotações prontas'} para revisar\` :
            next ? 'Próxima revisão em ' + formatDueDate(next) : 'Nenhuma revisão pendente neste baralho';
          action.disabled = !ready;
          $('#v451DeckCardCount').textContent = \`\${items.length} \${items.length === 1 ? 'anotação' : 'anotações'}\`;
        }
        $('#v451CardSearch').placeholder = isNotebook ? 'Buscar pergunta, assunto ou explicação' : 'Buscar pergunta ou matéria';
        const selectable = isNotebook ? items : d.cards;`);
  replace('v454PruneCardSelection(d);', 'v454PruneCardSelection({ cards: selectable });');
  replace('const selectionCount=v454SelectedCount(d.cards);', 'const selectionCount=v454SelectedCount(selectable);');
  replace('selectAll.disabled=!d.cards.length;', 'selectAll.disabled=!selectable.length;');
  replace('selectAll.checked=!!d.cards.length&&selectionCount===d.cards.length;', 'selectAll.checked=!!selectable.length&&selectionCount===selectable.length;');
  replace('selectAll.indeterminate=selectionCount>0&&selectionCount<d.cards.length;', 'selectAll.indeterminate=selectionCount>0&&selectionCount<selectable.length;');
  replace("if(event.target.checked)deck.cards.forEach(card=>v454SelectedCards.add(card.id));",
    `const cards = deck.id === ERROR_NOTEBOOK_ID ? notebookPageCards(deck) : deck.cards;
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
    "${isNotebook ? escapeHtml(notebookCardStatus(c)) : v451Due(c)?'Para revisar':'Programada'}");
  replace('<div class="v451-card-buttons"><button', `<div class="v451-card-buttons">\${isNotebook ? '<button type="button" class="secondary-btn error-card-read" data-fc-action="read-error">Ver anotação</button>' : ''}<button`);
  replace("if(button.dataset.fcAction==='edit-card')v451CardEditor(id);",
    `if (button.dataset.fcAction === 'read-error') openErrorCardDetails(v451DeckById(ERROR_NOTEBOOK_ID)?.cards.find(card => card.id === id));
          if(button.dataset.fcAction==='edit-card')v451CardEditor(id);`);

  replace('</body>', () => '<style>\n' + ui + '\n</style></body>');
  return study;
}
