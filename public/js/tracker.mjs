/**
 * Core date, schedule, consistency, pie-chart, and table-graph calculations
 * for Day Manager. Pure ES module shared by browser UI, Node server, and tests.
 */

export const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const WEEKDAY_MONDAY_FIRST = [
  { index: 1, short: 'Mon', label: 'Monday' },
  { index: 2, short: 'Tue', label: 'Tuesday' },
  { index: 3, short: 'Wed', label: 'Wednesday' },
  { index: 4, short: 'Thu', label: 'Thursday' },
  { index: 5, short: 'Fri', label: 'Friday' },
  { index: 6, short: 'Sat', label: 'Saturday' },
  { index: 0, short: 'Sun', label: 'Sunday' }
];

export const MONTH_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
];

export const MONTH_FULL = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

export const TASK_COLORS = [
  '#4f46e5', // Indigo
  '#0ea5e9', // Sky
  '#10b981', // Emerald
  '#f59e0b', // Amber
  '#ec4899', // Pink
  '#8b5cf6', // Violet
  '#14b8a6', // Teal
  '#ef4444'  // Rose
];

/**
 * Formats a local Date instance as YYYY-MM-DD.
 * @param {Date} date
 * @returns {string}
 */
export function toLocalDateStr(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Parses YYYY-MM-DD into { year, month, day } (1-indexed month/day).
 * @param {string} dateStr
 * @returns {{ year: number, month: number, day: number }}
 */
export function parseDateParts(dateStr) {
  if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    throw new Error(`Invalid YYYY-MM-DD date string: ${dateStr}`);
  }
  const [year, month, day] = dateStr.split('-').map(Number);
  return { year, month, day };
}

/**
 * Formats UTC date parts back to YYYY-MM-DD.
 * @param {Date} utcDate
 * @returns {string}
 */
