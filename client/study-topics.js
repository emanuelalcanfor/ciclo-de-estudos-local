const TOPIC_MIN_EVIDENCE = 20;
const GRAN_QUESTIONS_URL = 'https://questoes.grancursosonline.com.br/';
const TOPIC_PRIORITIES = { high: 'Alta', medium: 'Média', low: 'Baixa' };
let topicDashboardMinutes = 25;

function normalizePlanTopicId(value) {
  return typeof value === 'string' ? value.trim().slice(0, 100) : '';
}

function topicSearchKey(value) {
  return normalizeSearchText(value).replace(/\s+/g, ' ');
}

function topicAliases(value) {
  const items = Array.isArray(value) ? value : String(value || '').split('\n');
  const unique = new Map();
  for (const item of items) {
    if (typeof item !== 'string') continue;
    const label = item.trim().slice(0, 160);
    const key = topicSearchKey(label);
    if (key && !unique.has(key)) unique.set(key, label);
  }
  return [...unique.values()].slice(0, 12);
}

function studyTopicUrl(value) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!/^https?:\/\//i.test(text) || text.length > 2000) return '';
  const url = normalizeExternalUrl(text);
  return url && url.length <= 2000 ? url : '';
}

function normalizeStudyTopicDetails(topic) {
  const aliases = topicAliases(topic.aliases);
  const materialUrl = studyTopicUrl(topic.materialUrl);
  const practiceUrl = studyTopicUrl(topic.practiceUrl);
  const resume = typeof topic.resume === 'string' ? topic.resume.trim().slice(0, 800) : '';
  return {
    ...(aliases.length ? { aliases } : {}),
    ...(materialUrl ? { materialUrl } : {}),
    ...(practiceUrl ? { practiceUrl } : {}),
    ...(resume ? { resume } : {}),
  };
}

function buildStudyTopicIndex(model) {
  const plans = model.studyPlans || [];
  const activePlan = plans.find(plan => plan.id === model.activeStudyPlanId) || plans[0];
  const byId = new Map();
  const byName = new Map();
  const bySubject = new Map();
  const active = [];
  for (const plan of plans) {
    for (const section of plan.subjects || []) {
      const subject = model.subjects.find(item => item.id === section.linkedSubjectId) ||
        (!section.linkedSubjectId ? model.subjects.find(item => topicSearchKey(item.name) === topicSearchKey(section.name)) : null);
      for (const topic of section.topics || []) {
        const entry = { topic, plan, subjectId: subject?.id || '', subjectName: subject?.name || section.name };
        byId.set(topic.id, entry);
        if (plan !== activePlan) continue;
        active.push(entry);
        if (!entry.subjectId) continue;
        if (!bySubject.has(entry.subjectId)) bySubject.set(entry.subjectId, []);
        bySubject.get(entry.subjectId).push(entry);
        const names = [topic.name, ...(topic.aliases || [])];
        for (const name of names) {
          const key = entry.subjectId + '\u241f' + topicSearchKey(name);
          if (!byName.has(key)) byName.set(key, entry);
          else if (byName.get(key) !== entry) byName.set(key, null);
        }
      }
    }
  }
  const resolve = (subjectId, topicId, text) => {
    if (!subjectId) return null;
    if (!topicId) return byName.get(subjectId + '\u241f' + topicSearchKey(text)) || null;
    const entry = byId.get(topicId);
    return entry?.subjectId === subjectId ? entry : null;
  };
  return { activePlan, active, byId, bySubject, resolve };
}

function linkStudyQuestionEntries(entries, subjectId, previous = []) {
  const index = buildStudyTopicIndex(state);
  const oldByName = new Map(previous.map(entry => [topicSearchKey(entry.topic), entry.planTopicId]));
  return entries.map(entry => {
    const former = oldByName.get(topicSearchKey(entry.topic));
    const link = index.resolve(subjectId, former, entry.topic) || index.resolve(subjectId, '', entry.topic);
    return link ? { ...entry, planTopicId: link.topic.id } : entry;
  });
}

