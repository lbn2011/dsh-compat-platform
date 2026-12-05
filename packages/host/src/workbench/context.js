import { createHash } from 'node:crypto'
import { isAbsolute, join } from 'node:path'
import { readFile } from 'node:fs/promises'

const phases = new Set(['active', 'failed', 'pending', 'loading', 'unloading'])
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const unavailable = code => Object.assign(new Error(code), { code, statusCode: 503 })

// Keep only npm range text. File/git/URL specifiers can carry credentials or local paths.
function dependencyRanges(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  return Object.fromEntries(Object.entries(value).map(([name, range]) => [name,
    typeof range === 'string' && /^[0-9a-zA-Z.^~*<>=|+ -]{1,256}$/.test(range) ? range : '(non-range)',
  ]))
}

let enginePromise
async function auditEngine() {
  enginePromise ??= (async () => {
    let adapter
    try { adapter = await import('@dsh-compat/config-check/engine') }
    catch { adapter = await import('../../../config-check/src/hyperjump-engine.js') }
    return adapter.createEngine()
  })().catch(() => undefined)
  return enginePromise
}

export async function createWorkbenchContext(ctx, get, options = {}, operation) {
  const profile = get(ctx, 'profileContext')
  if (typeof profile?.name !== 'string' || !profile.name || typeof profile.dir !== 'string' || !isAbsolute(profile.dir)) {
    throw unavailable('WORKBENCH_PROFILE_UNAVAILABLE')
  }
  const inventory = get(ctx, 'pluginInventory')
  const manager = get(ctx, 'pluginManager')
  let snapshot, evidenceSource
  try {
    if (typeof inventory?.list === 'function') {
      snapshot = await inventory.list()
      evidenceSource = 'pluginInventory.list'
    } else {
      snapshot = { entries: await manager.listPlugins() }
      evidenceSource = 'pluginManager.listPlugins (host entries only)'
    }
    if (!Array.isArray(snapshot.entries)) throw Error()
  } catch { throw unavailable('WORKBENCH_INVENTORY_UNAVAILABLE') }

  const owners = new Map()
  for (const entry of get(ctx, 'loader')?.entries?.() ?? []) {
    owners.set(entry.id, owners.has(entry.id) ? null : entry)
  }
  let managed = [], inspections = []
  try { managed = inventory?.list ? (await manager?.listPlugins?.()) ?? [] : snapshot.entries } catch { /* No patch coordinates. */ }
  try { inspections = get(ctx, 'agentPresets')?.inspectCompositions?.() ?? [] } catch { /* No importer evidence. */ }
  function presetBase(group, row) {
    const revisions = inspections.filter(revision => revision.id === group.id)
    if (revisions.length !== 1 || group.rows.filter(other => other.moduleName === row.moduleName).length !== 1) return
    const modules = revisions[0].modules.filter(module => module.moduleName === row.moduleName)
    if (modules.length !== 1) return
    const ref = modules[0]
    // The installed package inventory uses ctx.baseUrl for root-mounted bare specifiers.
    if (ref.useHostBase && !/^(?:[./]|[A-Za-z][\w+.-]*:)/.test(row.moduleName)) return ctx.baseUrl
    return ref.baseUrl
  }
  const packages = get(ctx, 'pluginPackages')
  function packageOf(name, base) {
    try { return base ? packages?.packageOf(name, base) : undefined } catch { return undefined }
  }
  const rows = [], ids = new Set(), presets = Object.create(null)
  function add(raw, scope, position, base, owner) {
    if (typeof raw?.moduleName !== 'string' || !raw.moduleName) throw unavailable('WORKBENCH_ROW_UNREADABLE')
    // Mounted preset IDs may be random loader assignments. The inventory guarantees
    // composition order, which identifies a display slot within this roster only.
    const coordinate = scope === 'host' && raw.entryId ? raw.entryId : [position, raw.moduleName]
    const id = digest([profile.name, scope, coordinate])
    if (ids.has(id)) throw unavailable('WORKBENCH_DUPLICATE_ROW_ID')
    ids.add(id)
    const pkg = packageOf(raw.moduleName, base)
    const row = { id, scope, name: raw.moduleName, enabled: typeof raw.enabled === 'boolean' ? raw.enabled : null,
      version: typeof pkg?.version === 'string' ? pkg.version : null }
    row.persistentIdentityVerified = false
    if (owner && owner.options?.name === raw.moduleName) {
      const matches = managed.filter(item => item.entryId === raw.entryId && item.moduleName === raw.moduleName)
      const patchId = matches.length === 1 && matches[0].patchId
      if (typeof patchId === 'string' && patchId && patchId === owner.options.id) {
        row.entryId = patchId
        row.persistentIdentityVerified = true
      }
      if (operation === 'audit_configuration' && Object.hasOwn(owner.options, 'config')) {
        Object.defineProperty(row, 'config', {value: owner.options.config, enumerable: false})
      }
    }
    if (raw.enabled === 'conditional') row.enablement = 'conditional'
    if (typeof pkg?.name === 'string') {
      row.packageName = pkg.name
      for (const field of ['dependencies', 'peerDependencies', 'optionalDependencies']) {
        row[field] = dependencyRanges(pkg.manifest?.[field])
      }
    }
    if (phases.has(raw.fiberPhase)) row.observation = { fiberPhase: raw.fiberPhase }
    if (row.persistentIdentityVerified && options.declarations && Object.hasOwn(options.declarations, id)) {
      row.declaration = options.declarations[id]
      row.declarationSource = 'operator:workbench.declarations'
    }
    rows.push(row)
    return id
  }
  snapshot.entries.forEach((entry, i) => {
    const owner = owners.get(entry.entryId)
    add(entry, 'host', i, owner?.options?.name === entry.moduleName ? owner.parent?.tree?.ctx?.baseUrl : undefined, owner)
  })
  for (const group of snapshot.agentPresets ?? []) {
    if (group.broken) continue
    if (!Array.isArray(group.rows) || typeof group.id !== 'string') throw unavailable('WORKBENCH_PRESET_UNREADABLE')
    presets[group.id] = group.rows.map((row, i) => add(row, `preset:${group.id}`, i, presetBase(group, row)))
  }
  let hostVersion
  if (typeof profile.installAnchor === 'string' && isAbsolute(profile.installAnchor)) {
    try {
      const manifest = JSON.parse(await readFile(profile.installAnchor, 'utf8'))
      if (manifest.name === '@deepseek-ai/dsh' && typeof manifest.version === 'string') hostVersion = manifest.version
    } catch { /* A custom launch without an installation manifest cannot attest a host version. */ }
  }
  return {
    profileId: profile.name, profileDir: profile.dir, archiveRoot: join(profile.dir, 'compat-workbench', 'archives'),
    rows, baselineId: digest([profile.name, rows]), evidenceSource,
    hostVersion,
    ...(snapshot.agentPresets === undefined ? {} : { presets }),
    ...(operation === 'audit_configuration' && rows.some(row => row.config !== undefined && row.declaration?.configSchema !== undefined) ? {configEngine: await auditEngine()} : {}),
    ...(typeof options.shimExperimentRoot === 'string' && isAbsolute(options.shimExperimentRoot) ? {shimExperimentRoot: options.shimExperimentRoot} : {}),
    shimExperimentEnabled: options.shimExperimentEnabled === true,
  }
}
