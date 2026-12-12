import {
  MONTH_SHORT,
  TASK_COLORS,
  WEEKDAY_MONDAY_FIRST,
  WEEKDAY_SHORT,
  addDays,
  applyTaskCreate,
  applyTaskDelete,
  applyTaskUpdate,
  applyToggleCompletion,
  computeAnalytics,
  createStarterState,
  formatDisplayDate,
  formatScheduleLabel,
  getMonthRange,
  getTasksForDate,
  getWeekRange,
  getYearRange,
  isTaskCompletedOnDate,
  sanitizeState,
  shiftAnchorDate,
  toLocalDateStr
} from './tracker.mjs';
import { renderDonutPieChart, renderRadialRing, renderTrendBarChart } from './charts.mjs';

const STORAGE_KEY = 'day_manager_state_v1';
const THEME_KEY = 'day_manager_theme';

const appState = {
  tasks: [],
  completions: {},
  storageMode: 'local', // 'server' | 'local'
  todayDate: toLocalDateStr(),
  selectedDate: toLocalDateStr(),
  period: 'week', // 'week' | 'month' | 'year'
  anchorDate: toLocalDateStr(),
  selectedTaskId: 'all',
  monthSubView: 'matrix', // 'matrix' | 'calendar'
  formColor: TASK_COLORS[0],
  formScheduleType: 'daily',
  formDaysOfWeek: [1, 2, 3, 4, 5],
  editingTaskId: null
};

const els = {};

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.remove('hidden');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => {
    els.toast.classList.add('hidden');
  }, 2400);
}

function saveLocalCache() {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ tasks: appState.tasks, completions: appState.completions })
    );
  } catch {
    // Ignore storage quota errors
  }
}

