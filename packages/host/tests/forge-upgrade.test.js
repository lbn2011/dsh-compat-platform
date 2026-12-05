import test from 'node:test';
import assert from 'node:assert/strict';
import { forgeUpgrade } from '../src/workbench/forge-upgrade.js';

const row = Object.freeze({ id: 'user:a', name: 'A', packageName: '@tools/a', scope: 'user', version: '1.2.0', enabled: true });
const project = Object.freeze({ ...row, id: 'project:a', scope: 'project', version: '2.0.0' });
const manifest = { name: '@tools/a', version: '2.0.0', engines: { dsh: '^2.1.0' } };
const invoke = (operation, input, fetchRegistry, rows = [row, project]) => forgeUpgrade(operation, input, { rows, hostVersion: '1.8.0', fetchRegistry });

test('checks preserve requested scoped identities and use only the npm latest endpoint', async () => {
  const calls = [];
  const data = await invoke('check_upgrades', { rowIds: [project.id, row.id] }, async (url, init) => {
    calls.push([String(url), init.redirect, init.signal instanceof AbortSignal]);
    return Response.json(manifest);
  });
  assert.deepEqual(data.results.map(r => [r.rowId, r.status, r.latestVersion]), [[project.id, 'current', '2.0.0'], [row.id, 'upgrade-available', '2.0.0']]);
  assert.deepEqual(calls, [['https://registry.npmjs.org/%40tools%2Fa/latest', 'error', true]]);
});

test('explicit plan works offline and evaluates scoped installed consumer ranges', async () => {
  const urls = [];
  const result = await invoke('plan_upgrade', { rowId: row.id, targetVersion: '2.0.0' }, async url => urls.push(url), [row, project,
    { ...row, id: 'user:b', packageName: 'peer-b', peerDependencies: { '@tools/a': '^1.0.0' } },
    { ...row, id: 'project:b', scope: 'project', packageName: 'peer-b', dependencies: { '@tools/a': '^1.0.0' } }]);
  assert.deepEqual(urls, []);
  assert.equal(result.status, 'preview');
  assert.deepEqual(result.effects, [{ rowId: row.id, field: 'version', from: '1.2.0', to: '2.0.0' }]);
  assert.deepEqual(result.rangeChecks.map(c => [c.rowId, c.range, c.before, c.after]), [['user:b', '^1.0.0', 'satisfied', 'unsatisfied']]);
});

test('rejects unsafe or implicit targets and resolves every id before lookup', async () => {
  let calls = 0;
  for (const targetVersion of [undefined, 'next', '../latest', '01.0.0', '2.0.0\n', '^1.0.0', '1.0.0-01']) {
    await assert.rejects(invoke('plan_upgrade', { rowId: row.id, targetVersion }, () => calls++), { statusCode: 400 });
  }
  await assert.rejects(invoke('check_upgrades', { registry: 'https://example.org' }, () => calls++), { statusCode: 400 });
  await assert.rejects(invoke('check_upgrades', { rowIds: [row.id, 'unknown'] }, () => calls++), { statusCode: 404 });
  assert.equal(calls, 0);
});

test('registry failures, mismatched packages and oversized streams yield unavailable previews', async () => {
  for (const fetchRegistry of [async () => { throw Error('offline'); }, async () => new Response(null, { status: 404 }), async () => Response.json({ ...manifest, name: 'other' }), async () => new Response('x'.repeat(1024 * 1024))]) {
    const result = await invoke('plan_upgrade', { rowId: row.id, targetVersion: 'latest' }, fetchRegistry);
    assert.equal(result.status, 'unavailable');
    assert.ok(result.reason);
    assert.deepEqual(result.effects, []);
  }
});

test('invalid local package names are never queried and default batch has a visible bound', async () => {
  const rows = Array.from({ length: 200 }, (_, i) => ({ ...row, id: `row:${i}`, packageName: i === 0 ? '../bad' : `plugin-${i}` }));
  const urls = [];
  const result = await invoke('check_upgrades', {}, async url => { urls.push(String(url)); return new Response(null, { status: 404 }); }, rows);
  assert.ok(result.omitted > 0);
  assert.equal(result.results.length + result.omitted, rows.length);
  assert.equal(result.results[0].status, 'unavailable');
  assert.equal(urls.length, result.results.length - 1);
  assert.ok(urls.every(url => url.startsWith('https://registry.npmjs.org/plugin-')));
});
