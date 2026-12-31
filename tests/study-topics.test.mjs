import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../client/study-topics.js', import.meta.url), 'utf8');
const { buildStudyTopicIndex, collectStudyTopicEvidence, chooseStudyTopicAction, topicAccuracy, normalizeStudyTopicDetails } = runInNewContext(
  source + '\n({ buildStudyTopicIndex, collectStudyTopicEvidence, chooseStudyTopicAction, topicAccuracy, normalizeStudyTopicDetails })',
  {
    normalizeSearchText: value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim(),
    normalizeExternalUrl: value => {
      try { return new URL(value).href; } catch { return null; }
    },
    addDaysToDateKey: (day, amount) => {
      const date = new Date(day + 'T12:00:00Z');
      date.setUTCDate(date.getUTCDate() + amount);
      return date.toISOString().slice(0, 10);
    },
    dateKey: date => date.toISOString().slice(0, 10),
    formatQuestionPercent: value => Math.round(value) + '%',
  },
);

function fixture() {
  return {
    subjects: [{ id: 'bancos', name: 'Bancários' }, { id: 'portugues', name: 'Português' }],
    activeStudyPlanId: 'bnb',
    studyPlans: [{ id: 'bnb', subjects: [
      { linkedSubjectId: 'bancos', topics: [
        { id: 'sfn', name: 'Sistema Financeiro Nacional', aliases: ['SFN'], priority: 'high' },
        { id: 'credito', name: 'Crédito', priority: 'medium' },
      ] },
      { linkedSubjectId: 'portugues', topics: [{ id: 'texto', name: 'Interpretação', priority: 'high' }] },
    ] }],
    history: [
      { id: 'aula', subjectId: 'bancos', planTopicId: 'sfn', studiedAt: '2026-12-29T14:00:00Z', durationMinutes: 35,
        questionEntries: [{ topic: 'Crédito', questions: 1, correct: 0 }] },
      { id: 'lista', subjectId: 'bancos', studiedAt: '2026-12-30T14:00:00Z', durationMinutes: 20,
        questionEntries: [{ topic: 'SFN', questions: 40, correct: 22 }, { topic: 'Sistema Financeiro Nacional', questions: 2, correct: 2 }] },
    ],
  };
}

test('vincula variantes ao mesmo assunto e evita cruzar matérias ou apelidos ambíguos', () => {
  const model = fixture();
  const index = buildStudyTopicIndex(model);
  assert.equal(index.resolve('bancos', '', 'sfn')?.topic.id, 'sfn');
  assert.equal(index.resolve('bancos', '', 'Credito')?.topic.id, 'credito');
  assert.equal(index.resolve('portugues', 'sfn', 'SFN'), null);
  assert.equal(index.resolve('bancos', 'assunto-apagado', 'SFN'), null);
  model.studyPlans[0].subjects[0].topics[1].aliases = ['SFN'];
  const ambiguous = buildStudyTopicIndex(model);
  assert.equal(ambiguous.resolve('bancos', '', 'SFN'), null);
  assert.equal(ambiguous.resolve('bancos', 'sfn', 'SFN')?.topic.id, 'sfn');
});

test('liga os registros por assunto e usa a amostra recente para sugerir uma ação', () => {
  const model = fixture();
  const index = buildStudyTopicIndex(model);
  const stage = { id: 'revisao', groupId: 'g1', subjectId: 'bancos', lessonTitle: 'SFN', dueDate: '2026-12-30' };
  const cards = [{ id: 'card1', subjectId: 'bancos', errorContext: { sessionId: 'aula', reviewGroupId: 'g1' } }];
  const evidence = collectStudyTopicEvidence(model, index, [stage], cards, '2026-12-31');
  const entry = index.byId.get('sfn');
  const detail = evidence.stats(entry);
  assert.equal(detail.all.questions, 42);
  assert.equal(detail.recent.correct, 24);
  assert.ok(topicAccuracy(detail.recent) < 70);
  assert.equal(detail.minutes, 35);
  assert.equal(detail.latest, '2026-12-30');
  assert.equal(detail.pending.length, 1);
  assert.equal(detail.errors[0].id, 'card1');
  assert.equal(evidence.stats(index.byId.get('credito')).all.questions, 1);
  assert.equal(chooseStudyTopicAction(index, evidence, [stage], 'bancos', 10).review.id, 'revisao');
  assert.equal(chooseStudyTopicAction(index, evidence, [], 'bancos', 45).entry.topic.id, 'sfn');
});

test('normaliza as fontes e conserva apenas URLs comuns de estudo', () => {
  const details = normalizeStudyTopicDetails({
    materialUrl: 'javascript:alert(1)',
    practiceUrl: 'https://questoes.grancursosonline.com.br/questoes?filtro=1',
    resume: ' Página 24 ',
    aliases: [' SFN ', 'sfn'],
  });
  assert.equal(details.materialUrl, undefined);
  assert.equal(details.practiceUrl, 'https://questoes.grancursosonline.com.br/questoes?filtro=1');
  assert.equal(details.resume, 'Página 24');
  assert.equal(details.aliases.join(','), 'SFN');
});
