import { readFile } from 'node:fs/promises';

export async function prepareStudyCycle(study, required) {
  const css = await readFile('client/study-cycle.css', 'utf8');
  const replace = (needle, replacement) => { study = required(study, needle, replacement); };

  replace('</head>', () => '<style>\n' + css + '\n</style></head>');
  replace('title="Reinicia o acompanhamento do ciclo; permite opcionalmente excluir também todos os simulados"',
    'title="Reinicia o acompanhamento e as metas semanais, mantendo as matérias cadastradas"');
  replace('      let v394DashboardHeightObserver = null;\n', '');
  replace('        if (v394DashboardHeightObserver) { v394DashboardHeightObserver.disconnect(); v394DashboardHeightObserver = null; }\n', '');
  replace(/          \/\/ Composição visual: isola os dois cartões informativos[\s\S]*?          if \(currentCard && nextCard\) \{/,
    `          const currentCard = cycleGrid.querySelector('.current-card');
          const nextCard = cycleGrid.querySelector('.next-card');
          if (currentCard && nextCard && currentCard.parentElement === cycleGrid) {`);
  replace(/            \/\/ O título permanece fora da região rolável[\s\S]*?v394DashboardHeightObserver\.observe\(currentCard\);\n            \}\n          \}/,
    `          }
          const heading = sessionPanel.querySelector('.tracking-heading');
          heading?.classList.add('session-fixed-heading');
          const sessionBody = document.createElement('div');
          sessionBody.className = 'session-panel-scroll';
          sessionBody.setAttribute('role', 'region');
          sessionBody.setAttribute('aria-label', 'Campos para registrar sessão de estudo');
          sessionBody.tabIndex = 0;
          Array.from(sessionPanel.children).filter(child => child !== heading).forEach(child => sessionBody.appendChild(child));
          sessionPanel.appendChild(sessionBody);`);

  replace(/        const span = 360 \/ count;\n[\s\S]*?(?=        const svgStart = '<svg class="cycle-ring-graphic")/,
    `        const span = 2 * Math.PI / count;
        const polar = (radius, angle) => {
          const radians = angle - Math.PI / 2;
          return \`${'${(100 + radius * Math.cos(radians)).toFixed(4)}'} ${'${(100 + radius * Math.sin(radians)).toFixed(4)}'}\`;
        };
`);
  replace(/        const pieces = \[\];\n        for \(let i = 0; i < count; i \+= 1\) \{[\s\S]*?(?=          pieces.push\(`<path class="cycle-ring-segment)/,
    `        // Desloca os dois raios pela mesma distância perpendicular para obter cortes paralelos.
        const halfGap = Math.min(1.55, innerRadius * Math.sin(span / 2) * 0.16);
        const outerInset = Math.asin(halfGap / outerRadius);
        const innerInset = Math.asin(halfGap / innerRadius);
        const pieces = [];
        for (let i = 0; i < count; i += 1) {
          const start = i * span;
          const end = start + span;
          const outerStart = polar(outerRadius, start + outerInset);
          const outerEnd = polar(outerRadius, end - outerInset);
          const innerEnd = polar(innerRadius, end - innerInset);
          const innerStart = polar(innerRadius, start + innerInset);
          const path = \`M ${'${outerStart}'} A ${'${outerRadius}'} ${'${outerRadius}'} 0 0 1 ${'${outerEnd}'} L ${'${innerEnd}'} A ${'${innerRadius}'} ${'${innerRadius}'} 0 0 0 ${'${innerStart}'} Z\`;
`);

  replace(/      \$\('#newCycleBtn'\)\.addEventListener\('click', async \(\) => \{[\s\S]*?\n      \}\);/,
    `      $('#newCycleBtn').addEventListener('click', async () => {
        const hasStudyData = state.cycle.length || state.completedCycles !== 0 || state.history.length || state.reviews.length || state.subjects.some(subject => subject.lastStudiedAt || subject.progress);
        const hasWeeklyGoalData = state.weeklyGoalMinutes !== null || state.weeklyGoalChanges.length || state.weeklyGoalSchedule.length || state.weeklyGoalWeekday !== 0;
        if (!hasStudyData && !hasWeeklyGoalData) {
          return showToast('O acompanhamento do ciclo e as metas semanais já estão zerados.');
        }
        const confirmation = await confirmAction({
          title: 'Iniciar novo ciclo?',
          message: 'O acompanhamento da preparação ativa será reiniciado. As matérias cadastradas e suas configurações básicas continuarão disponíveis.',
          details: [
            'Serão apagados as etapas, o contador de ciclos, as sessões de estudo, as revisões e os pontos de parada e datas do último estudo.',
            'A meta semanal atual e todo o histórico de metas serão apagados.',
            'Serão preservados as matérias, os eventos do calendário programático, os concursos, os simulados e as preferências de revisão e de notificações.',
            'Exporte um backup antes de continuar caso queira guardar os registros do ciclo atual.'
          ],
          confirmLabel: 'Iniciar novo ciclo', danger: true
        });
        if (!confirmation.confirmed) return;
        rememberUndo('iniciar novo ciclo e limpar registros de estudo e metas');
        state.cycle = [];
        state.currentIndex = 0;
        state.completedCycles = 0;
        resetCurrentStepSessionGate();
        state.history = [];
        state.reviews = [];
        state.weeklyGoalMinutes = null;
        state.weeklyGoalChanges = [];
        state.weeklyGoalSchedule = [];
        state.weeklyGoalWeekday = 0;
        state.subjects.forEach(subject => { subject.progress = ''; subject.lastStudiedAt = null; });
        editingSessionId = null;
        if (!saveState()) return;
        renderAll();
        if ($('#calendarView')?.classList.contains('active')) renderCalendar();
        if ($('#reviewCalendarView')?.classList.contains('active')) renderReviewCalendarPage();
        showToast('Novo ciclo iniciado. Os registros de estudo e as metas semanais foram zerados.');
      });`);

  return study;
}
