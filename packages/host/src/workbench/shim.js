import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, realpathSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { experimentInfo, runExperiment } from './shim-experiment.js';

const host = '0.2.2-rc.1';
const target = '@swimmwatch/dsh-tool-search';
const adapter = 'legacy-tool-sdk-exports@1';
const effect = 'Restore renderToolsSdk, renderToolsSdkPy and jsonSchemaToTs for this importer.';
const versionPattern = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;

function fail(statusCode, code, message) {
  throw Object.assign(new Error(message), {statusCode, code});
}

function inputFields(input, names) {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).length !== names.length || names.some(key => !Object.hasOwn(input, key))) {
    fail(400, 'invalid_input', 'Unexpected or missing shim operation fields');
  }
}

function scopedRows(ctx) {
  if (!Array.isArray(ctx.rows) || !ctx.profileId || !ctx.hostVersion || !isAbsolute(ctx.profileDir ?? '')) {
    fail(503, 'profile_unavailable', 'Host-resolved profile and installed inventory required');
  }
  return ctx.rows.filter(row => row && typeof row.id === 'string' && row.id &&
    typeof row.name === 'string' && row.name && typeof row.version === 'string' && versionPattern.test(row.version));
}

function describe(ctx, row) {
  const known = row.persistentIdentityVerified === true && (row.packageName ?? row.name) === target && row.version === '1.0.0' && ctx.hostVersion === host;
  return {pluginId:row.id, name:row.name, packageName:row.packageName ?? row.name, version:row.version,
    hostVersion:ctx.hostVersion, adapterId:known ? adapter : null, effect:known ? effect : null,
    revision:0, enabled:false, observed:'unsupported', receipt:null};
}

function identity(ctx, row) {
  return createHash('sha256').update(JSON.stringify([ctx.profileId, row.pluginId, row.packageName,
    row.version, row.hostVersion, row.adapterId])).digest('hex');
}

// All names are fixed. Reject symlinks in the private store; a list is read-only.
function openStore(ctx, write) {
  const dir = join(realpathSync(ctx.profileDir), '.workbench-shim');
  if (write) mkdirSync(dir, {recursive:true,mode:0o700});
  if (!existsSync(dir)) return null;
  if (!lstatSync(dir).isDirectory()) fail(503, 'unsafe_store', 'Shim store must be a profile directory');
  const file = join(dir, 'preferences.sqlite');
  const st = lstatSync(file, {throwIfNoEntry:false});
  if (st && !st.isFile()) fail(503, 'unsafe_store', 'Shim preferences must be a regular file');
  if (!write && !st) return null;
  const db = new DatabaseSync(file,{readOnly:!write, timeout:2000});
  try {
    if (write) db.exec('CREATE TABLE IF NOT EXISTS preferences (identity TEXT PRIMARY KEY, revision INTEGER NOT NULL, enabled INTEGER NOT NULL)');
    return db;
  } catch (error) { db.close(); throw error; }
}

function preference(db, ctx, row) {
  const saved = row.adapterId && db?.prepare('SELECT revision, enabled FROM preferences WHERE identity = ?').get(identity(ctx,row));
  return saved ? {...row,revision:saved.revision,enabled:Boolean(saved.enabled)} : row;
}

function save(ctx, rows, input) {
  inputFields(input,['pluginId','version','expectedRevision','adapterId','enabled']);
  if (typeof input.pluginId !== 'string' || typeof input.version !== 'string' || typeof input.enabled !== 'boolean' ||
      !Number.isSafeInteger(input.expectedRevision) || input.expectedRevision < 0) fail(400,'invalid_input','Invalid shim preference');
  const matches = rows.filter(row => row.id === input.pluginId);
  if (!matches.length) fail(404,'plugin_not_found','Plugin is outside this profile inventory');
  if (matches.length !== 1 || matches[0].version !== input.version) fail(409,'plugin_changed','Refresh the installed plugin inventory');
  const row = describe(ctx,matches[0]);
  if (!row.adapterId || row.adapterId !== input.adapterId) fail(422,'adapter_unavailable','No matching adapter for this package, version and host');
  const db = openStore(ctx,true);
  try {
    const key = identity(ctx,row);
    const result = input.expectedRevision === 0
      ? db.prepare('INSERT INTO preferences VALUES (?, 1, ?) ON CONFLICT(identity) DO NOTHING').run(key,Number(input.enabled))
      : db.prepare('UPDATE preferences SET revision = revision + 1, enabled = ? WHERE identity = ? AND revision = ?').run(Number(input.enabled),key,input.expectedRevision);
    if (!result.changes) fail(409,'revision_conflict','Shim preference changed. Refresh before saving.');
    return {plugin:{...row,revision:input.expectedRevision + 1,enabled:input.enabled}};
  } finally { db.close(); }
}

/** Caller authenticates the host Settings request and supplies trusted profile context. */
export async function dispatchShimOperation(operation,input,context) {
  const rows = scopedRows(context);
  if (operation === 'shim_save') return save(context,rows,input);
  if (operation === 'shim_experiment') {
    inputFields(input,['confirm']);
    if (input.confirm !== true) fail(400,'confirmation_required','Confirm the fixed fixture experiment');
    return runExperiment(context);
  }
  if (operation !== 'shim_list') fail(404,'unknown_operation','Unknown shim operation');
  inputFields(input,[]);
  const db = openStore(context,false);
  try {
    return {plugins:rows.map(row => preference(db,context,describe(context,row))),experiment:experimentInfo(context)};
  } finally { db?.close(); }
}
