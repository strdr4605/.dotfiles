// Fixture tests for hook.mjs (plan section 5 step 1). Run: node --test poc/self-compact/claude/hook-checks.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const HOOK = path.join(import.meta.dirname, 'hook.mjs');
const A = 'session-a';
const B = 'session-b';

test('SessionStart startup, resume, clear and fork inject only the checkpoint path', () => {
  const t = fixture();
  t.writeCheckpoint(A, checkpoint('run tests'));

  for (const source of ['startup', 'resume', 'clear', 'fork']) {
    const ctx = t.run({ hook_event_name: 'SessionStart', session_id: A, source }).json.hookSpecificOutput.additionalContext;
    assert.ok(ctx.includes(t.cpPath(A)), source);
    assert.ok(!ctx.includes('NEXT ACTION'), source);
  }
});

test('SessionStart compact restores the exact checkpoint bytes', () => {
  const t = fixture();
  const text = checkpoint('run `node --test` in ünïcode/dir') + '\n\n  trailing spaces and lines  \n\n';
  t.writeCheckpoint(A, text);

  const out = t.run({ hook_event_name: 'SessionStart', session_id: A, source: 'compact' });
  assert.equal(out.status, 0);
  assert.equal(out.json.hookSpecificOutput.hookEventName, 'SessionStart');
  const ctx = out.json.hookSpecificOutput.additionalContext;
  assert.ok(ctx.includes(t.cpPath(A)));
  assert.ok(ctx.endsWith(`\n\n${text}`));
});

test('SessionStart compact does not restore a missing or malformed checkpoint', () => {
  const cases = {
    missing: null,
    'field CONSTRAINTS missing': checkpoint('x').replace('CONSTRAINTS:', 'LIMITS:'),
    'NEXT ACTION empty': checkpoint('   \n'),
    'out of order': 'NEXT ACTION: x\n' + checkpoint('y').replace(/NEXT ACTION:.*$/s, ''),
    'too large': checkpoint('x') + 'z'.repeat(9000),
    'empty file': '',
  };

  for (const [name, text] of Object.entries(cases)) {
    const t = fixture();
    if (text !== null) t.writeCheckpoint(A, text);
    const out = t.run({ hook_event_name: 'SessionStart', session_id: A, source: 'compact' });
    assert.equal(out.status, 0, name);
    assert.ok(!out.json.hookSpecificOutput.additionalContext.includes('GOAL:'), name);
    assert.equal(t.events().at(-1).decision, 'no-restore', name);
  }
});

test('Bad hook input and unsafe session IDs exit 0 with no output', () => {
  const t = fixture();
  const bad = spawnSync('node', [HOOK], { input: '{not json', env: t.env, encoding: 'utf8' });
  assert.equal(bad.status, 0);
  assert.equal(bad.stdout, '');

  const unsafe = t.run({ hook_event_name: 'SessionStart', session_id: '../etc', source: 'compact' });
  assert.equal(unsafe.stdout, '');
  assert.equal(t.events().at(-1).decision, 'skip');
});

test('Two sessions: each session restores only its own checkpoint', () => {
  const t = fixture();
  t.writeCheckpoint(A, checkpoint('action of A'));

  const b = t.run({ hook_event_name: 'SessionStart', session_id: B, source: 'compact' }).json.hookSpecificOutput.additionalContext;
  assert.ok(!b.includes('action of A'));
  assert.ok(b.includes(t.cpPath(B)));

  t.writeCheckpoint(B, checkpoint('action of B'));
  const a = t.run({ hook_event_name: 'SessionStart', session_id: A, source: 'compact' }).json.hookSpecificOutput.additionalContext;
  const b2 = t.run({ hook_event_name: 'SessionStart', session_id: B, source: 'compact' }).json.hookSpecificOutput.additionalContext;
  assert.ok(a.includes('action of A') && !a.includes('action of B'));
  assert.ok(b2.includes('action of B') && !b2.includes('action of A'));

  // Above the gate, session B cannot open its gate with a write to the checkpoint of session A.
  t.transcript(B, [assistant(95000)]);
  t.setMtime(B, Date.now() - 60_000);
  t.run(toolEvent('PostToolUse', B, t, 'Bash', { command: 'npm test' }));
  const deny = t.run(toolEvent('PreToolUse', B, t, 'Write', { file_path: t.cpPath(A), content: 'x' }));
  assert.equal(deny.json.hookSpecificOutput.permissionDecision, 'deny');
});

