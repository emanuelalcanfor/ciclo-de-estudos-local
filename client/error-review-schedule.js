let notebookScheduleCache;

function notebookSchedule() {
  if (notebookScheduleCache?.source === state.reviews) return notebookScheduleCache;
  notebookScheduleCache = {
    source: state.reviews,
    next: new Map(visiblePendingReviews().map(stage => [stage.groupId, stage])),
  };
  return notebookScheduleCache;
}

function reviewStagesForCard(card) {
  const stage = notebookSchedule().next.get(card.errorContext?.reviewGroupId);
  return stage && !card.errorContext.reviewedStages.includes(stage.id) ? stage : null;
}

function notebookDueDate(card) {
  return reviewStagesForCard(card)?.dueDate || '';
}

function errorCardIsDue(card) {
  const due = notebookDueDate(card);
  return !!due && due <= dateKey();
}

function appendStudyReviewSequence({ subject, day, sessionId, title, links = [], intervals, notebookOnly = false }) {
  const existing = !notebookOnly && sessionId ? state.reviews.filter(stage =>
    stage.notebookOnly && stage.sourceSessionId === sessionId && stage.subjectId === subject.id) : [];
  // A programação manual pode assumir a sequência automática antes de qualquer uso.
  const candidate = existing[0]?.groupId;
  const pristine = candidate && existing.every(stage => stage.groupId === candidate && !stage.completedAt &&
    !stage.progressUpdatedAt && !stage.progressLocation && !stage.progressPage && !stage.progressQuestion &&
    !stage.links?.length && !stage.linkProgress?.length);
  const rated = pristine && errorNotebookDeck().cards.some(card =>
    card.errorContext?.reviewGroupId === candidate && card.errorContext.reviewedStages.length);
  const reuse = pristine && !rated ? candidate : '';
  const groupId = reuse || uid();
  const retainedReviews = reuse ? state.reviews.filter(stage => stage.groupId !== reuse) : state.reviews;
  const stableLinks = links.map(link => ({ ...link, id: link.id || uid() }));
  const planTopicId = state.history.find(session => session.id === sessionId)?.planTopicId;
  state.reviews = [...retainedReviews, ...intervals.map(days => ({
    id: (reuse ? existing.find(stage => stage.intervalDays === days)?.id : '') || uid(), groupId, subjectId: subject.id, subjectName: subject.name, lessonTitle: title,
    links: stableLinks.map(link => ({ ...link })), dueDate: addDaysToDateKey(day, days),
    intervalDays: days, sourceSessionId: sessionId || '', sequenceStartDate: day,
    completedAt: null, ...(planTopicId ? { planTopicId } : {}), ...(notebookOnly ? { notebookOnly: true } : {}),
  }))];
  return groupId;
}

function bindErrorCardSchedule(card, previous, requestedGroup) {
  const context = card.errorContext;
  const subject = subjectById(card.subjectId);
  if (!context || !subject) return;
  const groups = new Map();
  for (const stage of state.reviews) {
    if (stage.subjectId !== subject.id || (!notebookSchedule().next.has(stage.groupId) && stage.groupId !== previous?.reviewGroupId)) continue;
    const sameSession = context.sessionId && stage.sourceSessionId === context.sessionId;
    const sameStandaloneDay = !context.sessionId && !stage.sourceSessionId && stage.notebookOnly && stage.sequenceStartDate === context.studiedOn;
    if (stage.groupId === requestedGroup || sameSession || sameStandaloneDay) groups.set(stage.groupId, stage);
  }
  const namesake = [...groups.values()].filter(stage => context.topic && stage.lessonTitle === context.topic && !stage.notebookOnly);
  const groupId = groups.get(requestedGroup)?.groupId ||
    (groups.size === 1 ? groups.keys().next().value : null) ||
    (namesake.length === 1 ? namesake[0].groupId : null) ||
    [...groups.values()].find(stage => stage.notebookOnly)?.groupId ||
    appendStudyReviewSequence({
      subject, day: context.studiedOn, sessionId: context.sessionId,
      title: 'Caderno de erros', intervals: state.reviewIntervals, notebookOnly: true,
    });
  context.reviewGroupId = groupId;
  context.reviewedStages = groupId === previous?.reviewGroupId ? previous.reviewedStages : [];
}

function migrateErrorNotebookSchedule(deck) {
  const previousCards = deck?.cards;
  if (!previousCards?.some(card => !card.errorContext?.reviewGroupId && subjectById(card.subjectId))) return;
  const previousReviews = state.reviews;
  rememberUndo('vincular o caderno às revisões');
  deck.cards = previousCards.map(card => {
    if (card.errorContext?.reviewGroupId || !subjectById(card.subjectId)) return card;
    const origin = { studiedOn: notebookDate(card.createdAt) || dateKey(), ...card.errorContext };
    origin.studiedOn ||= notebookDate(card.createdAt) || dateKey();
    const entry = { ...card, errorContext: normalizeErrorContext(origin) };
    bindErrorCardSchedule(entry);
    return entry;
  });
  if (saveState()) return;
  state.reviews = previousReviews;
  deck.cards = previousCards;
}

function notebookCardsForStage(stage) {
  return (v451DeckById(ERROR_NOTEBOOK_ID)?.cards || []).filter(card =>
    reviewStagesForCard(card)?.id === stage.id);
}
