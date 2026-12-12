import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createAppServer } from '../local/day-manager-server.js';

async function withTestServer(fn) {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'day-manager-test-'));
  const dataFile = path.join(tmpDir, 'state.json');
  const server = createAppServer({ dataFile });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    await fn(baseUrl);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
}

describe('Day Manager HTTP API & Static Server', () => {
  it('creates, updates, toggles, and deletes tasks with persistence', async () => {
    await withTestServer(async (baseUrl) => {
      // Initial state seeds English & Maths
      const initRes = await fetch(`${baseUrl}/api/state`);
      assert.equal(initRes.status, 200);
      const initData = await initRes.json();
      assert.equal(initData.tasks.length, 2);

      // Reset to empty
      const resetRes = await fetch(`${baseUrl}/api/reset`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'empty' })
      });
      assert.equal(resetRes.status, 200);
      const resetJson = await resetRes.json();
      assert.equal(resetJson.state.tasks.length, 0);

      // Add English task
      const addRes = await fetch(`${baseUrl}/api/tasks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'English',
          category: 'Study',
          scheduleType: 'daily',
          startDate: '2026-12-01'
        })
      });
      assert.equal(addRes.status, 201);
      const created = await addRes.json();
      assert.equal(created.task.title, 'English');

      // Toggle completion on 2026-12-12
      const toggleRes = await fetch(`${baseUrl}/api/toggle`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date: '2026-12-12',
          taskId: created.task.id,
          completed: true
        })
      });
      assert.equal(toggleRes.status, 200);
      const toggled = await toggleRes.json();
      assert.deepEqual(toggled.state.completions['2026-12-12'], [created.task.id]);

      // Update task title
      const patchRes = await fetch(`${baseUrl}/api/tasks/${created.task.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'English Literature' })
      });
      assert.equal(patchRes.status, 200);
      const patched = await patchRes.json();
      assert.equal(patched.task.title, 'English Literature');

      // Delete task cleans up completions too
      const delRes = await fetch(`${baseUrl}/api/tasks/${created.task.id}`, {
        method: 'DELETE'
      });
      assert.equal(delRes.status, 200);
      const afterDel = await delRes.json();
      assert.equal(afterDel.state.tasks.length, 0);
      assert.deepEqual(afterDel.state.completions, {});
    });
  });

  it('serves static HTML and blocks path traversal', async () => {
    await withTestServer(async (baseUrl) => {
      const homeRes = await fetch(`${baseUrl}/`);
      assert.equal(homeRes.status, 200);
      const html = await homeRes.text();
      assert.match(html, /Day Manager/);

      const traversalRes = await fetch(`${baseUrl}/../package.json`);
      assert.ok(traversalRes.status === 403 || traversalRes.status === 404);
    });
  });
});
