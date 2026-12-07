/** Metric definitions (spec section 7.1). A missing value or a zero denominator is "unavailable" (null), never 0 or Infinity. */
export type Num = number | null | undefined;
const ok = (x: Num): x is number => typeof x === "number" && Number.isFinite(x);

export function safeDiv(n: Num, d: Num): number | null {
  return ok(n) && ok(d) && d !== 0 ? n / d : null;
}
const times = (x: number | null, k: number) => (x === null ? null : x * k);

export const cpm = (spend: Num, impressions: Num) => times(safeDiv(spend, impressions), 1000);
export const linkCtr = (linkClicks: Num, impressions: Num) => times(safeDiv(linkClicks, impressions), 100);
export const cpcLink = (spend: Num, linkClicks: Num) => safeDiv(spend, linkClicks);
export const frequency = (impressions: Num, reach: Num) => safeDiv(impressions, reach);
export const lpvRate = (landingPageViews: Num, linkClicks: Num) => safeDiv(landingPageViews, linkClicks);
export const costPerResult = (spend: Num, result: Num) => safeDiv(spend, result);
export const roas = (purchaseValue: Num, spend: Num) => safeDiv(purchaseValue, spend);
export const deliveredOrderCpa = (spend: Num, deliveredOrders: Num) => safeDiv(spend, deliveredOrders);

export type Objective = "sales" | "messages" | "traffic" | "other";
export interface ResultCounts { purchases: Num; conversations: Num; landingPageViews: Num }

/** Objective-aware result. Returns null (unavailable) when the count was not reported, so a true 0 stays distinct from "unknown". */
export function resultFor(objective: Objective, r: ResultCounts): number | null {
  const v = objective === "sales" ? r.purchases : objective === "messages" ? r.conversations : objective === "traffic" ? r.landingPageViews : null;
  return ok(v) ? v : null;
}

export interface Economics { price: number; productCost: number; fulfilmentCost: number; deliverySubsidy: number; otherVariable: number }
/** Contribution per delivered order = price - product cost - fulfilment - delivery subsidy - other variable costs. */
export const contributionPerDeliveredOrder = (e: Economics) => e.price - e.productCost - e.fulfilmentCost - e.deliverySubsidy - e.otherVariable;
/** Break-even delivered-order CPA equals the contribution per delivered order. */
export const breakEvenCpa = contributionPerDeliveredOrder;