async function apiRequest(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

async function loadInitialState() {
  try {
    const res = await fetch('/api/state', { headers: { Accept: 'application/json' } });
    const ct = res.headers.get('content-type') || '';
    if (!res.ok || !ct.includes('application/json')) {
      throw new Error('Static environment');
    }
    const data = await res.json();
    const clean = sanitizeState(data, appState.todayDate);
    appState.tasks = clean.tasks;
    appState.completions = clean.completions;
    appState.storageMode = 'server';
    saveLocalCache();
  } catch {
    appState.storageMode = 'local';
    const cached = localStorage.getItem(STORAGE_KEY);
    if (cached) {
      try {
        const clean = sanitizeState(JSON.parse(cached), appState.todayDate);
        appState.tasks = clean.tasks;
        appState.completions = clean.completions;
        return;
      } catch {
        // Fall through to starter state
      }
    }
    const starter = createStarterState(appState.todayDate);
    appState.tasks = starter.tasks;
    appState.completions = starter.completions;
    saveLocalCache();
  }
}

async function toggleCompletion(taskId, dateStr) {
  const currentDone = isTaskCompletedOnDate(appState.completions, taskId, dateStr);
  const nextDone = !currentDone;

  const next = applyToggleCompletion(
    { tasks: appState.tasks, completions: appState.completions },
    dateStr,
    taskId,
    nextDone
  );
  appState.tasks = next.tasks;
  appState.completions = next.completions;
  saveLocalCache();
  renderAll();

  if (appState.storageMode !== 'server') return;

  try {
    const res = await apiRequest('/api/toggle', {
      method: 'POST',
      body: JSON.stringify({ date: dateStr, taskId, completed: nextDone })
    });
    if (res.state) {
      appState.tasks = res.state.tasks;
      appState.completions = res.state.completions;
      saveLocalCache();
      renderAll();
    }
  } catch {
    appState.storageMode = 'local';
  }
}

async function markAllDoneForSelectedDate() {
  const dateStr = appState.selectedDate;
  const dayTasks = getTasksForDate(appState.tasks, appState.completions, dateStr);
  if (dayTasks.length === 0) {
    showToast('No tasks scheduled for this date.');
    return;
  }
  const pending = dayTasks.filter((t) => !isTaskCompletedOnDate(appState.completions, t.id, dateStr));
  if (pending.length === 0) {
    showToast('All tasks for this date are already completed!');
    return;
  }

  for (const t of pending) {
    await toggleCompletion(t.id, dateStr);
  }
  showToast(`Completed all ${dayTasks.length} tasks for ${formatDisplayDate(dateStr)}`);
}

function openTaskModal({ prefillTitle = '' } = {}) {
  appState.editingTaskId = null;
  els.editingTaskId.value = '';
  els.taskTitleInput.value = prefillTitle;
  els.taskCategoryInput.value = 'Study';
  appState.formColor = TASK_COLORS[appState.tasks.length % TASK_COLORS.length];
  appState.formScheduleType = 'daily';
  appState.formDaysOfWeek = [1, 2, 3, 4, 5];
  els.taskStartDateInput.value = appState.selectedDate;
  els.taskSpecificDateInput.value = appState.selectedDate;
  els.taskFormHeading.textContent = 'Add Task / Subject';
  els.submitTaskBtn.textContent = 'Add Task';
  renderFormControls();
  els.taskModal.classList.remove('hidden');
  els.taskTitleInput.focus();
}

function closeTaskModal() {
  els.taskModal.classList.add('hidden');
  appState.editingTaskId = null;
}

function startEditingTask(task) {
  appState.editingTaskId = task.id;
  els.editingTaskId.value = task.id;
  els.taskTitleInput.value = task.title;
  els.taskCategoryInput.value = task.category || 'General';
  appState.formColor = task.color || TASK_COLORS[0];
  appState.formScheduleType = task.scheduleType || 'daily';
  appState.formDaysOfWeek = Array.isArray(task.daysOfWeek) ? [...task.daysOfWeek] : [1, 2, 3, 4, 5];
  els.taskStartDateInput.value = task.startDate || appState.todayDate;
  els.taskSpecificDateInput.value = task.specificDate || appState.selectedDate;
  els.taskFormHeading.textContent = `Edit "${task.title}"`;
  els.submitTaskBtn.textContent = 'Save Changes';
  renderFormControls();
  els.taskModal.classList.remove('hidden');
  els.taskTitleInput.focus();
}

async function createTaskFromPayload(payload) {
  if (appState.storageMode === 'server') {
    try {
      const res = await apiRequest('/api/tasks', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      appState.tasks = res.state.tasks;
      appState.completions = res.state.completions;
      saveLocalCache();
      renderAll();
      return;
    } catch {
      appState.storageMode = 'local';
    }
  }
  const { state } = applyTaskCreate(
    { tasks: appState.tasks, completions: appState.completions },
    payload,
    appState.todayDate
  );
  appState.tasks = state.tasks;
  appState.completions = state.completions;
  saveLocalCache();
  renderAll();
}

async function handleQuickAdd(event) {
  event.preventDefault();
  const title = els.quickAddInput.value.trim();
  if (!title) return;
  try {
    await createTaskFromPayload({
      title,
      category: 'Daily',
      color: TASK_COLORS[appState.tasks.length % TASK_COLORS.length],
      scheduleType: 'daily',
      daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
      startDate: appState.selectedDate,
      specificDate: null
    });
    els.quickAddInput.value = '';
    showToast(`Added daily task "${title}"`);
  } catch (err) {
    showToast(err.message);
  }
}

async function handleTaskFormSubmit(event) {
  event.preventDefault();
  const title = els.taskTitleInput.value.trim();
  if (!title) {
    showToast('Please enter a task or subject name.');
    return;
  }
  const scheduleType = appState.formScheduleType;
  if (scheduleType === 'weekdays' && appState.formDaysOfWeek.length === 0) {
    showToast('Select at least one day of the week.');
    return;
  }

  const payload = {
    title,
    category: els.taskCategoryInput.value.trim() || 'General',
    color: appState.formColor,
    scheduleType,
    daysOfWeek: scheduleType === 'weekdays' ? [...appState.formDaysOfWeek] : [0, 1, 2, 3, 4, 5, 6],
    startDate: els.taskStartDateInput.value || appState.selectedDate,
    specificDate: scheduleType === 'specific_date' ? (els.taskSpecificDateInput.value || appState.selectedDate) : null
  };

  try {
    if (appState.editingTaskId) {
      if (appState.storageMode === 'server') {
        try {
          const res = await apiRequest(`/api/tasks/${encodeURIComponent(appState.editingTaskId)}`, {
            method: 'PATCH',
            body: JSON.stringify(payload)
          });
          appState.tasks = res.state.tasks;
          appState.completions = res.state.completions;
        } catch {
          appState.storageMode = 'local';
          const { state } = applyTaskUpdate(
            { tasks: appState.tasks, completions: appState.completions },
            appState.editingTaskId,
            payload,
            appState.todayDate
          );
          appState.tasks = state.tasks;
          appState.completions = state.completions;
        }
      } else {
        const { state } = applyTaskUpdate(
          { tasks: appState.tasks, completions: appState.completions },
          appState.editingTaskId,
          payload,
          appState.todayDate
        );
        appState.tasks = state.tasks;
        appState.completions = state.completions;
      }
      saveLocalCache();
      closeTaskModal();
      renderAll();
      showToast(`Updated "${title}"`);
    } else {
      await createTaskFromPayload(payload);
      closeTaskModal();
      showToast(`Added "${title}"`);
    }
  } catch (err) {
    showToast(err.message);
  }
}

async function deleteTask(task) {
  try {
    if (appState.storageMode === 'server') {
      try {
        const res = await apiRequest(`/api/tasks/${encodeURIComponent(task.id)}`, {
          method: 'DELETE'
        });
        appState.tasks = res.state.tasks;
        appState.completions = res.state.completions;
      } catch {
        appState.storageMode = 'local';
        const next = applyTaskDelete(
          { tasks: appState.tasks, completions: appState.completions },
          task.id
        );
        appState.tasks = next.tasks;
        appState.completions = next.completions;
      }
    } else {
      const next = applyTaskDelete(
        { tasks: appState.tasks, completions: appState.completions },
        task.id
      );
      appState.tasks = next.tasks;
      appState.completions = next.completions;
    }
    if (appState.selectedTaskId === task.id) {
      appState.selectedTaskId = 'all';
    }
    saveLocalCache();
    renderAll();
    showToast(`Deleted "${task.title}"`);
  } catch (err) {
    showToast(err.message);
  }
}

function renderFormControls() {
  els.colorPicker.innerHTML = TASK_COLORS.map(
    (c) => `
      <button
        type="button"
        class="swatch-btn ${appState.formColor === c ? 'is-selected' : ''}"
        style="background:${c}"
        data-color="${c}"
        aria-label="Color ${c}"
      ></button>
    `
  ).join('');

  els.scheduleTypeGroup.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.schedule === appState.formScheduleType);
  });

  els.weekdaysField.classList.toggle('hidden', appState.formScheduleType !== 'weekdays');
  els.startDateField.classList.toggle('hidden', appState.formScheduleType === 'specific_date');
  els.specificDateField.classList.toggle('hidden', appState.formScheduleType !== 'specific_date');

  els.weekdayCheckboxes.innerHTML = WEEKDAY_MONDAY_FIRST.map((wd) => {
    const active = appState.formDaysOfWeek.includes(wd.index);
    return `
      <button type="button" class="wd-pill ${active ? 'is-active' : ''}" data-wd="${wd.index}">
        ${wd.short}
      </button>
    `;
  }).join('');
}