function getStudyTopicId(form, subjectId) {
  const id = normalizePlanTopicId(form.elements.namedItem('planTopicId')?.value);
  return buildStudyTopicIndex(state).resolve(subjectId, id)?.topic.id || '';
}

function fillStudyTopicPicker(picker, subjectId, selected = '') {
  const index = buildStudyTopicIndex(state);
  const current = index.resolve(subjectId, selected);
  const available = [...(index.bySubject.get(subjectId) || [])];
  if (current && !available.includes(current)) available.push(current);
  const options = available.map(({ topic }) => new Option(topic.name, topic.id));
  picker.replaceChildren(new Option('Sem vínculo', ''), ...options);
  picker.value = current?.topic.id || '';
  picker.closest('label').hidden = !available.length;
}

function bindStudyTopicPicker(form, initial = '') {
  const picker = form?.elements.namedItem('planTopicId');
  if (!picker) return;
  const subject = form.elements.namedItem('subjectId');
  fillStudyTopicPicker(picker, subject.value, initial);
  subject.addEventListener('change', () => fillStudyTopicPicker(picker, subject.value, picker.value));
}

function newTopicScore() {
  return { questions: 0, correct: 0 };
}

function topicAccuracy(score) {
  return score.questions > 0 ? score.correct * 100 / score.questions : null;
}

function addTopicScore(score, row) {
  if (!Number.isFinite(row.questions) || row.questions <= 0 || !Number.isFinite(row.correct) || row.correct < 0 || row.correct > row.questions) return;
  score.questions += row.questions;
  score.correct += row.correct;
}

function collectStudyTopicEvidence(model, index, pending, cards, today) {
  const evidence = new Map();
  const from = addDaysToDateKey(today, -29);
  function stats(entry) {
    const id = entry.topic.id;
    if (!evidence.has(id)) evidence.set(id, { all: newTopicScore(), recent: newTopicScore(), latest: '', minutes: 0, pending: [], errors: [], contacts: new Set() });
    return evidence.get(id);
  }
  const sessions = new Map(model.history.map(item => [item.id, item]));
  for (const session of sessions.values()) {
    const date = new Date(session.studiedAt);
    if (!Number.isFinite(date.getTime())) continue;
    const day = dateKey(date);
    const linked = index.resolve(session.subjectId, session.planTopicId);
    if (linked) {
      const detail = stats(linked);
      detail.minutes += Number(session.durationMinutes) || 0;
      if (day > detail.latest) detail.latest = day;
      detail.contacts.add(day);
    }
    for (const question of session.questionEntries || []) {
      const link = index.resolve(session.subjectId, question.planTopicId, question.topic);
      if (!link) continue;
      const detail = stats(link);
      if (day > detail.latest) detail.latest = day;
      detail.contacts.add(day);
      addTopicScore(detail.all, question);
      if (day >= from && day <= today) addTopicScore(detail.recent, question);
    }
  }
  const notesByGroup = new Map();
  for (const card of cards) {
    const note = card.errorContext;
    const linked = index.resolve(card.subjectId, note?.planTopicId, note?.topic) ||
      (!note?.topic ? index.resolve(card.subjectId, sessions.get(note?.sessionId)?.planTopicId) : null);
    if (!linked) continue;
    stats(linked).errors.push(card);
    if (!note?.reviewGroupId) continue;
    if (!notesByGroup.has(note.reviewGroupId)) notesByGroup.set(note.reviewGroupId, new Set());
    notesByGroup.get(note.reviewGroupId).add(linked);
  }
  for (const review of pending) {
    const linked = index.resolve(review.subjectId, review.planTopicId, review.lessonTitle) ||
      index.resolve(review.subjectId, sessions.get(review.sourceSessionId)?.planTopicId);
    const topics = new Set(notesByGroup.get(review.groupId));
    if (linked) topics.add(linked);
    for (const entry of topics) stats(entry).pending.push(review);
  }
  return { stats };
}

