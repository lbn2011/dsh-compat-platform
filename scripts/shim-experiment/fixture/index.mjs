// Fixed local fixture. No filesystem, network, shell, credential or third-party imports.
export const name = 'shim-serial-fixture';
export const inject = ['tools'];
export const definitions = new Map();
export const trace = [];
export const modes = [];
let active = 0;
let maxActive = 0;
const output = schema => ({ schema, render: (_args, value) => JSON.stringify(value) });

export function apply(ctx) {
  // This deliberately fails during off-arm mounting, after successful import.
  const mode = ctx.tools.executionMode({ name: 'shim_fixture_echo' });
  modes.push(mode);
  if (mode.kind !== 'exclusive') throw new Error('legacy fixture requires exclusive mode');
  const echo = {
    name: 'shim_fixture_echo', description: 'Return a synthetic ordinal after one timer tick',
    parameters: { type: 'object', properties: { ordinal: { type: 'integer' } }, required: ['ordinal'], additionalProperties: false },
    isConcurrencySafe: () => true,
    output: output({ type: 'object', properties: { ordinal: { type: 'integer' } }, required: ['ordinal'], additionalProperties: false }),
    async execute({ ordinal }) {
      active++;
      maxActive = Math.max(maxActive, active);
      trace.push(`start:${ordinal}`);
      await new Promise(resolve => setTimeout(resolve, 2));
      trace.push(`end:${ordinal}`);
      active--;
      return { ordinal };
    },
  };
  const serial = {
    name: 'shim_fixture_serial', description: 'Two harmless legacy calls respecting executionMode',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    output: output({ type: 'object', properties: { maxActive: { type: 'integer' }, order: { type: 'string' } }, required: ['maxActive', 'order'], additionalProperties: false }),
    async execute(_args, exec) {
      for (const ordinal of [1, 2]) {
        const current = ctx.tools.executionMode({ name: echo.name });
        if (current.kind !== 'exclusive') throw new Error('exclusive contract changed');
        const entry = await ctx.tools.execute({ name: echo.name, callId: `legacy-${ordinal}`,
          arguments: JSON.stringify({ ordinal }), signal: exec.signal, agent: exec.agent });
        if (entry.result?.isError !== false || entry.result.value?.ordinal !== ordinal) {
          throw new Error('legacy adapter did not return the native single-call outcome');
        }
      }
      return { maxActive, order: trace.join(',') };
    },
  };
  for (const definition of [echo, serial]) {
    ctx.tools.registerTool(definition);
    definitions.set(definition.name, definition);
  }
}
