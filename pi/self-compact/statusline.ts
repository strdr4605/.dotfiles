import { formatTokens } from "./upstream/apps/self-compact/extensions/self-compact/context-bar.ts";

interface StatusInput {
  tokens: number | null;
  cachedTokens: number;
  warnTokens: number;
  forcedTokens: number;
  savedAt?: number | null;
  lastMutateAt?: number;
  cycle?: number;
  /** Upstream tool lock (state.locked). True means every tool except self_compact is blocked. */
  locked?: boolean;
  noColor: boolean;
}

const CELLS = 20;

export function statusLine(input: StatusInput): string {
  const { tokens, cachedTokens, warnTokens, forcedTokens, savedAt, lastMutateAt = 0, cycle, locked = false, noColor } = input;
  const paint = (text: string, color: number) => noColor ? text : `\x1b[${color}m${text}\x1b[0m`;
  // A zero cutoff has no scale: show an empty bar and 0% instead of NaN.
  const percent = (n: number) => forcedTokens > 0 ? Math.min(100, n / forcedTokens * 100) : 0;
  // Integer math: a float percentage before Math.ceil fills one cell too many.
  const cells = (n: number) => forcedTokens > 0 ? Math.min(CELLS, Math.ceil(n * CELLS / forcedTokens)) : 0;
  const used = cells(tokens ?? 0);
  const cached = cells(Math.min(cachedTokens, tokens ?? 0));
  const bar = Array.from({ length: CELLS }, (_, i) =>
    i < cached ? paint("█", 32) : i < used ? paint("▓", 36) : paint("░", 2));
  bar[Math.max(0, cells(warnTokens) - 1)] = paint("╏", 33);
  bar[CELLS - 1] = paint("┃", 31);

  const gate = tokens !== null && tokens >= forcedTokens;
  const warn = tokens !== null && tokens >= warnTokens;
  const fresh = savedAt != null && savedAt > lastMutateAt;
  // Same rule as claude/self-compact: at the gate every tool is blocked without a fresh
  // checkpoint, also when no checkpoint exists. The real upstream lock counts on its own.
  const blocked = locked || (gate && !fresh);
  const alarm = gate || locked ? 31 : warn ? 33 : 2;
  const tag = blocked ? "BLOCKED" : gate ? "GATE" : warn ? "WARN" : "";
  let checkpoint = paint("∅", alarm);
  if (savedAt != null) {
    const time = new Date(savedAt).toTimeString().slice(0, 5);
    checkpoint = !warn ? paint(time, 2) : fresh ? paint(`✓ ${time}`, 32) : paint(`✗ ${time}`, alarm);
  }

  return [
    bar.join(""),
    tokens === null ? "--%" : `${Math.round(percent(tokens))}%`,
    `${formatTokens(tokens)}/${formatTokens(forcedTokens)}`,
    tag && paint(tag, alarm),
    checkpoint,
    cycle && paint(`↻${cycle}`, 35),
  ].filter(Boolean).join(" ");
}
