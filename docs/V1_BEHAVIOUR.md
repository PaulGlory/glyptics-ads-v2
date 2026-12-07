# Stage 0: how V1 behaves today

Written so V2 can be checked against V1 before anything is retired. V1 is not changed by V2.

## Data and scheduling
- Python engine run hourly by GitHub Actions (`run_once.py`); history in SQLite (`ads.db`) committed back to the repository.
- Meta Marketing API with a system user token; campaign list cached for 10 minutes inside one run.
- Daily history: first run fetches 7 days, later runs refresh the last 3 days; older days are kept.

## Campaign types and results
- Sales = purchases, messages = conversations started, traffic = landing page views, other = no result rules.
- Detected from the ad set optimisation goal, then the objective; a user override table wins.
- V1 treats an unreported result as 0. V2 must treat it as unavailable.

## Rules
- Columns: metric, op, value, min spend, min results, action, pct, active, applies_to, target.
- Metrics: spend, results, cpr, cpm, ctr, roas, cpr_3d, cpr_7d, cpr_vs_7d, results_3d. A `_3d` or `_7d` metric is gated by that window's spend and results.
- Each rule acts once per campaign per 24 hours. One budget change per campaign per 48 hours. A pause stops further rules for that campaign in the same run.
- Budget changes are campaign-level only, capped by MAX_DAILY_BUDGET, verified by reading the campaign back.
- 48 hours after a live budget change V1 compares cost per result before and after; after a worse result it holds scaling for 7 days.

## Flags and advice
- Red: a pause or reduce rule matches. Amber: an alert rule matches, spending with no results, or cost 20% above the 7-day average. Green: on track or ready to scale. Grey: no spend.

## Other behaviour
- Telegram commands for reports, campaigns, advice, rules, balance and stock; daily report after 8am Lagos time and weekly on Mondays.
- Low-balance alert: balance above zero and below the limit, active account with an active campaign, at most 2 a day, 4 hours apart.
- Stock: the published Stats tab pauses a product's campaigns when sold out, hidden or the store is closed, and resumes only those it paused.
- Default mode is dry-run (`LIVE_MODE=false`).

## Known gaps V2 fixes
- Stale or failed data does not block actions in V1.
- No conflict detection between rules; no per-user protection flag.
- No multi-user, tenant isolation, approvals or audit trail; GitHub is used as the database.
