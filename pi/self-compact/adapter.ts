import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";
import { statusLine } from "./statusline.ts";
import { DEFAULT_SPECS, resolveThresholds } from "./upstream/apps/self-compact/extensions/self-compact/thresholds.ts";
import { latestAssistantUsage } from "./upstream/apps/self-compact/extensions/self-compact/state.ts";
import selfCompact from "./upstream/apps/self-compact/extensions/self-compact/self-compact.ts";
import { hasCompactionMaterial, keepRecentTokens } from "./upstream/apps/self-compact/extensions/self-compact/summary.ts";

/** Keep upstream's handoff state machine. Pi 1.8.0 owns summary generation. */
export default function scopedSelfCompact(pi: ExtensionAPI) {
  let requestRender: (() => void) | undefined;
  let line = "";
  let model = "";

  function refresh(ctx: ExtensionContext) {
    if (!ctx.hasUI) return;
    model = ctx.model?.id ?? "no-model";
    line = gauge(pi, ctx);
    if (ctx.mode === "tui") requestRender?.();
    else ctx.ui.setStatus("self-compact", line);
  }

  const adapted = new Proxy(pi, {
    get(target, key) {
      if (key === "on") return (event: string, handler: Function) => target.on(event as any, (data: any, ctx: ExtensionContext) => {
        // Upstream cancels all native compaction. Keep overflow recovery available,
        // and use installed Pi's summarizer for manual/extension compaction.
        if (event === "session_before_compact" && data.reason !== "threshold") {
          const state = latestState(ctx.sessionManager.getBranch());
          if (data.reason === "manual" && state?.handoff?.status === "compacting") {
            // This entry must precede the native summary write. Recovery needs no
            // ready snapshot and does not change the native summary or its details.
            target.appendEntry(NATIVE_INTENT, { handoffId: state.handoff.id });
          }
          return;
        }
        if (event === "session_compact_failed") target.appendEntry(NATIVE_INTENT, { handoffId: null });
        const material = hasCompactionMaterial(ctx.sessionManager.getBranch(), keepRecentTokens(ctx.cwd));
        if (!material && event === "session_before_compact") {
          ctx.ui.notify("Context pressure cannot be reduced by compaction: no removable history. Reduce retained context or start a new session. Tools remain available.", "warning");
          return;
        }
        // Do not advertise a checkpoint or queue repeated follow-ups when the
        // checkpoint tool cannot compact. The footer still sees real usage.
        const guidanceContext = material ? ctx : new Proxy(ctx, {
          get(target, key) {
            if (key === "getContextUsage") return () => undefined;
            return Reflect.get(target, key);
          },
        });
        return handler(data, recoveryContext(withoutGauge(guidanceContext)));
      });

      if (key === "registerCommand") return (name: string, command: any) => target.registerCommand(name, {
        ...command,
        handler: (args: string, ctx: any) => command.handler(args, recoveryContext(withoutGauge(ctx))),
      });

      if (key === "registerTool") return (tool: any) => {
        if (tool.name !== "self_compact") return target.registerTool(tool);

        return target.registerTool({
          ...tool,
          promptGuidelines: [...tool.promptGuidelines, CHECKPOINT_RULE],
          async execute(id: string, args: any, signal: any, update: any, ctx: any) {
            const note = args.note_to_self ?? "";
            for (const heading of ["GOAL", "CONSTRAINTS", "VERIFIED PROGRESS", "BLOCKER", "NEXT ACTION"]) {
              if (!new RegExp(`^${heading}:[ \\t]*\\S`, "m").test(note)) throw new Error(CHECKPOINT_RULE);
            }
            if (!/^NEXT ACTION:\s*\S[^\n]*$/.test(note.trim().split("\n").at(-1) ?? "")) throw new Error(CHECKPOINT_RULE);

            const result = await tool.execute(id, args, signal, update, withoutGauge(ctx));
            refresh(ctx);
            return result;
          },
        });
      };

      return Reflect.get(target, key);
    },
  });

  selfCompact(adapted);

  pi.on("session_start", (_event, ctx) => {
    refresh(ctx);
    if (ctx.mode !== "tui") return;
    ctx.ui.setFooter(tui => {
      requestRender = () => tui.requestRender();
      return {
        dispose() { requestRender = undefined; },
        invalidate() {},
        render(width) {
          const space = width - visibleWidth(line);
          if (space <= 0) return [truncateToWidth(line, width)];
          const left = truncateToWidth(model, space - 1);
          return [left + " ".repeat(space - visibleWidth(left)) + line];
        },
      };
    });
  });

  pi.on("tool_result", (event, ctx) => {
    if (["edit", "write", "bash"].includes(event.toolName)) {
      pi.appendEntry(MUTATION, { lastMutateAt: Date.now() });
      refresh(ctx);
    }
  });
  pi.on("session_tree", (_, ctx) => refresh(ctx));
  pi.on("model_select", (_, ctx) => refresh(ctx));
  pi.on("message_end", (_, ctx) => refresh(ctx));
  pi.on("turn_end", (_, ctx) => refresh(ctx));
  pi.on("session_compact", (_, ctx) => refresh(ctx));
  pi.on("session_compact_failed", (_, ctx) => refresh(ctx));
}

