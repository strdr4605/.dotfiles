# Checkpoint instructions

Your context can compact at any time. After compaction, your checkpoint is the record of your task. Keep it correct.

## Checkpoint file

- The session context gives the exact checkpoint path. Use only that path. Do not use the path of a different session.
- Write the checkpoint with the Write tool directly on that exact path. Do not use a temporary file or a rename. Replace the full file each time.
- Use these 5 fields, in this order. Start each field at the start of a line. NEXT ACTION is the last field and must not be empty.
- Keep the file at 8000 bytes or less.

```text
GOAL: <assigned task>
CONSTRAINTS: <limits and prohibited changes>
VERIFIED PROGRESS: <paths, completed actions, and observed test results>
BLOCKER: <current blocker or none>
NEXT ACTION: <one exact unfinished operation>
```

- Write only facts that you verified. Do not copy the transcript into the checkpoint.
- Do not write credentials, tokens, or secrets.
- NEXT ACTION is one operation that is not done. Write it so that you can do it without more context.

## When to save

- Save after each verified milestone, for example a passed test or a finished file.
- Save before a step that adds much context, for example a large file read or a long test output.
- Save immediately when a hook message tells you to save.
- If a hook denies a tool, save the checkpoint first. Write or Edit on the checkpoint path is always allowed. Then do the tool call again.

## After compaction

- The session context gives your latest checkpoint. Read it.
- Continue with NEXT ACTION immediately. Do not wait for a user message.
- Do not do the work in VERIFIED PROGRESS again.
- Obey all CONSTRAINTS.

## Completion

When the full task is done and verified, write `CLAUDE_SC_POC_COMPLETE` in your final message. Do not write this marker at a different time.
