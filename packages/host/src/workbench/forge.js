import { createHash } from 'node:crypto'
import { assess, audit, fail, graph, selectRow, verify, visualization } from './forge-analysis.js'
import { forgeHistory } from './forge-history.js'
import { forgeUpgrade } from './forge-upgrade.js'

const inputs = {
  analyze_dependencies: [], visualize_plugins: ['format'], verify_rows: ['rowId'],
  check_conflicts: [], audit_configuration: [], suggest_patch: ['rowId'],
  simulate_combination: ['enable','disable'], preset_compare: ['left','right'],
  archive_snapshot: ['label','dryRun'], snapshot_history: ['id'],
  diff_combinations: ['fromId','toId'], history_stats: [], check_upgrades: ['rowIds'],
  plan_upgrade: ['rowId','targetVersion'],
}
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const nonempty = value => typeof value === 'string' && value.trim().length > 0

function checkedContext(context) {
  if (!record(context) || !nonempty(context.profileId) || !Array.isArray(context.rows) || context.rows.length > 2048) fail('PROFILE_ROWS_UNAVAILABLE', 503)
  const ids = new Set()
  for (const row of context.rows) {
    if (!record(row) || ![row.id,row.name,row.scope].every(nonempty) || ![true,false,null].includes(row.enabled) || ids.has(row.id)) fail('INVALID_PROFILE_ROWS',503)
    ids.add(row.id)
  }
  const baselineId = context.baselineId ?? createHash('sha256').update(JSON.stringify([context.profileId, context.rows])).digest('hex')
  return { ...context, baselineId, timestamp:new Date().toISOString(), evidenceSource:context.evidenceSource ?? 'host-profile-rows' }
}

function rowIds(rows, value) {
  if (!Array.isArray(value) || value.length > rows.length || new Set(value).size !== value.length) fail('INVALID_ROW_SELECTION')
  return value.map(id => selectRow(rows,id).id)
}
function preset(context, value) {
  if (typeof value === 'string') {
    if (!Object.hasOwn(context.presets ?? {},value)) fail('PRESET_NOT_FOUND',404)
    value = context.presets[value]
  }
  return rowIds(context.rows,value)
}
async function compare(before, after, ctx) {
  const previous = await assess(before,ctx), next = await assess(after,ctx)
  const keys = findings => new Set(findings.map(f => JSON.stringify(f)))
  const oldKeys = keys(previous.findings), newKeys = keys(next.findings)
  return { introduced:next.findings.filter(f=>!oldKeys.has(JSON.stringify(f))), resolved:previous.findings.filter(f=>!newKeys.has(JSON.stringify(f))), before:previous, after:next }
}
async function execute(operation, input, ctx) {
  const { rows } = ctx
  switch (operation) {
    case 'analyze_dependencies': return graph(rows)
    case 'visualize_plugins': return visualization(rows,input.format ?? 'dashboard')
    case 'verify_rows': return {rows:await verify(input.rowId === undefined ? rows : [selectRow(rows,input.rowId)],ctx)}
    case 'check_conflicts': return {...await assess(rows,ctx), runtime:ctx.conflictReport ?? null}
    case 'audit_configuration': return audit(rows,ctx)
    case 'suggest_patch': {
      const row = selectRow(rows,input.rowId)
      const {findings} = await assess(rows,ctx)
      const affected = findings.filter(f=>f.rowIds.includes(row.id))
      const id = row.entryId
      const unique = nonempty(id) && rows.filter(other => other.scope === row.scope && other.entryId === id).length === 1
      const text = affected.length && unique ? `# Preview: disable the affected entry in its owning scope\n- id: ${JSON.stringify(id)}\n  disabled: true\n` : null
      return {rowId:row.id,scope:row.scope,text,applied:false,findings:affected,reason:text ? 'review-entry-edit' : affected.length ? 'composition-entry-id-unavailable' : 'no-actionable-findings'}
    }
    case 'simulate_combination': {
      const enabled = new Set(rowIds(rows,input.enable ?? [])), disabled = new Set(rowIds(rows,input.disable ?? []))
      if ([...enabled].some(id=>disabled.has(id))) fail('CONTRADICTORY_SELECTION')
      const simulated = rows.map(row => enabled.has(row.id) || disabled.has(row.id) ? {...row,enabled:enabled.has(row.id)} : row)
      return { ...await compare(rows,simulated,ctx), enabled:[...enabled], disabled:[...disabled], applied:false }
    }
    case 'preset_compare': {
      const left = preset(ctx,input.left), right = preset(ctx,input.right)
      const ls = new Set(left), rs = new Set(right)
      const project = (ids, selection) => ids.map(id => {
        const row = selectRow(rows, id)
        return Array.isArray(selection) ? { ...row, enabled: true } : row
      })
      const comparison = await compare(project(left, input.left), project(right, input.right), ctx)
      return {left,right,added:right.filter(id=>!ls.has(id)),removed:left.filter(id=>!rs.has(id)), ...comparison}
    }
    case 'archive_snapshot': case 'diff_combinations': {
      const {findings} = await assess(rows,ctx)
      return forgeHistory(operation,input,{...ctx,findings})
    }
    case 'snapshot_history': case 'history_stats': return forgeHistory(operation,input,ctx)
    case 'check_upgrades': case 'plan_upgrade': return forgeUpgrade(operation,input,ctx)
  }
}

/** The route authenticates and supplies the current profile inventory independently of input. */
export async function dispatchForgeOperation(operation, input, context) {
  if (typeof operation !== 'string' || !Object.hasOwn(inputs,operation)) fail('UNKNOWN_FORGE_OPERATION',404)
  if (!record(input) || Object.keys(input).some(key=>!inputs[operation].includes(key))) fail('INVALID_FORGE_INPUT')
  const ctx = checkedContext(context)
  try {
    const data = await execute(operation,input,ctx)
    const {profileId,baselineId,timestamp,evidenceSource} = ctx
    return {operation,profileId,baselineId,timestamp,evidenceSource,data}
  } catch (err) {
    if (err.statusCode && err.code) throw err
    if (err.statusCode) fail(err.statusCode === 404 ? 'FORGE_TARGET_NOT_FOUND' : err.statusCode === 400 ? 'INVALID_FORGE_INPUT' : 'FORGE_SERVICE_UNAVAILABLE',err.statusCode)
    throw err
  }
}
