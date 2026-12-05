import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { link, lstat, mkdir, open, realpath, unlink } from 'node:fs/promises';
import { isAbsolute, join, resolve } from 'node:path';

const MAX_BYTES = 256 * 1024;
const SLOTS = 64;
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const fields = {
  archive_snapshot: ['label', 'dryRun'], snapshot_history: ['id'],
  diff_combinations: ['fromId', 'toId'], history_stats: [],
};
const error = (statusCode, message) => Object.assign(new Error(message), { statusCode });
const unavailable = () => error(503, 'Snapshot archive unavailable or limit reached');
const boundedText = (v, max = 1024) => typeof v === 'string' && v.length > 0 && v.length <= max;
const validId = v => typeof v === 'string' && v.length === 36 && uuid.test(v);
const rowKey = r => JSON.stringify([r.scope, r.id]);

function validateInput(op, input) {
  if (!Object.hasOwn(fields, op) || !input || typeof input !== 'object' || Array.isArray(input) ||
      ![null, Object.prototype].includes(Object.getPrototypeOf(input)) ||
      Object.keys(input).some(k => !fields[op].includes(k))) throw error(400, 'Invalid history operation or fields');
  for (const k of ['id', 'fromId', 'toId']) {
    if (Object.hasOwn(input, k) && !validId(input[k])) throw error(400, 'Invalid snapshot ID');
  }
  if ((op === 'diff_combinations' && !validId(input.toId)) ||
      ('label' in input && (typeof input.label !== 'string' || input.label.length > 120)) ||
      ('dryRun' in input && typeof input.dryRun !== 'boolean')) throw error(400, 'Invalid history input');
}

function projectRows(rows) {
  if (!Array.isArray(rows) || rows.length > 2048) throw unavailable();
  const seen = new Set();
  return rows.map(({ id, name, scope, version, enabled, persistentIdentityVerified }) => {
    if (![id, name, scope].every(v => boundedText(v)) ||
        !(version === null || (typeof version === 'string' && version.length <= 256)) ||
        (enabled !== null && typeof enabled !== 'boolean')) throw unavailable();
    const row = { id, name, scope, version, enabled, persistentIdentityVerified: persistentIdentityVerified === true };
    const key = rowKey(row);
    if (seen.has(key)) throw unavailable();
    seen.add(key);
    return row;
  });
}

// The root and its ancestors belong to the host. Never follow a redirected root/profile.
async function directory(root, profileId, create) {
  if (typeof root !== 'string' || !isAbsolute(root) || !boundedText(profileId)) throw unavailable();
  const base = resolve(root);
  const dir = join(base, createHash('sha256').update(profileId).digest('hex'));
  try {
    if (create) await mkdir(base, { recursive: true, mode: 0o700 });
    if ((await realpath(base)) !== base || !(await lstat(base)).isDirectory()) throw unavailable();
    if (create) await mkdir(dir, { recursive: true, mode: 0o700 });
    if (!(await lstat(dir)).isDirectory()) throw unavailable();
  } catch (e) {
    if (!create && e.code === 'ENOENT') return null;
    throw e;
  }
  return dir;
}

// Fixed slots bound disk space and scan costs across host processes. Hard-link publication
// makes a fully written record visible in a single no-replace step. IDs route directly to
// a slot, but the entire UUID must also match the stored record before returning it.
const slotOf = id => parseInt(id.slice(0, 2), 16) % SLOTS;
const filename = (dir, slot) => join(dir, `${slot}.json`);
function encode(snapshot) {
  const bytes = Buffer.from(JSON.stringify(snapshot));
  if (bytes.length > MAX_BYTES) throw unavailable();
  return bytes;
}
async function archive(dir, snapshot) {
  const seed = randomUUID();
  const tmp = join(dir, `.${seed}.tmp`);
  const handle = await open(tmp, 'wx', 0o600);
  try {
    for (let n = 0; n < SLOTS; n++) {
      const prefix = (parseInt(seed.slice(0, 2), 16) + n) % 256;
      snapshot.id = prefix.toString(16).padStart(2, '0') + seed.slice(2);
      const bytes = encode(snapshot);
      // UUID replacements have identical length. Restart at byte zero on slot contention.
      let offset = 0;
      while (offset < bytes.length) {
        const { bytesWritten } = await handle.write(bytes, offset, bytes.length - offset, offset);
        if (!bytesWritten) throw unavailable();
        offset += bytesWritten;
      }
      try {
        await link(tmp, filename(dir, slotOf(snapshot.id)));
        return { snapshot };
      } catch (e) { if (e.code !== 'EEXIST') throw e; }
    }
    throw unavailable();
  } finally {
    try { await handle.close(); } finally { await unlink(tmp); }
  }
}