function renderDailyChecklist() {
  const d = appState.selectedDate;
  const isToday = d === appState.todayDate;
  els.selectedDateLabel.textContent = isToday ? `Today · ${formatDisplayDate(d)}` : formatDisplayDate(d);
  els.selectedDateInput.value = d;

  const dayTasks = getTasksForDate(appState.tasks, appState.completions, d);
  const doneCount = dayTasks.filter((t) => isTaskCompletedOnDate(appState.completions, t.id, d)).length;
  const totalCount = dayTasks.length;
  const pct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;

  renderRadialRing(els.dailyRingHost, {
    percent: pct,
    label: `${pct}% completed`
  });

  els.dailyProgressText.textContent = `${doneCount} of ${totalCount} completed`;
  els.dailyProgressBar.style.width = `${pct}%`;

  if (totalCount === 0) {
    els.dailyStatusCaption.textContent = 'No tasks scheduled for this date';
  } else if (doneCount === totalCount) {
    els.dailyStatusCaption.textContent = 'All tasks done for this date!';
  } else {
    const left = totalCount - doneCount;
    els.dailyStatusCaption.textContent = `${left} ${left === 1 ? 'task' : 'tasks'} remaining to tick`;
  }

  // Topbar Today Badge
  const todayTasks = getTasksForDate(appState.tasks, appState.completions, appState.todayDate);
  const todayDone = todayTasks.filter((t) =>
    isTaskCompletedOnDate(appState.completions, t.id, appState.todayDate)
  ).length;
  els.todayBadge.textContent = `Today: ${todayDone}/${todayTasks.length}`;

  if (dayTasks.length === 0) {
    els.dailyTaskList.innerHTML = `
      <div class="empty-state">
        No tasks scheduled for ${escapeHtml(formatDisplayDate(d))}.<br />
        Type above to quick-add a daily task or click <strong>Options</strong>.
      </div>
    `;
    return;
  }

  els.dailyTaskList.innerHTML = dayTasks
    .map((task) => {
      const done = isTaskCompletedOnDate(appState.completions, task.id, d);
      return `
        <div class="check-item ${done ? 'is-done' : ''}" role="listitem">
          <button
            type="button"
            class="check-toggle-btn"
            data-toggle-task="${escapeHtml(task.id)}"
            aria-pressed="${done ? 'true' : 'false'}"
            aria-label="Mark ${escapeHtml(task.title)} done on ${escapeHtml(d)}"
          >${done ? '✓' : ''}</button>
          <span class="task-color-bar" style="background:${escapeHtml(task.color)}"></span>
          <div class="check-main" data-toggle-task="${escapeHtml(task.id)}">
            <span class="check-title">${escapeHtml(task.title)}</span>
            <span class="check-meta">${escapeHtml(task.category || 'General')} · ${escapeHtml(formatScheduleLabel(task))}</span>
          </div>
          <span class="check-badge">${done ? 'Done' : 'Pending'}</span>
        </div>
      `;
    })
    .join('');
}

function renderConfiguredTasks(periodAnalytics) {
  if (appState.tasks.length === 0) {
    els.configuredTasksList.innerHTML = `
      <div class="empty-state">No tasks configured yet. Add your first task or subject!</div>
    `;
    return;
  }

  const rateById = new Map(
    (periodAnalytics?.taskSharePie || []).map((s) => [s.taskId, s])
  );

  els.configuredTasksList.innerHTML = appState.tasks
    .map((task) => {
      const active = appState.selectedTaskId === task.id;
      const stats = rateById.get(task.id);
      const rate = stats ? stats.rate : 0;
      const doneLabel = stats ? `${stats.completed}/${stats.scheduled}` : '0/0';
      const startInfo =
        task.scheduleType === 'specific_date'
          ? task.specificDate
          : `from ${task.startDate}`;

      return `
        <div class="configured-item ${active ? 'is-selected' : ''}">
          <div class="configured-top">
            <div class="configured-main" data-select-task="${escapeHtml(task.id)}" title="Filter analytics to ${escapeHtml(task.title)}">
              <span class="dot-swatch" style="background:${escapeHtml(task.color)}"></span>
              <div class="configured-text">
                <span class="configured-title">${escapeHtml(task.title)}</span>
                <span class="configured-sub">${escapeHtml(formatScheduleLabel(task))} · ${escapeHtml(startInfo)}</span>
              </div>
            </div>
            <div class="configured-actions">
              <button type="button" class="icon-action" data-edit-task="${escapeHtml(task.id)}">Edit</button>
              <button type="button" class="icon-action is-delete" data-delete-task="${escapeHtml(task.id)}">Del</button>
            </div>
          </div>
          <div class="configured-bar-row">
            <div class="mini-track">
              <div class="mini-fill" style="width:${rate}%; background:${escapeHtml(task.color)}"></div>
            </div>
            <span>${rate}% (${doneLabel})</span>
          </div>
        </div>
      `;
    })
    .join('');
}

function renderFilterPills() {
  const pills = [
    `<button type="button" class="filter-pill ${appState.selectedTaskId === 'all' ? 'is-active' : ''}" data-filter-task="all">All Tasks</button>`
  ];
  for (const t of appState.tasks) {
    const active = appState.selectedTaskId === t.id;
    pills.push(`
      <button type="button" class="filter-pill ${active ? 'is-active' : ''}" data-filter-task="${escapeHtml(t.id)}">
        <span class="dot-swatch" style="background:${escapeHtml(t.color)}"></span>
        ${escapeHtml(t.title)}
      </button>
    `);
  }
  els.taskFilterPills.innerHTML = pills.join('');
}

function renderInsightsStrip(analytics, scopeLabel) {
  const chips = [];
  const { summary, taskSharePie, weekdayBreakdown } = analytics;

  if (appState.selectedTaskId === 'all' && taskSharePie.length > 0) {
    const withSched = taskSharePie.filter((t) => t.scheduled > 0);
    if (withSched.length > 0) {
      const top = [...withSched].sort((a, b) => b.rate - a.rate || b.completed - a.completed)[0];
      chips.push(`<span class="insight-chip">Top Subject: <strong>${escapeHtml(top.title)} (${top.rate}%)</strong></span>`);
    }
  }

  const activeWeekdays = weekdayBreakdown.filter((w) => w.scheduled > 0);
  if (activeWeekdays.length > 0) {
    const bestDay = [...activeWeekdays].sort((a, b) => b.rate - a.rate || b.completed - a.completed)[0];
    chips.push(`<span class="insight-chip">Strongest Day: <strong>${bestDay.label} (${bestDay.rate}%)</strong></span>`);
  }

  if (summary.totalScheduled > 0) {
    chips.push(
      `<span class="insight-chip">${escapeHtml(scopeLabel)} Consistency: <strong>${summary.completionRate}%</strong></span>`
    );
  }

  const todayTasks = getTasksForDate(appState.tasks, appState.completions, appState.todayDate);
  const todayPending = todayTasks.filter(
    (t) => !isTaskCompletedOnDate(appState.completions, t.id, appState.todayDate)
  ).length;
  if (todayTasks.length > 0) {
    chips.push(
      todayPending === 0
        ? `<span class="insight-chip">Today: <strong>All ${todayTasks.length} completed!</strong></span>`
        : `<span class="insight-chip">Today Left: <strong>${todayPending} ${todayPending === 1 ? 'task' : 'tasks'}</strong></span>`
    );
  }

  els.insightsStrip.innerHTML = chips.join('');
}