function currentStudyTopicEvidence(index, pending = visiblePendingReviews()) {
  const cards = v451DeckById(ERROR_NOTEBOOK_ID)?.cards || [];
  return collectStudyTopicEvidence(state, index, pending, cards, dateKey());
}

function topicScoreText(score) {
  const percent = topicAccuracy(score);
  return percent === null ? 'Sem questões avaliadas' : formatQuestionPercent(percent) + ' · ' +
    score.correct.toLocaleString('pt-BR') + ' de ' + score.questions.toLocaleString('pt-BR') + ' acertos';
}

function topicDuration(minutes) {
  const total = Math.max(0, Math.round(minutes));
  return total >= 60 ? Math.floor(total / 60) + ' h' + (total % 60 ? ' ' + total % 60 + ' min' : '') : total + ' min';
}

function studyTopicLink(url, label) {
  const safe = studyTopicUrl(url);
  return safe ? `<a class="secondary-btn" href="${escapeHtml(safe)}" target="_blank" rel="noopener noreferrer">${label}</a>` : '';
}

function beginStudyTopicSession(entry, practice = false) {
  if (!entry?.subjectId) return showToast('Vincule este assunto a uma matéria do ciclo.');
  const currentForm = $('#sessionForm');
  if ((currentForm && (currentForm.elements.durationMinutes.value || currentForm.elements.notes.value.trim() || studyTimerElapsed(currentForm) > 0)) ||
      sessionQuestionDraftEntries?.some(item => String(item.questions ?? '').trim() || String(item.correct ?? '').trim())) {
    return showToast('Conclua a sessão que já está em andamento antes de iniciar outra.');
  }
  plannedQuestionStudy = { subjectId: entry.subjectId, planTopicId: entry.topic.id, topic: '' };
  setView('dashboard');
  const form = $('#sessionForm');
  form?.scrollIntoView({ block: 'center' });
  if (practice) {
    $('#openSessionQuestionManagerBtn')?.focus({ preventScroll: true });
    openSessionQuestionManager(null, entry.topic.name.slice(0, 160));
  } else form?.elements.namedItem('durationMinutes')?.focus({ preventScroll: true });
}

