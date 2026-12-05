import test from 'node:test'
import assert from 'node:assert/strict'
import { dispatchForgeOperation as dispatch } from '../src/workbench/forge.js'

const declaration = id => ({schemaVersion:'0.2.0-draft.1', plugin:{id,version:'1.0.0'}, capabilities:{required:[],optional:[]},resources:[{kind:'tool',name:'scan',scope:'shared'}],configSchema:true})
const row = (id, extra={}) => ({id,entryId:id,name:id,packageName:id,version:'1.0.0',scope:'profile',enabled:true,...extra})
const context = {profileId:'web',rows:[row('a',{declaration:declaration('a'),dependencies:{b:'^2.0.0',missing:'*'},config:{fetch:true,token:'secret'}}),row('b',{declaration:declaration('b')}),row('c',{enabled:false})]}
const run = async (op,input={},ctx=context) => (await dispatch(op,input,ctx)).data

test('dependency graph identifies incompatible composed versions and absent providers', async () => {
  const graph = await run('analyze_dependencies'); assert.deepEqual(graph.edges.map(e=>e.status),['candidate-range-mismatch','no-scoped-candidate']); assert.equal(graph.edges[0].to,'b'); assert.ok(graph.unknownRows.includes('b'))
})
test('verify returns spec warning without rejecting valid declaration, keeps observations separate', async () => {
  const {rows} = await run('verify_rows'); assert.equal(rows[0].declaration.status,'valid'); assert.equal(rows[0].declaration.issues[0].severity,'warning'); assert.equal(rows[0].observation,null); assert.equal(rows[2].declaration.status,'missing');
  const invalid = await run('verify_rows',{}, {profileId:'web',rows:[row('x',{declaration:{}})]}); assert.equal(invalid.rows[0].declaration.status,'invalid'); assert.ok(invalid.rows[0].declaration.issues.some(i=>i.path==='schemaVersion'))
})
test('same declared resource tuple collides only within a common host scope', async () => {
  const conflicts = await run('check_conflicts'); assert.ok(conflicts.findings.some(f=>f.code==='RESOURCE_CONFLICT' && f.rowIds.join(',')==='a,b')); assert.equal(conflicts.runtime,null)
  const ctx = {...context,rows:[context.rows[0],{...context.rows[1],scope:'session'}]}; assert.ok(!(await run('check_conflicts',{},ctx)).findings.some(f=>f.code==='RESOURCE_CONFLICT'))
})
test('audit distinguishes absent config and reports only fields and consequences', async () => {
  const audit = await run('audit_configuration'); assert.ok(audit.rows[0].findings.some(f=>f.field==='fetch')); assert.equal(audit.rows[1].status,'unavailable'); assert.ok(!JSON.stringify(audit).includes('secret'))
})
test('ordinary and optional npm utilities never create disable suggestions', async () => {
  const ctx = {profileId:'web', rows:[row('consumer', {dependencies:{yaml:'^2.0.0'}, optionalDependencies:{watcher:'^1.0.0'}})]}
  const graph = await run('analyze_dependencies',{},ctx)
  assert.deepEqual(graph.edges.map(e=>e.resolution), ['unverified','unverified'])
  assert.deepEqual((await run('check_conflicts',{},ctx)).findings, [])
  assert.equal((await run('suggest_patch',{rowId:'consumer'},ctx)).text, null)
})
test('candidate package rows cannot resolve imports across presets or prove package versions locally',async()=>{
  const ctx = {profileId:'web',rows:[row('consumer',{scope:'preset:a',dependencies:{tool:'^9.0.0'}}),row('tool',{scope:'preset:b'})]}
  let edge = (await run('analyze_dependencies',{},ctx)).edges[0]
  assert.equal(edge.to,null); assert.equal(edge.status,'no-scoped-candidate')
  const local = {...ctx,rows:[ctx.rows[0],{...ctx.rows[1],scope:'preset:a'}]}
  edge = (await run('analyze_dependencies',{},local)).edges[0]
  assert.equal(edge.status,'candidate-range-mismatch'); assert.equal(edge.resolution,'unverified')
  assert.deepEqual((await run('check_conflicts',{},local)).findings,[])
  assert.equal((await run('suggest_patch',{rowId:'consumer'},local)).text,null)
})
test('audit engine errors cannot return config values', async () => {
  const ctx = {...context,configEngine:{ async check({instance}) { throw Error(instance.token) }}}
  const result = await run('audit_configuration',{},ctx)
  assert.equal(result.rows[0].schemaCheck.schemaStatus,'refused'); assert.ok(!JSON.stringify(result).includes('secret'))
})
test('visualizations reference real row identities and cannot write files', async () => {
  for(const format of ['dashboard','json','ascii','mermaid','html','dot']) {const out=await run('visualize_plugins',{format}); assert.equal(out.format,format); assert.ok(JSON.stringify(out).includes('b'))}
  await assert.rejects(run('visualize_plugins',{writePath:'/tmp/report'}),{statusCode:400})
})
test('simulation and presets compare actual findings without changing baseline', async () => {
  const before=JSON.stringify(context); const sim=await run('simulate_combination',{disable:['b']}); assert.ok(sim.resolved.some(f=>f.code==='RESOURCE_CONFLICT')); assert.deepEqual(sim.introduced,[]); assert.equal(JSON.stringify(context),before)
  const presets=await run('preset_compare',{left:['b','a'],right:['c','a']}); assert.deepEqual(presets.added,['c']); assert.deepEqual(presets.removed,['b']); assert.deepEqual(presets.left,['b','a']); await assert.rejects(run('preset_compare',{left:'unknown',right:[]}),{statusCode:404})
})
test('named preset preserves conditional and disabled rows in preset order', async () => {
  const rows = [row('active'), row('disabled',{enabled:false}), row('conditional',{enabled:null})]
    .map(item => ({...item, declaration:declaration(item.id)}))
  const ordered = ['conditional','active','disabled']
  const ctx = {profileId:'web',rows,presets:{standard:ordered}}
  const comparison = await run('preset_compare',{left:'standard',right:ordered},ctx)
  assert.deepEqual(comparison.before.coverage.map(r=>[r.rowId,r.enabled]), [['conditional',null],['active',true],['disabled',false]])
  assert.deepEqual(comparison.after.coverage.map(r=>[r.rowId,r.enabled]), ordered.map(id=>[id,true]))
  assert.deepEqual(comparison.before.findings,[])
  assert.ok(comparison.introduced.some(f => f.code === 'RESOURCE_CONFLICT'))
  assert.deepEqual(rows.map(r=>r.enabled),[true,false,null])
})
test('suggestions are previews, targeted to rows with findings',async()=>{const result=await run('suggest_patch',{rowId:'a'}); assert.match(result.text,/disabled: true/); assert.equal(result.applied,false); assert.equal((await run('suggest_patch',{rowId:'c'})).text,null)})
test('opaque selections never become writable patch coordinates', async () => {
  const ambiguous = {...context,rows:[{...context.rows[0],id:'opaque',entryId:undefined}, {...context.rows[0],id:'other',scope:'preset:minimal'}]}
  assert.equal((await run('suggest_patch',{rowId:'opaque'},ambiguous)).text,null)
  const duplicate = {...context,rows:[context.rows[0],{...context.rows[0],id:'other'}]}
  assert.equal((await run('suggest_patch',{rowId:'a'},duplicate)).text,null)
})
test('conditional provider yields unknown availability', async () => {
  const result = await run('analyze_dependencies',{}, {...context,rows:[context.rows[0],{...context.rows[1],enabled:null}]}); assert.equal(result.edges[0].status,'conditional')
})
test('dispatcher fails closed on invalid identities and request-controlled context',async()=>{await assert.rejects(dispatch('analyze_dependencies',{},{}),{statusCode:503}); await assert.rejects(run('verify_rows',{profileId:'other'}),{statusCode:400}); await assert.rejects(run('analyze_dependencies',{}, {...context,rows:[context.rows[0],context.rows[0]]}),{statusCode:503}); const result=await dispatch('verify_rows',{},context); assert.equal(result.profileId,'web'); assert.ok(result.baselineId); assert.ok(result.timestamp); assert.ok(result.evidenceSource)})


