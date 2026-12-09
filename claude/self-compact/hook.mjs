#!/usr/bin/env node
// Self-compact POC: one entry for all Claude Code hook events.
// Input: hook JSON on stdin. Output: hook JSON or plain text on stdout.
// The hook always exits 0. A failure in this script must not stop the worker.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DIR = process.env.CLAUDE_SC_DIR || path.join(os.homedir(), '.local/state/claude-sc-poc');
const WARN = Number(process.env.CLAUDE_SC_WARN) || 55000;
const GATE = Number(process.env.CLAUDE_SC_GATE) || 62000;
const MAX_CHECKPOINT_BYTES = 8000;
const FIELDS = ['GOAL', 'CONSTRAINTS', 'VERIFIED PROGRESS', 'BLOCKER', 'NEXT ACTION'];
const COMPLETE_MARKER = 'CLAUDE_SC_POC_COMPLETE';
const TRANSCRIPT_TAIL_BYTES = 2 * 1024 * 1024;
const COMPACT_PAIR_MS = 10_000; // Live pairs came 70-100 ms apart. Compactions came 45 s or more apart.

// Keep it simple: each Bash command counts as a change, also a read-only command.
// Then the gate can ask for a checkpoint that is not necessary, but it never misses a test run.
// Exception: a single hc command that only reads or sends a message (an orchestrator polls often).
const MUTATING_TOOLS = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit', 'Bash']);
const HC_NO_CHANGE = /^\s*hc\s+(ls|read|get|wait|send)\b/;
const CHECKPOINT_WRITE_TOOLS = new Set(['Write', 'Edit', 'MultiEdit']);

const HANDLERS = {
  SessionStart: onSessionStart,
  PreCompact: onPreCompact,
  PostCompact: onPostCompact,
  PostToolUse: onPostToolUse,
  PreToolUse: onPreToolUse,
  Stop: onStop,
};

main();

function main() {
  let input;
  try {
    input = JSON.parse(fs.readFileSync(0, 'utf8'));
  } catch (error) {
    safeLog({ event: 'unknown', decision: 'skip', reason: `bad hook input: ${error.message}` });
    return;
  }

  const handler = HANDLERS[input.hook_event_name];
  if (!handler) return;

  if (!/^[A-Za-z0-9_-]{1,128}$/.test(input.session_id ?? '')) {
    safeLog({ session_id: String(input.session_id), event: input.hook_event_name, decision: 'skip', reason: 'session_id is missing or not safe as a file name' });
    return;
  }

  try {
    fs.mkdirSync(DIR, { recursive: true });
    const out = handler(input, openSession(input.session_id));
    if (out !== undefined) process.stdout.write(typeof out === 'string' ? out : JSON.stringify(out));
  } catch (error) {
    safeLog({ session_id: input.session_id, event: input.hook_event_name, decision: 'error', reason: error.stack });
  }
}

// --- Event handlers ---

function onSessionStart(input, s) {
  let context = `Self-compact POC. The checkpoint file for this session is ${s.checkpointPath}. Write the checkpoint to this exact path with the Write tool.`;

  if (input.source === 'compact') {
    s.recordCompaction('SessionStart');
    const cp = s.readCheckpoint();
    if (cp.ok) {
      context += `\n\nThe context was compacted. This is the latest checkpoint of this session, verbatim:\n\n${cp.text}`;
      s.log('SessionStart', 'restore', `source=compact compactions=${s.state.compactions}`);
    } else {
      s.log('SessionStart', 'no-restore', `source=compact ${cp.reason}`);
    }
  } else {
    s.log('SessionStart', 'path', `source=${input.source}`);
  }

  return { hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: context } };
}

function onPreCompact(input, s) {
  const cp = s.readCheckpoint();
  const keep = 'Preserve the assigned goal, all constraints, the verified progress, the current blocker, and the exact next action.';

  if (!cp.ok) {
    s.log('PreCompact', 'allow', `trigger=${input.trigger} ${cp.reason}`);
    return `${keep} No valid checkpoint exists for this session. Write the next action as one exact unfinished operation.\n`;
  }

  s.log('PreCompact', 'allow', `trigger=${input.trigger} checkpoint valid`);
  return [
    keep,
    `The checkpoint file ${s.checkpointPath} is the source of truth. It is newer than older messages in the conversation.`,
    'Copy its GOAL, CONSTRAINTS and NEXT ACTION into the summary without changes. After compaction, the worker continues with the NEXT ACTION.',
    '',
    'Checkpoint:',
    cp.text,
  ].join('\n');
}

function onPostCompact(input, s) {
  s.recordCompaction('PostCompact');
  s.log('PostCompact', 'record', `trigger=${input.trigger} compactions=${s.state.compactions}`);
}

