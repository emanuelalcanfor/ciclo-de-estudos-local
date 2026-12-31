import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const client = readFileSync(new URL('../client/weekly-goal-history.js', import.meta.url), 'utf8');
const { recentWeeklyGoalHistory, weeklyGoalSuggestion } = runInNewContext(
  client + '\n({ recentWeeklyGoalHistory, weeklyGoalSuggestion })',
  {
    goalDurationLabel: String,
    addDaysToDateKey: (day, days) => {
      const date = new Date(day + 'T12:00:00Z');
      date.setUTCDate(date.getUTCDate() + days);
      return date.toISOString().slice(0, 10);
    },
    weeklyGoalForWeek: (changes, day) => changes.filter(change => change.week <= day).at(-1)?.minutes ?? null,
  },
);

test('histórico conserva metas anteriores e inclui semanas com meta e zero minutos', () => {
  const weeks = recentWeeklyGoalHistory('2026-12-27', new Map([['2026-12-27', 600], ['2026-12-06', 200]]), [
    { week: '2026-12-13', minutes: 300 },
    { week: '2026-12-20', minutes: 480 },
  ]);
  assert.equal(weeks.map(week => week.start).join(','), '2026-12-20,2026-12-13,2026-12-06');
  assert.equal(weeks.map(week => week.goal).join(','), '480,300,');
  assert.equal(weeks.map(week => week.studied).join(','), '0,0,200');
});

test('sugere uma subida moderada, com folga e uma amostra de pelo menos três semanas', () => {
  const weeks = [360, 390, 420].map(studied => ({ goal: 300, studied }));
  assert.equal(weeklyGoalSuggestion(weeks, 300).minutes, 330);
  assert.equal(weeklyGoalSuggestion(weeks, 390).minutes, undefined);
  assert.equal(weeklyGoalSuggestion(weeks.slice(0, 2), 300).minutes, undefined);
});

test('usa semanas com meta, inclui zeros e respeita o limite mínimo de duração', () => {
  const weeks = [{ goal: null, studied: 600 }, ...[0, 90, 120].map(studied => ({ goal: 300, studied }))];
  assert.equal(weeklyGoalSuggestion(weeks, 300).minutes, 75);
  assert.equal(weeklyGoalSuggestion(weeks, null).minutes, undefined);
  assert.equal(weeklyGoalSuggestion([0, 5, 5].map(studied => ({ goal: 300, studied })), 300).minutes, 15);
});
