import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  addDays,
  applyTaskCreate,
  applyTaskDelete,
  applyTaskUpdate,
  applyToggleCompletion,
  computeAnalytics,
  computeStreaks,
  getMonthRange,
  getTasksForDate,
  getWeekRange,
  getYearRange,
  isTaskScheduledOnDate,
  sanitizeState,
  shiftAnchorDate
} from '../public/js/tracker.mjs';

describe('Date and period range helpers', () => {
  it('handles month and leap-year transitions cleanly', () => {
    assert.equal(addDays('2026-12-31', 1), '2027-01-01');
    assert.equal(addDays('2024-02-28', 1), '2024-02-29');
    assert.equal(addDays('2024-02-29', 1), '2024-03-01');
    assert.equal(shiftAnchorDate('month', '2024-01-31', 1), '2024-02-29');
    assert.equal(shiftAnchorDate('year', '2024-02-29', 1), '2025-02-28');
  });

  it('computes Monday-Sunday week ranges', () => {
    // 2026-12-12 is Saturday
    const week = getWeekRange('2026-12-12');
    assert.equal(week.start, '2026-12-07');
    assert.equal(week.end, '2026-12-13');
    assert.equal(week.dates.length, 7);
  });

  it('computes month and year ranges accurately', () => {
    const feb2024 = getMonthRange('2024-02-15');
    assert.equal(feb2024.dates.length, 29);
    const yr2026 = getYearRange('2026-12-12');
    assert.equal(yr2026.dates.length, 365);
    assert.equal(yr2026.months.length, 12);
  });
});

