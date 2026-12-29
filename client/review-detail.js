function reviewFilterKey(url) {
  return typeof url === 'string' && /^https?:\/\//i.test(url) ? normalizeExternalUrl(url) || '' : '';
}

function normalizeReviewLinkProgress(entries) {
  if (!Array.isArray(entries)) return undefined;
  const points = new Map();
  for (const entry of entries) {
    const url = reviewFilterKey(entry?.url);
    if (!url) continue;
    points.set(url, {
      url,
      label: typeof entry.label === 'string' ? entry.label.slice(0, 80) : '',
      point: typeof entry.point === 'string' ? entry.point.trim().slice(0, 300) : '',
      question: String(entry.question ?? '').trim().slice(0, 80),
    });
  }
  return points.size ? [...points.values()] : undefined;
}

function reviewGeneralLocation(review) {
  return review?.progressLocation || (review?.progressPage ? `Página ${review.progressPage}` : '');
}

function reviewProgressRow({ label, url, location, question, from, index }) {
  const own = index === undefined;
  return `<tr>
    <th scope="row">${url ? `<a class="review-link-chip" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(label)}</a>` : escapeHtml(label)}
    ${from ? `<small>Da revisão de ${from} ${from === 1 ? 'dia' : 'dias'}</small>` : ''}</th>
    <td><label><span>Onde parei</span><input name="${own ? 'location' : 'point-' + index}" type="text" data-no-capitalize maxlength="300"
      aria-label="Onde parei · ${escapeHtml(label)}" value="${escapeHtml(location)}" placeholder="Ex.: página 3" autocomplete="off"></label></td>
    <td><label><span>Questão</span><input name="${own ? 'question' : 'question-' + index}" ${own ? 'type="number" min="1" max="1000000" step="1"' : 'type="text" maxlength="80" data-no-capitalize'} inputmode="numeric"
      aria-label="Questão · ${escapeHtml(label)}" value="${escapeHtml(question)}" placeholder="Ex.: 18" autocomplete="off"></label></td>
  </tr>`;
}

function updateReviewErrorActions() {
  const summary = $('#reviewNotebookSummary');
  if (!summary) return;
  const stage = state.reviews.find(item => item.id === reviewModalReviewId);
  const count = stage ? notebookCardsForStage(stage).length : 0;
  summary.hidden = !count;
  summary.textContent = count ? count + (count === 1 ? ' anotação nesta etapa' : ' anotações nesta etapa') : '';
  $('#reviewStudyErrors').hidden = !count || stage.dueDate > dateKey();
}