function openStudyTopicSheet(id) {
  const index = buildStudyTopicIndex(state);
  const entry = index.byId.get(id);
  if (!entry) return showToast('Este assunto não está mais no plano.');
  const { topic, subjectName, subjectId } = entry;
  const data = currentStudyTopicEvidence(index).stats(entry);
  const next = [...data.pending].sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0];
  const recentErrors = [...data.errors].sort((a, b) => (b.lapses || 0) - (a.lapses || 0) || String(b.createdAt || '').localeCompare(String(a.createdAt || ''))).slice(0, 3);
  const studied = data.latest ? formatDueDate(data.latest) : 'Sem registro vinculado';
  const reviewLabel = next ? (next.dueDate < dateKey() ? 'Atrasada · ' : '') + formatDueDate(next.dueDate) : 'Sem revisão pendente';
  showReviewModal(`<div class="study-topic-sheet">
    <div class="eyebrow">${escapeHtml(subjectName)}</div><h2 id="studyTopicTitle">${escapeHtml(topic.name)}</h2>
    <p>${topic.done ? 'Teoria marcada como concluída' : 'Teoria pendente no plano'} · Prioridade no plano ${TOPIC_PRIORITIES[topic.priority] || 'Média'}</p>
    <dl class="study-topic-metrics">
      <div><dt>Último contato</dt><dd>${studied}</dd></div>
      <div><dt>Tempo em sessões vinculadas</dt><dd>${topicDuration(data.minutes)}</dd></div>
      <div><dt>Questões · últimos 30 dias</dt><dd>${topicScoreText(data.recent)}</dd></div>
      <div><dt>Questões · histórico</dt><dd>${topicScoreText(data.all)}${data.all.questions && data.all.questions < TOPIC_MIN_EVIDENCE ? '<small>Amostra pequena</small>' : ''}</dd></div>
      <div><dt>Próxima revisão</dt><dd>${reviewLabel}${next ? '<button type="button" class="secondary-btn" id="studyTopicOpenReview">Abrir revisão</button>' : ''}</dd></div>
      <div><dt>Caderno de erros</dt><dd>${data.errors.length} ${data.errors.length === 1 ? 'anotação' : 'anotações'}</dd></div>
    </dl>
    ${recentErrors.length ? `<ul class="study-topic-errors">${recentErrors.map(card => `<li><button type="button" class="secondary-btn" data-study-topic-error="${escapeHtml(card.id)}">${escapeHtml(card.front)}${card.lapses ? ' · ' + card.lapses + (card.lapses === 1 ? ' esquecimento' : ' esquecimentos') : ''}</button></li>`).join('')}</ul>` : ''}
    <div class="study-topic-actions">
      ${studyTopicLink(topic.materialUrl, topic.resume ? 'Continuar no material' : 'Abrir material')}
      ${studyTopicLink(topic.practiceUrl || GRAN_QUESTIONS_URL, topic.practiceUrl ? 'Abrir lista de questões' : 'Abrir Gran Questões')}
      <button type="button" class="primary-btn" id="studyTopicRegister" ${subjectId ? '' : 'disabled'}>Registrar sessão</button>
      <button type="button" class="secondary-btn" id="studyTopicPractice" ${subjectId ? '' : 'disabled'}>Registrar questões</button>
    </div>
    <form id="studyTopicSettings">
      <label>Onde parei<textarea name="resume" maxlength="800" rows="2">${escapeHtml(topic.resume || '')}</textarea></label>
      <div class="study-topic-settings-grid">
        <label>Link do material<input name="materialUrl" type="url" inputmode="url" maxlength="2000" value="${escapeHtml(topic.materialUrl || '')}"></label>
        <label>Link do filtro ou caderno do Gran<input name="practiceUrl" type="url" inputmode="url" maxlength="2000" value="${escapeHtml(topic.practiceUrl || '')}"></label>
      </div>
      <details ${topic.aliases?.length ? 'open' : ''}><summary>Nomes alternativos</summary><label>Um nome por linha, como SFN<textarea name="aliases" rows="2" maxlength="2100">${escapeHtml((topic.aliases || []).join('\n'))}</textarea></label></details>
      <button type="submit" class="secondary-btn">Salvar ponto e fontes</button>
      <p id="studyTopicStatus" role="status"></p>
    </form>
  </div>`);
  $('#reviewModalHost .review-modal').setAttribute('aria-labelledby', 'studyTopicTitle');
  $('#studyTopicOpenReview')?.addEventListener('click', () => openReviewDetail(next.id));
  $('#reviewModalHost').querySelectorAll('[data-study-topic-error]').forEach(button => {
    const card = recentErrors.find(item => item.id === button.dataset.studyTopicError);
    button.addEventListener('click', () => openErrorCardDetails(card));
  });
  $('#studyTopicRegister').onclick = () => { closeReviewModal(); beginStudyTopicSession(entry); };
  $('#studyTopicPractice').onclick = () => { closeReviewModal(); beginStudyTopicSession(entry, true); };
  $('#studyTopicSettings').onsubmit = event => {
    event.preventDefault();
    const form = event.currentTarget;
    const raw = Object.fromEntries(new FormData(form));
    const clean = normalizeStudyTopicDetails(raw);
    for (const name of ['materialUrl', 'practiceUrl']) {
      if (raw[name].trim() && !clean[name]) {
        form.elements[name].focus();
        $('#studyTopicStatus').textContent = 'Use um endereço completo, começando com https:// ou http://.';
        return;
      }
    }
    const previous = { ...topic };
    rememberUndo('editar ficha do assunto');
    const fields = ['resume', 'materialUrl', 'practiceUrl', 'aliases'];
    fields.forEach(name => delete topic[name]);
    Object.assign(topic, clean);
    if (!saveState()) {
      fields.forEach(name => delete topic[name]);
      Object.assign(topic, previous);
      $('#studyTopicStatus').textContent = 'A alteração não pôde ser salva.';
      return;
    }
    openStudyTopicSheet(id);
    $('#studyTopicSettings [type="submit"]').focus({ preventScroll: true });
    $('#studyTopicStatus').textContent = 'Ficha salva.';
  };
}