test('PreCompact puts the checkpoint in stdout and never blocks', () => {
  const t = fixture();
  const missing = t.run({ hook_event_name: 'PreCompact', session_id: A, trigger: 'auto', custom_instructions: null });
  assert.equal(missing.status, 0);
  assert.ok(missing.stdout.includes('next action'));
  assert.ok(!missing.stdout.includes('"decision"'));

  const text = checkpoint('exact next step');
  t.writeCheckpoint(A, text);
  const valid = t.run({ hook_event_name: 'PreCompact', session_id: A, trigger: 'auto', custom_instructions: null });
  assert.equal(valid.status, 0);
  assert.ok(valid.stdout.endsWith(`\n${text}`));
  assert.ok(valid.stdout.length < 10000);
});

test('PostToolUse warns once between WARN and GATE, and again after a compaction', () => {
  const t = fixture();

  t.transcript(A, [assistant(50000)]);
  assert.equal(t.run(toolEvent('PostToolUse', A, t, 'Bash', { command: 'ls' })).stdout, '');

  t.transcript(A, [assistant(80000)]);
  const warn = t.run(toolEvent('PostToolUse', A, t, 'Bash', { command: 'ls' }));
  assert.ok(warn.json.hookSpecificOutput.additionalContext.includes(t.cpPath(A)));
  assert.equal(t.run(toolEvent('PostToolUse', A, t, 'Bash', { command: 'ls' })).stdout, '');

  t.run({ hook_event_name: 'PostCompact', session_id: A, trigger: 'auto', compact_summary: 's' });
  t.transcript(A, [assistant(80000), boundary(), assistant(81000)]);
  const again = t.run(toolEvent('PostToolUse', A, t, 'Read', { file_path: '/x' }));
  assert.ok(again.json.hookSpecificOutput.additionalContext.includes('81000'));
});

test('PreToolUse gate: all threshold cases', () => {
  const t = fixture();
  const bash = () => t.run(toolEvent('PreToolUse', A, t, 'Bash', { command: 'npm test' }));
  const decision = (out) => out.json?.hookSpecificOutput?.permissionDecision ?? 'allow';

  // Below the warning and between warning and gate: allow.
  t.transcript(A, [assistant(10000)]);
  assert.equal(decision(bash()), 'allow');
  t.transcript(A, [assistant(80000)]);
  assert.equal(decision(bash()), 'allow');

  // Above the gate with no checkpoint: deny, and the reason gives the path.
  t.transcript(A, [assistant(90000)]);
  const noCp = bash();
  assert.equal(decision(noCp), 'deny');
  assert.ok(noCp.json.hookSpecificOutput.permissionDecisionReason.includes(t.cpPath(A)));

  // Above the gate with a stale checkpoint: deny.
  t.writeCheckpoint(A, checkpoint('x'));
  t.setMtime(A, Date.now() - 60_000);
  t.run(toolEvent('PostToolUse', A, t, 'Bash', { command: 'npm test' }));
  assert.equal(decision(bash()), 'deny');

  // The checkpoint write above the gate: always allow, also with Edit, also when the path has a symlinked parent.
  assert.equal(decision(t.run(toolEvent('PreToolUse', A, t, 'Write', { file_path: t.cpPath(A), content: 'x' }))), 'allow');
  assert.equal(decision(t.run(toolEvent('PreToolUse', A, t, 'Edit', { file_path: t.cpPath(A), old_string: 'a', new_string: 'b' }))), 'allow');
  assert.equal(decision(t.run(toolEvent('PreToolUse', A, t, 'Write', { file_path: t.linkedCpPath(A), content: 'x' }))), 'allow');

  // The checkpoint write does not count as a change, so it opens the gate.
  t.run(toolEvent('PostToolUse', A, t, 'Write', { file_path: t.cpPath(A), content: 'x' }));
  t.setMtime(A, Date.now() + 60_000);
  assert.equal(decision(bash()), 'allow');

  // A new change after the checkpoint closes the gate again.
  t.setMtime(A, Date.now() - 60_000);
  t.run(toolEvent('PostToolUse', A, t, 'Edit', { file_path: '/repo/a.js' }));
  assert.equal(decision(bash()), 'deny');

  // A fresh but invalid checkpoint does not open the gate.
  t.writeCheckpoint(A, 'GOAL: x\n');
  t.setMtime(A, Date.now() + 60_000);
  assert.equal(decision(bash()), 'deny');

  // Missing usage reading: no transcript, no assistant message, or no assistant message after a compaction boundary.
  for (const entries of [null, [], [assistant(95000), boundary()]]) {
    if (entries === null) fs.rmSync(t.transcriptPath(A), { force: true });
    else t.transcript(A, entries);
    assert.equal(decision(bash()), 'allow');
    assert.match(t.events().at(-1).reason, /usage reading missing/);
  }

  // Sidechain usage does not count.
  t.transcript(A, [assistant(1000), { ...assistant(99000), isSidechain: true }]);
  assert.equal(decision(bash()), 'allow');
});

