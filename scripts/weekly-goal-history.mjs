import { readFile } from 'node:fs/promises';

export async function prepareWeeklyGoalHistory(study, required) {
  const [client, css] = await Promise.all([
    readFile('client/weekly-goal-history.js', 'utf8'),
    readFile('client/weekly-goal-history.css', 'utf8'),
  ]);
  const replace = (needle, replacement) => { study = required(study, needle, replacement); };
  const button = '<button type="button" class="secondary-btn" id="weeklyHistoryBtn" aria-haspopup="dialog">Ver histórico</button>';

  replace('      function renderWeeklyGoalPanel() {', () => client + '\n      function renderWeeklyGoalPanel() {');
  replace('</head>', () => '<style>\n' + css + '\n</style></head>');
  replace(/        const previousWeeks = \[\];\n[\s\S]*?(?=        if \(target === null\) \{)/,
    '        const previousWeeks = recentWeeklyGoalHistory(currentWeek, totals, changes, state.weeklyGoalSchedule);\n');
  replace('<span class="week-goal-invite-note">(Metas de estudo são opcionais)</span>',
    '<span class="week-goal-invite-note">(Metas de estudo são opcionais)</span>' + '${previousWeeks.length ? \'' + button + '\' : \'\'}');
  replace('<button type="button" class="ghost-btn" id="weeklyHistoryBtn" aria-expanded="false" aria-controls="weeklyHistoryContent">Histórico</button>', button);
  replace('            ${historyMarkup}\n', '');
  replace(/        const historyButton = host.querySelector\('#weeklyHistoryBtn'\);[\s\S]*?          const proposed = target === null \? 600 : target;/,
    '        const editGoal = (proposed = target ?? 600) => {');
  replace("        if (target !== null) host.querySelector('#clearWeeklyGoalBtn').onclick=()=>{",
    `        host.querySelector('#setWeeklyGoalBtn').onclick = () => editGoal();
        host.querySelector('#weeklyHistoryBtn')?.addEventListener('click', () => openWeeklyGoalHistory(previousWeeks, target, editGoal));
        if (target !== null) host.querySelector('#clearWeeklyGoalBtn').onclick=()=>{`);

  return study;
}
