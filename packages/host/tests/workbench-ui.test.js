import assert from 'node:assert/strict'
import test from 'node:test'
import { renderPage } from '../src/page.js'

import { conflictCounts, operationInput, requestOperation, shimPresentation } from '../src/workbench-browser.js'

const field = (name,value,kind) => ({name,value,dataset:{kind}})
const form = (operation,elements,mode) => ({dataset:{operation},elements,querySelector:()=>({value:mode})})

test('preserves scoped identities and order, and accepts explicit preset selection', () => {
  const elements = [field('left','scope:b\nscope:a','combination'),field('right','preset:weekly','combination')]
  const input = {dataset:{operation:'preset_compare'},elements,querySelector:q=>({value:q.includes('right')?'preset':'rows'})}
  assert.deepEqual(operationInput(input), {left:['scope:b','scope:a'],right:'preset:weekly'})
  assert.deepEqual(operationInput(form('snapshot_history',[field('id',' ')])),{})
})

test('shim save binds a disabled preference to the selected revision and adapter', () => {
  const disable = {...field('enabled','on'),type:'checkbox',checked:false}
  const save = form('shim_save',[disable])
  assert.throws(()=>operationInput(save,null),/读取/)
  const identity = {pluginId:'row:one',version:'1.0.0',adapterId:'fixed'}
  assert.deepEqual(operationInput(save,{...identity,revision:3}), {...identity,expectedRevision:3,enabled:false})
})

test('sends same-origin JSON and preserves bounded backend refusal reasons', async () => {
  const fetcher = async (url,init) => {
    assert.equal(url,'/api/workbench/operation'); assert.equal(init.method,'POST'); assert.equal(init.credentials,'same-origin')
    assert.deepEqual(JSON.parse(init.body),{operation:'shim_experiment',input:{confirm:true}})
    return {status:403,ok:false,json:async()=>({ok:false,error:{code:'disabled'}})}
  }
  await assert.rejects(requestOperation(fetcher,'shim_experiment',{confirm:true}),/403.*disabled/)
  assert.deepEqual(await requestOperation(async()=>({ok:true,json:async()=>({ok:true,result:{rows:[]}})}),'verify_rows',{}),{rows:[]})
})

test('shim selector identifies scoped plugins and reports saved intent separately from support', () => {
  const p = {name:'same',version:'1',adapterId:'adapter',pluginId:'scope:A',enabled:true,observed:'unsupported'}
  const a = shimPresentation(p)
  assert.match(a.label,/scope:A/)
  const unsupported = {...p,adapterId:null}
  assert.match(shimPresentation(unsupported).label,/无匹配适配器/)
  assert.equal(shimPresentation(unsupported).canSave,false)
  assert.throws(()=>operationInput(form('shim_save',[]),unsupported),/无匹配适配器/)
  assert.notEqual(a.label,shimPresentation({...p,pluginId:'scope:B'}).label)
  assert.match(a.saved,/期望启用.*当前宿主不支持/)
  assert.doesNotMatch(a.saved,/等待下次加载/)
})
test('isolated experiment requires a named host-enabled target', () => {
  const target = {plugin:'one',hostVersion:'1',enabled:false}
  assert.equal(shimPresentation(null,target).allowed,false)
  assert.match(shimPresentation(null,target).targetLabel,/原因未提供/)
  for (const reason of ['The operator has not enabled the bounded fixture runner', 'The fixed fixture requires DSH 0.2.2-rc.1', 'Trusted bounded runner files or evidence directory unavailable']) {
    const display = shimPresentation(null,{...target,reason})
    assert.equal(display.allowed,false)
    assert.ok(display.targetLabel.includes(reason))
  }
  assert.equal(shimPresentation(null,{...target,enabled:true}).allowed,true)
  assert.equal(shimPresentation(null).allowed,false)
})

test('home counts distinct scoped rows across static findings and independent runtime evidence', () => {
  const findings = [{rowIds:['root:x','session:x']},{rowIds:['root:x']}]
  assert.deepEqual(conflictCounts({findings,runtime:{claims:[],conflicts:[{}]}}), {findings:2,rows:2,runtime:1})
  assert.deepEqual(conflictCounts({findings:[],runtime:{conflicts:[]}}), {findings:0,rows:0,runtime:0})
  assert.deepEqual(conflictCounts({runtime:null}), {findings:null,rows:null,runtime:null})
  assert.deepEqual(conflictCounts({findings:[{}]}), {findings:1,rows:null,runtime:null})
})

test('advertised modes expose controls and serialize to the dispatcher contract', () => {
  const page = renderPage()
  assert.match(page, /<option value="html">HTML 源码/)
  assert.match(page, /type="checkbox" name="dryRun"/)
  assert.match(page, /起始快照 ID（留空使用当前组合）<input name="fromId" list="wb-snapshots"\s*>/)
  assert.match(page, /留空查询前 12 行/)
  assert.deepEqual(operationInput(form('visualize_plugins',[field('format','html')])), {format:'html'})
  assert.deepEqual(operationInput(form('archive_snapshot',[{...field('dryRun','on'),type:'checkbox',checked:true}])), {dryRun:true})
  assert.deepEqual(operationInput(form('diff_combinations',[field('fromId',''),field('toId','archive-2')])), {toId:'archive-2'})
  assert.deepEqual(operationInput(form('check_upgrades',[field('rowIds','','list')])), {})
})

const operations = 'analyze_dependencies visualize_plugins verify_rows check_conflicts audit_configuration suggest_patch simulate_combination preset_compare archive_snapshot snapshot_history diff_combinations history_stats check_upgrades plan_upgrade shim_list shim_save shim_experiment'.split(' ')
test('each task has an independently submittable form in the workbench', () => {
  const page = renderPage()
  for (const op of operations) assert.ok(page.includes(`<form data-operation="${op}"`), op)
  assert.ok(page.includes('检查插件组合'))
  assert.ok(page.includes('运行隔离对照'))
})