test('Stop: block once per compaction, with the NEXT ACTION', () => {
  const t = fixture();
  const stop = (message = 'done for now', active = false) =>
    t.run({ hook_event_name: 'Stop', session_id: A, stop_hook_active: active, last_assistant_message: message });

  // No compaction.
  t.writeCheckpoint(A, checkpoint('step 2'));
  assert.equal(stop().stdout, '');

  // Compaction with a missing checkpoint.
  fs.rmSync(t.cpPath(A));
  t.run({ hook_event_name: 'PostCompact', session_id: A, trigger: 'auto', compact_summary: 's' });
  assert.equal(stop().stdout, '');
  assert.match(t.events().at(-1).reason, /checkpoint missing/);

  // Same compaction, checkpoint now valid: block with the next action.
  t.writeCheckpoint(A, checkpoint('step 2'));
  const block = stop();
  assert.equal(block.json.decision, 'block');
  assert.ok(block.json.reason.includes('step 2'));

  // A second stop after the same compaction: allow and log a failure.
  assert.equal(stop('stopped', true).stdout, '');
  assert.match(t.events().at(-1).reason, /failure/);

  // Completion marker after a new compaction: allow.
  t.run({ hook_event_name: 'PostCompact', session_id: A, trigger: 'auto', compact_summary: 's' });
  assert.equal(stop('All done. CLAUDE_SC_POC_COMPLETE').stdout, '');

  // No last_assistant_message: read the marker from the transcript tail.
  t.transcript(A, [assistant(1000, 'CLAUDE_SC_POC_COMPLETE')]);
  const fromTranscript = t.run({ hook_event_name: 'Stop', session_id: A, stop_hook_active: false, transcript_path: t.transcriptPath(A) });
  assert.equal(fromTranscript.stdout, '');
});

test('Three repeated compactions each restore the latest checkpoint', () => {
  const t = fixture();
  const orders = [['PostCompact', 'SessionStart'], ['SessionStart', 'PostCompact'], ['PostCompact']];

  orders.forEach((order, i) => {
    const n = i + 1;
    const text = checkpoint(`step ${n}`) + `\nVERSION ${n}\n`;
    t.writeCheckpoint(A, text);

    let restored;
    for (const event of order) {
      if (event === 'PostCompact') t.run({ hook_event_name: 'PostCompact', session_id: A, trigger: 'auto', compact_summary: 's' });
      else restored = t.run({ hook_event_name: 'SessionStart', session_id: A, source: 'compact' }).json.hookSpecificOutput.additionalContext;
    }
    if (restored) assert.ok(restored.endsWith(`\n\n${text}`), `compaction ${n}`);
    for (let old = 1; old < n; old++) assert.ok(!restored?.includes(`VERSION ${old}\n`), `compaction ${n} has old ${old}`);

    assert.equal(t.state(A).compactions, n);
    const block = t.run({ hook_event_name: 'Stop', session_id: A, stop_hook_active: false, last_assistant_message: 'x' });
    assert.ok(block.json.reason.includes(`step ${n}`), `stop after compaction ${n}`);
    assert.equal(t.run({ hook_event_name: 'Stop', session_id: A, stop_hook_active: true, last_assistant_message: 'x' }).stdout, '');
  });
});

test('Gate above GATE: Read of the own checkpoint is allowed, other reads are not', () => {
  const t = fixture();
  t.transcript(A, [assistant(95000)]);
  t.writeCheckpoint(A, checkpoint('x'));
  t.setMtime(A, Date.now() - 60_000);
  t.run(toolEvent('PostToolUse', A, t, 'Bash', { command: 'npm test' }));

  const read = (file) => t.run(toolEvent('PreToolUse', A, t, 'Read', { file_path: file })).json?.hookSpecificOutput?.permissionDecision ?? 'allow';
  assert.equal(read(t.cpPath(A)), 'allow');
  assert.equal(read(t.linkedCpPath(A)), 'allow');
  assert.equal(read(t.cpPath(B)), 'deny');
  assert.equal(read('/repo/a.js'), 'deny');
});

