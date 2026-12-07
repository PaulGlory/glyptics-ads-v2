import { describe, expect, it } from "vitest";
import { cpm, costPerResult, linkCtr, resultFor, roas, safeDiv, contributionPerDeliveredOrder } from "../../packages/metrics/src/index";

describe("metrics", () => {
  it("treats zero or missing denominators as unavailable, not zero or infinity", () => {
    expect(safeDiv(100, 0)).toBeNull();
    expect(safeDiv(null, 5)).toBeNull();
    expect(costPerResult(500, 0)).toBeNull();
    expect(roas(1000, 0)).toBeNull();
    expect(cpm(100, undefined)).toBeNull();
  });
  it("calculates the standard metrics", () => {
    expect(cpm(1500, 1000)).toBe(1500);
    expect(linkCtr(25, 1000)).toBe(2.5);
    expect(costPerResult(900, 3)).toBe(300);
  });
  it("picks the result that matches the objective and keeps a true zero distinct from unknown", () => {
    const counts = { purchases: 0, conversations: 12, landingPageViews: null };
    expect(resultFor("sales", counts)).toBe(0);
    expect(resultFor("messages", counts)).toBe(12);
    expect(resultFor("traffic", counts)).toBeNull();
    expect(resultFor("other", counts)).toBeNull();
  });
  it("computes contribution per delivered order", () => {
    expect(contributionPerDeliveredOrder({ price: 4500, productCost: 2000, fulfilmentCost: 300, deliverySubsidy: 0, otherVariable: 200 })).toBe(2000);
  });
});