function onPostToolUse(input, s) {
  const isCheckpointWrite = s.isCheckpointWrite(input);
  if (MUTATING_TOOLS.has(input.tool_name) && !isCheckpointWrite && !isHcNoChange(input)) {
    s.state.lastMutateAt = Date.now();
    s.saveState();
  }

  const usage = readUsage(input.transcript_path);
  if (usage === null || usage < WARN || s.state.warnedFor === s.state.compactions) {
    s.log('PostToolUse', 'none', `tool=${input.tool_name} usage=${usage}`);
    return;
  }

  s.state.warnedFor = s.state.compactions;
  s.saveState();
  s.log('PostToolUse', 'warn', `usage=${usage} warn=${WARN}`);
  const context = `Context usage is ${usage} tokens. This is above the warning threshold of ${WARN} tokens. ` +
    `Save a checkpoint now: write it to ${s.checkpointPath} with the Write tool. ` +
    `At ${GATE} tokens, all tools are blocked until the checkpoint is newer than the last file change or Bash command. A write to the checkpoint file is always allowed.`;
  return { hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: context } };
}

// shortcut: a pipe, a redirect or a second command counts as a change, also "hc get --json | jq"; parse the shell if orchestrators hit the gate often.
function isHcNoChange(input) {
  const command = input.tool_name === 'Bash' ? input.tool_input?.command ?? '' : '';
  const unquoted = command.replace(/'[^']*'|"(?:[^"\\]|\\.)*"/g, '');
  // Command substitution runs also inside double quotes, so check it on the full command.
  return HC_NO_CHANGE.test(command) && !/[;&|<>\n]/.test(unquoted) && !/`|\$\(/.test(command);
}

function onPreToolUse(input, s) {
  if (s.isCheckpointWrite(input)) {
    s.log('PreToolUse', 'allow', 'checkpoint write');
    return;
  }

  // Claude Code refuses Write or Edit on a file that was not read in this context. Thus the gate must also let the worker read the checkpoint.
  if (input.tool_name === 'Read' && s.isCheckpointPath(input.tool_input?.file_path)) {
    s.log('PreToolUse', 'allow', 'checkpoint read');
    return;
  }

  const usage = readUsage(input.transcript_path);
  if (usage === null) {
    s.log('PreToolUse', 'allow', `tool=${input.tool_name} usage reading missing`);
    return;
  }
  if (usage < GATE) {
    s.log('PreToolUse', 'allow', `tool=${input.tool_name} usage=${usage}`);
    return;
  }

  const cp = s.readCheckpoint();
  const fresh = cp.ok && cp.mtimeMs > (s.state.lastMutateAt ?? 0);
  if (fresh) {
    s.log('PreToolUse', 'allow', `tool=${input.tool_name} usage=${usage} checkpoint fresh`);
    return;
  }

  const why = cp.ok ? 'the checkpoint is older than the last file change or Bash command' : cp.reason;
  s.log('PreToolUse', 'deny', `tool=${input.tool_name} usage=${usage} ${why}`);
  const reason = `Checkpoint gate: context usage is ${usage} tokens, at or above ${GATE}, and ${why}. ` +
    `Write a checkpoint to ${s.checkpointPath} with the Write tool. Use the fields ${FIELDS.join(', ')}. ` +
    'Then do this tool call again.';
  return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason } };
}

function onStop(input, s) {
  const message = input.last_assistant_message ?? lastAssistantText(input.transcript_path);
  const { compactions = 0, stopBlockedFor = 0 } = s.state;

  // The transcript entry can be missing when the hook runs. Without text, the hook cannot know if the task is complete, so it does not block.
  if (typeof message !== 'string' || !message.trim()) return s.log('Stop', 'allow', 'no assistant text');
  if (message.includes(COMPLETE_MARKER)) return s.log('Stop', 'allow', 'complete marker');
  if (compactions === 0) return s.log('Stop', 'allow', 'no compaction');
  if (stopBlockedFor >= compactions) return s.log('Stop', 'allow', `failure: stop again after block for compaction ${compactions}`);

  const cp = s.readCheckpoint();
  if (!cp.ok) return s.log('Stop', 'allow', `compaction ${compactions} without restore: ${cp.reason}`);

  s.state.stopBlockedFor = compactions;
  s.saveState();
  s.log('Stop', 'block', `compaction ${compactions}`);
  return {
    decision: 'block',
    reason: `The context was compacted and the task is not complete. Continue with the NEXT ACTION from ${s.checkpointPath}: ${cp.nextAction}`,
  };
}

// --- Per-session files ---

// A function, not a class: main() runs at the top of the file, before a class declaration is initialized.
function openSession(id) {
  const dir = realDir(DIR);
  const statePath = path.join(dir, `${id}.state.json`);
  const loaded = readJson(statePath) ?? {};
  return {
    id,
    checkpointPath: path.join(dir, `${id}.md`),
    statePath,
    state: { compactions: 0, ...loaded },
    loaded,

    // PostCompact and SessionStart(compact) both fire for one compaction, in an order that is not documented.
    // Count the first of the pair. The second event of the other kind only closes the pair.
    // An open event that is older than COMPACT_PAIR_MS is from an earlier compaction, so the new event starts a new pair.
    recordCompaction(event) {
      const open = this.state.compactEvent;
      const recent = Date.now() - (this.state.lastCompactAt ?? 0) <= COMPACT_PAIR_MS;
      if (open && open !== event && recent) {
        this.state.compactEvent = null;
      } else {
        this.state.compactions = (this.state.compactions ?? 0) + 1;
        this.state.lastCompactAt = Date.now();
        this.state.compactEvent = event;
      }
      this.saveState();
    },

    // Hooks of one session can run at the same time. Read the state file again and write only the keys that this hook changed.
    // shortcut: a parallel write between this read and the rename is still lost, upgrade to a lock if logs show lost updates.
    saveState() {
      const merged = readJson(this.statePath) ?? {};
      for (const [key, value] of Object.entries(this.state)) {
        if (JSON.stringify(value) !== JSON.stringify(this.loaded[key])) merged[key] = value;
      }

      const tmp = `${this.statePath}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(merged));
      fs.renameSync(tmp, this.statePath);
      this.state = merged;
      this.loaded = structuredClone(merged);
    },

    readCheckpoint() {
      let stat;
      try {
        stat = fs.statSync(this.checkpointPath);
      } catch {
        return { ok: false, reason: 'checkpoint missing' };
      }
      if (stat.size > MAX_CHECKPOINT_BYTES) return { ok: false, reason: `checkpoint too large: ${stat.size} > ${MAX_CHECKPOINT_BYTES} bytes` };

      const text = fs.readFileSync(this.checkpointPath, 'utf8');
      const problem = checkpointProblem(text);
      if (problem) return { ok: false, reason: `checkpoint invalid: ${problem}` };

      return { ok: true, text, mtimeMs: stat.mtimeMs, nextAction: text.slice(text.search(/^NEXT ACTION:/m) + 12).trim() };
    },

    isCheckpointWrite(input) {
      return CHECKPOINT_WRITE_TOOLS.has(input.tool_name) && this.isCheckpointPath(input.tool_input?.file_path);
    },

    isCheckpointPath(file) {
      if (typeof file !== 'string') return false;
      return path.join(realDir(path.dirname(path.resolve(file))), path.basename(file)) === this.checkpointPath;
    },

    log(event, decision, reason) {
      safeLog({ session_id: this.id, event, decision, reason });
    },
  };
}

