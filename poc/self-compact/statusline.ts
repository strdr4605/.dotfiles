import { formatTokens } from "./upstream/apps/self-compact/extensions/self-compact/context-bar.ts";

interface StatusInput {
  tokens: number | null;
  cachedTokens: number;
  warnTokens: number;
  forcedTokens: number;
  savedAt?: number | null;
  lastMutateAt?: number;
  cycle?: number;
  noColor: boolean;
}

export function statusLine(input: StatusInput): string {
  const { tokens, cachedTokens, warnTokens, forcedTokens, savedAt, lastMutateAt = 0, cycle, noColor } = input;
  const paint = (text: string, color: number) => noColor ? text : `\x1b[${color}m${text}\x1b[0m`;
  const percent = (n: number) => Math.min(100, n / forcedTokens * 100);
  const cells = (n: number) => Math.ceil(percent(n) / 5);
  const used = cells(tokens ?? 0);
  const cached = cells(Math.min(cachedTokens, tokens ?? 0));
  const bar = Array.from({ length: 20 }, (_, i) =>
    i < cached ? paint("█", 32) : i < used ? paint("▓", 36) : paint("░", 2));
  bar[Math.max(0, cells(warnTokens) - 1)] = paint("╏", 33);
  bar[19] = paint("┃", 31);

  const gate = tokens !== null && tokens >= forcedTokens;
  const warn = tokens !== null && tokens >= warnTokens;
  const fresh = savedAt != null && savedAt > lastMutateAt;
  const alarm = gate ? 31 : warn ? 33 : 2;
  const tag = gate ? (savedAt != null && !fresh ? "BLOCKED" : "GATE") : warn ? "WARN" : "";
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
