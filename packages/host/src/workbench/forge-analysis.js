import { rangeStatus } from './forge-upgrade.js'

export function fail(code, statusCode = 400) {
  throw Object.assign(new Error(code), { code, statusCode })
}
export function selectRow(rows, id) {
  if (typeof id !== 'string' || !id) fail('ROW_ID_REQUIRED')
  return rows.find(row => row.id === id) ?? fail('ROW_NOT_FOUND', 404)
}
export function identity({ id, name, packageName, scope, version, enabled }) {
  return { id, name, packageName: packageName ?? null, scope, version: version ?? null, enabled }
}

async function loadService(candidates, name, unavailable) {
  for (const specifier of candidates) {
    try {
      const service = (await import(specifier))[name]
      if (typeof service === 'function') return service
    } catch (error) {
      if (error.code !== 'ERR_MODULE_NOT_FOUND') fail(unavailable, 503)
    }
  }
  fail(unavailable, 503)
}
async function specValidator(context) {
  if (typeof context.validateDeclaration === 'function') return context.validateDeclaration
  return loadService(['dsh-compat-spec', '../../../../../dsh-compat-spec/src/index.js'], 'validateDeclaration', 'SPEC_VALIDATOR_UNAVAILABLE')
}
export async function verify(rows, context) {
  const validate = rows.some(row => row.declaration !== undefined) ? await specValidator(context) : null
  return rows.map(row => {
    const result = row.declaration === undefined ? null : validate(row.declaration, { maxResources: 256, maxCapabilities: 256 })
    return { ...identity(row), declaration: { status: result ? (result.valid ? 'valid' : 'invalid') : 'missing', issues: result?.issues ?? [] }, observation: row.observation ?? null }
  })
}

export function graph(rows) {
  const nodes = rows.map(identity), edges = [], unknownRows = []
  const packages = Map.groupBy(rows.filter(row => row.enabled !== false && row.packageName), row => row.packageName)
  for (const row of rows) {
    if (!row.enabled) continue
    if (!row.dependencies && !row.peerDependencies && !row.optionalDependencies) unknownRows.push(row.id)
    for (const kind of ['dependencies', 'peerDependencies', 'optionalDependencies']) {
      for (const [name, range] of Object.entries(row[kind] ?? {})) {
        const candidates = packages.get(name) ?? []
        const providers = candidates.filter(candidate => candidate.scope === row.scope)
        const target = providers.length === 1 ? providers[0] : null
        let status = 'candidate-range-unknown'
        if (!providers.length) status = 'no-scoped-candidate'
        else if (!target) status = 'ambiguous-candidates'
        else if (target.enabled === null) status = 'conditional'
        else {
          const checked = rangeStatus(target.version, range)
          if (checked === 'satisfied') status = 'candidate-range-match'
          if (checked === 'unsatisfied') status = 'candidate-range-mismatch'
        }
        edges.push({ from: row.id, to: target?.id ?? null, packageName: name, kind, range, version: target?.version ?? null, status, resolution: 'unverified' })
        if (edges.length > 8192) fail('GRAPH_LIMIT', 422)
      }
    }
  }
  const shared = [...Map.groupBy(edges, e => e.packageName)].map(([packageName, list]) => ({packageName, consumers:[...new Set(list.map(e=>e.from))]})).filter(item => item.consumers.length > 1)
  return { nodes, edges, shared, unknownRows, evidence: 'composed-package-manifests', limitation: 'Composition membership does not establish Node module resolution.' }
}

async function analyzer() {
  return loadService(['dsh-compat-platform', '../../../analyzer/src/analyze.js'], 'analyze', 'ANALYZER_UNAVAILABLE')
}
export async function assess(rows, context) {
  const checked = await verify(rows, context)
  // Row membership gives no evidence about a consumer's resolved node_modules tree.
  const findings = []
  const valid = checked.filter(r => r.enabled && r.declaration.status === 'valid')
  const raw = new Map(rows.map(row => [row.id, row]))
  const analyze = valid.length ? await analyzer() : null
  for (const scoped of Map.groupBy(valid,r => r.scope).values()) {
    const declarations = scoped.map(r => raw.get(r.id).declaration)
    const availabilityKnown = Array.isArray(context.availableCapabilities)
    // This analyzer predates warning-only successes. Pass only already-admitted
    // declarations; the complete validator diagnostics remain on the checked row.
    const result = analyze({ declarations, availableCapabilities: context.availableCapabilities ?? [] }, {validateDeclaration: () => ({valid:true,issues:[]})})
    for (const f of result.findings) {
      if (!availabilityKnown && f.code === 'MISSING_CAPABILITY') continue
      const rowIds = scoped.filter(row => f.pluginIds.includes(raw.get(row.id).declaration.plugin.id)).map(row => row.id)
      findings.push({ ...f, field: f.resource ? 'resources' : (f.code === 'MISSING_CAPABILITY' ? 'capabilities.required' : 'plugin.id'), rowIds, scope:scoped[0].scope, action:'Review the affected declaration and its scoped consumers.' })
    }
  }
  return { findings, coverage: checked.map(row => ({rowId: row.id, declaration: row.declaration.status, enabled: row.enabled})), capabilityInventoryKnown: Array.isArray(context.availableCapabilities) }
}