test('configuration schema coverage explains each unavailable or checked result', async () => {
  const rows = [row('missing-config'), row('no-schema',{config:{token:'secret'}}),
    row('invalid',{config:{}, declaration:{}}), row('valid',{config:{},declaration:declaration('valid')})]
  const {rows:report} = await run('audit_configuration',{}, {profileId:'web',rows})
  assert.deepEqual(report.map(r=>r.schemaCoverage.reason), ['configuration-unavailable','no-schema','invalid-declaration','engine-unavailable'])
  assert.deepEqual(report.map(r=>r.fieldRuleStatus), ['unavailable','inspected','inspected','inspected'])
  assert.ok(report.every(r=>r.schemaCoverage.status==='not-checked'))
  const checked = await run('audit_configuration',{}, {profileId:'web',rows,configEngine:{check:async()=>({valid:true,errors:[]})}})
  assert.equal(checked.rows[3].schemaCoverage.status,checked.rows[3].schemaCheck.schemaStatus)
  assert.ok(!JSON.stringify(checked).includes('secret'))
  const invalid = await run('audit_configuration',{}, {profileId:'web',rows,configEngine:{check:async()=>({valid:false,errors:[{instancePath:['secret'],keyword:'secret',keywordPath:[]}]})}})
  assert.equal(invalid.rows[3].schemaCheck.valid,false)
  assert.ok(!JSON.stringify(invalid).includes('secret'))
})
