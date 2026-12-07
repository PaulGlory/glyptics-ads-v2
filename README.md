# Glyptics Ads V2

Free-first Meta advertising management with guarded automation: monitoring, assisted and full-automation modes, explainable recommendations, products and stock, and a responsive web dashboard.

Built by **Paul Glory Ajala**, [Glyptics World](https://www.linkedin.com/in/ajalapaulglory).

This is a fresh project. The working V1 (Python on GitHub Actions) is separate and is not changed by anything here. The full plan is in the V2 Blueprint and Implementation Specification.

## Status: foundation (work in progress)

| Stage | What | State |
| --- | --- | --- |
| 0 | Document how V1 behaves | Done: `docs/V1_BEHAVIOUR.md` |
| 1 | Metric definitions, rules engine with safety invariants, database schema | Done and tested |
| 1 | Meta API adapter, normalised sync, scheduler | Next |
| 2 | Authentication, workspaces, roles, dashboard shell, account connection | Not started |
| 3 to 8 | Analytics, assisted and full automation, products, agency features | Not started |

Only a health endpoint exists in the API so far. There is no web interface yet.

## What is built

- `packages/metrics`: metric definitions. A missing value or zero denominator is unavailable, never 0.
- `packages/rules-engine`: deterministic decisions with evidence gates, and these safety rules:
  - emergency stop, stale data, unhealthy connection or tracking, and unconfirmed actions all block writes
  - monitoring mode never writes, assisted mode only proposes, full mode executes
  - the most restrictive mode wins, and protected campaigns are never changed
  - budget changes are capped, respect a ceiling, floor and cooldown, and never auto-resume a campaign the user paused
  - conflicting rules are never executed
- `migrations/0001_init.sql`: the full workspace-scoped data model from the specification.
- `apps/worker-api`: Cloudflare Worker with a health check.
- `tests/unit`: unit tests for all of the above. Run in CI.

## Run the tests

```
npm install
npm test
npm run typecheck
```

## Free-tier note

Free hosting has quotas that can change. Nothing here creates a paid resource. Create the D1 database yourself (see `wrangler.toml`) and check Cloudflare's current limits before deploying.

## License

Released under the [MIT License](LICENSE). © 2026 Paul Glory Ajala.