describe('Task scheduling and analytics', () => {
  const sampleTasks = [
    {
      id: 'eng',
      title: 'English',
      color: '#4f46e5',
      scheduleType: 'daily',
      daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
      specificDate: null,
      startDate: '2026-12-07'
    },
    {
      id: 'math',
      title: 'Maths',
      color: '#0ea5e9',
      scheduleType: 'weekdays',
      daysOfWeek: [1, 2, 3, 4, 5], // Mon-Fri
      specificDate: null,
      startDate: '2026-12-07'
    },
    {
      id: 'quiz',
      title: 'Mock Test',
      color: '#10b981',
      scheduleType: 'specific_date',
      daysOfWeek: [],
      specificDate: '2026-12-12',
      startDate: '2026-12-12'
    }
  ];

  it('respects daily, weekday, and specific_date rules', () => {
    // 2026-12-12 is Saturday
    assert.equal(isTaskScheduledOnDate(sampleTasks[0], '2026-12-12'), true);
    assert.equal(isTaskScheduledOnDate(sampleTasks[1], '2026-12-12'), false);
    assert.equal(isTaskScheduledOnDate(sampleTasks[2], '2026-12-12'), true);
    assert.equal(isTaskScheduledOnDate(sampleTasks[0], '2026-12-06'), false);

    const satTasks = getTasksForDate(sampleTasks, {}, '2026-12-12');
    assert.deepEqual(satTasks.map((t) => t.id), ['eng', 'quiz']);
  });

  it('updates weekly, monthly, and yearly pie & table graphs from daily checkboxes', () => {
    const completions = {
      '2026-12-07': ['eng', 'math'],
      '2026-12-08': ['eng', 'math'],
      '2026-12-09': ['eng'],
      '2026-12-10': ['eng', 'math'],
      '2026-12-11': ['eng', 'math'],
      '2026-12-12': ['eng', 'quiz']
    };

    const weekStats = computeAnalytics({
      tasks: sampleTasks,
      completions,
      period: 'week',
      anchorDate: '2026-12-12',
      selectedTaskId: 'all',
      todayDate: '2026-12-12'
    });

    // Scheduled Mon-Sat:
    // eng: 6 (Mon-Sat), math: 5 (Mon-Fri), quiz: 1 (Sat) => 12 scheduled elapsed, 1 upcoming (eng Sun)
    assert.equal(weekStats.summary.totalScheduled, 12);
    assert.equal(weekStats.summary.totalCompleted, 11);
    assert.equal(weekStats.summary.totalMissed, 1);
    assert.equal(weekStats.summary.totalUpcoming, 1);
    assert.equal(weekStats.summary.completionRate, 92);

    // Continuity Pie slices
    assert.equal(weekStats.continuityPie.slices[0].value, 11);
    assert.equal(weekStats.continuityPie.slices[1].value, 1);

    // Task filter for English alone -> 6/6 = 100%
    const engOnly = computeAnalytics({
      tasks: sampleTasks,
      completions,
      period: 'week',
      anchorDate: '2026-12-12',
      selectedTaskId: 'eng',
      todayDate: '2026-12-12'
    });
    assert.equal(engOnly.summary.totalScheduled, 6);
    assert.equal(engOnly.summary.totalCompleted, 6);
    assert.equal(engOnly.summary.completionRate, 100);
    assert.equal(engOnly.tableGraph.rows.length, 1);

    // Monthly & Yearly table structures
    const monthStats = computeAnalytics({
      tasks: sampleTasks,
      completions,
      period: 'month',
      anchorDate: '2026-12-12',
      selectedTaskId: 'all',
      todayDate: '2026-12-12'
    });
    assert.equal(monthStats.tableGraph.type, 'month');
    assert.equal(monthStats.tableGraph.dates.length, 31);

    const yearStats = computeAnalytics({
      tasks: sampleTasks,
      completions,
      period: 'year',
      anchorDate: '2026-12-12',
      selectedTaskId: 'all',
      todayDate: '2026-12-12'
    });
    assert.equal(yearStats.tableGraph.type, 'year');
    assert.equal(yearStats.tableGraph.months.length, 12);
    assert.equal(yearStats.tableGraph.rows[0].months[11].done, 6); // December
  });

  it('computes streaks accurately with today-pending grace', () => {
    const tasks = [sampleTasks[0]]; // daily from 2026-12-07
    const completions = {
      '2026-12-07': ['eng'],
      '2026-12-08': ['eng'],
      '2026-12-09': ['eng'],
      '2026-12-10': ['eng'],
      '2026-12-11': ['eng']
      // 2026-12-12 not ticked yet
    };
    const beforeTodayTick = computeStreaks(tasks, completions, 'eng', '2026-12-12');
    assert.equal(beforeTodayTick.currentStreak, 5);
    assert.equal(beforeTodayTick.bestStreak, 5);

    const afterTodayTick = computeStreaks(
      tasks,
      { ...completions, '2026-12-12': ['eng'] },
      'eng',
      '2026-12-12'
    );
    assert.equal(afterTodayTick.currentStreak, 6);
    assert.equal(afterTodayTick.bestStreak, 6);
  });
});

describe('Local-mode state mutations (Vercel static mode)', () => {
  it('creates, updates, toggles, deletes, and sanitizes state cleanly', () => {
    let state = { tasks: [], completions: {} };

    const created = applyTaskCreate(
      state,
      { title: 'English', category: 'Study', scheduleType: 'daily', startDate: '2026-12-12' },
      '2026-12-12'
    );
    state = created.state;
    assert.equal(state.tasks.length, 1);
    assert.equal(created.task.title, 'English');

    state = applyToggleCompletion(state, '2026-12-12', created.task.id, true);
    assert.deepEqual(state.completions['2026-12-12'], [created.task.id]);

    const updated = applyTaskUpdate(state, created.task.id, { title: 'English Grammar' }, '2026-12-12');
    state = updated.state;
    assert.equal(state.tasks[0].title, 'English Grammar');

    // Sanitize strips unknown taskIds from completions
    const sanitized = sanitizeState(
      { tasks: state.tasks, completions: { '2026-12-12': [created.task.id, 'ghost_id'] } },
      '2026-12-12'
    );
    assert.deepEqual(sanitized.completions['2026-12-12'], [created.task.id]);

    state = applyTaskDelete(state, created.task.id);
    assert.equal(state.tasks.length, 0);
    assert.deepEqual(state.completions, {});
  });
});