function formatUtcDate(utcDate) {
  const y = utcDate.getUTCFullYear();
  const m = String(utcDate.getUTCMonth() + 1).padStart(2, '0');
  const d = String(utcDate.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Creates a UTC midnight Date for safe calendar arithmetic without DST drift.
 * @param {string} dateStr
 * @returns {Date}
 */
function toUtcDate(dateStr) {
  const { year, month, day } = parseDateParts(dateStr);
  return new Date(Date.UTC(year, month - 1, day));
}

/**
 * Adds deltaDays to a YYYY-MM-DD string.
 * @param {string} dateStr
 * @param {number} deltaDays
 * @returns {string}
 */
export function addDays(dateStr, deltaDays) {
  const dt = toUtcDate(dateStr);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return formatUtcDate(dt);
}

/**
 * Returns day of week (0 = Sun .. 6 = Sat) for YYYY-MM-DD.
 * @param {string} dateStr
 * @returns {number}
 */
export function getWeekday(dateStr) {
  return toUtcDate(dateStr).getUTCDay();
}

/**
 * Returns number of days in a given (year, 1-indexed month).
 * @param {number} year
 * @param {number} month
 * @returns {number}
 */
export function getDaysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * Returns Monday-based day index (0 = Mon .. 6 = Sun).
 * @param {string} dateStr
 * @returns {number}
 */
export function getMondayBasedDayIndex(dateStr) {
  return (getWeekday(dateStr) + 6) % 7;
}

/**
 * Generates an inclusive array of YYYY-MM-DD strings from startDate to endDate.
 * @param {string} startDate
 * @param {string} endDate
 * @returns {string[]}
 */
export function enumerateDates(startDate, endDate) {
  const dates = [];
  let cursor = startDate;
  while (cursor <= endDate) {
    dates.push(cursor);
    cursor = addDays(cursor, 1);
  }
  return dates;
}

/**
 * Formats a human-readable date label like "Sat, Dec 12, 2026".
 * @param {string} dateStr
 * @returns {string}
 */
export function formatDisplayDate(dateStr) {
  const { year, month, day } = parseDateParts(dateStr);
  const wd = WEEKDAY_SHORT[getWeekday(dateStr)];
  return `${wd}, ${MONTH_SHORT[month - 1]} ${day}, ${year}`;
}

/**
 * Returns the Monday-Sunday week range containing anchorDateStr.
 * @param {string} anchorDateStr
 */
export function getWeekRange(anchorDateStr) {
  const mondayOffset = getMondayBasedDayIndex(anchorDateStr);
  const start = addDays(anchorDateStr, -mondayOffset);
  const end = addDays(start, 6);
  const dates = enumerateDates(start, end);
  const sParts = parseDateParts(start);
  const eParts = parseDateParts(end);
  const label =
    sParts.year === eParts.year
      ? `${MONTH_SHORT[sParts.month - 1]} ${sParts.day} – ${MONTH_SHORT[eParts.month - 1]} ${eParts.day}, ${eParts.year}`
      : `${MONTH_SHORT[sParts.month - 1]} ${sParts.day}, ${sParts.year} – ${MONTH_SHORT[eParts.month - 1]} ${eParts.day}, ${eParts.year}`;
  return { start, end, dates, label };
}

/**
 * Returns the full month range containing anchorDateStr.
 * @param {string} anchorDateStr
 */
export function getMonthRange(anchorDateStr) {
  const { year, month } = parseDateParts(anchorDateStr);
  const totalDays = getDaysInMonth(year, month);
  const mm = String(month).padStart(2, '0');
  const start = `${year}-${mm}-01`;
  const end = `${year}-${mm}-${String(totalDays).padStart(2, '0')}`;
  const dates = enumerateDates(start, end);
  const label = `${MONTH_FULL[month - 1]} ${year}`;
  return { start, end, dates, year, month, totalDays, label };
}

/**
 * Returns the full calendar year range containing anchorDateStr.
 * @param {string} anchorDateStr
 */
export function getYearRange(anchorDateStr) {
  const { year } = parseDateParts(anchorDateStr);
  const start = `${year}-01-01`;
  const end = `${year}-12-31`;
  const dates = enumerateDates(start, end);
  const months = Array.from({ length: 12 }, (_, idx) => {
    const m = idx + 1;
    const mm = String(m).padStart(2, '0');
    const days = getDaysInMonth(year, m);
    const mStart = `${year}-${mm}-01`;
    const mEnd = `${year}-${mm}-${String(days).padStart(2, '0')}`;
    return {
      month: m,
      shortName: MONTH_SHORT[idx],
      fullName: MONTH_FULL[idx],
      start: mStart,
      end: mEnd,
      dates: enumerateDates(mStart, mEnd)
    };
  });
  return { start, end, dates, year, months, label: String(year) };
}

/**
 * Shifts an anchor date forward or backward by 1 period unit.
 * @param {'week'|'month'|'year'} period
 * @param {string} anchorDateStr
 * @param {number} delta
 * @returns {string}
 */
export function shiftAnchorDate(period, anchorDateStr, delta) {
  if (period === 'week') {
    return addDays(anchorDateStr, delta * 7);
  }
  const { year, month, day } = parseDateParts(anchorDateStr);
  if (period === 'month') {
    const totalMonths = year * 12 + (month - 1) + delta;
    const nextYear = Math.floor(totalMonths / 12);
    const nextMonth = ((totalMonths % 12) + 12) % 12 + 1;
    const clampedDay = Math.min(day, getDaysInMonth(nextYear, nextMonth));
    return `${nextYear}-${String(nextMonth).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
  }
  const nextYear = year + delta;
  const clampedDay = Math.min(day, getDaysInMonth(nextYear, month));
  return `${nextYear}-${String(month).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

/**
 * Determines whether a task is scheduled on dateStr based on its recurrence rule.
 * @param {object} task
 * @param {string} dateStr
 * @returns {boolean}
 */
export function isTaskScheduledOnDate(task, dateStr) {
  if (!task || !dateStr) return false;
  if (task.scheduleType === 'specific_date') {
    return task.specificDate === dateStr;
  }
  const start = task.startDate || '1970-01-01';
  if (dateStr < start) return false;
  if (task.scheduleType === 'weekdays') {
    const days = Array.isArray(task.daysOfWeek) ? task.daysOfWeek : [];
    return days.includes(getWeekday(dateStr));
  }
  // 'daily'
  return true;
}

/**
 * Checks whether a task was completed on dateStr.
 * @param {Record<string, string[]>} completions
 * @param {string} taskId
 * @param {string} dateStr
 * @returns {boolean}
 */
export function isTaskCompletedOnDate(completions, taskId, dateStr) {
  const list = completions?.[dateStr];
  return Array.isArray(list) && list.includes(taskId);
}

/**
 * Returns tasks relevant for a specific date (scheduled or already completed on that date).
 * @param {Array} tasks
 * @param {Record<string, string[]>} completions
 * @param {string} dateStr
 * @returns {Array}
 */
export function getTasksForDate(tasks, completions, dateStr) {
  return tasks.filter(
    (task) => isTaskScheduledOnDate(task, dateStr) || isTaskCompletedOnDate(completions, task.id, dateStr)
  );
}

/**
 * Returns a human-readable summary of a task's schedule.
 * @param {object} task
 * @returns {string}
 */
export function formatScheduleLabel(task) {
  if (task.scheduleType === 'specific_date') {
    return `Only ${task.specificDate || ''}`.trim();
  }
  if (task.scheduleType === 'weekdays') {
    const days = Array.isArray(task.daysOfWeek) ? task.daysOfWeek : [];
    if (days.length === 7) return 'Every day';
    const sorted = WEEKDAY_MONDAY_FIRST.filter((d) => days.includes(d.index)).map((d) => d.short);
    if (sorted.length === 5 && !days.includes(0) && !days.includes(6)) return 'Mon–Fri';
    if (sorted.length === 2 && days.includes(0) && days.includes(6)) return 'Weekends';
    return sorted.length ? sorted.join(', ') : 'No days selected';
  }
  return 'Every day';
}

/**
 * Evaluates cell state for a single (task, dateStr).
 * @returns {'done'|'missed'|'upcoming'|'unscheduled'}
 */
export function getTaskCellStatus(task, completions, dateStr, todayDate) {
  const done = isTaskCompletedOnDate(completions, task.id, dateStr);
  if (done) return 'done';
  const scheduled = isTaskScheduledOnDate(task, dateStr);
  if (!scheduled) return 'unscheduled';
  if (dateStr > todayDate) return 'upcoming';
  return 'missed';
}

/**
 * Computes current and best streak across all scheduled dates up to todayDate.
 * If taskFilterId === 'all', a day counts toward streak when >=1 task was scheduled
 * and ALL scheduled tasks for that day were completed.
 * If a specific task is selected, a day counts when that task was scheduled and completed.
 * @param {Array} tasks
 * @param {Record<string, string[]>} completions
 * @param {string} selectedTaskId
 * @param {string} todayDate
 */
export function computeStreaks(tasks, completions, selectedTaskId, todayDate) {
  const activeTasks = selectedTaskId === 'all'
    ? tasks
    : tasks.filter((t) => t.id === selectedTaskId);

  if (activeTasks.length === 0) {
    return { currentStreak: 0, bestStreak: 0 };
  }

  // Determine earliest relevant date
  let earliest = todayDate;
  for (const t of activeTasks) {
    const candidate = t.scheduleType === 'specific_date' ? t.specificDate : t.startDate;
    if (candidate && candidate < earliest) earliest = candidate;
  }
  for (const d of Object.keys(completions || {})) {
    if (d < earliest) earliest = d;
  }

  // Cap scan window at 3 years for safety
  const minAllowed = addDays(todayDate, -1095);
  if (earliest < minAllowed) earliest = minAllowed;

  const dates = enumerateDates(earliest, todayDate);
  let bestStreak = 0;
  let running = 0;

  // Track day-by-day outcomes for scheduled days
  const scheduledDays = [];
  for (const d of dates) {
    const dayTasks = activeTasks.filter(
      (t) => isTaskScheduledOnDate(t, d) || isTaskCompletedOnDate(completions, t.id, d)
    );
    if (dayTasks.length === 0) continue;

    const allDone = dayTasks.every((t) => isTaskCompletedOnDate(completions, t.id, d));
    scheduledDays.push({ date: d, allDone });

    if (allDone) {
      running += 1;
      if (running > bestStreak) bestStreak = running;
    } else {
      running = 0;
    }
  }

  // Current streak: if today is scheduled and not done yet, allow streak ending yesterday
  let currentStreak = 0;
  let idx = scheduledDays.length - 1;
  if (idx >= 0 && scheduledDays[idx].date === todayDate && !scheduledDays[idx].allDone) {
    idx -= 1;
  }
  while (idx >= 0 && scheduledDays[idx].allDone) {
    currentStreak += 1;
    idx -= 1;
  }

  return { currentStreak, bestStreak };
}

/**
 * Computes comprehensive analytics for Weekly, Monthly, or Yearly period.
 */
export function computeAnalytics({
  tasks,
  completions,
  period,
  anchorDate,
  selectedTaskId = 'all',
  todayDate = toLocalDateStr()
}) {
  const range =
    period === 'week'
      ? getWeekRange(anchorDate)
      : period === 'month'
        ? getMonthRange(anchorDate)
        : getYearRange(anchorDate);

  const filteredTasks =
    selectedTaskId === 'all' ? tasks : tasks.filter((t) => t.id === selectedTaskId);

  let totalScheduled = 0;
  let totalCompleted = 0;
  let totalUpcoming = 0;
  let activeDays = 0;
  let perfectDays = 0;
  let elapsedScheduledDays = 0;

  // Per-task accumulator
  const taskStatsMap = new Map();
  for (const t of tasks) {
    taskStatsMap.set(t.id, {
      taskId: t.id,
      title: t.title,
      color: t.color,
      category: t.category || 'General',
      completed: 0,
      scheduled: 0,
      upcoming: 0,
      missed: 0,
      rate: 0
    });
  }

  // Weekday breakdown (Mon..Sun)
  const weekdayMap = new Map(
    WEEKDAY_MONDAY_FIRST.map((w) => [
      w.index,
      { index: w.index, short: w.short, label: w.label, completed: 0, scheduled: 0, rate: 0 }
    ])
  );

  // Daily breakdown cache for table graphs & heatmaps
  const dailySummary = new Map();

  for (const d of range.dates) {
    let dayScheduled = 0;
    let dayCompleted = 0;
    let dayUpcoming = 0;

    // Update all tasks map for task-share pie even if filtered
    for (const t of tasks) {
      const status = getTaskCellStatus(t, completions, d, todayDate);
      const entry = taskStatsMap.get(t.id);
      if (status === 'done') {
        entry.completed += 1;
        entry.scheduled += 1;
      } else if (status === 'missed') {
        entry.scheduled += 1;
        entry.missed += 1;
      } else if (status === 'upcoming') {
        entry.upcoming += 1;
      }
    }

    for (const t of filteredTasks) {
      const status = getTaskCellStatus(t, completions, d, todayDate);
      if (status === 'done') {
        dayCompleted += 1;
        dayScheduled += 1;
        const wd = weekdayMap.get(getWeekday(d));
        wd.completed += 1;
        wd.scheduled += 1;
      } else if (status === 'missed') {
        dayScheduled += 1;
        const wd = weekdayMap.get(getWeekday(d));
        wd.scheduled += 1;
      } else if (status === 'upcoming') {
        dayUpcoming += 1;
      }
    }

    totalScheduled += dayScheduled;
    totalCompleted += dayCompleted;
    totalUpcoming += dayUpcoming;

    if (dayCompleted > 0) activeDays += 1;
    if (dayScheduled > 0) {
      elapsedScheduledDays += 1;
      if (dayCompleted === dayScheduled) perfectDays += 1;
    }

    dailySummary.set(d, {
      date: d,
      completed: dayCompleted,
      scheduled: dayScheduled,
      upcoming: dayUpcoming,
      rate: dayScheduled > 0 ? Math.round((dayCompleted / dayScheduled) * 100) : null
    });
  }

  for (const entry of taskStatsMap.values()) {
    entry.rate = entry.scheduled > 0 ? Math.round((entry.completed / entry.scheduled) * 100) : 0;
  }
  for (const wd of weekdayMap.values()) {
    wd.rate = wd.scheduled > 0 ? Math.round((wd.completed / wd.scheduled) * 100) : 0;
  }

  const totalMissed = Math.max(0, totalScheduled - totalCompleted);
  const completionRate =
    totalScheduled > 0 ? Math.round((totalCompleted / totalScheduled) * 100) : 0;

  // Continuity Pie Data (Completed vs Missed)
  const continuityPie = {
    totalEvaluated: totalScheduled,
    totalUpcoming,
    completionRate,
    slices: [
      {
        key: 'completed',
        label: 'Completed',
        value: totalCompleted,
        percent: totalScheduled > 0 ? Math.round((totalCompleted / totalScheduled) * 100) : 0,
        color: '#10b981'
      },
      {
        key: 'missed',
        label: 'Missed',
        value: totalMissed,
        percent: totalScheduled > 0 ? Math.round((totalMissed / totalScheduled) * 100) : 0,
        color: '#f43f5e'
      }
    ]
  };

  // Task Share Pie Data
  const totalCompletedAcrossAllTasks = Array.from(taskStatsMap.values()).reduce(
    (sum, s) => sum + s.completed,
    0
  );
  const taskSharePie = Array.from(taskStatsMap.values()).map((s) => ({
    ...s,
    sharePercent:
      totalCompletedAcrossAllTasks > 0
        ? Math.round((s.completed / totalCompletedAcrossAllTasks) * 100)
        : 0
  }));

  const streaks = computeStreaks(tasks, completions, selectedTaskId, todayDate);

  // Build Table Graph data tailored to period
  let tableGraph;
  if (period === 'week') {
    tableGraph = buildWeeklyTableGraph(filteredTasks, completions, range, dailySummary, todayDate);
  } else if (period === 'month') {
    tableGraph = buildMonthlyTableGraph(filteredTasks, completions, range, dailySummary, todayDate);
  } else {
    tableGraph = buildYearlyTableGraph(filteredTasks, completions, range, dailySummary, todayDate);
  }

  return {
    period,
    range,
    selectedTaskId,
    summary: {
      totalScheduled,
      totalCompleted,
      totalMissed,
      totalUpcoming,
      completionRate,
      activeDays,
      perfectDays,
      elapsedScheduledDays,
      currentStreak: streaks.currentStreak,
      bestStreak: streaks.bestStreak
    },
    continuityPie,
    taskSharePie,
    weekdayBreakdown: Array.from(weekdayMap.values()),
    tableGraph
  };
}

function buildWeeklyTableGraph(tasks, completions, range, dailySummary, todayDate) {
  const rows = tasks.map((task) => {
    let done = 0;
    let scheduled = 0;
    const cells = range.dates.map((dateStr) => {
      const status = getTaskCellStatus(task, completions, dateStr, todayDate);
      if (status === 'done') {
        done += 1;
        scheduled += 1;
      } else if (status === 'missed') {
        scheduled += 1;
      }
      return { date: dateStr, status };
    });
    return {
      taskId: task.id,
      title: task.title,
      color: task.color,
      scheduleLabel: formatScheduleLabel(task),
      cells,
      done,
      scheduled,
      rate: scheduled > 0 ? Math.round((done / scheduled) * 100) : 0
    };
  });

  const totalsRow = range.dates.map((d) => dailySummary.get(d));
  return {
    type: 'week',
    dates: range.dates,
    rows,
    totalsRow
  };
}

function buildMonthlyTableGraph(tasks, completions, range, dailySummary, todayDate) {
  const rows = tasks.map((task) => {
    let done = 0;
    let scheduled = 0;
    const cells = range.dates.map((dateStr) => {
      const status = getTaskCellStatus(task, completions, dateStr, todayDate);
      if (status === 'done') {
        done += 1;
        scheduled += 1;
      } else if (status === 'missed') {
        scheduled += 1;
      }
      return {
        date: dateStr,
        day: Number(dateStr.slice(8, 10)),
        status
      };
    });
    return {
      taskId: task.id,
      title: task.title,
      color: task.color,
      scheduleLabel: formatScheduleLabel(task),
      cells,
      done,
      scheduled,
      rate: scheduled > 0 ? Math.round((done / scheduled) * 100) : 0
    };
  });

  // Calendar grid (Mon..Sun rows)
  const firstMondayOffset = getMondayBasedDayIndex(range.start);
  const calendarCells = [];
  for (let i = 0; i < firstMondayOffset; i++) {
    calendarCells.push(null);
  }
  for (const d of range.dates) {
    calendarCells.push(dailySummary.get(d));
  }
  while (calendarCells.length % 7 !== 0) {
    calendarCells.push(null);
  }
  const calendarWeeks = [];
  for (let i = 0; i < calendarCells.length; i += 7) {
    calendarWeeks.push(calendarCells.slice(i, i + 7));
  }

  return {
    type: 'month',
    dates: range.dates,
    rows,
    dailyTotals: range.dates.map((d) => dailySummary.get(d)),
    calendarWeeks
  };
}

function buildYearlyTableGraph(tasks, completions, range, dailySummary, todayDate) {
  const rows = tasks.map((task) => {
    let yearDone = 0;
    let yearScheduled = 0;
    const months = range.months.map((m) => {
      let done = 0;
      let scheduled = 0;
      for (const dateStr of m.dates) {
        const status = getTaskCellStatus(task, completions, dateStr, todayDate);
        if (status === 'done') {
          done += 1;
          scheduled += 1;
        } else if (status === 'missed') {
          scheduled += 1;
        }
      }
      yearDone += done;
      yearScheduled += scheduled;
      return {
        month: m.month,
        shortName: m.shortName,
        start: m.start,
        done,
        scheduled,
        rate: scheduled > 0 ? Math.round((done / scheduled) * 100) : null
      };
    });

    return {
      taskId: task.id,
      title: task.title,
      color: task.color,
      scheduleLabel: formatScheduleLabel(task),
      months,
      done: yearDone,
      scheduled: yearScheduled,
      rate: yearScheduled > 0 ? Math.round((yearDone / yearScheduled) * 100) : 0
    };
  });

  // Monthly totals row
  const monthTotals = range.months.map((m) => {
    let done = 0;
    let scheduled = 0;
    for (const dateStr of m.dates) {
      const day = dailySummary.get(dateStr);
      done += day.completed;
      scheduled += day.scheduled;
    }
    return {
      month: m.month,
      shortName: m.shortName,
      start: m.start,
      done,
      scheduled,
      rate: scheduled > 0 ? Math.round((done / scheduled) * 100) : null
    };
  });

  // 53-week x 7-day heatmap table
  const leadingEmpty = getMondayBasedDayIndex(range.start);
  const flatCells = [];
  for (let i = 0; i < leadingEmpty; i++) {
    flatCells.push(null);
  }
  for (const dateStr of range.dates) {
    const info = dailySummary.get(dateStr);
    const isFuture = dateStr > todayDate;
    flatCells.push({
      ...info,
      isFuture
    });
  }
  while (flatCells.length % 7 !== 0) {
    flatCells.push(null);
  }
  const heatmapWeeks = [];
  for (let i = 0; i < flatCells.length; i += 7) {
    heatmapWeeks.push(flatCells.slice(i, i + 7));
  }

  return {
    type: 'year',
    months: range.months.map((m) => ({ month: m.month, shortName: m.shortName, start: m.start })),
    rows,
    monthTotals,
    heatmapWeeks
  };
}

/**
 * Generates clean starter data featuring the user's English & Maths example,
 * starting at the beginning of the current week so graphs immediately demonstrate continuity.
 * @param {string} todayDate
 */
export function createStarterState(todayDate = toLocalDateStr()) {
  const week = getWeekRange(todayDate);
  const startOfWeek = week.start;
  const tasks = [
    {
      id: 'task_english',
      title: 'English',
      category: 'Study',
      color: '#4f46e5',
      scheduleType: 'daily',
      daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
      specificDate: null,
      startDate: startOfWeek
    },
    {
      id: 'task_maths',
      title: 'Maths',
      category: 'Study',
      color: '#0ea5e9',
      scheduleType: 'daily',
      daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
      specificDate: null,
      startDate: startOfWeek
    }
  ];

  // Pre-fill earlier days of this week (leaving today unticked so user can check it off!)
  const completions = {};
  week.dates.forEach((d, idx) => {
    if (d >= todayDate) return;
    const completed = [];
    if (idx !== 3) completed.push('task_english');
    if (idx !== 2) completed.push('task_maths');
    if (completed.length > 0) completions[d] = completed;
  });

  return { tasks, completions };
}

/**
 * Validates and normalizes a single task object.
 */
export function sanitizeTask(input, fallbackIndex = 0, today = toLocalDateStr()) {
  const title = typeof input?.title === 'string' ? input.title.trim() : '';
  if (!title) {
    throw new Error('Task title is required');
  }
  const scheduleType = ['daily', 'weekdays', 'specific_date'].includes(input.scheduleType)
    ? input.scheduleType
    : 'daily';
  const startDate =
    typeof input.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.startDate)
      ? input.startDate
      : today;
  const specificDate =
    scheduleType === 'specific_date'
      ? (typeof input.specificDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.specificDate)
          ? input.specificDate
          : startDate)
      : null;
  const daysOfWeek =
    scheduleType === 'weekdays' && Array.isArray(input.daysOfWeek)
      ? [...new Set(input.daysOfWeek.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6))]
      : [0, 1, 2, 3, 4, 5, 6];

  if (scheduleType === 'weekdays' && daysOfWeek.length === 0) {
    throw new Error('Select at least one weekday');
  }

  return {
    id:
      typeof input.id === 'string' && input.id.trim()
        ? input.id.trim()
        : `task_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    title: title.slice(0, 80),
    category:
      typeof input.category === 'string' && input.category.trim()
        ? input.category.trim().slice(0, 32)
        : 'General',
    color:
      typeof input.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(input.color)
        ? input.color
        : TASK_COLORS[fallbackIndex % TASK_COLORS.length],
    scheduleType,
    daysOfWeek,
    specificDate,
    startDate
  };
}

/**
 * Validates and normalizes a full { tasks, completions } state object.
 */
export function sanitizeState(raw, today = toLocalDateStr()) {
  const tasks = Array.isArray(raw?.tasks)
    ? raw.tasks.map((t, i) => sanitizeTask(t, i, today))
    : [];
  const validTaskIds = new Set(tasks.map((t) => t.id));
  const completions = {};
  if (raw?.completions && typeof raw.completions === 'object') {
    for (const [dateStr, ids] of Object.entries(raw.completions)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr) || !Array.isArray(ids)) continue;
      const cleaned = [...new Set(ids.filter((id) => typeof id === 'string' && validTaskIds.has(id)))];
      if (cleaned.length > 0) completions[dateStr] = cleaned;
    }
  }
  return { tasks, completions };
}

export function applyTaskCreate(state, payload, today = toLocalDateStr()) {
  const created = sanitizeTask(payload, state.tasks.length, today);
  return {
    task: created,
    state: {
      tasks: [...state.tasks, created],
      completions: { ...state.completions }
    }
  };
}

export function applyTaskUpdate(state, taskId, payload, today = toLocalDateStr()) {
  const idx = state.tasks.findIndex((t) => t.id === taskId);
  if (idx === -1) throw new Error('Task not found');
  const updated = sanitizeTask({ ...state.tasks[idx], ...payload, id: taskId }, idx, today);
  const tasks = [...state.tasks];
  tasks[idx] = updated;
  return {
    task: updated,
    state: {
      tasks,
      completions: { ...state.completions }
    }
  };
}

export function applyTaskDelete(state, taskId) {
  if (!state.tasks.some((t) => t.id === taskId)) {
    throw new Error('Task not found');
  }
  const tasks = state.tasks.filter((t) => t.id !== taskId);
  const completions = {};
  for (const [d, ids] of Object.entries(state.completions || {})) {
    const filtered = ids.filter((id) => id !== taskId);
    if (filtered.length > 0) completions[d] = filtered;
  }
  return { tasks, completions };
}

export function applyToggleCompletion(state, dateStr, taskId, completed) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr || '') || typeof taskId !== 'string') {
    throw new Error('Invalid date or taskId');
  }
  if (!state.tasks.some((t) => t.id === taskId)) {
    throw new Error('Task not found');
  }
  const completions = { ...state.completions };
  const currentList = Array.isArray(completions[dateStr]) ? [...completions[dateStr]] : [];
  const hasIt = currentList.includes(taskId);
  const shouldComplete = typeof completed === 'boolean' ? completed : !hasIt;

  if (shouldComplete && !hasIt) {
    currentList.push(taskId);
  } else if (!shouldComplete && hasIt) {
    currentList.splice(currentList.indexOf(taskId), 1);
  }

  if (currentList.length > 0) completions[dateStr] = currentList;
  else delete completions[dateStr];

  return { tasks: state.tasks, completions };
}