function chooseStudyTopicAction(index, evidence, due, currentId, minutes) {
  if (minutes <= 10 && due.length) {
    const review = [...due].sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0];
    return { review, title: review.lessonTitle || review.subjectName, reason: 'Há uma etapa de revisão que já pode ser retomada.' };
  }
  const current = index.bySubject.get(currentId) || [];
  const available = current.length ? current : index.active.filter(item => item.subjectId);
  const weight = { high: 0, medium: 1, low: 2 };
  const ranked = available.map(item => {
    const data = evidence.stats(item);
    const weak = data.recent.questions >= TOPIC_MIN_EVIDENCE && topicAccuracy(data.recent) < 70;
    return { item, data, weak };
  }).sort((a, b) => Number(b.weak) - Number(a.weak) || Number(a.item.topic.done) - Number(b.item.topic.done) ||
    (weight[a.item.topic.priority] ?? 1) - (weight[b.item.topic.priority] ?? 1) || a.data.latest.localeCompare(b.data.latest));
  if (!ranked.length) return null;
  const { item, data, weak } = ranked[0];
  const practice = weak || minutes <= 10 || item.topic.done;
  return {
    entry: item, practice, title: item.topic.name,
    reason: weak ? topicScoreText(data.recent) + ' nos últimos 30 dias.' :
      item.topic.resume ? 'Ponto salvo: ' + item.topic.resume :
      item.topic.done ? 'A teoria está marcada como concluída. Vale praticar para verificar o que ficou.' :
      item.topic.priority === 'high' ? 'Este assunto tem prioridade alta no plano e teoria pendente.' : 'Este assunto está no plano e ainda tem teoria pendente.',
  };
}

