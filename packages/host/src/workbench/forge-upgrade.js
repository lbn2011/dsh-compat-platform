const MAX_ROWS = 12;
const MAX_BYTES = 256 * 1024;
const TIMEOUT_MS = 3500;
const PACKAGE = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/;
const VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([\da-zA-Z-]+(?:\.[\da-zA-Z-]+)*))?(?:\+[\da-zA-Z-]+(?:\.[\da-zA-Z-]+)*)?$/;

function error(statusCode, message) {
  return Object.assign(new Error(message), { statusCode });
}

function parseVersion(text) {
  if (typeof text !== 'string' || text.length > 128 || text.trim() !== text) return null;
  const match = VERSION.exec(text);
  if (!match) return null;
  const core = match.slice(1, 4).map(BigInt);
  const pre = match[4]?.split('.') ?? [];
  return pre.some(id => /^0\d+$/.test(id)) ? null : { core, pre };
}

function compare(a, b) {
  for (let i = 0; i < 3; i++) {
    if (a.core[i] !== b.core[i]) return a.core[i] < b.core[i] ? -1 : 1;
  }
  if (!a.pre.length || !b.pre.length) return Math.sign(b.pre.length - a.pre.length);
  for (let i = 0; i < Math.min(a.pre.length, b.pre.length); i++) {
    const x = a.pre[i], y = b.pre[i];
    if (x === y) continue;
    const xn = /^\d+$/.test(x), yn = /^\d+$/.test(y);
    if (xn !== yn) return xn ? -1 : 1;
    if (xn) return BigInt(x) < BigInt(y) ? -1 : 1;
    return x < y ? -1 : 1;
  }
  return Math.sign(a.pre.length - b.pre.length);
}

// Conservative subset: unsupported npm range syntax stays unknown. In particular,
// prerelease comparator sets require special admission rules, so only match exacts.
export function rangeStatus(text, range) {
  const version = parseVersion(text);
  if (!version || typeof range !== 'string' || !range.trim() || range.length > 256) return 'unknown';
  const exact = parseVersion(range);
  if (exact) return compare(version, exact) === 0 ? 'satisfied' : 'unsatisfied';
  if (version.pre.length) return 'unknown';
  let unknown = false;
  for (const alternative of range.split('||')) {
    let matches = true;
    let supported = true;
    for (const token of alternative.trim().split(/\s+/)) {
      if (token === '*' || token.toLowerCase() === 'x') continue;
      const [, op, base] = /^(>=|<=|>|<|=|~|\^)?(.+)$/.exec(token) || [];
      const bound = parseVersion(base);
      if (!bound || bound.pre.length) { supported = false; break; }
      const order = compare(version, bound);
      const [major, minor, patch] = bound.core;
      switch (op) {
        case '>=': matches &&= order >= 0; break;
        case '>': matches &&= order > 0; break;
        case '<=': matches &&= order <= 0; break;
        case '<': matches &&= order < 0; break;
        case '~': matches &&= order >= 0 && version.core[0] === major && version.core[1] === minor; break;
        case '^': matches &&= order >= 0 && version.core[0] === major && (major !== 0n || (version.core[1] === minor && (minor !== 0n || version.core[2] === patch))); break;
        default: matches &&= order === 0;
      }
    }
    if (supported && matches) return 'satisfied';
    unknown ||= !supported;
  }
  return unknown ? 'unknown' : 'unsatisfied';
}