function renderTrendSection(analytics, periodNoun, scopeLabel) {
  const tg = analytics.tableGraph;
  const selectedTask =
    appState.selectedTaskId === 'all'
      ? null
      : appState.tasks.find((t) => t.id === appState.selectedTaskId);
  const accentColor = selectedTask ? selectedTask.color : 'var(--accent)';

  els.trendChartTitle.textContent = `${periodNoun} Continuity Trend`;

  if (tg.type === 'week') {
    els.trendChartSub.textContent = `Day-by-day completion % for ${scopeLabel}`;
    const bars = tg.totalsRow.map((day) => {
      const wd = WEEKDAY_SHORT[new Date(`${day.date}T12:00:00Z`).getUTCDay()];
      return {
        label: wd,
        rate: day.rate,
        isCurrent: day.date === appState.todayDate,
        detail:
          day.scheduled > 0
            ? `${day.date}: ${day.completed}/${day.scheduled} (${day.rate}%)`
            : `${day.date}: No scheduled tasks`
      };
    });
    renderTrendBarChart(els.trendChartContainer, { bars, accentColor });
    return;
  }

  if (tg.type === 'month') {
    els.trendChartSub.textContent = `Daily completion % across ${analytics.range.label} for ${scopeLabel}`;
    const bars = tg.dailyTotals.map((day) => ({
      label: String(Number(day.date.slice(8, 10))),
      rate: day.rate,
      isCurrent: day.date === appState.todayDate,
      detail:
        day.scheduled > 0
          ? `${day.date}: ${day.completed}/${day.scheduled} (${day.rate}%)`
          : `${day.date}: No scheduled tasks`
    }));
    renderTrendBarChart(els.trendChartContainer, { bars, accentColor });
    return;
  }

  // Year: 12 monthly bars
  els.trendChartSub.textContent = `Month-by-month completion % across ${analytics.range.label} for ${scopeLabel}`;
  const currentMonth = Number(appState.todayDate.slice(5, 7));
  const currentYear = Number(appState.todayDate.slice(0, 4));
  const bars = tg.monthTotals.map((m) => ({
    label: m.shortName,
    rate: m.rate,
    isCurrent: analytics.range.year === currentYear && m.month === currentMonth,
    detail:
      m.scheduled > 0
        ? `${m.shortName}: ${m.done}/${m.scheduled} (${m.rate}%)`
        : `${m.shortName}: No scheduled tasks`
  }));
  renderTrendBarChart(els.trendChartContainer, { bars, accentColor });
}

function renderAnalytics() {
  if (
    appState.selectedTaskId !== 'all' &&
    !appState.tasks.some((t) => t.id === appState.selectedTaskId)
  ) {
    appState.selectedTaskId = 'all';
  }

  renderFilterPills();

  els.periodTabs.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.period === appState.period);
  });

  const analytics = computeAnalytics({
    tasks: appState.tasks,
    completions: appState.completions,
    period: appState.period,
    anchorDate: appState.anchorDate,
    selectedTaskId: appState.selectedTaskId,
    todayDate: appState.todayDate
  });

  // Update sidebar configured tasks with live completion bars
  renderConfiguredTasks(analytics);

  els.periodRangeLabel.textContent = analytics.range.label;

  const { summary } = analytics;
  els.kpiRate.textContent = `${summary.completionRate}%`;
  els.kpiRateSub.textContent = `${summary.totalCompleted} done of ${summary.totalScheduled} scheduled`;
  els.kpiCounts.textContent = `${summary.totalCompleted} / ${summary.totalMissed}`;
  els.kpiUpcomingSub.textContent = `${summary.totalUpcoming} upcoming scheduled`;
  els.kpiStreak.textContent = `${summary.currentStreak} ${summary.currentStreak === 1 ? 'day' : 'days'}`;
  els.kpiBestStreak.textContent = `Best streak: ${summary.bestStreak} ${summary.bestStreak === 1 ? 'day' : 'days'}`;
  els.kpiPerfect.textContent = `${summary.perfectDays}`;
  els.kpiActiveDays.textContent = `${summary.activeDays} active days in period`;
  els.streakBadge.textContent = `Streak: ${summary.currentStreak}d`;

  const selectedTask =
    appState.selectedTaskId === 'all'
      ? null
      : appState.tasks.find((t) => t.id === appState.selectedTaskId);

  const periodNoun =
    appState.period === 'week' ? 'Weekly' : appState.period === 'month' ? 'Monthly' : 'Yearly';
  const scopeLabel = selectedTask ? selectedTask.title : 'All Tasks';

  els.analyticsScopeTitle.textContent = `${scopeLabel} · ${periodNoun} Overview`;
  renderInsightsStrip(analytics, scopeLabel);

  // Pie Chart 1: Continuity Pie
  els.continuityPieSub.textContent = `${periodNoun} continuity for ${scopeLabel} (${summary.totalUpcoming} upcoming)`;
  renderDonutPieChart(els.continuityPieContainer, {
    slices: analytics.continuityPie.slices,
    centerValue: `${summary.completionRate}%`,
    centerLabel: `${periodNoun} Rate`,
    emptyText: 'No scheduled tasks evaluated in this period yet'
  });

  // Pie Chart 2: Task Distribution or Weekday Consistency
  if (appState.selectedTaskId === 'all') {
    els.secondaryPieTitle.textContent = 'Task Distribution Pie Chart';
    els.secondaryPieSub.textContent = `Completed share across tasks (${periodNoun.toLowerCase()})`;
    const totalDone = analytics.taskSharePie.reduce((acc, s) => acc + s.completed, 0);
    const taskSlices = analytics.taskSharePie.map((s) => ({
      key: s.taskId,
      label: s.title,
      value: s.completed,
      percent: s.sharePercent,
      color: s.color
    }));
    renderDonutPieChart(els.secondaryPieContainer, {
      slices: taskSlices,
      centerValue: `${totalDone}`,
      centerLabel: 'Total Done',
      emptyText: 'Tick checkboxes to see task share breakdown'
    });
  } else {
    els.secondaryPieTitle.textContent = `${scopeLabel} · Weekday Pie Chart`;
    els.secondaryPieSub.textContent = `Completed sessions by day of week (${periodNoun.toLowerCase()})`;
    const wdColors = ['#4f46e5', '#0ea5e9', '#10b981', '#14b8a6', '#f59e0b', '#ec4899', '#8b5cf6'];
    const totalWd = analytics.weekdayBreakdown.reduce((acc, w) => acc + w.completed, 0);
    const wdSlices = analytics.weekdayBreakdown.map((w, idx) => ({
      key: String(w.index),
      label: w.short,
      value: w.completed,
      percent: totalWd > 0 ? Math.round((w.completed / totalWd) * 100) : 0,
      color: wdColors[idx % wdColors.length]
    }));
    renderDonutPieChart(els.secondaryPieContainer, {
      slices: wdSlices,
      centerValue: `${totalWd}`,
      centerLabel: 'Done Days',
      emptyText: `Tick "${scopeLabel}" on any day to see weekday consistency`
    });
  }

  renderTrendSection(analytics, periodNoun, scopeLabel);
  renderTableGraph(analytics, periodNoun, scopeLabel);
}