test('MultiEdit on the checkpoint is a checkpoint write', () => {
  const t = fixture();
  t.transcript(A, [assistant(95000)]);
  t.writeCheckpoint(A, checkpoint('x'));
  t.setMtime(A, Date.now() - 60_000);
  t.run(toolEvent('PostToolUse', A, t, 'Bash', { command: 'npm test' }));

  const edit = toolEvent('PreToolUse', A, t, 'MultiEdit', { file_path: t.cpPath(A), edits: [] });
  assert.equal(t.run(edit).json?.hookSpecificOutput?.permissionDecision ?? 'allow', 'allow');

  // The PostToolUse of the checkpoint MultiEdit does not count as a change.
  const before = t.state(A).lastMutateAt;
  t.run({ ...edit, hook_event_name: 'PostToolUse' });
  assert.equal(t.state(A).lastMutateAt, before);
});

test('Two hooks of one session that run at the same time keep both state changes', () => {
  const t = fixture();
  t.transcript(A, [assistant(80000)]);
  fs.writeFileSync(path.join(t.dir, `${A}.state.json`), JSON.stringify({ compactions: 0 }));

  // The preload runs a Bash PostToolUse hook after the Read hook loads its state and before the Read hook saves it.
  const bash = JSON.stringify(toolEvent('PostToolUse', A, t, 'Bash', { command: 'npm test' }));
  const preload = path.join(path.dirname(t.dir), 'preload.mjs');
  fs.writeFileSync(preload, `
    import fs from 'node:fs';
    import { spawnSync } from 'node:child_process';
    const read = fs.readFileSync;
    let done = false;
    fs.readFileSync = (file, ...rest) => {
      const out = read(file, ...rest);
      if (!done && String(file).endsWith('.state.json')) {
        done = true;
        spawnSync(process.execPath, [${JSON.stringify(HOOK)}], { input: ${JSON.stringify(bash)}, env: process.env });
      }
      return out;
    };
  `);

  const readEvent = toolEvent('PostToolUse', A, t, 'Read', { file_path: '/x' });
  const r = spawnSync('node', ['--import', preload, HOOK], { input: JSON.stringify(readEvent), env: t.env, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(t.events().filter((e) => e.decision === 'warn').length, 2);

  const state = t.state(A);
  assert.equal(typeof state.lastMutateAt, 'number');
  assert.equal(state.warnedFor, 0);
});

test('Stop allows when the assistant text is empty or missing', () => {
  const t = fixture();
  t.writeCheckpoint(A, checkpoint('step 2'));
  t.run({ hook_event_name: 'PostCompact', session_id: A, trigger: 'auto', compact_summary: 's' });

  assert.equal(t.run({ hook_event_name: 'Stop', session_id: A, stop_hook_active: false, last_assistant_message: '  ' }).stdout, '');
  t.transcript(A, [{ type: 'user', message: { role: 'user', content: 'go' } }]);
  assert.equal(t.run({ hook_event_name: 'Stop', session_id: A, stop_hook_active: false }).stdout, '');
  assert.match(t.events().at(-1).reason, /no assistant text/);

  // With text, the same state still blocks.
  assert.equal(t.run({ hook_event_name: 'Stop', session_id: A, stop_hook_active: false, last_assistant_message: 'x' }).json.decision, 'block');
});

test('An open compaction event older than 60 s does not close the pair', () => {
  const t = fixture();
  const statePath = path.join(t.dir, `${A}.state.json`);
  t.run({ hook_event_name: 'PostCompact', session_id: A, trigger: 'auto', compact_summary: 's' });

  // Compaction 1 fired only PostCompact. Compaction 2 fires only SessionStart(compact), 2 minutes later.
  fs.writeFileSync(statePath, JSON.stringify({ ...t.state(A), lastCompactAt: Date.now() - 120_000 }));
  t.run({ hook_event_name: 'SessionStart', session_id: A, source: 'compact' });
  assert.equal(t.state(A).compactions, 2);

  // A PostCompact within 60 s closes the pair of compaction 2.
  t.run({ hook_event_name: 'PostCompact', session_id: A, trigger: 'auto', compact_summary: 's' });
  assert.equal(t.state(A).compactions, 2);
  assert.equal(t.state(A).compactEvent, null);
});

test('Events log has one line per hook event and no checkpoint or summary text', () => {
  const t = fixture();
  t.writeCheckpoint(A, checkpoint('secret-ish next step'));
  t.run({ hook_event_name: 'PostCompact', session_id: A, trigger: 'auto', compact_summary: 'SUMMARY TEXT' });
  t.run({ hook_event_name: 'SessionStart', session_id: A, source: 'compact' });

  const raw = fs.readFileSync(path.join(t.dir, 'events.jsonl'), 'utf8');
  assert.equal(raw.trim().split('\n').length, 2);
  assert.ok(!raw.includes('SUMMARY TEXT') && !raw.includes('secret-ish'));
  for (const e of t.events()) assert.deepEqual(Object.keys(e), ['time', 'session_id', 'event', 'decision', 'reason']);
});

// --- Fixtures ---

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-hook-'));
  const dir = path.join(root, 'state');
  fs.mkdirSync(dir);
  fs.symlinkSync(dir, path.join(root, 'link'));
  const env = { ...process.env, CLAUDE_SC_DIR: dir, CLAUDE_SC_WARN: '75000', CLAUDE_SC_GATE: '90000' };

  const t = {
    dir,
    env,
    cpPath: (sid) => path.join(fs.realpathSync(dir), `${sid}.md`),
    linkedCpPath: (sid) => path.join(root, 'link', `${sid}.md`),
    transcriptPath: (sid) => path.join(root, `${sid}.jsonl`),
    writeCheckpoint: (sid, text) => fs.writeFileSync(t.cpPath(sid), text),
    setMtime: (sid, ms) => fs.utimesSync(t.cpPath(sid), ms / 1000, ms / 1000),
    transcript: (sid, entries) => fs.writeFileSync(t.transcriptPath(sid), entries.map((e) => JSON.stringify(e)).join('\n') + '\n'),
    state: (sid) => JSON.parse(fs.readFileSync(path.join(dir, `${sid}.state.json`), 'utf8')),
    events: () => fs.readFileSync(path.join(dir, 'events.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)),
    run(input) {
      const r = spawnSync('node', [HOOK], { input: JSON.stringify({ transcript_path: t.transcriptPath(input.session_id), cwd: root, ...input }), env, encoding: 'utf8' });
      assert.equal(r.status, 0, r.stderr);
      let json = null;
      try { json = JSON.parse(r.stdout); } catch {}
      return { status: r.status, stdout: r.stdout, json };
    },
  };
  return t;
}

function toolEvent(event, sid, t, tool_name, tool_input) {
  return { hook_event_name: event, session_id: sid, transcript_path: t.transcriptPath(sid), tool_name, tool_input, tool_use_id: 'toolu_1' };
}

function checkpoint(nextAction) {
  return `GOAL: Build the thing.\n\nCONSTRAINTS: Do not push.\n\nVERIFIED PROGRESS:\n\n- a.js written, node --test 3/3 pass.\n\nBLOCKER: none\n\nNEXT ACTION: ${nextAction}`;
}

// Usage split over the three input fields, like a real transcript entry.
function assistant(tokens, text = 'ok') {
  const cacheRead = Math.floor(tokens * 0.9);
  return {
    type: 'assistant',
    isSidechain: false,
    message: { role: 'assistant', content: [{ type: 'text', text }], usage: { input_tokens: 2, cache_read_input_tokens: cacheRead, cache_creation_input_tokens: tokens - cacheRead - 2, output_tokens: 100 } },
  };
}

function boundary() {
  return { type: 'system', subtype: 'compact_boundary', compactMetadata: { trigger: 'auto', preTokens: 100000 } };
}

test('Read-only hc commands do not count as a change, other hc forms do', () => {
  const t = fixture();
  const bash = () => t.run(toolEvent('PreToolUse', A, t, 'Bash', { command: 'npm test' }));
  const decision = (out) => out.json?.hookSpecificOutput?.permissionDecision ?? 'allow';
  const after = (command) => {
    t.writeCheckpoint(A, checkpoint('x'));
    t.setMtime(A, Date.now() - 1000);
    t.run(toolEvent('PostToolUse', A, t, 'Bash', { command }));
    return decision(bash());
  };

  t.transcript(A, [assistant(90000)]);
  for (const command of ['hc ls', 'hc read t4q', 'hc get t4q --json', 'hc wait t4q', 'hc send t4q "use port 8002; see a|b > c"', "hc send t4q 'x && y'"]) {
    assert.equal(after(command), 'allow', command);
  }
  for (const command of ['hc run --bg --name sc.x worker "t"', 'hc exec --on vm ls', 'hc ls; rm x', 'hc get t4q --json | jq .', 'hc send t4q "$(cat f)"', 'hc send t4q "`id`"', 'hc ls > out.txt', 'echo hc ls']) {
    assert.equal(after(command), 'deny', command);
  }
});
