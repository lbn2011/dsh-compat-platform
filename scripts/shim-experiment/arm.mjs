// Each arm is a fresh process, entered only from the verified bounded payload.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { verifySandbox } from './verify-sandbox.mjs';

const [mode, manifestPath, group, outsideNetwork] = process.argv.slice(2);
const record = (phase, result) => console.log(JSON.stringify({ mode, phase, ...result }));
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
manifest.manifestPath = manifestPath;
assert.ok(mode === 'off' || mode === 'on');
record('sandbox', { status: 'verified', proof: verifySandbox(manifest, group, outsideNetwork) });
assert.equal(process.version, 'v26.13.1', 'fixed Node runtime');
const load = file => import(pathToFileURL(file).href);
let ctx;
try {
  // These imports happen strictly after the builtins-only sandbox gate above.
  const { Context } = await load(manifest.inputs.cordis);
  const { default: ToolsService } = await load(manifest.inputs.tools);
  const native = await load(manifest.inputs.native);
  const { createSingleToolInvoker } = await load(manifest.inputs.driver);
  ctx = new Context();
  ctx.provide('systemPrompt', { tools: () => () => {}, section: () => () => {} });
  await ctx.plugin(ToolsService).await();
  await ctx.plugin(native).await();
  record('host', { status: 'ready', version: manifest.host, node: process.version,
    tools: 'installed ToolsService', executor: 'installed NativeToolExecutor', driver: manifest.inputs.driver,
    systemPrompt: 'no-model synthetic plumbing; no GUI/app/profile boot',
    agent: 'synthetic plain { ctx }; not a host-managed Agent',
    authorization: 'default root policy only; complete host identity/hooks/authorization not verified' });
  const executor = ctx.tools.selectExecutor();
  const rawExecute = executor.execute.bind(executor);
  const batches = [];
  executor.execute = async input => {
    const observation = { calls: input.calls, maxParallelToolCalls: input.maxParallelToolCalls };
    batches.push(observation);
    const value = await rawExecute(input);
    observation.result = value;
    return value;
  };
  let fixture;
  try {
    fixture = await load(manifest.inputs.fixture);
    record('import', { status: 'passed', plugin: manifest.plugin });
  } catch (error) {
    record('import', { status: 'failed', error: error.stack });
    throw error;
  }
  let mounted = false;
  let mountError;
  try {
    if (mode === 'on') {
      const { mountCompat } = await load(manifest.inputs.shim);
      const notes = [];
      // No global module hook, events patch, Fiber patch or profile installation.
      const installed = mountCompat(ctx, fixture, { notes });
      await installed.fiber.await();
      record('mount', { status: 'passed', notes });
    } else {
      await ctx.plugin(fixture).await();
      record('mount', { status: 'passed' });
    }
    mounted = true;
  } catch (error) {
    mountError = error;
    record('mount', { status: 'failed', error: error.stack });
  }
  if (mode === 'off') {
    assert.equal(mounted, false, 'off arm must expose the legacy service-shape break');
    assert.match(String(mountError), /executionMode.*not a function/);
    assert.equal(fixture.definitions.size, 0, 'failed mount registers no tools');
    record('native-call', { status: 'not-reached', reason: 'expected off-arm mount failure' });
    record('arm-result', { status: 'expected-difference', expectedMountFailure: true });
  } else {
    if (mountError) throw mountError;
    assert.deepEqual(fixture.modes, [{ kind: 'exclusive' }]);
    const agent = { ctx };
    const driver = createSingleToolInvoker({ tools: ctx.tools, agent,
      signal: new AbortController().signal, allowlist: ['shim_fixture_serial'], ownToolNames: [],
      isOwnedByAllowedSource: name => fixture.definitions.has(name)
        && ctx.tools.get(name, agent) === fixture.definitions.get(name) });
    let verdict;
    try {
      verdict = await driver.invoke('shim_fixture_serial', {});
    } finally {
      driver.close();
      // Preserve actual native input and output even when the driver reports failure.
      record('native-call', { status: verdict?.ok ? 'passed' : 'failed', verdict, batches });
    }
    assert.equal(verdict.code, 'INVOKE_OK');
    assert.equal(batches.length, 3, 'one kit call and two adapted native calls');
    assert.ok(batches.every(batch => batch.calls.length === 1 && batch.maxParallelToolCalls === 1));
    assert.deepEqual(fixture.trace, ['start:1', 'end:1', 'start:2', 'end:2']);
    const value = batches[0].result.results[0].result.value;
    assert.equal(value.maxActive, 1);
    record('arm-result', { status: 'passed', executionMode: 'exclusive', maxActive: value.maxActive,
      trace: fixture.trace, assertion: 'native-service execution, serial legacy adaptation, batch width one' });
  }
} catch (error) {
  record('arm-result', { status: 'failed', error: error.stack });
  process.exitCode = 72;
} finally {
  if (ctx) await ctx.fiber.dispose();
}