const auditRules = [
  ['fetch', v=>v===true, 'NETWORK_FETCH_ENABLED', 'This row may fetch remote content.'],
  ['telemetry', v=>v===true || v==='on', 'TELEMETRY_ENABLED', 'Telemetry is explicitly enabled.'],
  ['openAt', v=>v==='startup', 'OPENS_AT_STARTUP', 'The configured view opens at startup.'],
  ['path', v=>v===':memory:', 'VOLATILE_STORAGE', 'In-memory state will be lost when the host exits.'],
]
export async function audit(rows, context) {
  const result = []
  for (const row of rows) {
    const config = row.config
    const available = config !== undefined
    const findings = auditRules.filter(([key,match])=>config && Object.hasOwn(config,key) && match(config[key])).map(([field,,code,message])=>({field,code,message,severity:'warning',action:'Review this setting for the current profile.'}))
    let schemaCheck = null
    let reason = 'configuration-unavailable'
    if (available && row.declaration === undefined) reason = 'no-schema'
    else if (available) {
      const [verified] = await verify([row],context)
      if (verified.declaration.status !== 'valid') reason = 'invalid-declaration'
      else if (row.declaration.configSchema === undefined) reason = 'no-schema'
      else if (!context.configEngine) reason = 'engine-unavailable'
      else {
        const checkConfiguration = await loadService(['@dsh-compat/config-check', '../../../config-check/src/config-check.js'], 'checkConfiguration', 'CONFIG_CHECK_UNAVAILABLE')
        const {schemaStatus, refusal, notCheckedReason, valid, counts} = await checkConfiguration({schema:row.declaration.configSchema, instance:config, engine:context.configEngine, entryLabel:row.id})
        // Engine detail can contain instance property names; expose only closed outcomes and counts.
        schemaCheck = {schemaStatus, refusal, notCheckedReason, valid, counts}
      }
    }
    const fieldRuleStatus = available ? 'inspected' : 'unavailable'
    const schemaCoverage = schemaCheck
      ? {status:schemaCheck.schemaStatus, reason:schemaCheck.refusal ?? schemaCheck.notCheckedReason ?? 'schema-checked'}
      : {status:'not-checked', reason}
    result.push({rowId:row.id, status:fieldRuleStatus, fieldRuleStatus, findings, schemaCoverage, schemaCheck})
  }
  return {rows:result, rules:auditRules.map(rule=>rule[2])}
}

export function visualization(rows, format) {
  const data = graph(rows)
  const escaped = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
  const lines = rows.map(row=>`${row.id} [${row.scope}] ${row.version ?? '?'}${row.enabled === null ? ' (conditional)' : row.enabled ? '' : ' (disabled)'}`)
  lines.push(...data.edges.map(e=>`${e.from} -> ${e.to ?? e.packageName} (${e.range}, ${e.status})`))
  if (format === 'json' || format === 'dashboard') return {format,...data}
  if (format === 'ascii' || format === 'text') return {format,text:lines.join('\n')}
  if (format === 'html') return {format,text:`<!doctype html><meta charset="utf-8"><title>Plugin dependencies</title><pre>${escaped(lines.join('\n'))}</pre>`}
  const ids = new Map(rows.map((r,i)=>[r.id,`n${i}`]))
  const edges = data.edges.filter(e=>e.to)
  if (format === 'mermaid') {
    // Encode punctuation as Mermaid numeric entities. Labels cannot create syntax.
    const label = s => Array.from(s,c=> /[A-Za-z0-9 _-]/.test(c) ? c : `#${c.codePointAt(0)};`).join('')
    return {format,text:['flowchart LR',...rows.map(r=>`  ${ids.get(r.id)}["${label(r.id)}"]`),...edges.map(e=>`  ${ids.get(e.from)} --> ${ids.get(e.to)}`)].join('\n')}
  }
  if (format === 'dot') return {format,text:['digraph Plugins {', ...rows.map(r=>`  ${ids.get(r.id)} [label=${JSON.stringify(r.id)}];`),...edges.map(e=>`  ${ids.get(e.from)} -> ${ids.get(e.to)};`),'}'].join('\n')}
  fail('UNSUPPORTED_GRAPH_FORMAT')
}
