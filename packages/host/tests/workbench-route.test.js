import test from 'node:test'
import assert from 'node:assert/strict'
import { createHostApi } from '../src/api.js'

const path = '/api/workbench/operation'
function fixture(options = {}) {
  const routes = new Map()
  const connection = { fetch: { register(route) { routes.set(route.path, route); return () => routes.delete(route.path) } } }
  const entry = { entryId: 'stable', moduleName: 'example/sub', enabled: true, fiberPhase: 'active' }
  const ctx = {
    profileContext: { name: 'selected', dir: '/srv/profile' }, baseUrl: 'file:///host/',
    loader: { entries: () => [{ id: 'stable', options: { name: 'example/sub', id: 'local' }, parent: { tree: { ctx: { baseUrl: 'file:///child/' } } } }] },
    agentPresets: { inspectCompositions: () => [{ id: 'daily', modules: [{ moduleName: 'example/sub', baseUrl: 'file:///daily/', useHostBase: false }] }] },
    pluginInventory: { list: async () => ({ entries: [entry], agentPresets: [{ id: 'daily', rows: [entry] }] }) },
    pluginPackages: { packageOf: (name, base) => name === 'example/sub' ? {
      name: 'example', version: base === 'file:///child/' ? '1.0.0' : '2.0.0', manifest: { dependencies: { dep: '^1' }, secret: 'never expose' },
    } : undefined },
    connection,
  }
  const handle = createHostApi(ctx, options)
  const post = (body, headers = {}) => routes.get(path).fetch(new Request('http://localhost' + path, {
    method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body,
  }))
  return { ctx, handle, routes, post }
}

test('workbench uses only the authenticated owner fetch carrier and disposes its exact POST route', () => {
  const { routes, handle } = fixture()
  assert.deepEqual(routes.get(path)?.methods, ['POST'])
  assert.equal(routes.get(path).requestBody, 'streaming')
  handle.dispose()
  assert.equal(routes.has(path), false)
  const rawRoutes = []
  createHostApi({ webServer: { registerRoute: r => rawRoutes.push(r) } })
  assert.deepEqual(rawRoutes, [])
})

test('reject foreign origin, malformed envelope, context overrides, oversized body and unknown operation before dispatch', async () => {
  const { post } = fixture()
  const valid = JSON.stringify({ operation: 'visualize_plugins', input: {} })
  for (const [body, headers, status] of [
    [valid, { origin: 'https://elsewhere.example' }, 403],
    [valid, { 'content-type': 'text/plain' }, 415], ['{', {}, 400],
    [JSON.stringify({ operation: 'archive_snapshot', input: {}, profileId: 'other' }), {}, 400],
    [JSON.stringify({ operation: 'shim_save', input: { profileDir: '/elsewhere' } }), {}, 400],
    [JSON.stringify({ operation: 'shim_experiment', input: { shimExperimentRoot: '/elsewhere' } }), {}, 400],
    [JSON.stringify({ operation: 'not_a_workbench_operation', input: {} }), {}, 400],
    [' '.repeat(1024 * 1024 + 1), {}, 413],
  ]) {
    const response = await post(body, headers)
    assert.equal(response.status, status)
    const result = await response.json()
    assert.equal(result.ok, false)
    assert.equal(typeof result.error, 'string')
  }
})

test('dispatch receives fresh ordered host and preset rows with scoped IDs and owning package versions', async () => {
  const { post } = fixture({ dispatchForgeOperation: (operation, input, context) => ({
    operation, profileId: context.profileId, rows: context.rows,
  }) })
  const response = await post(JSON.stringify({ operation: 'visualize_plugins', input: {} }))
  const { ok, result } = await response.json()
  assert.equal(ok, true)
  assert.equal(result.profileId, 'selected')
  assert.deepEqual(result.rows.map(row => [row.packageName, row.version, row.dependencies]), [
    ['example', '1.0.0', { dep: '^1' }], ['example', '2.0.0', { dep: '^1' }],
  ])
  assert.notEqual(result.rows[0].id, result.rows[1].id)
  assert.doesNotMatch(JSON.stringify(result), /never expose/)
})

test('shim dispatch receives package-resolved entries and the server-owned experiment setting', async () => {
  const { ctx, post } = fixture({ workbench: { shimExperimentRoot: '/srv/experiments' }, dispatchShimOperation: (operation, input, context) => ({
    operation, packages: context.rows.map(row => row.packageName), enabled: context.shimExperimentEnabled, root: context.shimExperimentRoot,
  }) })
  ctx.pluginInventory.list = () => ({ entries: [
    { entryId: 'stable', moduleName: 'example/sub', enabled: true },
    { entryId: 'missing', moduleName: 'unresolved', enabled: false },
  ] })
  const response = await post(JSON.stringify({ operation: 'shim_list', input: {} }))
  assert.deepEqual(await response.json(), { ok: true, result: { operation: 'shim_list', packages: ['example'], enabled: false, root: '/srv/experiments' } })
})

