# Day Manager

A daily task and habit consistency tracker with interactive **Pie Charts**, **Continuity Trend Graphs**, and **Weekly / Monthly / Yearly Table Graphs**.

## Features

- **Daily Checklist & Task Scheduling**: Add tasks/subjects (e.g., *English*, *Maths*) scheduled for **Every Day**, **Specific Weekdays**, or a **Single Date**, with configurable start dates.
- **Instant Checkbox Tracking**: Select any date, tick off completed tasks, or click directly inside the Weekly/Monthly consistency tables to toggle completions.
- **Task Focus Filter**: Inspect overall continuity across **All Tasks** or drill down into any individual task/subject.
- **Interactive Visualizations**:
  - **Continuity Pie Chart** (Completed vs. Missed) & **Task Distribution / Weekday Pie Chart**
  - **Weekly, Monthly & Yearly Trend Bar Graphs**
  - **Weekly Matrix Table**, **Monthly Day Matrix + Calendar Grid**, and **Yearly 12-Month Table + 365-Day Continuity Heatmap**
- **Local Persistence & Backups**: Stores data in `data/day-manager.json` via the Node.js HTTP server, with JSON Export/Import and Dark/Light theme support.

## Running Locally

Requires **Node.js 18+**.

```bash
npm start
```

Then open [http://127.0.0.1:3000](http://127.0.0.1:3000) in your browser.

## Running Tests

```bash
npm test
```
