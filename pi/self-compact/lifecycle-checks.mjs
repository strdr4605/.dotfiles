import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { PI_DIST } from './pi-dist.mjs';

const { ProgramStatusReporter } = await import(join(PI_DIST, 'modes/interactive/program-status-reporter.js'));

// Sanitized replay of a real smoke run, in the order Pi emitted it. verification/ is gitignored,
// so a clean checkout has no rpc.jsonl: the event sequence lives here instead. Tool traffic,
// extension UI traffic and message bodies are dropped; the status reporter only reads these fields.
const events = [
  { type: 'agent_start' },
  { type: 'message_end', message: { role: 'assistant', stopReason: 'toolUse' } },
  { type: 'compaction_start', reason: 'manual' },
  { type: 'agent_settled', aborted: false },
  { type: 'compaction_end', reason: 'manual', aborted: false },
  { type: 'agent_start' },
  { type: 'message_end', message: { role: 'custom', customType: 'self-compact-handoff' } },
  { type: 'message_end', message: { role: 'assistant', stopReason: 'stop' } },
  { type: 'agent_settled', aborted: false },
];

test('actual smoke event replay exposes intermediate root done before handoff', () => {
  const reports = [];
  const reporter = new ProgramStatusReporter(() => ({ setProgramStatus: status => reports.push(status) }), () => 'self-compact-review');
  const handoff = events.findIndex(e => e.type === 'message_end' && e.message?.customType === 'self-compact-handoff');
  assert.ok(handoff > 0);
  for (const event of events.slice(0, handoff)) reporter.handleEvent(event);
  assert.ok(reports.some(s => s.state === 'done'), 'OSC root done is emitted before checkpoint delivery');
  assert.ok(reports.some(s => s.state === 'working' && s.message === 'Compacting context'));
  for (const event of events.slice(handoff)) reporter.handleEvent(event);
  assert.equal(reports.at(-1).state, 'done');
  // This tests Pi's actual status reporter. It does not test a live hc wait or a PTY.
});
