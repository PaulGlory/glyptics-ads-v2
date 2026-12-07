/** Deterministic rule evaluation with evidence gates and safety invariants (spec sections 3.4, 3.5, 3.8, 7.2, 7.3, 9.1). */
export type Mode = "monitoring" | "assisted" | "full";
export type ActionType = "alert" | "pause" | "resume" | "reduce_budget" | "increase_budget";
export type Op = ">" | "<" | "==";
export type Status = "blocked" | "insufficient_evidence" | "monitor" | "recommendation" | "proposal" | "execute" | "conflict";

export interface Gates { minSpend?: number; minResults?: number; minImpressions?: number; minAgeDays?: number }
export interface Rule {
  id: string; name: string; priority: number; status: "draft" | "active" | "paused" | "archived";
  metric: string; op: Op; value: number; gates: Gates; action: { type: ActionType; pct?: number };
}
export interface Snapshot {
  campaignId: string; isProtected: boolean; ageDays: number; budget: number | null;
  spend: number | null; results: number | null; impressions: number | null;
  metrics: Record<string, number | null>;          // null = unavailable, 0 = a real zero
  lastBudgetChangeAt?: Date; pausedByUser?: boolean;
}
export interface Environment {
  now: Date; mode: Mode; insightsFetchedAt: Date | null; maxDataAgeMinutes: number;
  connectionHealthy: boolean; trackingHealthy: boolean; emergencyStop: boolean; uncertainExecution: boolean;
  maxChangePct: number; budgetCeiling: number | null; budgetFloor: number | null; budgetCooldownHours: number;
}
export interface Decision {
  status: Status; reasons: string[]; ruleId?: string; confidence: "High" | "Medium" | "Low" | null;
  action?: { type: ActionType; from?: number; to?: number };
}

const RANK: Record<Mode, number> = { monitoring: 0, assisted: 1, full: 2 };
/** The most restrictive mode wins (workspace vs account vs campaign). */
export const effectiveMode = (...modes: Mode[]): Mode => modes.reduce((a, b) => (RANK[b] < RANK[a] ? b : a));

const WRITES: ActionType[] = ["pause", "resume", "reduce_budget", "increase_budget"];
const isWrite = (t: ActionType) => WRITES.includes(t);
const OPS: Record<Op, (a: number, b: number) => boolean> = { ">": (a, b) => a > b, "<": (a, b) => a < b, "==": (a, b) => a === b };
const OPPOSED = new Set(["increase_budget|reduce_budget", "increase_budget|pause", "pause|resume"]);
const opposed = (a: ActionType, b: ActionType) => OPPOSED.has(`${a}|${b}`) || OPPOSED.has(`${b}|${a}`);

function gateFailures(g: Gates, s: Snapshot): string[] {
  const f: string[] = [];
  if (g.minSpend !== undefined && (s.spend ?? 0) < g.minSpend) f.push("spend below the minimum");
  if (g.minResults !== undefined && (s.results ?? 0) < g.minResults) f.push("too few results");
  if (g.minImpressions !== undefined && (s.impressions ?? 0) < g.minImpressions) f.push("too few impressions");
  if (g.minAgeDays !== undefined && s.ageDays < g.minAgeDays) f.push("campaign is too new");
  return f;
}
const confidenceOf = (s: Snapshot): "High" | "Medium" | "Low" =>
  s.results === null ? "Low" : s.results >= 30 ? "High" : s.results >= 10 ? "Medium" : "Low";

export function decide(rules: Rule[], s: Snapshot, env: Environment): Decision {
  const blocked = (...reasons: string[]): Decision => ({ status: "blocked", reasons, confidence: null });
  // 1. Safety blocks come first.
  if (env.emergencyStop) return blocked("Emergency stop is on");
  if (!env.connectionHealthy) return blocked("Meta connection is unhealthy");
  if (!env.insightsFetchedAt || (env.now.getTime() - env.insightsFetchedAt.getTime()) / 60000 > env.maxDataAgeMinutes) return blocked("Data is stale or missing");
  if (!env.trackingHealthy) return blocked("Tracking looks unhealthy");
  if (env.uncertainExecution) return blocked("A previous action on this target is unconfirmed");

  // 2. Which rules apply, and which have enough evidence?
  const holds: Rule[] = [], thin: string[] = [];
  for (const r of rules.filter((x) => x.status === "active")) {
    const v = s.metrics[r.metric];
    if (v === null || v === undefined || !OPS[r.op](v, r.value)) continue;   // unavailable never triggers a rule
    const fails = gateFailures(r.gates, s);
    if (fails.length) thin.push(...fails.map((x) => `${r.name}: ${x}`)); else holds.push(r);
  }
  if (!holds.length) {
    return thin.length ? { status: "insufficient_evidence", reasons: thin, confidence: "Low" }
                       : { status: "monitor", reasons: ["No rule applies"], confidence: confidenceOf(s) };
  }

  // 3. Conflicting write rules are never executed automatically.
  const writes = holds.filter((r) => isWrite(r.action.type));
  for (const a of writes) for (const b of writes) {
    if (opposed(a.action.type, b.action.type)) return { status: "conflict", reasons: [`"${a.name}" conflicts with "${b.name}"`], confidence: confidenceOf(s) };
  }
  const top = [...(writes.length ? writes : holds)].sort((a, b) => b.priority - a.priority)[0]!;
  const base = { ruleId: top.id, confidence: confidenceOf(s) };
  const type = top.action.type;
  if (!isWrite(type)) return { ...base, status: "recommendation", reasons: [top.name], action: { type } };

  // 4. Protection, user intent, budget limits, then the automation mode.
  if (s.isProtected) return { ...base, status: "recommendation", reasons: [top.name, "Campaign is protected from automated changes"], action: { type } };
  if (type === "resume" && s.pausedByUser) return { ...base, status: "recommendation", reasons: [top.name, "Paused by the user, so it is not resumed automatically"], action: { type } };
  let action: NonNullable<Decision["action"]> = { type };
  if (type === "increase_budget" || type === "reduce_budget") {
    if (s.budget === null) return { ...base, status: "blocked", reasons: ["Budget is not set at campaign level"] };
    if (s.lastBudgetChangeAt && env.now.getTime() - s.lastBudgetChangeAt.getTime() < env.budgetCooldownHours * 3_600_000)
      return { ...base, status: "blocked", reasons: ["Budget changed too recently (cooldown)"] };
    const pct = Math.min(top.action.pct ?? env.maxChangePct, env.maxChangePct) / 100;
    let to = s.budget * (type === "increase_budget" ? 1 + pct : 1 - pct);
    if (env.budgetCeiling !== null) to = Math.min(to, env.budgetCeiling);
    if (env.budgetFloor !== null) to = Math.max(to, env.budgetFloor);
    to = Math.round(to);
    if (type === "increase_budget" ? to <= Math.round(s.budget) : to >= Math.round(s.budget))
      return { ...base, status: "blocked", reasons: ["Budget limits leave no room for this change"] };
    action = { type, from: s.budget, to };
  }
  if (env.mode === "monitoring") return { ...base, status: "recommendation", reasons: [top.name, "Monitoring mode: no changes are made"], action };
  return { ...base, status: env.mode === "assisted" ? "proposal" : "execute", reasons: [top.name], action };
}