// --- Checkpoint and transcript parsing ---

// Each field starts a line, in the documented order. NEXT ACTION is the last field and is not empty.
function checkpointProblem(text) {
  let last = -1;
  for (const field of FIELDS) {
    const at = text.search(new RegExp(`^${field}:`, 'm'));
    if (at < 0) return `field ${field} missing`;
    if (at < last) return `field ${field} out of order`;
    last = at;
  }
  if (!text.slice(last + 'NEXT ACTION:'.length).trim()) return 'NEXT ACTION empty';
  return null;
}

// Context usage of the last main-chain assistant message: input + cache read + cache creation.
// Returns null when no reading exists, also after a compaction boundary with no new assistant message.
function readUsage(transcriptPath) {
  for (const entry of transcriptTail(transcriptPath)) {
    if (entry.type === 'system' && entry.subtype === 'compact_boundary') return null;
    if (entry.type !== 'assistant' || entry.isSidechain) continue;

    const u = entry.message?.usage;
    const total = (u?.input_tokens ?? 0) + (u?.cache_read_input_tokens ?? 0) + (u?.cache_creation_input_tokens ?? 0);
    if (total > 0) return total;
  }
  return null;
}

function lastAssistantText(transcriptPath) {
  for (const entry of transcriptTail(transcriptPath)) {
    if (entry.type !== 'assistant' || entry.isSidechain) continue;
    const content = entry.message?.content;
    if (typeof content === 'string') return content;
    if (Array.isArray(content)) return content.filter((b) => b.type === 'text').map((b) => b.text).join('\n');
  }
  return '';
}

// Transcript entries, newest first.
// shortcut: reads only the last 2 MiB, an entry larger than that is not seen; read backwards in chunks if that occurs.
function transcriptTail(transcriptPath) {
  let fd;
  try {
    fd = fs.openSync(transcriptPath, 'r');
  } catch {
    return [];
  }

  try {
    const size = fs.fstatSync(fd).size;
    const start = Math.max(0, size - TRANSCRIPT_TAIL_BYTES);
    const buf = Buffer.alloc(size - start);
    fs.readSync(fd, buf, 0, buf.length, start);
    const lines = buf.toString('utf8').split('\n');
    if (start > 0) lines.shift();

    return lines.reverse().flatMap((line) => {
      try {
        return line.trim() ? [JSON.parse(line)] : [];
      } catch {
        return [];
      }
    });
  } finally {
    fs.closeSync(fd);
  }
}

// --- Small helpers ---

function realDir(dir) {
  try {
    return fs.realpathSync(dir);
  } catch {
    return dir;
  }
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function safeLog(entry) {
  try {
    fs.mkdirSync(DIR, { recursive: true });
    fs.appendFileSync(path.join(DIR, 'events.jsonl'), JSON.stringify({ time: new Date().toISOString(), ...entry }) + '\n');
  } catch {
    // Logging must not stop the hook.
  }
}
