import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const cycles = Number(process.env.SC_REVIEW_CYCLES ?? 1);
const summaryFailures = Number(process.env.SC_REVIEW_SUMMARY_FAIL ?? 0);
assert.ok(Number.isInteger(cycles) && cycles >= 1 && cycles <= 3);
assert.ok(Number.isInteger(summaryFailures) && summaryFailures >= 0 && summaryFailures <= 6);
const dir = join(root, 'verification', new Date().toISOString().replaceAll(':', '-'));
mkdirSync(join(dir, '.pi'), { recursive: true });
mkdirSync(join(dir, 'agent'), { recursive: true });
writeFileSync(join(dir, '.pi/settings.json'), JSON.stringify({ compaction: { enabled: true, keepRecentTokens: 500, reserveTokens: 16384 } }));
const note = 'GOAL: prove same-session continuation.\nCONSTRAINTS: offline; no live provider.\nVERIFIED PROGRESS: scripted shell tool returned filler successfully.\nBLOCKER: none.\nNEXT ACTION: write result.txt containing exactly done, then reply Task complete.';
const proc = spawn('/bin/bash', [join(root, 'launch.sh'), '--mode', 'rpc', '--no-extensions', '--no-skills', '--no-prompt-templates', '--no-context-files', '-a', '-e', join(root, 'smoke-provider.ts'), '--model', 'fake/scripted', '--session-dir', join(dir, 'sessions'), '--compact-soft-at', '6k', '--compact-at', '10k', '--compact-buffer', '4k'], {
  cwd: dir,
  env: { ...process.env, HC_TERMINAL_ID: '', PI_CODING_AGENT_DIR: join(dir, 'agent'), PI_OFFLINE: '1', PI_SKIP_VERSION_CHECK: '1', SC_FAKE_CYCLES: String(cycles), SC_FAKE_SUMMARY_FAIL: String(summaryFailures), SC_FAKE_BASE: '2000', SC_FAKE_STEP: '4000', SC_FAKE_WINDOW: '200000', SC_FAKE_NOTE: note, SC_FAKE_TRACE: join(dir, 'trace.jsonl') },
});
const events = [];
let output = '', stderr = '', buffer = '';
let finish;
const completed = new Promise(resolve => { finish = resolve; });
proc.stdout.on('data', chunk => {
  output += chunk;
  buffer += chunk;
  let end;
  while ((end = buffer.indexOf('\n')) >= 0) {
    const line = buffer.slice(0, end); buffer = buffer.slice(end + 1);
    let event;
    try { event = JSON.parse(line); } catch { continue; }
    events.push(event);
    if (event.type === 'agent_settled' && events.some(e => e.type === 'tool_execution_end' && e.toolName === 'write' && !e.isError)) finish();
  }
});
proc.stderr.on('data', chunk => { stderr += chunk; });
proc.on('error', error => { stderr += error; finish(); });
proc.on('exit', () => finish());
const timer = setTimeout(() => { stderr += '\nSMOKE TIMEOUT'; finish(); }, 45000);
try {
  proc.stdin.write(JSON.stringify({ id: 'start', type: 'prompt', message: 'Start scripted work; follow checkpoint after compaction.' }) + '\n');
  await completed;
  const handoff = events.findIndex(e => e.type === 'message_end' && e.message?.customType === 'self-compact-handoff');
  assert.ok(handoff >= 0, 'handoff delivered');
  assert.equal(events[handoff].message.content, note, 'checkpoint returned verbatim');
  assert.ok(events.some(e => e.type === 'compaction_end' && !e.aborted), 'compaction succeeded');
  assert.ok(events.some(e => e.type === 'tool_execution_end' && e.toolName === 'bash' && e.isError && JSON.stringify(e.result).includes('blocked by self-compact')), 'forced tool gate exercised');
  assert.ok(events.slice(handoff).some(e => e.type === 'tool_execution_end' && e.toolName === 'write' && !e.isError), 'work resumed after handoff');
  assert.equal(events.filter(e => e.type === 'message_end' && e.message?.role === 'user').length, 1, 'one human prompt');
  assert.equal(readFileSync(join(dir, 'result.txt'), 'utf8'), 'done');
  assert.equal(events.filter(e => e.type === 'agent_start').length, cycles + 1, 'initial run plus automatic continuations');
  const handoffs = events.filter(e => e.type === 'message_end' && e.message?.customType === 'self-compact-handoff');
  assert.equal(handoffs.length, cycles);
  for (const event of handoffs) assert.equal(event.message.content, note);
  if (summaryFailures) {
    const trace = readFileSync(join(dir, 'trace.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
    assert.ok(trace.filter(e => e.kind === 'summary').length > summaryFailures, 'summary failures followed by success');
  }
  const prematureSettled = events.slice(0, handoff).filter(e => e.type === 'agent_settled').length;
  assert.ok(prematureSettled >= 1, 'documented intermediate settled boundary observed');
  const sessions = readdirSync(join(dir, 'sessions')).filter(name => name.endsWith('.jsonl'));
  assert.equal(sessions.length, 1, 'same session file');
  const entries = readFileSync(join(dir, 'sessions', sessions[0]), 'utf8').trim().split('\n').map(JSON.parse);
  const phases = entries.filter(e => e.customType === 'self-compact-phase').map(e => e.data.level);
  assert.deepEqual(phases.slice(0, 3), ['notice', 'warning', 'forced']);
  const result = { result: 'PASS', cycles, summaryFailures, node: process.version, pi: execFileSync(process.env.PI_BIN || 'pi', ['--version'], { encoding: 'utf8' }).trim(), notice: 6000, warning: 10000, gate: 14000, phases, session: sessions[0], humanPrompts: 1, prematureSettled, handoffs: events.filter(e => e.type === 'message_end' && e.message?.customType === 'self-compact-handoff').length, agentStarts: events.filter(e => e.type === 'agent_start').length, note, dir };
  writeFileSync(join(dir, 'result.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify(result, null, 2));
} finally {
  clearTimeout(timer);
  writeFileSync(join(dir, 'rpc.jsonl'), output);
  writeFileSync(join(dir, 'stderr.log'), stderr);
  proc.stdin.end();
  proc.kill('SIGTERM');
  const killTimer = setTimeout(() => proc.kill('SIGKILL'), 3000);
  killTimer.unref();
  console.log('Artifacts: ' + dir);
}