function renderStudyTopicDashboard() {
  const host = $('#studyTopicDashboard');
  if (!host) return;
  const index = buildStudyTopicIndex(state);
  const today = dateKey();
  const pending = visiblePendingReviews();
  const due = pending.filter(stage => stage.dueDate <= today);
  host.hidden = !index.active.length && !state.history.length;
  if (host.hidden) return;
  const evidence = currentStudyTopicEvidence(index, pending);
  const choice = chooseStudyTopicAction(index, evidence, due, currentCycleSubjectId(), topicDashboardMinutes);
  const start = weekStartKey(today, state.weeklyGoalWeekday || 0);
  const week = state.history.filter(session => {
    const stamp = new Date(session.studiedAt);
    if (!Number.isFinite(stamp.getTime())) return false;
    const day = dateKey(stamp);
    return day >= start && day <= today;
  });
  const minutes = week.reduce((sum, item) => sum + (Number(item.durationMinutes) || 0), 0);
  const goal = weeklyGoalForWeek(state.weeklyGoalChanges, start, state.weeklyGoalSchedule);
  const score = newTopicScore();
  week.forEach(item => (item.questionEntries || []).forEach(question => addTopicScore(score, question)));
  const covered = index.active.filter(item => [...evidence.stats(item).contacts].some(day => day >= start && day <= today)).length;
  const assessments = [...(state.contests || []), ...(state.simulations || [])].filter(item => item.date >= start && item.date <= today && contestStats(item).finished).length;
  const needsPractice = index.active.find(item => {
    const score = evidence.stats(item).recent;
    return item.topic.priority === 'high' && score.questions >= TOPIC_MIN_EVIDENCE && topicAccuracy(score) < 70;
  });
  const weeklyAction = due.length ? 'Reserve um bloco curto para as revisões pendentes.' :
    needsPractice ? 'Considere reforçar ' + needsPractice.topic.name + ' na próxima rodada.' : '';
  const recommendation = choice?.title ? `<p class="study-topic-next-name"><strong>${escapeHtml(choice.title)}</strong>${choice.entry ? ' · ' + escapeHtml(choice.entry.subjectName) : ''}</p><p>${escapeHtml(choice.reason)}</p>
    <div class="study-topic-actions">${choice.entry && !choice.practice ? studyTopicLink(choice.entry.topic.materialUrl, 'Abrir material') : ''}
    ${choice.entry && choice.practice ? studyTopicLink(choice.entry.topic.practiceUrl || GRAN_QUESTIONS_URL, choice.entry.topic.practiceUrl ? 'Abrir lista de questões' : 'Abrir Gran Questões') : ''}
    <button type="button" class="primary-btn" id="studyTopicStartAction">${choice.review ? 'Abrir revisão' : choice.practice ? 'Registrar questões' : 'Registrar sessão'}</button>
    ${choice.entry ? '<button type="button" class="secondary-btn" id="studyTopicOpenAction">Ver ficha</button>' : ''}</div>` :
    '<p>Vincule assuntos ao seu Plano para receber sugestões de estudo aqui.</p>';
  const expanded = host.querySelector('#studyTopicWeek')?.open;
  host.innerHTML = `<section class="panel study-topic-dashboard-card" aria-labelledby="studyTopicNextTitle">
    <div class="study-topic-dashboard-head"><h2 id="studyTopicNextTitle">Próximo passo</h2><label>Tempo disponível<select id="studyTopicMinutes">${[10,25,45].map(value => `<option value="${value}" ${value === topicDashboardMinutes ? 'selected' : ''}>${value} min</option>`).join('')}</select></label></div>
    ${recommendation}
    <details id="studyTopicWeek" ${expanded ? 'open' : ''}><summary>Resumo da semana · ${topicDuration(minutes)} estudados</summary>
    <dl class="study-topic-metrics">
      <div><dt>Tempo e meta</dt><dd>${topicDuration(minutes)}${goal ? ' / ' + topicDuration(goal) : ' · Meta não definida'}</dd></div>
      <div><dt>Assuntos retomados no plano</dt><dd>${covered} de ${index.active.length}</dd></div>
      <div><dt>Questões em sessões</dt><dd>${topicScoreText(score)}${score.questions && score.questions < TOPIC_MIN_EVIDENCE ? '<small>Amostra pequena</small>' : ''}</dd></div>
      <div><dt>Revisões abertas até hoje</dt><dd>${due.length}</dd></div>
      ${assessments ? `<div><dt>Provas e simulados corrigidos</dt><dd>${assessments}</dd></div>` : ''}
    </dl>${weeklyAction ? '<p>' + escapeHtml(weeklyAction) + '</p>' : ''}<button type="button" class="secondary-btn" id="studyTopicAdjustCycle">Ajustar ciclo</button></details>
  </section>`;
  $('#studyTopicMinutes').onchange = event => {
    topicDashboardMinutes = Number(event.target.value);
    renderStudyTopicDashboard();
    $('#studyTopicMinutes').focus({ preventScroll: true });
  };
  $('#studyTopicStartAction')?.addEventListener('click', () => choice.review ? openReviewDetail(choice.review.id) : beginStudyTopicSession(choice.entry, choice.practice));
  $('#studyTopicOpenAction')?.addEventListener('click', () => openStudyTopicSheet(choice.entry.topic.id));
  $('#studyTopicAdjustCycle').onclick = () => setView('settings');
}