async function readSlot(dir, slot, profileId) {
  if (!dir) return null;
  let handle;
  try {
    handle = await open(filename(dir, slot), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size > MAX_BYTES || !stat.size) throw unavailable();
    const bytes = Buffer.alloc(stat.size);
    let offset = 0;
    while (offset < bytes.length) {
      const { bytesRead } = await handle.read(bytes, offset, bytes.length - offset, offset);
      if (!bytesRead) throw unavailable();
      offset += bytesRead;
    }
    const { id, label, profileId: storedProfile, baselineId, timestamp, findingCount, rows } = JSON.parse(bytes.toString('utf8'));
    if (!validId(id) || slotOf(id) !== slot || storedProfile !== profileId || !boundedText(baselineId) ||
        !boundedText(timestamp, 64) || !Number.isFinite(Date.parse(timestamp)) || typeof label !== 'string' || label.length > 120 ||
        !Number.isSafeInteger(findingCount) || findingCount < 0) throw unavailable();
    return { id, label, profileId, baselineId, timestamp, findingCount, rows: projectRows(rows) };
  } finally { await handle.close(); }
}
async function getSnapshot(dir, id, profileId) {
  const snapshot = await readSlot(dir, slotOf(id), profileId);
  if (snapshot?.id !== id) throw error(404, 'Snapshot not found');
  return snapshot;
}

function diff(before, after) {
  const index = rows => new Map(rows.map(row => [rowKey(row), row]));
  const oldRows = index(before), newRows = index(after);
  const bucket = row => JSON.stringify([row.scope, row.name]);
  const anonymous = rows => new Set(rows.filter(r => !r.persistentIdentityVerified).map(bucket));
  const oldUnknown = anonymous(before), newUnknown = anonymous(after);
  function uncertain(row, other, unknown) {
    if (!row.persistentIdentityVerified) return true;
    const match = other.get(rowKey(row));
    return match ? !match.persistentIdentityVerified : unknown.has(bucket(row));
  }
  const identityUncertain = { before: [], after: [] };
  const changed = [], added = [], removed = [];
  for (const row of before) {
    if (uncertain(row, newRows, newUnknown)) identityUncertain.before.push(row);
    else if (!newRows.has(rowKey(row))) removed.push(row);
  }
  for (const row of after) {
    if (uncertain(row, oldRows, oldUnknown)) {
      identityUncertain.after.push(row);
      continue;
    }
    const old = oldRows.get(rowKey(row));
    if (!old) added.push(row);
    else if (row.version !== old.version || row.enabled !== old.enabled || row.name !== old.name) changed.push({ before: old, after: row });
  }
  return { added, removed, changed, identityUncertain };
}
function stats({ id, timestamp, findingCount, rows }) {
  const scopes = new Map();
  let enabledCount = 0;
  let unknownCount = 0;
  for (const { scope, enabled } of rows) {
    if (!scopes.has(scope)) scopes.set(scope, { scope, rowCount: 0, enabledCount: 0, unknownCount: 0 });
    const bucket = scopes.get(scope);
    bucket.rowCount++;
    if (enabled === true) { bucket.enabledCount++; enabledCount++; }
    if (enabled === null) { bucket.unknownCount++; unknownCount++; }
  }
  return { id, timestamp, rowCount: rows.length, enabledCount, unknownCount, findingCount, scopes: [...scopes.values()] };
}

export async function forgeHistory(operation, input = {}, context = {}) {
  try {
    validateInput(operation, input);
    const { profileId, baselineId, rows, archiveRoot, timestamp, findings = [] } = context;
    if (!boundedText(profileId)) throw unavailable();
    if (operation === 'archive_snapshot') {
      if (!boundedText(baselineId) || !boundedText(timestamp, 64) || !Number.isFinite(Date.parse(timestamp)) || !Array.isArray(findings)) throw unavailable();
      const snapshot = { id: null, label: input.label ?? '', profileId, baselineId, timestamp, findingCount: findings.length, rows: projectRows(rows) };
      if (input.dryRun) { encode({ ...snapshot, id: randomUUID() }); return { dryRun: true, snapshot }; }
      return await archive(await directory(archiveRoot, profileId, true), snapshot);
    }
    const dir = await directory(archiveRoot, profileId, false);
    if (input.id) return { snapshot: await getSnapshot(dir, input.id, profileId) };
    if (operation === 'diff_combinations') {
      const before = input.fromId ? (await getSnapshot(dir, input.fromId, profileId)).rows : projectRows(rows);
      const after = await getSnapshot(dir, input.toId, profileId);
      return { fromId: input.fromId ?? null, toId: input.toId, ...diff(before, after.rows) };
    }
    const points = [];
    for (let slot = 0; dir && slot < SLOTS; slot++) {
      const record = await readSlot(dir, slot, profileId);
      if (!record) continue;
      const { rows: archivedRows, ...meta } = record;
      points.push(operation === 'history_stats' ? stats(record) : { ...meta, rowCount: archivedRows.length });
    }
    points.sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp) || a.id.localeCompare(b.id));
    return operation === 'history_stats' ? { totalSnapshots: points.length, trend: points } : { snapshots: points.reverse() };
  } catch (e) {
    if ([400, 404, 503].includes(e?.statusCode)) throw e;
    throw unavailable();
  }
}
