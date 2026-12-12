import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStarterState, TASK_COLORS, toLocalDateStr } from './public/js/tracker.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

async function readJsonBody(req) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > 2 * 1024 * 1024) {
      throw new Error('Request payload too large');
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  return JSON.parse(raw);
}

function sanitizeTask(input, fallbackIndex = 0) {
  const title = typeof input.title === 'string' ? input.title.trim() : '';
  if (!title) {
    throw new Error('Task title is required');
  }
  const scheduleType = ['daily', 'weekdays', 'specific_date'].includes(input.scheduleType)
    ? input.scheduleType
    : 'daily';
  const today = toLocalDateStr();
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
    category: typeof input.category === 'string' && input.category.trim() ? input.category.trim().slice(0, 32) : 'General',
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

function sanitizeState(raw) {
  const tasks = Array.isArray(raw?.tasks)
    ? raw.tasks.map((t, i) => sanitizeTask(t, i))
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

/**
 * Creates a Day Manager HTTP server instance with persistent JSON storage.
 */
export function createAppServer({
  dataFile = path.join(__dirname, 'data', 'day-manager.json'),
  publicDir = path.join(__dirname, 'public')
} = {}) {
  let writeLock = Promise.resolve();

  async function ensureDataFile() {
    await fs.mkdir(path.dirname(dataFile), { recursive: true });
    try {
      const content = await fs.readFile(dataFile, 'utf8');
      return sanitizeState(JSON.parse(content));
    } catch (err) {
      if (err.code === 'ENOENT') {
        const starter = createStarterState(toLocalDateStr());
        await fs.writeFile(dataFile, JSON.stringify(starter, null, 2), 'utf8');
        return starter;
      }
      throw err;
    }
  }

  async function writeState(state) {
    const clean = sanitizeState(state);
    await fs.mkdir(path.dirname(dataFile), { recursive: true });
    const tmpFile = `${dataFile}.tmp`;
    await fs.writeFile(tmpFile, JSON.stringify(clean, null, 2), 'utf8');
    await fs.rename(tmpFile, dataFile);
    return clean;
  }

  function serializedUpdate(mutator) {
    const next = writeLock.then(async () => {
      const current = await ensureDataFile();
      const updated = await mutator(current);
      return writeState(updated);
    });
    writeLock = next.catch(() => {});
    return next;
  }

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      const pathname = decodeURIComponent(url.pathname);

      if (pathname === '/api/health' && req.method === 'GET') {
        return sendJson(res, 200, { ok: true });
      }

      if (pathname === '/api/state' && req.method === 'GET') {
        const state = await ensureDataFile();
        return sendJson(res, 200, state);
      }

      if (pathname === '/api/state' && req.method === 'PUT') {
        const body = await readJsonBody(req);
        const saved = await serializedUpdate(() => body);
        return sendJson(res, 200, saved);
      }

      if (pathname === '/api/tasks' && req.method === 'POST') {
        const body = await readJsonBody(req);
        let createdTask = null;
        const saved = await serializedUpdate((state) => {
          createdTask = sanitizeTask(body, state.tasks.length);
          return {
            ...state,
            tasks: [...state.tasks, createdTask]
          };
        });
        return sendJson(res, 201, { task: createdTask, state: saved });
      }

      if (pathname.startsWith('/api/tasks/') && req.method === 'PATCH') {
        const taskId = pathname.slice('/api/tasks/'.length);
        const body = await readJsonBody(req);
        let updatedTask = null;
        const saved = await serializedUpdate((state) => {
          const idx = state.tasks.findIndex((t) => t.id === taskId);
          if (idx === -1) {
            const err = new Error('Task not found');
            err.statusCode = 404;
            throw err;
          }
          updatedTask = sanitizeTask({ ...state.tasks[idx], ...body, id: taskId }, idx);
          const tasks = [...state.tasks];
          tasks[idx] = updatedTask;
          return { ...state, tasks };
        });
        return sendJson(res, 200, { task: updatedTask, state: saved });
      }

      if (pathname.startsWith('/api/tasks/') && req.method === 'DELETE') {
        const taskId = pathname.slice('/api/tasks/'.length);
        const saved = await serializedUpdate((state) => {
          const exists = state.tasks.some((t) => t.id === taskId);
          if (!exists) {
            const err = new Error('Task not found');
            err.statusCode = 404;
            throw err;
          }
          const tasks = state.tasks.filter((t) => t.id !== taskId);
          const completions = {};
          for (const [d, ids] of Object.entries(state.completions)) {
            const filtered = ids.filter((id) => id !== taskId);
            if (filtered.length > 0) completions[d] = filtered;
          }
          return { tasks, completions };
        });
        return sendJson(res, 200, { state: saved });
      }

      if (pathname === '/api/toggle' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const { date, taskId, completed } = body;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || typeof taskId !== 'string') {
          return sendJson(res, 400, { error: 'Invalid date or taskId' });
        }
        const saved = await serializedUpdate((state) => {
          if (!state.tasks.some((t) => t.id === taskId)) {
            const err = new Error('Task not found');
            err.statusCode = 404;
            throw err;
          }
          const completions = { ...state.completions };
          const currentList = Array.isArray(completions[date]) ? [...completions[date]] : [];
          const hasIt = currentList.includes(taskId);
          const shouldComplete = typeof completed === 'boolean' ? completed : !hasIt;

          if (shouldComplete && !hasIt) {
            currentList.push(taskId);
          } else if (!shouldComplete && hasIt) {
            const idx = currentList.indexOf(taskId);
            currentList.splice(idx, 1);
          }

          if (currentList.length > 0) {
            completions[date] = currentList;
          } else {
            delete completions[date];
          }
          return { ...state, completions };
        });
        return sendJson(res, 200, { state: saved });
      }

      if (pathname === '/api/reset' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const mode = body?.mode === 'empty' ? 'empty' : 'starter';
        const saved = await serializedUpdate(() =>
          mode === 'empty' ? { tasks: [], completions: {} } : createStarterState(toLocalDateStr())
        );
        return sendJson(res, 200, { state: saved });
      }

      // Static file serving
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        return sendJson(res, 405, { error: 'Method not allowed' });
      }

      const requestedPath = pathname === '/' ? '/index.html' : pathname;
      const resolvedPublic = path.resolve(publicDir);
      const filePath = path.resolve(resolvedPublic, `.${requestedPath}`);
      if (!filePath.startsWith(resolvedPublic + path.sep) && filePath !== resolvedPublic) {
        return sendJson(res, 403, { error: 'Forbidden' });
      }

      try {
        const stat = await fs.stat(filePath);
        if (stat.isDirectory()) {
          return sendJson(res, 404, { error: 'Not found' });
        }
        const ext = path.extname(filePath).toLowerCase();
        const contentType = MIME_TYPES[ext] || 'application/octet-stream';
        const content = await fs.readFile(filePath);
        res.writeHead(200, { 'Content-Type': contentType });
        if (req.method === 'HEAD') return res.end();
        return res.end(content);
      } catch (err) {
        if (err.code === 'ENOENT') {
          return sendJson(res, 404, { error: 'Not found' });
        }
        throw err;
      }
    } catch (err) {
      const code = err.statusCode || (err instanceof SyntaxError ? 400 : 400);
      return sendJson(res, code, { error: err.message || 'Bad request' });
    }
  });

  return server;
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectRun) {
  const port = Number(process.env.PORT) || 3000;
  const server = createAppServer();
  server.listen(port, '127.0.0.1', () => {
    console.log(`Day Manager running at http://127.0.0.1:${port}`);
  });
}