function renderCellGlyph(status) {
  if (status === 'done') return '✓';
  if (status === 'missed') return '✕';
  if (status === 'upcoming') return '·';
  return '–';
}

function renderInlineBar(rate, color = 'var(--accent)') {
  const safeRate = Math.max(0, Math.min(100, rate || 0));
  return `
    <div class="inline-bar-wrap">
      <div class="inline-bar-track">
        <div class="inline-bar-fill" style="width:${safeRate}%; background:${escapeHtml(color)}"></div>
      </div>
      <span class="inline-bar-pct">${safeRate}%</span>
    </div>
  `;
}

function renderTableGraph(analytics, periodNoun, scopeLabel) {
  els.tableGraphTitle.textContent = `${periodNoun} Consistency Table Graph`;
  els.monthViewToggle.classList.toggle('hidden', analytics.period !== 'month');
  els.monthViewToggle.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.monthView === appState.monthSubView);
  });

  const tg = analytics.tableGraph;

  if (tg.rows.length === 0) {
    els.tableGraphSub.textContent = `No tasks to display for ${scopeLabel}`;
    els.tableGraphContainer.innerHTML = `
      <div class="empty-state">Add a task in the left panel to populate the ${periodNoun.toLowerCase()} consistency table graph.</div>
    `;
    return;
  }

  if (tg.type === 'week') {
    els.tableGraphSub.textContent = 'Click any day cell (past or today) to toggle completion directly';
    const headerDays = tg.dates
      .map((d) => {
        const wd = WEEKDAY_SHORT[new Date(`${d}T12:00:00Z`).getUTCDay()];
        const dayNum = Number(d.slice(8, 10));
        const isToday = d === appState.todayDate;
        return `<th class="${isToday ? 'is-today-col' : ''}">${wd}<br /><small>${dayNum}</small></th>`;
      })
      .join('');

    const bodyRows = tg.rows
      .map((row) => {
        const dayCells = row.cells
          .map((cell) => {
            const disabled = cell.status === 'unscheduled' && cell.date > appState.todayDate;
            return `
              <td>
                <button
                  type="button"
                  class="cell-btn status-${cell.status}"
                  data-table-toggle="${escapeHtml(row.taskId)}|${escapeHtml(cell.date)}"
                  title="${escapeHtml(row.title)} on ${escapeHtml(cell.date)}: ${cell.status}"
                  ${disabled ? 'disabled' : ''}
                >${renderCellGlyph(cell.status)}</button>
              </td>
            `;
          })
          .join('');
        return `
          <tr>
            <td class="col-task">
              <div class="task-row-label">
                <span class="dot-swatch" style="background:${escapeHtml(row.color)}"></span>
                <span>${escapeHtml(row.title)}</span>
              </div>
            </td>
            ${dayCells}
            <td><strong>${row.done}/${row.scheduled}</strong></td>
            <td class="col-bar">${renderInlineBar(row.rate, row.color)}</td>
          </tr>
        `;
      })
      .join('');

    const totalsCells = tg.totalsRow
      .map((day) => `<td>${day.scheduled > 0 ? `${day.completed}/${day.scheduled}` : '–'}</td>`)
      .join('');

    els.tableGraphContainer.innerHTML = `
      <div class="table-scroll">
        <table class="consistency-table">
          <thead>
            <tr>
              <th class="col-task">Task / Subject</th>
              ${headerDays}
              <th>Done</th>
              <th class="col-bar">Consistency</th>
            </tr>
          </thead>
          <tbody>
            ${bodyRows}
            <tr class="totals-row">
              <td class="col-task">Daily Total</td>
              ${totalsCells}
              <td>${analytics.summary.totalCompleted}/${analytics.summary.totalScheduled}</td>
              <td class="col-bar">${renderInlineBar(analytics.summary.completionRate, 'var(--done)')}</td>
            </tr>
          </tbody>
        </table>
      </div>
    `;
    return;
  }

  if (tg.type === 'month') {
    if (appState.monthSubView === 'calendar') {
      els.tableGraphSub.textContent = 'Monthly calendar table — click any date to view or tick its checklist';
      const headCols = WEEKDAY_MONDAY_FIRST.map((w) => `<th>${w.short}</th>`).join('');
      const weeksHtml = tg.calendarWeeks
        .map((week) => {
          const tds = week
            .map((day) => {
              if (!day) return `<td class="cal-day-cell is-empty"></td>`;
              const dayNum = Number(day.date.slice(8, 10));
              const isToday = day.date === appState.todayDate;
              let lvlClass = '';
              if (day.scheduled > 0) {
                if (day.rate === 100) lvlClass = 'lvl-high';
                else if (day.rate > 0) lvlClass = 'lvl-mid';
                else lvlClass = 'lvl-low';
              }
              const statText =
                day.scheduled > 0
                  ? `${day.completed}/${day.scheduled} (${day.rate}%)`
                  : day.upcoming > 0
                    ? `${day.upcoming} planned`
                    : 'Off';
              return `
                <td class="cal-day-cell ${lvlClass} ${isToday ? 'is-today' : ''}" data-jump-date="${escapeHtml(day.date)}">
                  <div class="cal-day-top">
                    <span>${dayNum}</span>
                    ${isToday ? '<span>Today</span>' : ''}
                  </div>
                  <div class="cal-day-stat">${statText}</div>
                </td>
              `;
            })
            .join('');
          return `<tr>${tds}</tr>`;
        })
        .join('');

      els.tableGraphContainer.innerHTML = `
        <div class="table-scroll">
          <table class="calendar-table">
            <thead><tr>${headCols}</tr></thead>
            <tbody>${weeksHtml}</tbody>
          </table>
        </div>
      `;
      return;
    }

    els.tableGraphSub.textContent = 'Full month day-by-day matrix — click any cell to toggle completion';
    const dayHeaders = tg.dates
      .map((d) => {
        const dayNum = Number(d.slice(8, 10));
        const isToday = d === appState.todayDate;
        return `<th class="${isToday ? 'is-today-col' : ''}">${dayNum}</th>`;
      })
      .join('');

    const rowsHtml = tg.rows
      .map((row) => {
        const cellsHtml = row.cells
          .map(
            (c) => `
              <td>
                <button
                  type="button"
                  class="cell-btn matrix-cell-btn status-${c.status}"
                  data-table-toggle="${escapeHtml(row.taskId)}|${escapeHtml(c.date)}"
                  title="${escapeHtml(row.title)} · ${escapeHtml(c.date)} (${c.status})"
                >${renderCellGlyph(c.status)}</button>
              </td>
            `
          )
          .join('');
        return `
          <tr>
            <td class="col-task">
              <div class="task-row-label">
                <span class="dot-swatch" style="background:${escapeHtml(row.color)}"></span>
                <span>${escapeHtml(row.title)}</span>
              </div>
            </td>
            ${cellsHtml}
            <td><strong>${row.done}/${row.scheduled}</strong></td>
            <td class="col-bar">${renderInlineBar(row.rate, row.color)}</td>
          </tr>
        `;
      })
      .join('');

    const footerCells = tg.dailyTotals
      .map((day) => `<td>${day.scheduled > 0 ? day.completed : '·'}</td>`)
      .join('');

    els.tableGraphContainer.innerHTML = `
      <div class="table-scroll">
        <table class="consistency-table matrix-table">
          <thead>
            <tr>
              <th class="col-task">Task / Day</th>
              ${dayHeaders}
              <th>Done</th>
              <th class="col-bar">Consistency</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
            <tr class="totals-row">
              <td class="col-task">Daily Done</td>
              ${footerCells}
              <td>${analytics.summary.totalCompleted}/${analytics.summary.totalScheduled}</td>
              <td class="col-bar">${renderInlineBar(analytics.summary.completionRate, 'var(--done)')}</td>
            </tr>
          </tbody>
        </table>
      </div>
    `;
    return;
  }

  // Yearly Table Graph + 365-Day Continuity Heatmap with Month Headers
  els.tableGraphSub.textContent = '12-month consistency table (click a month to zoom in) + 365-day continuity grid';
  const monthHeaders = tg.months.map((m) => `<th>${m.shortName}</th>`).join('');
  const yearRowsHtml = tg.rows
    .map((row) => {
      const mCells = row.months
        .map((m) => {
          let lvl = 'lvl-none';
          if (m.rate !== null) {
            if (m.rate >= 80) lvl = 'lvl-high';
            else if (m.rate >= 45) lvl = 'lvl-mid';
            else lvl = 'lvl-low';
          }
          return `
            <td>
              <button
                type="button"
                class="year-month-cell ${lvl}"
                data-zoom-month="${escapeHtml(m.start)}"
                title="${escapeHtml(row.title)} in ${m.shortName}: ${m.done}/${m.scheduled}"
              >
                <span>${m.rate !== null ? `${m.rate}%` : '–'}</span>
                <small>${m.scheduled > 0 ? `${m.done}/${m.scheduled}` : ''}</small>
              </button>
            </td>
          `;
        })
        .join('');
      return `
        <tr>
          <td class="col-task">
            <div class="task-row-label">
              <span class="dot-swatch" style="background:${escapeHtml(row.color)}"></span>
              <span>${escapeHtml(row.title)}</span>
            </div>
          </td>
          ${mCells}
          <td><strong>${row.done}/${row.scheduled}</strong></td>
          <td class="col-bar">${renderInlineBar(row.rate, row.color)}</td>
        </tr>
      `;
    })
    .join('');

  const monthTotalsCells = tg.monthTotals
    .map((m) => `<td>${m.rate !== null ? `${m.rate}%` : '–'}</td>`)
    .join('');

  // Month label headers across heatmap weeks
  let lastMonthSeen = -1;
  const heatmapMonthHeaders = tg.heatmapWeeks
    .map((week) => {
      const firstValid = week.find(Boolean);
      if (!firstValid) return '<th></th>';
      const mIdx = Number(firstValid.date.slice(5, 7)) - 1;
      if (mIdx !== lastMonthSeen) {
        lastMonthSeen = mIdx;
        return `<th class="heatmap-month-head">${MONTH_SHORT[mIdx]}</th>`;
      }
      return '<th></th>';
    })
    .join('');

  const heatmapRowsHtml = WEEKDAY_MONDAY_FIRST.map((wd, wdIdx) => {
    const label = wdIdx % 2 === 0 ? wd.short : '';
    const cells = tg.heatmapWeeks
      .map((week) => {
        const cell = week[wdIdx];
        if (!cell) return `<td><div class="heat-cell is-blank"></div></td>`;
        let cls = '';
        if (cell.isFuture && cell.completed === 0) {
          cls = 'heat-future';
        } else if (cell.scheduled > 0) {
          if (cell.rate === 100) cls = 'heat-3';
          else if (cell.rate >= 50) cls = 'heat-2';
          else if (cell.rate > 0) cls = 'heat-1';
          else cls = 'heat-0';
        }
        const tip =
          cell.scheduled > 0
            ? `${cell.date}: ${cell.completed}/${cell.scheduled} (${cell.rate}%)`
            : `${cell.date}: No scheduled tasks`;
        return `
          <td>
            <button
              type="button"
              class="heat-cell ${cls}"
              data-jump-date="${escapeHtml(cell.date)}"
              title="${escapeHtml(tip)}"
              aria-label="${escapeHtml(tip)}"
            ></button>
          </td>
        `;
      })
      .join('');
    return `<tr><td class="heatmap-wd-label">${label}</td>${cells}</tr>`;
  }).join('');

  els.tableGraphContainer.innerHTML = `
    <div class="table-scroll">
      <table class="consistency-table">
        <thead>
          <tr>
            <th class="col-task">Task / Month</th>
            ${monthHeaders}
            <th>Total</th>
            <th class="col-bar">Yearly Rate</th>
          </tr>
        </thead>
        <tbody>
          ${yearRowsHtml}
          <tr class="totals-row">
            <td class="col-task">Overall</td>
            ${monthTotalsCells}
            <td>${analytics.summary.totalCompleted}/${analytics.summary.totalScheduled}</td>
            <td class="col-bar">${renderInlineBar(analytics.summary.completionRate, 'var(--done)')}</td>
          </tr>
        </tbody>
      </table>
    </div>

    <div class="heatmap-section">
      <div class="heatmap-head">
        <h4>${escapeHtml(analytics.range.label)} Daily Continuity Grid (${escapeHtml(scopeLabel)})</h4>
        <div class="legend-inline">
          <span class="legend-chip"><i class="heat-cell heat-0"></i> 0%</span>
          <span class="legend-chip"><i class="heat-cell heat-1"></i> 1–49%</span>
          <span class="legend-chip"><i class="heat-cell heat-2"></i> 50–99%</span>
          <span class="legend-chip"><i class="heat-cell heat-3"></i> 100%</span>
        </div>
      </div>
      <div class="heatmap-grid-wrap">
        <table class="heatmap-table">
          <thead><tr><th></th>${heatmapMonthHeaders}</tr></thead>
          <tbody>${heatmapRowsHtml}</tbody>
        </table>
      </div>
    </div>
  `;
}

