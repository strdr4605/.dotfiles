import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const dir = join(root, 'verification', 'crash-' + new Date().toISOString().replaceAll(':', '-'));
mkdirSync(join(dir, '.pi'), { recursive: true });
mkdirSync(join(dir, 'agent'), { recursive: true });
writeFileSync(join(dir, '.pi/settings.json'), JSON.stringify({ compaction: { enabled: true, keepRecentTokens: 500, reserveTokens: 16384 } }));
const note = 'GOAL: prove durable restart.\nCONSTRAINTS: offline.\nVERIFIED PROGRESS: scripted tools returned filler.\nBLOCKER: none.\nNEXT ACTION: write result.txt containing exactly done, then reply Task complete.\n\n';
const first = await run(true);
assert.equal(first.signal, 'SIGKILL', 'crash hook killed the real process');
const files = readdirSync(join(dir, 'sessions')).filter(name => name.endsWith('.jsonl'));
assert.equal(files.length, 1);
const session = join(dir, 'sessions', files[0]);
const before = entries(session);
assert.equal(before.filter(e => e.type === 'compaction').length, 1);
assert.equal(before.filter(e => e.customType === 'self-compact-state').at(-1).data.handoff.status, 'compacting');
const native = before.find(e => e.type === 'compaction');
assert.equal(native.details?.handoffId, undefined, 'native summary metadata is unchanged');
const resumed = await run(false, session);
const handoffs = resumed.events.filter(e => e.type === 'message_end' && e.message?.customType === 'self-compact-handoff');
assert.equal(handoffs.length, 1);
assert.equal(handoffs[0].message.content, note);
assert.equal(resumed.events.some(e => e.type === 'message_end' && e.message?.role === 'user'), false, 'no restart prompt');
assert.equal(entries(session).filter(e => e.type === 'compaction').length, 1, 'no second summary');
assert.equal(readFileSync(join(dir, 'result.txt'), 'utf8'), 'done');
const result = { result: 'PASS', dir, signal: first.signal, handoffs: handoffs.length, summaries: 1, restartPrompts: 0 };
writeFileSync(join(dir, 'result.json'), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));

function entries(path) {
  return readFileSync(path, 'utf8').trim().split('\n').map(JSON.parse);
}

async function run(crash, session) {
  const cli = '/Users/tudors/.nvm/versions/node/v22.23.4/lib/node_modules/@earendil-works/pi-coding-agent/dist/cli.js';
  const args = [cli, '--mode', 'rpc', '--no-extensions', '--no-skills', '--no-prompt-templates', '--no-context-files', '-a'];
  if (crash) args.push('-e', join(root, 'crash-hook.ts'));
  args.push('-e', join(root, 'adapter.ts'), '-e', join(root, 'smoke-provider.ts'), '--model', 'fake/scripted', '--session-dir', join(dir, 'sessions'), '--compact-soft-at', '6k', '--compact-at', '10k', '--compact-buffer', '4k');
  if (session) args.push('--session', session);
  const proc = spawn('/Users/tudors/.nvm/versions/node/v22.23.4/bin/node', args, {
    cwd: dir,
    env: { ...process.env, PI_CODING_AGENT_DIR: join(dir, 'agent'), PI_OFFLINE: '1', PI_SKIP_VERSION_CHECK: '1', SC_FAKE_CYCLES: '1', SC_FAKE_BASE: '2000', SC_FAKE_STEP: '4000', SC_FAKE_WINDOW: '200000', SC_FAKE_NOTE: note, SC_FAKE_TRACE: join(dir, crash ? 'first-trace.jsonl' : 'restart-trace.jsonl') },
  });
  let output = '', stderr = '', buffer = '';
  const events = [];
  const timeout = setTimeout(() => proc.kill('SIGKILL'), 45000);
  proc.stdout.on('data', chunk => {
    output += chunk;
    buffer += chunk;
    let end;
    while ((end = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, end); buffer = buffer.slice(end + 1);
      let event;
      try { event = JSON.parse(line); } catch { continue; }
      events.push(event);
      if (!crash && event.type === 'agent_settled' && events.some(e => e.type === 'tool_execution_end' && e.toolName === 'write' && !e.isError)) proc.kill('SIGTERM');
    }
  });
  proc.stderr.on('data', chunk => { stderr += chunk; });
  if (crash) proc.stdin.write(JSON.stringify({ type: 'prompt', message: 'Start scripted work; follow checkpoint after compaction.' }) + '\n');
  try {
    const signal = await new Promise((resolve, reject) => {
      proc.once('error', reject);
      proc.once('close', (_code, signal) => resolve(signal));
    });
    return { signal, events };
  } finally {
    clearTimeout(timeout);
    writeFileSync(join(dir, crash ? 'first-rpc.jsonl' : 'restart-rpc.jsonl'), output);
    writeFileSync(join(dir, crash ? 'first-stderr.log' : 'restart-stderr.log'), stderr);
    proc.stdin.destroy();
  }
}
