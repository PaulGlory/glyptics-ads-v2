import { describe, expect, it } from "vitest";
import { decide, effectiveMode, type Environment, type Rule, type Snapshot } from "../../packages/rules-engine/src/index";

const NOW = new Date("2026-12-06T10:00:00Z");
const env = (o: Partial<Environment> = {}): Environment => ({
  now: NOW, mode: "full", insightsFetchedAt: new Date(NOW.getTime() - 30 * 60000), maxDataAgeMinutes: 120,
  connectionHealthy: true, trackingHealthy: true, emergencyStop: false, uncertainExecution: false,
  maxChangePct: 20, budgetCeiling: null, budgetFloor: null, budgetCooldownHours: 48, ...o });
const snap = (o: Partial<Snapshot> = {}): Snapshot => ({
  campaignId: "c1", isProtected: false, ageDays: 10, budget: 10000, spend: 6000, results: 20, impressions: 50000,
  metrics: { cpr: 300 }, ...o });
const rule = (o: Partial<Rule> = {}): Rule => ({
  id: "r1", name: "Scale winner", priority: 1, status: "active", metric: "cpr", op: "<", value: 350,
  gates: { minSpend: 3000, minResults: 10 }, action: { type: "increase_budget", pct: 20 }, ...o });

describe("modes", () => {
  it("the most restrictive mode wins", () => expect(effectiveMode("full", "assisted", "monitoring")).toBe("monitoring"));
  it("monitoring mode never executes or proposes", () => {
    const d = decide([rule()], snap(), env({ mode: "monitoring" }));
    expect(d.status).toBe("recommendation");
  });
  it("assisted mode proposes, full mode executes", () => {
    expect(decide([rule()], snap(), env({ mode: "assisted" })).status).toBe("proposal");
    expect(decide([rule()], snap(), env({ mode: "full" })).status).toBe("execute");
  });
});

describe("safety invariants", () => {
  it("blocks on stale data, bad connection, bad tracking, emergency stop or unconfirmed action", () => {
    expect(decide([rule()], snap(), env({ insightsFetchedAt: new Date(NOW.getTime() - 5 * 3600000) })).status).toBe("blocked");
    expect(decide([rule()], snap(), env({ insightsFetchedAt: null })).status).toBe("blocked");
    expect(decide([rule()], snap(), env({ connectionHealthy: false })).status).toBe("blocked");
    expect(decide([rule()], snap(), env({ trackingHealthy: false })).status).toBe("blocked");
    expect(decide([rule()], snap(), env({ emergencyStop: true })).status).toBe("blocked");
    expect(decide([rule()], snap(), env({ uncertainExecution: true })).status).toBe("blocked");
  });
  it("never writes to a protected campaign", () => {
    expect(decide([rule()], snap({ isProtected: true }), env()).status).toBe("recommendation");
  });
  it("caps the budget change at the configured maximum and the ceiling", () => {
    const big = decide([rule({ action: { type: "increase_budget", pct: 50 } })], snap(), env());
    expect(big.action?.to).toBe(12000);                                     // 20% cap, not 50%
    const capped = decide([rule()], snap(), env({ budgetCeiling: 11000 }));
    expect(capped.action?.to).toBe(11000);
    expect(decide([rule()], snap({ budget: 11000 }), env({ budgetCeiling: 11000 })).status).toBe("blocked");
  });
  it("respects the budget cooldown", () => {
    const recent = new Date(NOW.getTime() - 10 * 3600000);
    expect(decide([rule()], snap({ lastBudgetChangeAt: recent }), env()).status).toBe("blocked");
    const old = new Date(NOW.getTime() - 60 * 3600000);
    expect(decide([rule()], snap({ lastBudgetChangeAt: old }), env()).status).toBe("execute");
  });
  it("does not resume a campaign the user paused", () => {
    const resume = rule({ id: "r2", name: "Resume", metric: "cpr", op: "<", value: 350, action: { type: "resume" } });
    expect(decide([resume], snap({ pausedByUser: true }), env()).status).toBe("recommendation");
    expect(decide([resume], snap({ pausedByUser: false }), env()).status).toBe("execute");
  });
  it("does not execute when two eligible rules conflict", () => {
    const pause = rule({ id: "r3", name: "Pause", metric: "cpr", op: "<", value: 400, action: { type: "pause" } });
    expect(decide([rule(), pause], snap(), env()).status).toBe("conflict");
  });
});

describe("evidence and data honesty", () => {
  it("reports insufficient evidence instead of acting on thin data", () => {
    const d = decide([rule()], snap({ spend: 500, results: 1 }), env());
    expect(d.status).toBe("insufficient_evidence");
  });
  it("an unavailable metric never triggers a rule, a real zero can", () => {
    const zero = rule({ name: "No results", metric: "results", op: "==", value: 0, gates: { minSpend: 1000 }, action: { type: "pause" } });
    expect(decide([zero], snap({ metrics: { results: null }, results: null }), env()).status).toBe("monitor");
    expect(decide([zero], snap({ metrics: { results: 0 }, results: 0 }), env()).status).toBe("execute");
  });
  it("alert-only rules produce a recommendation, not a write", () => {
    const alert = rule({ name: "High CPM", action: { type: "alert" } });
    expect(decide([alert], snap(), env()).status).toBe("recommendation");
  });
  it("ignores draft and paused rules and labels confidence by data volume", () => {
    expect(decide([rule({ status: "draft" })], snap(), env()).status).toBe("monitor");
    expect(decide([rule()], snap({ results: 40 }), env()).confidence).toBe("High");
    expect(decide([rule()], snap({ results: 12 }), env()).confidence).toBe("Medium");
  });
});
