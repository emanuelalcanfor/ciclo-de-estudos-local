function recentWeeklyGoalHistory(currentWeek, totals, changes, schedule) {
  const weeks = [];
  for (let back = 1; back <= 6; back++) {
    const start = addDaysToDateKey(currentWeek, -7 * back);
    const goal = weeklyGoalForWeek(changes, start, schedule);
    const studied = totals.get(start) || 0;
    if (goal !== null || studied > 0) {
      weeks.push({ start, end: addDaysToDateKey(start, 6), goal, studied });
    }
  }
  return weeks;
}

function weeklyGoalSuggestion(weeks, target) {
  if (target === null) return { message: 'Defina uma meta para receber sugestões de ajuste.' };
  const sample = weeks.filter(week => week.goal !== null).slice(0, 4);
  const count = sample.length;
  if (count < 3) return { message: 'A sugestão aparece a partir de três semanas encerradas com meta.' };
  const average = Math.round(sample.reduce((total, week) => total + week.studied, 0) / count);
  const reached = sample.filter(week => week.studied >= week.goal).length;
  const message = `Você atingiu a meta em ${reached} de ${count} semanas e estudou, em média, ${goalDurationLabel(average)} por semana.`;

  if (count - reached >= 3 && average > 0) {
    const minutes = Math.max(15, Math.round(average / 15) * 15);
    if (minutes < target) return { message, minutes, label: 'Reduzir a meta para' };
  }
  if (reached === count) {
    const modestIncrease = Math.ceil(target * 1.1 / 15) * 15;
    const minutes = Math.min(10080, modestIncrease, Math.floor(average / 15) * 15);
    if (minutes > target) return { message, minutes, label: 'Aumentar a meta para' };
  }
  return { message };
}

function openWeeklyGoalHistory(weeks, target, editGoal) {
  const suggestion = weeklyGoalSuggestion(weeks, target);
  const dateMarkup = (day, withYear) => {
    const [year, month, date] = day.split('-');
    return `<time datetime="${day}">${date}/${month}${withYear ? '/' + year : ''}</time>`;
  };
  const rows = weeks.map(({ start, end, goal, studied }) => {
    const status = goal === null ? 'Sem meta' : studied >= goal ? 'Cumprida' : 'Não cumprida';
    return `<tr>
      <td data-label="Período"><span>${dateMarkup(start, start.slice(0, 4) !== end.slice(0, 4))} a ${dateMarkup(end, true)}</span></td>
      <td data-label="Tempo estudado">${goalDurationLabel(studied)}</td>
      <td data-label="Meta da semana">${goal === null ? '—' : goalDurationLabel(goal)}</td>
      <td data-label="Resultado"><strong class="weekly-history-status">${status}</strong></td>
    </tr>`;
  }).join('');
  showReviewModal(`<h2 id="weeklyGoalHistoryTitle">Histórico da meta semanal</h2>
    <p class="weekly-history-intro">Até seis semanas encerradas, avaliadas pela meta de cada período.</p>
    <div class="weekly-history-layout">
      ${rows ? `<div class="weekly-history-table"><table class="data-table" aria-label="Metas das semanas encerradas">
        <thead><tr><th scope="col">Período</th><th scope="col">Tempo estudado</th><th scope="col">Meta da semana</th><th scope="col">Resultado</th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div>` : '<p class="weekly-history-empty">Ainda não há semanas encerradas com sessões ou metas.</p>'}
      <section class="weekly-history-suggestion" aria-labelledby="weeklyGoalSuggestionTitle">
        <h3 id="weeklyGoalSuggestionTitle">Sugestão de meta</h3>
        ${suggestion.minutes ? `<strong>${suggestion.label} ${goalDurationLabel(suggestion.minutes)} por semana</strong>` : ''}
        <p>${suggestion.message}</p>
        ${suggestion.minutes ? '<button class="secondary-btn" type="button" id="editSuggestedWeeklyGoal">Revisar sugestão</button>' : ''}
      </section>
    </div>`);
  const dialog = $('#reviewModalHost .review-modal');
  dialog.classList.add('weekly-history-dialog');
  dialog.setAttribute('aria-labelledby', 'weeklyGoalHistoryTitle');
  $('#editSuggestedWeeklyGoal')?.addEventListener('click', () => {
    closeReviewModal();
    editGoal(suggestion.minutes);
  });
}