function renderAll() {
  renderDailyChecklist();
  renderAnalytics();
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  els.themeIcon.textContent = theme === 'dark' ? '☀' : '☾';
  localStorage.setItem(THEME_KEY, theme);
}

function bindEvents() {
  els.prevDateBtn.addEventListener('click', () => {
    appState.selectedDate = addDays(appState.selectedDate, -1);
    appState.anchorDate = appState.selectedDate;
    renderAll();
  });
  els.nextDateBtn.addEventListener('click', () => {
    appState.selectedDate = addDays(appState.selectedDate, 1);
    appState.anchorDate = appState.selectedDate;
    renderAll();
  });
  els.jumpTodayBtn.addEventListener('click', () => {
    appState.todayDate = toLocalDateStr();
    appState.selectedDate = appState.todayDate;
    appState.anchorDate = appState.todayDate;
    renderAll();
  });
  els.markAllDoneBtn.addEventListener('click', markAllDoneForSelectedDate);

  els.selectedDateInput.addEventListener('change', (e) => {
    if (!e.target.value) return;
    appState.selectedDate = e.target.value;
    appState.anchorDate = e.target.value;
    renderAll();
  });

  els.dailyTaskList.addEventListener('click', (e) => {
    const target = e.target.closest('[data-toggle-task]');
    if (!target) return;
    toggleCompletion(target.dataset.toggleTask, appState.selectedDate);
  });

  // Quick Add & Modal triggers
  els.quickAddForm.addEventListener('submit', handleQuickAdd);
  els.openAddTaskBtn.addEventListener('click', () => openTaskModal());
  els.sidebarAddBtn.addEventListener('click', () => openTaskModal());
  els.openCustomTaskBtn.addEventListener('click', () => {
    openTaskModal({ prefillTitle: els.quickAddInput.value.trim() });
  });
  els.closeTaskModalBtn.addEventListener('click', closeTaskModal);
  els.cancelEditBtn.addEventListener('click', closeTaskModal);
  els.taskModal.addEventListener('click', (e) => {
    if (e.target === els.taskModal) closeTaskModal();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeTaskModal();
      els.resetModal.classList.add('hidden');
    }
  });

  // Task Modal Form interactions
  els.colorPicker.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-color]');
    if (!btn) return;
    appState.formColor = btn.dataset.color;
    renderFormControls();
  });

  els.scheduleTypeGroup.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-schedule]');
    if (!btn) return;
    appState.formScheduleType = btn.dataset.schedule;
    renderFormControls();
  });

  els.weekdayCheckboxes.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-wd]');
    if (!btn) return;
    const wd = Number(btn.dataset.wd);
    const idx = appState.formDaysOfWeek.indexOf(wd);
    if (idx === -1) appState.formDaysOfWeek.push(wd);
    else appState.formDaysOfWeek.splice(idx, 1);
    renderFormControls();
  });

  els.startDateField.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-start-preset]');
    if (!btn) return;
    const preset = btn.dataset.startPreset;
    const base = appState.selectedDate;
    if (preset === 'today') els.taskStartDateInput.value = appState.todayDate;
    else if (preset === 'week') els.taskStartDateInput.value = getWeekRange(base).start;
    else if (preset === 'month') els.taskStartDateInput.value = getMonthRange(base).start;
    else if (preset === 'year') els.taskStartDateInput.value = getYearRange(base).start;
  });

  els.taskForm.addEventListener('submit', handleTaskFormSubmit);

  // Configured tasks list actions
  els.configuredTasksList.addEventListener('click', (e) => {
    const selectEl = e.target.closest('[data-select-task]');
    if (selectEl) {
      const id = selectEl.dataset.selectTask;
      appState.selectedTaskId = appState.selectedTaskId === id ? 'all' : id;
      renderAll();
      return;
    }
    const editBtn = e.target.closest('[data-edit-task]');
    if (editBtn) {
      const task = appState.tasks.find((t) => t.id === editBtn.dataset.editTask);
      if (task) startEditingTask(task);
      return;
    }
    const delBtn = e.target.closest('[data-delete-task]');
    if (delBtn) {
      const task = appState.tasks.find((t) => t.id === delBtn.dataset.deleteTask);
      if (task) deleteTask(task);
    }
  });

  // Analytics controls
  els.taskFilterPills.addEventListener('click', (e) => {
    const pill = e.target.closest('[data-filter-task]');
    if (!pill) return;
    appState.selectedTaskId = pill.dataset.filterTask;
    renderAll();
  });

  els.periodTabs.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-period]');
    if (!btn) return;
    appState.period = btn.dataset.period;
    renderAnalytics();
  });

  els.prevPeriodBtn.addEventListener('click', () => {
    appState.anchorDate = shiftAnchorDate(appState.period, appState.anchorDate, -1);
    renderAnalytics();
  });

  els.nextPeriodBtn.addEventListener('click', () => {
    appState.anchorDate = shiftAnchorDate(appState.period, appState.anchorDate, 1);
    renderAnalytics();
  });

  els.currentPeriodBtn.addEventListener('click', () => {
    appState.todayDate = toLocalDateStr();
    appState.anchorDate = appState.todayDate;
    renderAnalytics();
  });

  els.monthViewToggle.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-month-view]');
    if (!btn) return;
    appState.monthSubView = btn.dataset.monthView;
    renderAnalytics();
  });

  els.tableGraphContainer.addEventListener('click', (e) => {
    const toggleBtn = e.target.closest('[data-table-toggle]');
    if (toggleBtn) {
      const [taskId, dateStr] = toggleBtn.dataset.tableToggle.split('|');
      toggleCompletion(taskId, dateStr);
      return;
    }
    const jumpEl = e.target.closest('[data-jump-date]');
    if (jumpEl) {
      appState.selectedDate = jumpEl.dataset.jumpDate;
      renderDailyChecklist();
      showToast(`Selected ${formatDisplayDate(appState.selectedDate)} in Daily Checklist`);
      return;
    }
    const zoomBtn = e.target.closest('[data-zoom-month]');
    if (zoomBtn) {
      appState.period = 'month';
      appState.anchorDate = zoomBtn.dataset.zoomMonth;
      renderAnalytics();
    }
  });

  els.themeToggle.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    applyTheme(next);
  });

  els.exportBtn.addEventListener('click', () => {
    const blob = new Blob(
      [JSON.stringify({ tasks: appState.tasks, completions: appState.completions }, null, 2)],
      { type: 'application/json' }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `day-manager-backup-${appState.todayDate}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Exported JSON backup');
  });

  els.importInput.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      let saved = sanitizeState(parsed, appState.todayDate);
      if (appState.storageMode === 'server') {
        try {
          saved = await apiRequest('/api/state', {
            method: 'PUT',
            body: JSON.stringify(saved)
          });
        } catch {
          appState.storageMode = 'local';
        }
      }
      appState.tasks = saved.tasks;
      appState.completions = saved.completions;
      appState.selectedTaskId = 'all';
      saveLocalCache();
      renderAll();
      showToast('Imported backup successfully');
    } catch (err) {
      showToast(`Import failed: ${err.message}`);
    } finally {
      els.importInput.value = '';
    }
  });

  els.clearDataBtn.addEventListener('click', () => {
    els.resetModal.classList.remove('hidden');
  });
  els.resetCancelBtn.addEventListener('click', () => {
    els.resetModal.classList.add('hidden');
  });
  els.resetModal.addEventListener('click', (e) => {
    if (e.target === els.resetModal) els.resetModal.classList.add('hidden');
  });

  const performReset = async (mode) => {
    try {
      let nextState =
        mode === 'empty' ? { tasks: [], completions: {} } : createStarterState(appState.todayDate);
      if (appState.storageMode === 'server') {
        try {
          const res = await apiRequest('/api/reset', {
            method: 'POST',
            body: JSON.stringify({ mode })
          });
          nextState = res.state;
        } catch {
          appState.storageMode = 'local';
        }
      }
      appState.tasks = nextState.tasks;
      appState.completions = nextState.completions;
      appState.selectedTaskId = 'all';
      closeTaskModal();
      saveLocalCache();
      renderAll();
      els.resetModal.classList.add('hidden');
      showToast(mode === 'empty' ? 'Cleared all tasks' : 'Loaded English & Maths starter example');
    } catch (err) {
      showToast(err.message);
    }
  };

  els.resetEmptyBtn.addEventListener('click', () => performReset('empty'));
  els.resetStarterBtn.addEventListener('click', () => performReset('starter'));
}

async function init() {
  const ids = [
    'todayBadge', 'streakBadge', 'openAddTaskBtn', 'exportBtn', 'importInput',
    'clearDataBtn', 'themeToggle', 'themeIcon', 'jumpTodayBtn', 'markAllDoneBtn',
    'prevDateBtn', 'nextDateBtn', 'selectedDateLabel', 'selectedDateInput',
    'dailyRingHost', 'dailyProgressText', 'dailyStatusCaption', 'dailyProgressBar',
    'quickAddForm', 'quickAddInput', 'openCustomTaskBtn', 'dailyTaskList',
    'sidebarAddBtn', 'configuredTasksList', 'analyticsScopeTitle', 'taskFilterPills',
    'periodTabs', 'prevPeriodBtn', 'nextPeriodBtn', 'currentPeriodBtn',
    'periodRangeLabel', 'insightsStrip', 'kpiRate', 'kpiRateSub', 'kpiCounts',
    'kpiUpcomingSub', 'kpiStreak', 'kpiBestStreak', 'kpiPerfect', 'kpiActiveDays',
    'continuityPieSub', 'continuityPieContainer', 'secondaryPieTitle',
    'secondaryPieSub', 'secondaryPieContainer', 'trendChartTitle', 'trendChartSub',
    'trendChartContainer', 'tableGraphTitle', 'tableGraphSub', 'monthViewToggle',
    'tableGraphContainer', 'taskModal', 'closeTaskModalBtn', 'taskFormHeading',
    'cancelEditBtn', 'taskForm', 'editingTaskId', 'taskTitleInput',
    'taskCategoryInput', 'colorPicker', 'scheduleTypeGroup', 'weekdaysField',
    'weekdayCheckboxes', 'startDateField', 'taskStartDateInput',
    'specificDateField', 'taskSpecificDateInput', 'submitTaskBtn', 'resetModal',
    'resetEmptyBtn', 'resetStarterBtn', 'resetCancelBtn', 'toast'
  ];
  for (const id of ids) {
    els[id] = document.getElementById(id);
  }

  const savedTheme = localStorage.getItem(THEME_KEY) || 'light';
  applyTheme(savedTheme);

  els.taskStartDateInput.value = appState.selectedDate;
  els.taskSpecificDateInput.value = appState.selectedDate;

  bindEvents();
  await loadInitialState();
  renderAll();
}

init();