function openReviewDetail(id) {
  migrateErrorNotebookSchedule(v451DeckById(ERROR_NOTEBOOK_ID));
  const review = state.reviews.find(item => item.id === id);
  if (!review) return;
  reviewModalReviewId = id;
  const sequence = state.reviews.filter(item => item.groupId === review.groupId)
    .sort((a, b) => a.intervalDays - b.intervalDays || a.dueDate.localeCompare(b.dueDate));
  const earlier = sequence.slice(0, sequence.indexOf(review));
  const previous = earlier.at(-1);
  const filters = new Map();
  for (const link of review.links || []) {
    const url = reviewFilterKey(link.url);
    if (url && !filters.has(url)) filters.set(url, link.label || 'Questões');
  }
  const saved = new Map((review.linkProgress || []).map(entry => [entry.url, entry]));
  const inherited = new Map();
  for (const stage of earlier) {
    for (const entry of stage.linkProgress || []) inherited.set(entry.url, { ...entry, from: stage.intervalDays });
  }
  const rows = [...filters].map(([url, label], index) => {
    const entry = saved.get(url) || inherited.get(url);
    return { url, label, index, location: entry?.point || '', question: entry?.question || '', from: entry?.from };
  });
  const currentLocation = reviewGeneralLocation(review);
  const previousLocation = reviewGeneralLocation(previous);
  const generalLocation = filters.size ? currentLocation : currentLocation || previousLocation;
  const generalQuestion = review.progressQuestion ?? (!filters.size ? previous?.progressQuestion ?? '' : '');
  const generalRow = { label: 'Material da revisão', location: generalLocation, question: generalQuestion };
  const archived = [...saved.values()].filter(entry => !filters.has(entry.url) && (entry.point || entry.question));
  const hasLegacy = filters.size && (currentLocation || review.progressQuestion || previousLocation || previous?.progressQuestion);
  const table = fields => `<table class="review-progress-table">
    <thead><tr><th scope="col">Filtro ou material</th><th scope="col">Onde parei</th><th scope="col">Questão</th></tr></thead>
    <tbody>${fields.map(reviewProgressRow).join('')}</tbody>
  </table>`;

  showReviewModal(`<h2>${escapeHtml(review.subjectName)}${review.lessonTitle ? ' — ' + escapeHtml(review.lessonTitle) : ''}</h2>
    <p>Revisão de ${review.intervalDays} ${review.intervalDays === 1 ? 'dia' : 'dias'} · ${escapeHtml(formatDueDate(review.dueDate))} · ${review.completedAt ? 'Concluída' : 'Pendente'}</p>
    <form id="reviewCompleteForm">
      <section class="review-detail-block" aria-labelledby="reviewProgressHeading">
        <h3 id="reviewProgressHeading">Progresso da revisão</h3>
        ${table(filters.size ? rows : [generalRow])}
        ${hasLegacy ? `<details class="review-general-progress"><summary>Registro anterior sem filtro</summary>
          ${previousLocation || previous?.progressQuestion ? `<p>Etapa anterior: ${escapeHtml(previousLocation)}${previous?.progressQuestion ? ' · Questão ' + previous.progressQuestion : ''}</p>` : ''}
          ${table([generalRow])}</details>` : ''}
        ${archived.length ? `<details class="review-general-progress"><summary>Progresso de links removidos</summary>
          <ul>${archived.map(entry => `<li>${escapeHtml(entry.label || entry.url)} · ${escapeHtml([entry.point, entry.question ? 'Questão ' + entry.question : ''].filter(Boolean).join(' · '))}</li>`).join('')}</ul></details>` : ''}
      </section>
      <section class="review-detail-block review-notebook-block" aria-labelledby="reviewNotebookHeading">
        <div><h3 id="reviewNotebookHeading">Caderno de erros</h3>
        <p id="reviewNotebookSummary" hidden></p></div>
        <div class="review-detail-tools">
          <button type="button" class="secondary-btn" id="reviewStudyErrors" hidden>Revisar anotações</button>
          <button type="button" class="secondary-btn" id="reviewCaptureError">Anotar erro</button>
        </div>
      </section>
      <footer class="review-detail-footer">
        <details class="review-manage-sequence"><summary>Gerenciar sequência</summary>
          <div>
            <button type="button" class="secondary-btn" id="reviewEditSequenceBtn" aria-label="Editar sequência">Editar sequência</button>
            <button type="button" class="danger-btn danger-outline-action" id="reviewDeleteSequenceBtn" aria-label="Excluir sequência">Excluir sequência</button>
          </div>
        </details>
        <div class="review-detail-tools">
          <button type="submit" name="reviewAction" value="save" class="secondary-btn">${CAL_V21_ICONS.save} Salvar progresso</button>
          <button type="submit" name="reviewAction" value="toggle" class="${review.completedAt ? 'secondary-btn' : 'primary-btn'}">${review.completedAt ? CAL_V21_ICONS.return + ' Reabrir revisão' : CAL_V21_ICONS.check + ' Concluir revisão'}</button>
        </div>
      </footer>
    </form>`);

  updateReviewErrorActions();
  const reviewForm = $('#reviewCompleteForm');
  function persistProgress(toggle = false, quiet = false) {
    if (!reviewForm.reportValidity()) return false;
    const form = new FormData(reviewForm);
    const where = String(form.get('location') ?? generalLocation).trim().slice(0, 300);
    const question = String(form.get('question') ?? generalQuestion).trim();
    if (question && !/^\d+$/.test(question)) {
      showToast('Informe um número inteiro para a questão do material.');
      return false;
    }
    const now = new Date().toISOString();
    const generalChanged = where !== generalLocation || question !== String(generalQuestion);
    const points = new Map(saved);
    let progressChanged = generalChanged;
    for (const row of rows) {
      const point = String(form.get(`point-${row.index}`) || '').trim().slice(0, 300);
      const questionPoint = String(form.get(`question-${row.index}`) || '').trim().slice(0, 80);
      if (point === row.location && questionPoint === row.question) continue;
      points.set(row.url, { url: row.url, label: row.label, point, question: questionPoint });
      progressChanged = true;
    }
    if (!toggle && !progressChanged) {
      if (!quiet) showToast('O ponto de parada já está atualizado.');
      return true;
    }
    const target = state.reviews.find(item => item.id === id);
    if (!target) return false;
    rememberUndo(toggle ? 'alterar situação da revisão' : 'atualizar ponto de parada da revisão');
    if (generalChanged) {
      target.progressLocation = where;
      target.progressPage = null;
      target.progressQuestion = question ? Number(question) : null;
    }
    if (progressChanged) {
      target.progressUpdatedAt = now;
      if (points.size) target.linkProgress = [...points.values()];
    }
    if (toggle) {
      target.completedAt = target.completedAt ? null : now;
      recalculatePendingReviewDates(target.groupId);
    }
    if (!saveState()) return false;
    if (!quiet) showToast(toggle ? (target.completedAt ? 'Revisão concluída.' : 'Revisão reaberta.') : 'Ponto de parada salvo.');
    return true;
  }
  reviewForm.onsubmit = event => {
    event.preventDefault();
    if (!persistProgress(event.submitter?.value === 'toggle')) return;
    closeReviewModal();
    renderAll();
  };
  $('#reviewDeleteSequenceBtn').onclick = () => deleteReviewSequence(id);
  $('#reviewEditSequenceBtn').onclick = () => editReviewSequence(review.groupId);
  $('#reviewCaptureError').onclick = () => v451CardEditor(null, {
    subjectId: review.subjectId, sessionId: review.sourceSessionId, reviewGroupId: review.groupId,
    studiedOn: reviewSequenceBaseDate(sequence), topic: review.lessonTitle || '',
  });
  $('#reviewStudyErrors')?.addEventListener('click', () => {
    if (!persistProgress(false, true)) return;
    closeReviewModal();
    openErrorNotebook(review.subjectId, review);
    v451StartReview();
  });
}
