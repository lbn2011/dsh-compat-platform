import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { open, realpath } from 'node:fs/promises';
import { constants, lstatSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, normalize } from 'node:path';

const runnerFiles = ['run.sh','payload.sh','policy.py','arm.mjs','verify-sandbox.mjs','fixture/index.mjs','fixture/package.json']
  .map(name => `scripts/shim-experiment/${name}`)
  .concat(['host.sh','common.sh','envelope.sh','policy.sh'].map(name => `scripts/bounded-runner/${name}`));

// Inspect fixed files only. Trusted provisioning includes the reviewed runner
// release and fixture closure; task limits are checked inside the actual job.
function provisioned(root) {
  if (typeof root !== 'string' || !isAbsolute(root) || normalize(root) !== root || !process.geteuid) return false;
  const checked = new Set();
  function trusted(path, directory) {
    if (checked.has(path)) return;
    const st = lstatSync(path);
    if (!(directory ? st.isDirectory() : st.isFile()) || ![0,process.geteuid()].includes(st.uid) || (st.mode & 0o022)) {
      throw new Error('Untrusted runner location');
    }
    checked.add(path);
    if (path !== '/') trusted(dirname(path),true);
  }
  try {
    for (const file of runnerFiles) trusted(join(root,file),false);
    trusted(join(root,'docs/testing/runs'),true);
    return true;
  } catch { return false; }
}
const plugin = 'shim-serial-fixture@1.0.0';
const hostVersion = '0.2.2-rc.1';
const exec = promisify(execFile);
let busy = false;

export function experimentInfo(ctx) {
  let reason;
  if (ctx.shimExperimentEnabled !== true) reason = 'The operator has not enabled the bounded fixture runner';
  else if (ctx.hostVersion !== hostVersion) reason = 'The fixed fixture requires DSH 0.2.2-rc.1';
  else if (!provisioned(ctx.shimExperimentRoot)) reason = 'Trusted bounded runner files or evidence directory unavailable';
  return {plugin,hostVersion,enabled:!reason,...(reason && {reason})};
}

async function evidenceDir(runs, stdout, key, pattern) {
  const value = stdout.split('\n').find(line => line.startsWith(`${key}=`))?.slice(key.length + 1);
  if (!value || dirname(value) !== runs || !pattern.test(basename(value))) return null;
  return await realpath(value) === value ? value : null;
}

async function text(dir, file) {
  if (!dir) return '';
  try {
    const fd = await open(join(dir,file),constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const stat = await fd.stat();
      if (!stat.isFile() || stat.size > 16384) return '';
      return (await fd.readFile('utf8')).trim();
    } finally { await fd.close(); }
  } catch (error) { if (error.code === 'ENOENT') return ''; throw error; }
}

// Project only the fixed fixture's recorded phases. Never forward raw events.
export function projectArm(mode, jsonl) {
  const phases = new Map();
  for (const line of jsonl.split('\n')) {
    try {
      const row = JSON.parse(line);
      if (row?.mode === mode && ['mount','native-call','arm-result'].includes(row.phase)) phases.set(row.phase,row);
    } catch { /* Non-event output has no evidentiary value. */ }
  }
  const phase = (name,allowed) => {
    const status = phases.get(name)?.status;
    return allowed.includes(status) ? status : 'unknown';
  };
  const mount = phase('mount',['passed','failed']);
  const nativeCall = phase('native-call',['passed','failed','not-reached']);
  const result = phases.get('arm-result');
  let outcome = result?.status === 'failed' ? 'failed' : 'unknown';
  if (mode === 'off' && mount === 'failed' && nativeCall === 'not-reached' &&
      result?.status === 'expected-difference' && result.expectedMountFailure === true) outcome = 'expected-mount-failure';
  if (mode === 'on' && mount === 'passed' && nativeCall === 'passed' && result?.status === 'passed' &&
      result.executionMode === 'exclusive' && result.maxActive === 1 &&
      JSON.stringify(result.trace) === '["start:1","end:1","start:2","end:2"]') {
    return {mount,nativeCall,outcome:'serialized',executionMode:'exclusive',maxActive:1};
  }
  return {mount,nativeCall,outcome};
}

export async function runExperiment(ctx) {
  const info = experimentInfo(ctx);
  const refused = reason => ({...info,status:'refused',arms:[],reason});
  if (!info.enabled) return refused(info.reason);
  const root = ctx.shimExperimentRoot;
  const runs = join(root,'docs/testing/runs');
  const script = join(root,'scripts/shim-experiment/run.sh');
  if (busy) return refused('Another fixed fixture request is running');
  busy = true;
  try {
    let stdout, stderr, code = 0;
    try {
      ({stdout,stderr} = await exec('/bin/bash',[script,'--enable-experiment','--plugin',plugin,'--host',hostVersion],
        {cwd:root,env:{PATH:'/usr/bin:/bin',LANG:'C'},timeout:240000,maxBuffer:16384}));
    } catch (error) {
      stdout = error.stdout ?? ''; stderr = error.stderr || error.message; code = error.code ?? -1;
    }
    const pre = await evidenceDir(runs, stdout,'preflight_dir',/^shim-preflight-[a-zA-Z0-9]+$/);
    const run = await evidenceDir(runs, stdout,'run_dir',/^[a-zA-Z0-9_-]+-shim-experiment-[0-9]+-[0-9]+$/);
    const pair = JSON.parse(await text(run,'pair-result.json') || 'null');
    const recorded = JSON.parse(await text(run,'process-statuses.json') || '[]');
    const arms = [];
    for (const mode of ['off','on']) {
      const status = recorded.find(arm => arm?.mode === mode && Number.isInteger(arm.exitCode));
      const lines = await text(run,`${mode}-stdout.jsonl`);
      if (status || lines) arms.push({mode,exitCode:status?.exitCode ?? null,...projectArm(mode,lines)});
    }
    if (code === 0 && pair?.status === 'completed' && arms.length === 2 && arms.every(arm=>arm.exitCode === 0) &&
        arms[0].outcome === 'expected-mount-failure' && arms[1].outcome === 'serialized') {
      return {...info,status:'completed',arms,evidence:basename(run)};
    }
    const summary = JSON.parse(await text(pre,'result.json') || 'null');
    let reason = 'Runner returned without complete paired evidence';
    if (summary?.stage === 'task-envelope' && summary.reason === 'system manager unavailable; no verified delegated task cgroup') reason = summary.reason;
    else if (await text(pre,'prepare.stderr')) reason = 'Fixed fixture metadata or input preflight failed';
    else if (await text(pre,'diagnose.stderr')) reason = 'Task environment inspection failed';
    else if (code === 75) reason = 'Shared acceptance lock unavailable';
    else if (code === 73) reason = 'Runner could not create complete evidence';
    else if (code === 70) reason = 'Runner preflight or task envelope refused';
    return {...info,status:run || code === 0 ? 'incomplete' : 'refused',arms,reason:String(reason).slice(0,1500),evidence:run || pre ? basename(run || pre) : null};
  } finally { busy = false; }
}
