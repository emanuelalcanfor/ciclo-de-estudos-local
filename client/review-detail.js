// Cada URL identifica um filtro. Renomear o botão não altera o ponto salvo.
function reviewFilterKey(url) {
  return typeof url === 'string' && /^https?:\/\//i.test(url) ? normalizeExternalUrl(url) || '' : '';
}

function normalizeReviewLinkProgress(entries) {
  if (!Array.isArray(entries) || entries.length === 0) return undefined;
  const points = new Map();
  for (const entry of entries) {
    const url = reviewFilterKey(entry?.url);
    if (!url) continue;
    points.set(url, {
      url,
      label: typeof entry.label === 'string' ? entry.label.slice(0, 80) : '',
      point: typeof entry.point === 'string' ? entry.point.trim().slice(0, 300) : '',
    });
  }
  return points.size ? [...points.values()] : undefined;
}

function reviewGeneralLocation(review) {
  return review?.progressLocation || (review?.progressPage ? `Página ${review.progressPage}` : '');
}

function openReviewDetail(id) {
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
    if (url && !filters.has(url)) filters.set(url, { url, label: link.label || 'Questões' });
  }
  const saved = new Map((review.linkProgress || []).map(entry => [entry.url, entry]));
  const inherited = new Map();
  for (const stage of earlier) {
    for (const entry of stage.linkProgress || []) inherited.set(entry.url, { ...entry, interval: stage.intervalDays });
  }
  const fields = [...filters.values()].map(filter => ({
    ...filter, value: saved.get(filter.url)?.point ?? inherited.get(filter.url)?.point ?? '',
  }));
  const previousLocation = reviewGeneralLocation(previous);
  const currentLocation = reviewGeneralLocation(review);
  const generalLocation = filters.size ? currentLocation : currentLocation || previousLocation;
  const generalQuestion = review.progressQuestion ?? (!filters.size && previousLocation ? previous?.progressQuestion ?? '' : '');
  const archived = [...saved.values()].filter(entry => !filters.has(entry.url) && entry.point);
  const previousPoint = previousLocation || Number.isFinite(previous?.progressQuestion)
    ? `<p class="review-detail-last-point has-progress">Anotação geral da etapa anterior<strong>${previousLocation ? ': ' + escapeHtml(previousLocation) : ''}${Number.isFinite(previous?.progressQuestion) ? ' · Questão ' + previous.progressQuestion : ''}</strong></p>` : '';
  const generalFields = `<div class="review-modal-grid review-progress-fields">
    <label>Onde parei<input name="location" type="text" maxlength="300" value="${escapeHtml(generalLocation)}" placeholder="Ex.: página 24 do PDF" autocomplete="off"></label>
    <label>Questão em que parei<input name="question" type="number" min="1" max="1000000" step="1" inputmode="numeric" value="${escapeHtml(generalQuestion)}" placeholder="Opcional"></label>
  </div>`;

  showReviewModal(`<h2>${escapeHtml(review.subjectName)}${review.lessonTitle ? ' — ' + escapeHtml(review.lessonTitle) : ''}</h2>
    <p>Revisão de ${review.intervalDays} ${review.intervalDays === 1 ? 'dia' : 'dias'} · ${escapeHtml(formatDueDate(review.dueDate))} · ${review.completedAt ? 'Concluída' : 'Pendente'}</p>
    ${filters.size ? '' : '<p>Nenhum link de questões cadastrado.</p>'}
    <form id="reviewCompleteForm">
      ${filters.size ? `<fieldset class="review-filter-progress">
        <legend>Onde parei em cada filtro</legend>
        ${fields.map((field, index) => {
          const prior = inherited.get(field.url);
          return `<div class="review-filter-row">
            <a class="review-link-chip" href="${escapeHtml(field.url)}" target="_blank" rel="noopener noreferrer">Abrir ${escapeHtml(field.label)}</a>
            <label>Onde parei · ${escapeHtml(field.label)}<input name="filter-${index}" type="text" data-no-capitalize maxlength="300" value="${escapeHtml(field.value)}" placeholder="Ex.: página 3, questão 18" autocomplete="off"></label>
            ${prior?.point && !saved.has(field.url) ? `<small>Retomada da revisão de ${prior.interval} ${prior.interval === 1 ? 'dia' : 'dias'}</small>` : ''}
          </div>`;
        }).join('')}
      </fieldset>
      <details class="review-general-progress"${currentLocation || review.progressQuestion || previousPoint ? ' open' : ''}>
        <summary>Anotação geral da revisão</summary>
        ${previousPoint}
        ${generalFields}
      </details>` : previousPoint + generalFields}
      ${archived.length ? `<details class="review-general-progress"><summary>Pontos de links removidos</summary><ul>${archived.map(entry => `<li>${escapeHtml(entry.label || entry.url)} · ${escapeHtml(entry.point)}</li>`).join('')}</ul></details>` : ''}
      <div class="review-actions-split">
        <div class="review-save-line">
          <button type="submit" name="reviewAction" value="save" class="secondary-btn">${CAL_V21_ICONS.save} Salvar progresso</button>
          <button type="button" class="secondary-btn calendar-icon-action" id="reviewEditSequenceBtn" title="Editar sequência" aria-label="Editar sequência">${CAL_V21_ICONS.edit}</button>
          <button type="button" class="danger-btn danger-outline-action calendar-icon-action" id="reviewDeleteSequenceBtn" title="Excluir sequência" aria-label="Excluir sequência">${CAL_V21_ICONS.trash}</button>
        </div>
        <div class="review-toggle-line">
          <button type="submit" name="reviewAction" value="toggle" class="${review.completedAt ? 'secondary-btn' : 'primary-btn'}">${review.completedAt ? CAL_V21_ICONS.return + ' Marcar pendente' : CAL_V21_ICONS.check + ' Marcar concluída'}</button>
        </div>
      </div>
    </form>
    <button type="button" class="secondary-btn review-error-action" id="reviewCaptureError">Anotar erro no caderno</button>`);

  const reviewForm = $('#reviewCompleteForm');
  reviewForm.onsubmit = event => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const toggle = event.submitter?.value === 'toggle';
    const where = String(form.get('location') || '').trim().slice(0, 300);
    const question = String(form.get('question') || '').trim();
    if (question && !/^\d+$/.test(question)) return showToast('Informe um número inteiro para a questão.');
    const now = new Date().toISOString();
    const generalChanged = where !== generalLocation || question !== String(generalQuestion);
    const points = new Map(saved);
    let progressChanged = generalChanged;
    for (const [index, field] of fields.entries()) {
      const point = String(form.get(`filter-${index}`) || '').trim().slice(0, 300);
      if (point === field.value) continue;
      points.set(field.url, { url: field.url, label: field.label, point });
      progressChanged = true;
    }
    if (!toggle && !progressChanged) return showToast('O ponto de parada já está atualizado.');
    rememberUndo(toggle ? 'alterar situação da revisão' : 'atualizar ponto de parada da revisão');
    // Recupera o estado atual em caso de nova tentativa após uma falha de gravação.
    const target = state.reviews.find(item => item.id === id);
    if (!target) return;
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
    if (!saveState()) return;
    closeReviewModal();
    renderAll();
    showToast(toggle ? (target.completedAt ? 'Revisão concluída.' : 'Revisão marcada como pendente.') : 'Ponto de parada salvo.');
  };
  $('#reviewDeleteSequenceBtn').onclick = () => deleteReviewSequence(id);
  $('#reviewEditSequenceBtn').onclick = () => editReviewSequence(review.groupId);
  $('#reviewCaptureError').onclick = () => v451CardEditor(null, {
    subjectId: review.subjectId, sessionId: review.sourceSessionId,
    studiedOn: review.sequenceStartDate, topic: review.lessonTitle || '',
  });
}