const MUTATION = "self-compact-mutation";

function gauge(pi: ExtensionAPI, ctx: ExtensionContext) {
  const flag = (name: string) => {
    const value = pi.getFlag(name);
    return typeof value === "string" ? value : undefined;
  };
  const softAt = flag("compact-soft-at");
  const at = flag("compact-at");
  const buffer = flag("compact-buffer");
  const usage = ctx.getContextUsage();
  const result = resolveThresholds({
    softAt: softAt ?? DEFAULT_SPECS.softAt,
    at: at ?? DEFAULT_SPECS.at,
    buffer: buffer ?? DEFAULT_SPECS.buffer,
  }, ctx.model?.contextWindow ?? usage?.contextWindow ?? 0, { fromDefaults: !softAt && !at && !buffer });
  if (!result.ok) return "REJECTED";

  const branch = ctx.sessionManager.getBranch();
  const state = latestState(branch);
  const mutation = branch.findLast(entry => entry.type === "custom" && entry.customType === MUTATION);
  return statusLine({
    tokens: usage?.tokens ?? null,
    cachedTokens: latestAssistantUsage(branch as never[])?.cacheRead ?? 0,
    warnTokens: result.thresholds.warnTokens,
    forcedTokens: result.thresholds.forcedTokens,
    savedAt: state?.handoff?.savedAt,
    lastMutateAt: mutation?.type === "custom" ? (mutation.data as { lastMutateAt: number }).lastMutateAt : 0,
    cycle: state?.cycle,
    noColor: !!process.env.NO_COLOR || !process.stdout.isTTY || ctx.mode !== "tui",
  });
}

const NATIVE_INTENT = "self-compact-native-intent";

function latestState(branch: readonly any[]) {
  return branch.filter(entry => entry.type === "custom" && entry.customType === "self-compact-state").at(-1)?.data;
}

/** Resolve only intents and summaries on the selected branch, never sibling branches. */
function recoverNativeBranch(branch: readonly any[]) {
  let intent: string | undefined;
  const landed = new Set<string>();
  const projected = branch.map(entry => {
    if (entry.type === "custom" && entry.customType === NATIVE_INTENT) intent = entry.data?.handoffId ?? undefined;
    if (entry.type !== "compaction" || !intent) return entry;
    const handoffId = intent;
    intent = undefined;
    landed.add(handoffId);
    return { ...entry, details: { ...entry.details, handoffId } };
  });
  const state = latestState(branch);
  // The upstream landed-summary reducer restores readiness but not the cycle.
  // Repair only the interrupted snapshot; ready/done snapshots already count it.
  if (state?.handoff?.status === "compacting" && landed.has(state.handoff.id)) {
    const index = projected.findLastIndex(entry => entry.type === "custom" && entry.customType === "self-compact-state");
    projected[index] = { ...projected[index], data: { ...state, cycle: state.cycle + 1 } };
  }
  return projected;
}

function recoveryContext<T extends ExtensionContext>(ctx: T): T {
  return new Proxy(ctx, {
    get(target, key) {
      if (key !== "sessionManager") return Reflect.get(target, key);
      return new Proxy(target.sessionManager, {
        get(manager, method) {
          if (method === "getBranch") return () => recoverNativeBranch(manager.getBranch());
          return Reflect.get(manager, method);
        },
      });
    },
  });
}

const CHECKPOINT_RULE = "self_compact note_to_self must contain nonempty GOAL:, CONSTRAINTS:, VERIFIED PROGRESS:, BLOCKER: (use none if clear), and a final single-line NEXT ACTION: with the exact next operation. State only verified progress, including paths and test results.";

function withoutGauge<T extends ExtensionContext>(ctx: T): T {
  return new Proxy(ctx, {
    get(target, key) {
      if (key !== "ui") return Reflect.get(target, key);

      return new Proxy(target.ui, {
        get(ui, method) {
          if (method === "setFooter") return () => {};
          if (method === "setStatus") return (name: string, value: string | undefined) => {
            if (name !== "self-compact") ui.setStatus(name, value);
          };

          return Reflect.get(ui, method);
        },
      });
    },
  });
}
