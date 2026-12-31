import { readFile } from 'node:fs/promises';

const topicPicker = '<label class="study-topic-field" hidden>Assunto do plano<select name="planTopicId"></select></label>';

export async function prepareStudyTopics(study, required) {
  const [client, css] = await Promise.all([
    readFile('client/study-topics.js', 'utf8'),
    readFile('client/study-topics.css', 'utf8'),
  ]);
  const replace = (needle, replacement) => { study = required(study, needle, replacement); };
  replace('let state = loadState();', () => client + '\n      let state = loadState();');
  replace('</head>', () => '<style>\n' + css + '\n</style></head>');
  replace('<section id="weeklyGoalPanel"', '<div id="studyTopicDashboard" hidden></div><section id="weeklyGoalPanel"');
  replace('        renderWeeklyGoalPanel();\n        $(\'#completedCycleCount\')', "        renderWeeklyGoalPanel();\n        renderStudyTopicDashboard();\n        $('#completedCycleCount')");

  replace(/(name:t\.name\.trim\(\)\.slice\(0,220\),priority:[^\n]+?doneAt:t\.done===true&&typeof t\.doneAt==='string'\?t\.doneAt:null)/,
    '$1,...normalizeStudyTopicDetails(t)');
  replace("doneAt:t.doneAt}))", "doneAt:t.doneAt,...normalizeStudyTopicDetails(t)}))");
  replace("studiedAt: item.studiedAt, durationMinutes:", "studiedAt: item.studiedAt, ...(normalizePlanTopicId(item.planTopicId) ? { planTopicId: normalizePlanTopicId(item.planTopicId) } : {}), durationMinutes:");
  replace("sourceSessionId: String(item.sourceSessionId || ''), sequenceStartDate:", "sourceSessionId: String(item.sourceSessionId || ''), ...(normalizePlanTopicId(item.planTopicId) ? { planTopicId: normalizePlanTopicId(item.planTopicId) } : {}), sequenceStartDate:");
  replace("topic: String(entry && entry.topic || '').trim().slice(0, 160), questions, correct };",
    "topic: String(entry && entry.topic || '').trim().slice(0, 160), ...(normalizePlanTopicId(entry?.planTopicId) ? { planTopicId: normalizePlanTopicId(entry.planTopicId) } : {}), questions, correct };");

  replace('<div class="plan-topic-meta">', '<div class="plan-topic-meta"><button class="study-topic-open" type="button" data-study-topic-sheet="${escapeHtml(topic.id)}" aria-label="Ver ficha de ${escapeHtml(topic.name)}">Ver ficha</button>');
  replace("function initializeStudyPlans(){", `function initializeStudyPlans(){
        document.addEventListener('click', event => {
          const button = event.target.closest('[data-study-topic-sheet]');
          if (button) openStudyTopicSheet(button.dataset.studyTopicSheet);
        });`);

  replace('${renderQuestionEntryBuilder(plannedTarget && plannedTarget.topic', topicPicker + '${renderQuestionEntryBuilder(plannedTarget && plannedTarget.topic');
  replace('${renderQuestionEntryBuilder([], { compact: true }).replace(\'id="openSessionQuestionManagerBtn"\'', topicPicker + '${renderQuestionEntryBuilder([], { compact: true }).replace(\'id="openSessionQuestionManagerBtn"\'');
  replace('${renderQuestionEntryBuilder(editingSession.questionEntries || [])}', topicPicker + '${renderQuestionEntryBuilder(editingSession.questionEntries || [])}');
  replace('        if (plannedTarget) plannedQuestionStudy = null;', `        bindStudyTopicPicker(target.querySelector('#sessionForm'), plannedTarget?.planTopicId);
        bindStudyTopicPicker(target.querySelector('#editSessionForm'), editingSession?.planTopicId);
        if (plannedTarget) plannedQuestionStudy = null;`);
  replace('function openSessionQuestionManager(errorToFocus = null) {', "function openSessionQuestionManager(errorToFocus = null, preferredTopic = '') {");
  replace(": [{topic:'',questions:'',correct:''}];\n        // Compare os valores", ": [{topic:preferredTopic,questions:'',correct:''}];\n        // Compare os valores");
  replace("        reviewSessionInitialDraft=reviewSessionDraftSnapshot(form);", `        bindStudyTopicPicker(form, activeReview?.planTopicId || state.history.find(session => session.id === activeReview?.sourceSessionId)?.planTopicId);
        reviewSessionInitialDraft=reviewSessionDraftSnapshot(form);`);
  replace("          notes: String(form.elements.namedItem('notes')?.value || '').trim(),\n          questions",
    "          notes: String(form.elements.namedItem('notes')?.value || '').trim(),\n          planTopicId: String(form.elements.namedItem('planTopicId')?.value || ''),\n          questions");
  replace("const questionEntries = collectQuestionEntries(form);\n            if (questionEntries === null) return;", `const collectedQuestions = collectQuestionEntries(form);
            if (collectedQuestions === null) return;
            const planTopicId = getStudyTopicId(form, subject.id);
            const questionEntries = linkStudyQuestionEntries(collectedQuestions, subject.id);`);
  replace('studiedAt: now.toISOString(), durationMinutes, questions:', 'studiedAt: now.toISOString(), durationMinutes, ...(planTopicId ? { planTopicId } : {}), questions:');
  replace("const questionEntries = collectQuestionEntries(editForm);\n            if (questionEntries === null) return;", `const collectedQuestions = collectQuestionEntries(editForm);
            if (collectedQuestions === null) return;
            const planTopicId = getStudyTopicId(editForm, subject.id);
            const questionEntries = linkStudyQuestionEntries(collectedQuestions, subject.id, session.subjectId === subject.id ? session.questionEntries : []);`);
  replace('            session.questionEntries = questionEntries;', `            if (planTopicId) session.planTopicId = planTopicId;
            else delete session.planTopicId;
            session.questionEntries = questionEntries;`);
  replace("            const originalSubjectId = session.subjectId;", "            const originalSubjectId = session.subjectId;\n            const originalPlanTopicId = session.planTopicId;");
  replace('            refreshSubjectLastStudiedAt(originalSubjectId);', `            if (originalPlanTopicId !== session.planTopicId) {
              state.reviews.filter(review => review.sourceSessionId === session.id && review.planTopicId === originalPlanTopicId).forEach(review => {
                if (session.planTopicId) review.planTopicId = session.planTopicId;
                else delete review.planTopicId;
              });
            }
            refreshSubjectLastStudiedAt(originalSubjectId);`);

  replace('      function allQuestionLogRows() {\n        const rows = [];', '      function allQuestionLogRows() {\n        const rows = [];\n        const topicIndex = buildStudyTopicIndex(state);');
  replace("            const date = new Date(session.studiedAt);\n            rows.push({", "            const date = new Date(session.studiedAt);\n            const linkedTopic = topicIndex.resolve(session.subjectId, entry.planTopicId, entry.topic);\n            rows.push({");
  replace("topic: String(entry.topic || '').trim(), questions: entry.questions, correct:", "topic: linkedTopic?.topic.name || String(entry.topic || '').trim(), planTopicId: linkedTopic?.topic.id, planPriority: linkedTopic?.topic.priority, questions: entry.questions, correct:");
  replace("const normalizedTopic = topic.toLocaleLowerCase('pt-BR');", "const normalizedTopic = row.planTopicId ? 'id:' + row.planTopicId : 'text:' + topicSearchKey(topic);");
  replace("subjectName: row.subjectName, topic, rows: []", "subjectName: row.subjectName, topic, planTopicId: row.planTopicId, planPriority: row.planPriority, rows: []");
  replace('priority: Number.isFinite(historical) ? 100 - historical : null', 'priority: gradedQuestions >= TOPIC_MIN_EVIDENCE && Number.isFinite(historical) ? 100 - historical : null');
  replace('if (Number.isFinite(a.historical) && Number.isFinite(b.historical)) return a.historical - b.historical',
    'if ((a.gradedQuestions >= TOPIC_MIN_EVIDENCE) !== (b.gradedQuestions >= TOPIC_MIN_EVIDENCE)) return Number(b.gradedQuestions >= TOPIC_MIN_EVIDENCE) - Number(a.gradedQuestions >= TOPIC_MIN_EVIDENCE);\n            if (Number.isFinite(a.historical) && Number.isFinite(b.historical)) return a.historical - b.historical');
  replace('<td data-label="Prioridade">${questionPriorityMarkup(group.priority)}</td>',
    "<td data-label=\"Prioridade\">${questionPriorityMarkup(group.priority)}${group.gradedQuestions > 0 && group.gradedQuestions < TOPIC_MIN_EVIDENCE ? '<small class=\"study-topic-sample\">Amostra pequena · ' + group.gradedQuestions + ' avaliadas</small>' : ''}${topicMode && group.planPriority ? '<small class=\"study-topic-sample\">No plano: ' + TOPIC_PRIORITIES[group.planPriority] + '</small>' : ''}</td>");
  replace('<td data-label="Nível">${questionLevelMarkup(group.historical)}</td>', '<td data-label="Nível">${group.gradedQuestions >= TOPIC_MIN_EVIDENCE ? questionLevelMarkup(group.historical) : "—"}</td>');
  replace('<td data-label="Assunto">${escapeHtml(group.topic)}</td>',
    '<td data-label="Assunto">${group.planTopicId ? `<button class="study-topic-open" type="button" data-study-topic-sheet="${escapeHtml(group.planTopicId)}">${escapeHtml(group.topic)}</button>` : escapeHtml(group.topic)}</td>');
  replace(/const rankedRecommendationSource = topicRanking\.some\([\s\S]*?disciplineRanking\.filter\(\(group\) => Number\.isFinite\(group\.historical\)\);/,
    `const reliableTopics = topicRanking.filter(group => group.gradedQuestions >= TOPIC_MIN_EVIDENCE);
        const rankedRecommendationSource = reliableTopics.length ? reliableTopics : disciplineRanking.filter(group => group.gradedQuestions >= TOPIC_MIN_EVIDENCE);`);
  replace('Registre questões por assunto, informando também a quantidade resolvida e os acertos, para receber sugestões de estudo.',
    'Registre pelo menos 20 questões com acertos em um assunto ou disciplina para receber uma sugestão baseada no desempenho.');

  replace("        const outcomes=[...aggregates.values()].filter(a=>a.questions>=20).sort((a,b)=>a.correct/a.questions-b.correct/b.questions);\n", '');
  replace('        const overdue=visiblePendingReviewsDueUpTo(dateKey()).length;', '        const overdue=visiblePendingReviewsDueUpTo(dateKey()).filter(stage => stage.dueDate < dateKey()).length;');
  replace(/        const plan=\(state\.studyPlans\|\|\[\]\)\.find\(p=>p\.id===state\.activeStudyPlanId\)[\s\S]*?        const combined=planned\.filter\(t=>t\.priority==='high'\)\.map\(t=>\(\{\.\.\.t,stats:aggregateFor\(t\)\}\)\);/,
    `        const topicIndex = buildStudyTopicIndex(state);
        const topicEvidence = currentStudyTopicEvidence(topicIndex);
        const planned = topicIndex.active.filter(entry => !entry.topic.done).map(entry => ({
          subject: entry.subjectName, topic: entry.topic.name, priority: entry.topic.priority
        }));
        const combined = topicIndex.active.filter(entry => entry.topic.priority === 'high').map(entry => ({
          subject: entry.subjectName, topic: entry.topic.name, done: entry.topic.done,
          stats: topicEvidence.stats(entry).all,
        }));`);
  replace('const unpracticed=combined.filter(t=>!t.stats||t.stats.questions<20);', 'const unpracticed=combined.filter(t=>!t.done && t.stats.questions < TOPIC_MIN_EVIDENCE);');
  replace('        const aggregates=new Map();\n        // V4.91', '        // V4.91');
  replace("        const normalize=t=>String(t||'').normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').trim().toLowerCase();\n        // V4.91", '        // V4.91');
  replace("        const subjectNames=new Map((state.subjects||[]).map(subject=>[subject.id,subject.name]));\n        for(const session of state.history||[]){\n          const subject=subjectNames.get(session.subjectId)||session.subjectName||'Matéria';",
    '        for(const session of state.history||[]){');
  replace(/            const topic=String\(entry\.topic\|\|''\)\.trim\(\)\|\|'Sem assunto';const key=normalize\(subject\)\+'\|'\+normalize\(topic\);\n            const stats=aggregates\.get\(key\)\|\|\{subject,topic,questions:0,correct:0\};\n            stats\.questions\+=q;stats\.correct\+=correct;aggregates\.set\(key,stats\);\n/, '');
  return study;
}
