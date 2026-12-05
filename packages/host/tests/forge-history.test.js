import { strict as assert } from 'node:assert';
import { mkdtemp, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { forgeHistory } from '../src/workbench/forge-history.js';

const first = '2026-11-29T00:00:00.000Z';
const second = '2026-11-30T00:00:00.000Z';
const local = { id: 'a', name: 'alpha', scope: 'project', persistentIdentityVerified: true, version: '1', enabled: false };
const global = { ...local, scope: 'global', enabled: true };
async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'forge-history-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const archiveRoot = join(root, 'archives');
  const call = (operation, input = {}, overrides = {}) => forgeHistory(operation, input, {
    archiveRoot, profileId: '../profile-A', baselineId: 'base', timestamp: first,
    rows: [local, global], findings: [{}], ...overrides,
  });
  return { root, archiveRoot, call };
}

test('an issued snapshot reopens with its original scoped row order and evidence count', async t => {
  const { call, archiveRoot } = await fixture(t);
  assert.deepEqual(await call('snapshot_history'), { snapshots: [] });
  const { snapshot } = await call('archive_snapshot', { label: 'before' });
  assert.deepEqual(snapshot, { id: snapshot.id, label: 'before', profileId: '../profile-A', baselineId: 'base', timestamp: first, findingCount: 1, rows: [local, global] });
  assert.match(snapshot.id, /^[a-f0-9-]{36}$/);
  assert.deepEqual(await call('snapshot_history', { id: snapshot.id }, { rows: [], findings: [] }), { snapshot });
  const [directory] = await readdir(archiveRoot);
  assert.match(directory, /^[a-f0-9]{64}$/);
  assert.deepEqual(await call('snapshot_history', {}, { profileId: 'profile-A' }), { snapshots: [] });
  await assert.rejects(call('snapshot_history', { id: snapshot.id }, { profileId: 'profile-A' }), { statusCode: 404 });
});

test('diff and trends distinguish scopes even with identical plugin names and IDs', async t => {
  const { call } = await fixture(t);
  const conditional = { ...local, version: null, enabled: null };
  const { snapshot: a } = await call('archive_snapshot', {}, { rows: [conditional, global] });
  assert.deepEqual((await call('snapshot_history', { id: a.id })).snapshot.rows, [conditional, global]);
  const updated = { ...global, version: '2' };
  const added = { ...local, scope: 'user' };
  const { snapshot: b } = await call('archive_snapshot', {}, { rows: [updated, added], timestamp: second, findings: [] });
  assert.deepEqual(await call('diff_combinations', { fromId: a.id, toId: b.id }), {
    fromId: a.id, toId: b.id, added: [added], removed: [conditional], changed: [{ before: global, after: updated }], identityUncertain: { before: [], after: [] },
  });
  const { snapshots } = await call('snapshot_history');
  assert.deepEqual(snapshots.map(item => item.id), [b.id, a.id]);
  assert.ok(snapshots.every(item => !('rows' in item)));
  const { trend, totalSnapshots } = await call('history_stats');
  assert.equal(totalSnapshots, 2);
  assert.deepEqual(trend.map(point => point.id), [a.id, b.id]);
  assert.deepEqual(trend[0], { id: a.id, timestamp: first, rowCount: 2, enabledCount: 1, unknownCount: 1, findingCount: 1,
    scopes: [{ scope: 'project', rowCount: 1, enabledCount: 0, unknownCount: 1 }, { scope: 'global', rowCount: 1, enabledCount: 1, unknownCount: 0 }] });
  assert.equal(trend[1].findingCount, 0);
});

test('rejects client-selected paths, IDs, identities, invalid types and unknown operations', async t => {
  const { call } = await fixture(t);
  for (const [op, input] of [['archive_snapshot', { id: 'pretend' }], ['archive_snapshot', { label: 'x'.repeat(121) }],
    ['archive_snapshot', { archiveRoot: '/tmp' }], ['snapshot_history', { id: '../secret' }], ['snapshot_history', { id: null }],
    ['diff_combinations', {}], ['history_stats', { profileId: 'x' }], ['delete_snapshot', {}], ['archive_snapshot', []]]) {
    await assert.rejects(call(op, input), { statusCode: 400 });
  }
});

test('dry run exposes only projected fields and never creates an archive', async t => {
  const { call, archiveRoot } = await fixture(t);
  const { snapshot, dryRun } = await call('archive_snapshot', { dryRun: true }, { rows: [{ ...local, config: { password: 'secret' } }] });
  assert.equal(dryRun, true);
  assert.equal(snapshot.id, null);
  assert.deepEqual(snapshot.rows, [local]);
  await assert.rejects(readdir(archiveRoot), { code: 'ENOENT' });
  const { snapshot: saved } = await call('archive_snapshot');
  assert.deepEqual(await call('diff_combinations', { toId: saved.id }, { rows: [global] }),
    { fromId: null, toId: saved.id, added: [local], removed: [], changed: [], identityUncertain: { before: [], after: [] } });
});

test('concurrent archives remain independently readable and reject oversized snapshots', async t => {
  const { call } = await fixture(t);
  const results = await Promise.all(Array.from({ length: 6 }, (_, i) => call('archive_snapshot', { label: `snapshot ${i}` })));
  assert.equal(new Set(results.map(r => r.snapshot.id)).size, 6);
  for (const { snapshot } of results) assert.deepEqual(await call('snapshot_history', { id: snapshot.id }), { snapshot });
  await assert.rejects(call('archive_snapshot', {}, { rows: [{ ...local, name: 'x'.repeat(300_000) }] }), { statusCode: 503 });
  assert.equal((await call('snapshot_history')).snapshots.length, 6);
});

test('an unreadable record or symlinked archive is unavailable', async t => {
  const { root, archiveRoot, call } = await fixture(t);
  await call('archive_snapshot');
  const [directory] = await readdir(archiveRoot);
  const [file] = await readdir(join(archiveRoot, directory));
  await writeFile(join(archiveRoot, directory, file), '{');
  await assert.rejects(call('history_stats'), { statusCode: 503 });
  const link = join(root, 'link');
  await symlink(archiveRoot, link, 'dir');
  await assert.rejects(call('archive_snapshot', {}, { archiveRoot: link }), { statusCode: 503 });
});


test('legacy snapshots and duplicate anonymous slots are identity-uncertain', async t => {
  const { call, archiveRoot } = await fixture(t);
  const anonymous = { ...local, id: 'slot0', persistentIdentityVerified: false };
  const duplicate = { ...anonymous, id: 'slot1', version: '2' };
  const { snapshot } = await call('archive_snapshot', {}, { rows: [anonymous, duplicate] });
  const [dir] = await readdir(archiveRoot);
  const [file] = await readdir(join(archiveRoot, dir));
  const legacy = snapshot.rows.map(({ persistentIdentityVerified, ...row }) => row);
  await writeFile(join(archiveRoot, dir, file), JSON.stringify({ ...snapshot, rows: legacy }));
  const current = [local, { ...duplicate, version: '1' }];
  const result = await call('diff_combinations', { toId: snapshot.id }, { rows: current });
  assert.deepEqual(result.identityUncertain, { before: current, after: [anonymous, duplicate] });
  assert.deepEqual([result.added, result.removed, result.changed], [[], [], []]);
});