async function latest(packageName, fetchRegistry) {
  if (typeof packageName !== 'string' || packageName.length > 214 || packageName.trim() !== packageName || !PACKAGE.test(packageName)) {
    return { reason: 'Invalid npm package name' };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetchRegistry(`https://registry.npmjs.org/${encodeURIComponent(packageName)}/latest`, {
      redirect: 'error', credentials: 'omit', headers: { accept: 'application/json' }, signal: controller.signal
    });
    if (!response.ok) return { reason: `Registry HTTP ${response.status}` };
    if (Number(response.headers.get('content-length')) > MAX_BYTES) return { reason: 'Registry metadata too large' };
    let bytes = 0;
    const chunks = [];
    for await (const chunk of response.body) {
      bytes += chunk.byteLength;
      if (bytes > MAX_BYTES) return { reason: 'Registry metadata too large' };
      chunks.push(chunk);
    }
    const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (data?.name !== packageName || !parseVersion(data.version)) return { reason: 'Invalid registry metadata' };
    return { version: data.version, hostRange: data.engines?.dsh ?? data.peerDependencies?.['@deepseek-ai/dsh'] };
  } catch {
    return { reason: controller.signal.aborted ? 'Registry timeout' : 'Registry unavailable' };
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}

function resolveRow(id, rows) {
  if (typeof id !== 'string' || !id.length || id.length > 1024) throw error(400, 'Invalid row id');
  const matches = rows.filter(row => row.id === id);
  if (!matches.length) throw error(404, 'Unknown installed row');
  if (matches.length !== 1) throw error(409, 'Ambiguous installed row');
  return matches[0];
}

function identity(row) {
  return { rowId: row.id, packageName: row.packageName, scope: row.scope, currentVersion: row.version };
}

function consumers(rows, row, targetVersion) {
  const checks = [];
  for (const consumer of rows) {
    if (consumer.scope !== row.scope) continue;
    for (const field of ['dependencies', 'peerDependencies', 'optionalDependencies']) {
      const deps = consumer[field];
      if (!deps || !Object.hasOwn(deps, row.packageName)) continue;
      const range = deps[row.packageName];
      checks.push({ rowId: consumer.id, enabled: consumer.enabled, field, range, before: rangeStatus(row.version, range), after: rangeStatus(targetVersion, range) });
    }
  }
  return checks;
}

export async function forgeUpgrade(operation, input, { rows, hostVersion, fetchRegistry = globalThis.fetch }) {
  if (!['check_upgrades', 'plan_upgrade'].includes(operation)) throw error(400, 'Unknown upgrade operation');
  const allowed = operation === 'check_upgrades' ? ['rowIds'] : ['rowId', 'targetVersion'];
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(key => !allowed.includes(key))) throw error(400, 'Invalid upgrade input');
  if (!Array.isArray(rows)) throw error(503, 'Installed rows unavailable');
  if (operation === 'check_upgrades') {
    const ids = input.rowIds;
    if (ids !== undefined && (!Array.isArray(ids) || ids.length > MAX_ROWS || new Set(ids).size !== ids.length)) throw error(400, 'Invalid row selection');
    const selected = ids === undefined ? rows.slice(0, MAX_ROWS) : ids.map(id => resolveRow(id, rows));
    const lookups = new Map();
    for (const { packageName } of selected) {
      if (!lookups.has(packageName)) lookups.set(packageName, latest(packageName, fetchRegistry));
    }
    const results = await Promise.all(selected.map(async row => {
      const found = await lookups.get(row.packageName);
      const current = parseVersion(row.version);
      const result = { ...identity(row), latestVersion: found.version ?? null };
      if (!current || found.reason) return { ...result, status: 'unavailable', reason: found.reason ?? 'Unknown installed version' };
      const order = compare(current, parseVersion(found.version));
      return { ...result, status: order < 0 ? 'upgrade-available' : order > 0 ? 'ahead' : 'current' };
    }));
    return { results, omitted: ids === undefined ? rows.length - selected.length : 0 };
  }
  const row = resolveRow(input.rowId, rows);
  let targetVersion = input.targetVersion;
  let hostRange;
  if (targetVersion === 'latest') {
    const found = await latest(row.packageName, fetchRegistry);
    if (found.reason) return { ...identity(row), targetVersion, status: 'unavailable', reason: found.reason, effects: [], rangeChecks: [] };
    targetVersion = found.version;
    hostRange = found.hostRange;
  } else if (!parseVersion(targetVersion)) {
    throw error(400, 'Expected an exact target version or latest');
  }
  const rangeChecks = consumers(rows, row, targetVersion);
  const effects = row.version === targetVersion ? [] : [{ rowId: row.id, field: 'version', from: row.version, to: targetVersion }];
  return { ...identity(row), targetVersion, status: 'preview', effects, rangeChecks, source: input.targetVersion === 'latest' ? 'npm-registry' : 'explicit-target',
    hostCompatibility: { hostVersion, range: typeof hostRange === 'string' ? hostRange : null, status: rangeStatus(hostVersion, hostRange) } };
}
