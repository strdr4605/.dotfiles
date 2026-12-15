import test from 'node:test';
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PI_DIST } from './pi-dist.mjs';

const { loadExtensions } = await import(join(PI_DIST, 'core/extensions/loader.js'));

const root = dirname(fileURLToPath(import.meta.url));
const note = 'GOAL: review\nCONSTRAINTS: POC only\nVERIFIED PROGRESS: read adapter.ts\nBLOCKER: none\nNEXT ACTION: run checks';

async function harness(run, restoredBranch) {
  const loaded = await loadExtensions([join(root, 'adapter.ts')], root);
  assert.deepEqual(loaded.errors, []);
  for (const [k, v] of Object.entries({ 'compact-soft-at': '20k', 'compact-at': '30k', 'compact-buffer': '20k' })) loaded.runtime.flagValues.set(k, v);
  const extension = loaded.extensions[0];
  const entries = [];
  const sent = [];
  const statuses = [];
  let tokens = 50000;
  let compactions = 0;
  loaded.runtime.appendEntry = (customType, data) => {
    const entry = { type: 'custom', customType, data: structuredClone(data) };
    entries.push(entry);
    branch.push(entry);
  };
  loaded.runtime.sendMessage = (message, options) => sent.push({ message, options });
  loaded.runtime.sendUserMessage = (message, options) => sent.push({ message, options });
  const branch = Array.from({ length: 40 }, (_, i) => ({ type: 'message', id: `m${i}`, message: { role: i % 2 ? 'assistant' : 'user', content: [{ type: 'text', text: 'history '.repeat(2000) }], timestamp: i } }));
  if (restoredBranch) branch.splice(0, branch.length, ...structuredClone(restoredBranch));
  const ctx = {
    cwd: root, mode: 'rpc', hasUI: true,
    model: { id: 'fake', provider: 'fake', contextWindow: 200000 },
    sessionManager: { getBranch: () => branch },
    getContextUsage: () => ({ tokens, contextWindow: 200000, percent: tokens / 2000 }),
    isIdle: () => true,
    compact: () => { compactions++; },
    ui: { setFooter() {}, setStatus: (k, v) => statuses.push([k, v]), notify() {} },
  };
  const emit = async (name, data = {}) => {
    let result;
    for (const handler of extension.handlers.get(name) ?? []) result = await handler(data, ctx);
    return result;
  };
  const execute = (text = note, signal) => extension.tools.get('self_compact').definition.execute('call', { note_to_self: text }, signal, undefined, ctx);
  const state = () => entries.filter(e => e.customType === 'self-compact-state').at(-1)?.data;
  try {
    await emit('session_start', { reason: 'startup' });
    await run({ emit, execute, state, sent, entries, statuses, extension, ctx, branch, setTokens: n => { tokens = n; }, compactions: () => compactions });
  } finally { await emit('session_shutdown'); }
}

test('checkpoint field matrix rejects missing/blank fields, trailing text, oversized and aborted notes without saving', async () => {
  await harness(async ({ execute, state }) => {
    for (const heading of ['GOAL', 'CONSTRAINTS', 'VERIFIED PROGRESS', 'BLOCKER', 'NEXT ACTION']) {
      await assert.rejects(() => execute(note.split('\n').filter(line => !line.startsWith(heading + ':')).join('\n')));
      await assert.rejects(() => execute(note.replace(new RegExp(`${heading}: [^\\n]*`), `${heading}: `)));
    }
    await assert.rejects(() => execute(note + '\nextra'));
    await assert.rejects(() => execute(note + 'x'.repeat(24000)), /exceeds/);
    await assert.rejects(() => execute(note, AbortSignal.abort()), /cancelled/);
    assert.equal(state()?.handoff, undefined);
  });
});

test('two cycles preserve exact bytes, gate tools, journal done and re-arm thresholds', async () => {
  await harness(async ({ execute, emit, state, sent, setTokens, compactions }) => {
    for (let cycle = 1; cycle <= 2; cycle++) {
      setTokens(50000);
      assert.equal((await emit('tool_call', { toolName: 'bash', toolCallId: 'other' })).block, true);
      assert.equal(await emit('tool_call', { toolName: 'view_context' }), undefined);
      const raw = note + '\n\n';
      assert.equal((await execute(raw)).terminate, true);
      assert.equal(state().handoff.note, raw);
      await emit('agent_settled');
      assert.equal(compactions(), cycle);
      assert.equal(state().handoff.status, 'compacting');
      await assert.rejects(() => execute(), /already in progress/);
      setTokens(1000);
      await emit('session_compact', { reason: 'manual' });
      assert.equal(sent.at(-1).message.content, raw);
      assert.equal(sent.at(-1).options.triggerTurn, true);
      await emit('message_end', { message: { role: 'custom', ...sent.at(-1).message } });
      assert.equal(state().handoff.status, 'done');
      assert.equal(state().cycle, cycle);
      assert.equal(await emit('tool_call', { toolName: 'bash' }), undefined);
    }
  });
});

test('failed/cancelled compaction retains note and lock; same-note retry succeeds', async () => {
  await harness(async ({ execute, emit, state, setTokens, compactions }) => {
    await execute();
    await emit('agent_settled');
    await emit('session_compact_failed', { reason: 'manual', aborted: true });
    assert.equal(state().handoff.status, 'failed');
    assert.equal(state().handoff.attempts, 1);
    assert.equal(state().locked, true);
    assert.equal(state().handoff.note, note);
    assert.equal((await emit('tool_call', { toolName: 'bash' })).block, true);
    await assert.rejects(() => execute(note.replace('run checks', 'invent work')), /already saved/);
    await execute();
    await emit('agent_settled');
    assert.equal(compactions(), 2);
    setTokens(1000);
    await emit('session_compact', { reason: 'manual' });
    assert.equal(state().handoff.status, 'ready');
    assert.equal(state().locked, false);
  });
});

