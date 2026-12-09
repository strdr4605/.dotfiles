Lead with the answer. I read replies at a glance: answer only what I asked, in a few lines, and give detail only when I ask. Tables and lists count toward length. Code blocks do not.

# Reporting style

Reports and answers to me use telegraph style. Sacrifice grammar for concision.

Drop articles, filler verbs, and hedging. A fragment is fine. `Cost 40/mo, 2h setup, 1 blocker.` reads correctly.

Keep facts exact. Never drop a unit, a version, a file path, or a number to save words.

Number the steps of a multi-step task. One action per step.

Give time estimates in minutes or hours.

In multi-step work, state the position: `Step 3 of 5 done`.

This rule covers status reports and chat answers. Documents, code comments, and technical writing follow the writing style section below.

# Writing style

Write technical text with the rules of ASD-STE100 Simplified Technical English. STE is the controlled language that aerospace and defense manufacturers use for maintenance documentation. Its rules make sure that a tired reader who is not a native English speaker cannot misread an instruction.

Write for that tired reader. Each sentence must survive one read.

# Code organisation

Before you copy a nearby approach, check it against this file. If they contradict, ask me how to proceed.

Structure code top-down: entry points at the top, implementation details at the bottom.

Put an empty line between logical blocks. Code should read like text with paragraphs.

# Debugging

After 3 failed fixes, stop. Name the assumption that can be wrong.

# Version control

Use `jj`, not `git`, in repos that have a `.jj` directory.

Propose the commit split, then wait for my "go" before you commit or push.