test('persistent edit coordinates come only from the uniquely matched manager patch target', async () => {
  const { ctx, post } = fixture({dispatchForgeOperation: (_op, _input, context) => context.rows})
  const rows = async () => (await (await post(JSON.stringify({operation:'verify_rows', input:{}}))).json()).result
  assert.equal((await rows())[0].persistentIdentityVerified, false)
  ctx.pluginManager = { listPlugins: () => [{entryId:'stable',moduleName:'example/sub',patchId:'local'}] }
  const [host, preset] = await rows()
  assert.equal(host.entryId, 'local')
  assert.equal(host.persistentIdentityVerified, true)
  assert.equal(preset.entryId, undefined)
  assert.equal(preset.persistentIdentityVerified, false)
})

test('anonymous preset display coordinates survive mount and duplicate modules cannot bind declarations', async () => {
  const options = { declarations: {} }
  const { ctx, post } = fixture({ workbench: options, dispatchForgeOperation: (_op, _input, context) => context.rows })
  const rows = [0,1].map(() => ({entryId:null, moduleName:'example/sub', enabled:true}))
  ctx.pluginInventory.list = () => ({entries: [], agentPresets: [{id:'daily', rows}]})
  const read = async () => (await (await post(JSON.stringify({operation:'verify_rows', input:{}}))).json()).result
  const first = await read()
  assert.notEqual(first[0].id, first[1].id)
  rows.forEach((row,i) => { row.entryId = `generated-${i}`; options.declarations[first[i].id] = {} })
  const mounted = await read()
  assert.deepEqual(mounted.map(row => row.id), first.map(row => row.id))
  assert.ok(mounted.every(row => row.persistentIdentityVerified === false && row.declaration === undefined))
})

test('preset module versions use their own importer and stay unknown without provenance', async () => {
  const { ctx, post } = fixture({ dispatchForgeOperation: (_op,_input,context) => context.rows })
  const row = {moduleName:'plugin', entryId:'x', enabled:true}
  ctx.pluginInventory.list = () => ({ entries: [], agentPresets: ['a','b','c'].map(id => ({id,rows:[row]})) })
  ctx.agentPresets.inspectCompositions = () => ['a','b'].map(id => ({id, modules:[{moduleName:'plugin', baseUrl:`file:///${id}/`,useHostBase:false}]}))
  ctx.pluginPackages.packageOf = (_name,base) => ({name:'plugin',version:base==='file:///a/'?'1.0.0':'2.0.0'})
  const response = await post(JSON.stringify({operation:'visualize_plugins',input:{}}))
  assert.deepEqual((await response.json()).result.map(row=>row.version), ['1.0.0','2.0.0',null])
})

test('real audit dispatch checks matched host config without crossing scope or hashing secret values', async () => {
  const { ctx, post } = fixture()
  const config = { telemetry: true, token: 'private-test-value' }
  const entry = { id: 'stable', options: { name: 'example/sub', config } }
  ctx.loader.entries = () => [entry]
  const audit = async () => {
    const response = await post(JSON.stringify({ operation: 'audit_configuration', input: {} }))
    assert.equal(response.status, 200)
    const text = await response.text()
    assert.doesNotMatch(text, /private-test-value/)
    return JSON.parse(text).result
  }
  const first = await audit()
  assert.equal(first.data.rows[0].findings[0].code, 'TELEMETRY_ENABLED')
  assert.equal(first.data.rows[1].status, 'unavailable')
  config.token += '-changed'
  assert.equal((await audit()).baselineId, first.baselineId)
  ctx.loader.entries = () => [entry, entry]
  assert.equal((await audit()).data.rows[0].status, 'unavailable')
})

test('missing profile or unreadable inventory fails closed', async () => {
  const { ctx, post } = fixture()
  const body = JSON.stringify({ operation: 'analyze_dependencies', input: {} })
  ctx.pluginInventory.list = async () => { throw Error('/private/path') }
  let response = await post(body)
  assert.equal(response.status, 503)
  assert.doesNotMatch(await response.text(), /private/)
  delete ctx.profileContext
  response = await post(body)
  assert.equal(response.status, 503)
})