test('native manual/extension/overflow routing passes through; threshold cancels', async () => {
  await harness(async ({ emit }) => {
    for (const reason of ['manual', 'extension', 'overflow']) assert.equal(await emit('session_before_compact', { reason }), undefined);
    assert.deepEqual(await emit('session_before_compact', { reason: 'threshold' }), { cancel: true });
  });
});

test('both commands preserve gauge ownership', async () => {
  await harness(async ({ extension, ctx, statuses }) => {
    assert.equal(statuses.length, 1);
    assert.equal(statuses[0][0], 'self-compact');
    assert.match(statuses[0][1], /^▓{11}╏▓{7}┃ 100% 50\.0k\/50\.0k BLOCKED ∅$/);
    for (const command of extension.commands.values()) await command.handler('', ctx);
    assert.equal(statuses.length, 1);
  });
});

test('no-material pressure leaves tools available without impossible checkpoint follow-ups', async () => {
  await harness(async ({ branch, emit, state, sent, entries }) => {
    branch.length = 0;
    const before = entries.length;
    assert.equal(await emit('session_before_compact', { reason: 'threshold' }), undefined);
    await emit('turn_end');
    await emit('agent_end');
    assert.equal(state()?.locked ?? false, false);
    assert.equal(await emit('tool_call', { toolName: 'bash' }), undefined);
    assert.equal(sent.length, 0);
    assert.equal(entries.slice(before).some(entry => entry.customType === 'self-compact-phase'), false);
  }, []);
});


test('mutation ledger mirrors Claude: mutating tools only, no failed results, no read-only hc commands', async () => {
  await harness(async ({ emit, entries }) => {
    const mutations = () => entries.filter(entry => entry.customType === 'self-compact-mutation').length;
    const result = (toolName, input = {}, isError = false) => emit('tool_result', { type: 'tool_result', toolName, toolCallId: 'call', input, content: [], isError });
    const before = mutations();
    await result('read', { path: 'x' });
    await result('view_context', {});
    await result('write', { path: 'x' }, true);
    await result('edit', { path: 'x' }, true);
    await result('bash', { command: 'npm test' }, true);
    for (const command of ['hc ls', 'hc read t4q', 'hc get t4q --json', 'hc wait t4q', 'hc send t4q "use port 8002; see a|b > c"', "hc send t4q 'x && y'"]) {
      await result('bash', { command });
    }
    assert.equal(mutations(), before, 'reads, failed results and plain hc coordination do not stale the checkpoint');
    await result('write', { path: 'x' });
    await result('edit', { path: 'x' });
    await result('bash', { command: 'npm test' });
    for (const command of ['hc run --bg --name sc.x worker "t"', 'hc exec --on vm ls', 'hc ls; rm x', 'hc get t4q --json | jq .', 'hc send t4q "$(cat f)"', 'hc send t4q "`id`"', 'hc ls > out.txt', 'echo hc ls']) {
      await result('bash', { command });
    }
    assert.equal(mutations(), before + 11, 'every other mutating result stales the checkpoint');
  });
});

test('cancelled intent cannot claim a later unrelated native summary', async () => {
  await harness(async ({ execute, emit, branch }) => {
    await execute();
    await emit('agent_settled');
    await emit('session_before_compact', { reason: 'manual' });
    await emit('session_compact_failed', { reason: 'manual', aborted: true });
    assert.equal(branch.filter(e => e.customType === 'self-compact-native-intent').at(-1).data.handoffId, null);
    branch.push({ type: 'compaction', id: 'unrelated', summary: 'Unrelated native summary' });
    await harness(async ({ sent, state }) => {
      assert.equal(sent.length, 0);
      assert.equal(state().locked, true);
      assert.notEqual(state().handoff.status, 'ready');
    }, branch);
  });
});

test('active branch without intent cannot claim a sibling summary', async () => {
  await harness(async ({ execute, emit, branch }) => {
    await execute();
    await emit('agent_settled');
    const fork = structuredClone(branch);
    await emit('session_before_compact', { reason: 'manual' });
    fork.push({ type: 'compaction', id: 'sibling-summary', summary: 'Other branch summary' });
    await harness(async ({ sent, state }) => {
      assert.equal(sent.length, 0);
      assert.equal(state().locked, true);
      assert.notEqual(state().handoff.status, 'ready');
    }, fork);
  });
});

test('native durable intent recovers summary-before-ready with exact note and no second summary', async () => {
  await harness(async ({ execute, emit, branch, state }) => {
    const raw = note + '\n\n';
    await execute(raw);
    await emit('agent_settled');
    await emit('session_before_compact', { reason: 'manual' });
    assert.equal(branch.at(-1).customType, 'self-compact-native-intent');
    const native = { type: 'compaction', id: 'native-summary', summary: 'Native summary', details: { readFiles: [] } };
    branch.push(native); // Simulate termination at appendCompaction, before session_compact.
    const durable = structuredClone(branch);
    await harness(async ({ sent, compactions, state: recovered }) => {
      assert.equal(sent.length, 1);
      assert.equal(sent[0].message.content, raw);
      assert.equal(recovered().locked, false);
      assert.equal(recovered().cycle, 1);
      await new Promise(resolve => setTimeout(resolve, 550));
      assert.equal(compactions(), 0);
    }, durable);
    assert.equal(state().handoff.status, 'compacting');
    assert.deepEqual(native.details, { readFiles: [] });
  });
});
