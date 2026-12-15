# RTK - Rust Token Killer

**Usage**: Token-optimized CLI proxy. It cuts up to 90% of bash output.

## Automatic rewriting

The RTK extension rewrites every bash command before it runs. Example: `git status` runs as `rtk git status`.

The extension fails open. If `rtk` is missing or too old, the command runs unchanged. The status bar then shows `RTK disabled`.

## Meta commands (use rtk directly)

```bash
rtk gain              # Show token savings analytics
rtk gain --history    # Show command usage history with savings
rtk discover          # Analyze pi history for missed opportunities
rtk bypass <cmd>      # Execute raw command without filtering
rtk pipeline explain  # Show which compression rules fire
rtk pipeline validate # Validate custom pipeline files
```

## Verification

```bash
rtk --version   # Must show rtk 1.x.y
which rtk       # Verify correct binary
```

Warning: `rtk gain` fails when the Rust Type Kit (`reachingforthejack/rtk`) is installed instead.

## Browser work with surf

When Pi drives the browser with `surf`, keep the user oriented:

- Session name: `pi-surf`.
- Move the surf tab into the window the user watches: `surf tab.move <tabId> --to-window <focusedWindowId>`. Get the window id from `surf window.list --tabs` (the window marked `[focused]`).
- Group the tab as `pi:surf ⏳` while the work runs, and `pi:surf ✅` when the work is done.
- Set the tab title to `⏳ pi:surf` while the work runs, and `✅ pi:surf` when the work is done. Navigation resets the title, so set it again after each `surf go`.
- Leave the tab open for the user, or close it with `surf session.close "$SURF_SESSION"`.

# Self-compact workers

- For a long task, start a self-compacting worker from an hc template: `pi-worker`, or `pi-verifier` (runs checks, changes no project files). To coordinate workers, use `pi-orch`: it runs full Pi without lean flags. All three use the launcher's explicit `-e` self-compaction adapter.
- The notice marks the smart-zone edge: 100k tokens for worker and verifier, 160k tokens for orchestrator. Warning = notice + 20k tokens. Hard cutoff = min(warning + 20k, 90% of the model window).
- The model window must fit the flags. Worker and verifier flags need a window of at least 133,334 tokens (155,556 to keep the full 20k buffer). Orchestrator flags need at least 200,000 tokens (222,223 for the full buffer). Upstream rejects flags above the 90% cap and then blocks every tool; the adapter preflights the thresholds and reports the mismatch on stderr and as a notification.
- Use names in the form `sc.<role>-<goal>`. Example: `hc run --bg --name sc.worker-auth pi-worker "<task and required facts>. Report with hc send $HC_TERMINAL_ID when done or stuck."` Expand `$HC_TERMINAL_ID` in the parent's shell so the worker receives the parent's terminal ID.
- A worker has no MCP servers or auto-loaded extensions. Put the ticket and design facts in its task. Answer its `hc send` questions with your tools, or ask me.
- Check the final reply for `SC_BUILDER_COMPLETE` on its own line. An intermediate `agent_settled` event or hc status of `done` does not mean the task is complete.
- Code and results: `pi/self-compact/`.

# Notes

- `--ultra-compact` was removed in 1.0. Do not use it.
- Run `rtk --help` for the full command reference.
