import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { dispatchShimOperation as dispatch } from '../src/workbench/shim.js';

async function profile(t) {
  const profileDir = await mkdtemp(join(tmpdir(), 'workbench-shim-'));
  t.after(() => rm(profileDir, {recursive:true, force:true}));
  return { profileDir, profileId:'web', hostVersion:'0.2.2-rc.1', rows:[
    {id:'target',persistentIdentityVerified:true,name:'@swimmwatch/dsh-tool-search',version:'1.0.0'},
    {id:'control',name:'native-plugin',version:'1.0.0'}
  ] };
}
test('fixture projection exposes only observed arm outcomes', async () => {
  const { projectArm } = await import('../src/workbench/shim-experiment.js');
  const arm = (mode, ...events) => projectArm(mode, events.map(event => JSON.stringify({mode,...event})).join('\n'));
  const off = arm('off',{phase:'mount',status:'failed',error:'private'},{phase:'native-call',status:'not-reached'},
    {phase:'arm-result',status:'expected-difference',expectedMountFailure:true});
  assert.equal(off.outcome,'expected-mount-failure');
  assert.equal(off.nativeCall,'not-reached');
  assert.ok(!JSON.stringify(off).includes('private'));
  const on = arm('on',{phase:'mount',status:'passed'},{phase:'native-call',status:'passed',batches:['private']},
    {phase:'arm-result',status:'passed',executionMode:'exclusive',maxActive:1,trace:['start:1','end:1','start:2','end:2']});
  assert.equal(on.outcome,'serialized');
  assert.equal(on.maxActive,1);
  assert.ok(!JSON.stringify(on).includes('private'));
  assert.equal(arm('on').outcome,'unknown');
  assert.equal(arm('on',{phase:'arm-result',status:'passed'}).outcome,'unknown');
});

const list = async ctx => (await dispatch('shim_list', {}, ctx)).plugins;
const save = (ctx, row, enabled = true) => dispatch('shim_save', {
  pluginId:row.pluginId, version:row.version, adapterId:row.adapterId, expectedRevision:row.revision, enabled
}, ctx);

test('intent persists by scoped identity and never becomes a load receipt', async t => {
  const ctx = await profile(t);
  const [target, control] = await list(ctx);
  assert.equal(control.adapterId, null);
  const results = await Promise.allSettled([save(ctx,target),save(ctx,target)]);
  assert.equal(results.filter(x=>x.status === 'fulfilled').length,1);
  assert.equal(results.find(x=>x.status === 'rejected').reason.statusCode,409);
  const [readBack, unchanged] = await list({...ctx});
  assert.equal(readBack.enabled,true);
  assert.equal(readBack.revision,1);
  assert.equal(readBack.observed,'unsupported');
  assert.equal(readBack.receipt,null);
  assert.deepEqual(unchanged,control);
  assert.equal((await list({...ctx,profileId:'other'}))[0].revision,0);
  const drift = {...ctx,rows:[{...ctx.rows[0],version:'2.0.0'}]};
  assert.equal((await list(drift))[0].enabled,false);
  await assert.rejects(save(drift,readBack), {statusCode:409});
  await assert.rejects(save(ctx,control), {statusCode:422});
  const {plugin} = await save(ctx,readBack,false);
  assert.equal(plugin.enabled,false);
  assert.equal(plugin.revision,2);
  assert.equal(plugin.receipt,null);
});

test('experiments require explicit confirmation, fixed target and operator opt-in', async t => {
  const ctx = await profile(t);
  const call = input => dispatch('shim_experiment',input,ctx);
  await assert.rejects(call({}),{statusCode:400});
  await assert.rejects(call({confirm:true,plugin:'target'}),{statusCode:400});
  const result = await call({confirm:true});
  assert.equal(result.status,'refused');
  assert.deepEqual(result.arms,[]);
  assert.equal(result.plugin,'shim-serial-fixture@1.0.0');
});

test('unstable row identities cannot expose or save a preference', async t => {
  const ctx = await profile(t);
  const [stable] = await list(ctx);
  await save(ctx,stable);
  ctx.rows[0].persistentIdentityVerified = false;
  const [unstable] = await list(ctx);
  assert.equal(unstable.adapterId,null);
  assert.equal(unstable.enabled,false);
  await assert.rejects(save(ctx,stable), {statusCode:422});
});

test('operator opt-in alone cannot advertise a runner', async t => {
  const ctx = {...await profile(t),shimExperimentEnabled:true};
  for (const root of [undefined, './relative', ctx.profileDir]) {
    ctx.shimExperimentRoot = root;
    const {experiment} = await dispatch('shim_list',{},ctx);
    assert.equal(experiment.enabled,false);
    const result = await dispatch('shim_experiment',{confirm:true},ctx);
    assert.equal(result.status,'refused');
    assert.match(result.reason,/runner/i);
    assert.deepEqual(result.arms,[]);
  }
});
