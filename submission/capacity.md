# Capacity measurement (PR-15)

Measured by `scripts/loadtest.mjs` in GitHub Actions (ubuntu-latest, 2 vCPU) against the **production build**
(`node .output/server/index.mjs`, SQLite, sample data), 6 December 2026: **20 users at once for 30 seconds**, each
signing in and requesting their own pages and API reads in a loop (not the AI answer).

20 concurrent users for 30 s; errors: 0

| Route | Requests | p50 ms | p95 ms | max ms |
| --- | --- | --- | --- | --- |
| /procurement | 820 | 45 | 69 | 5388 |
| /supplier | 3291 | 51 | 77 | 432 |
| /manager | 1096 | 48 | 76 | 317 |
| /api/products | 820 | 22 | 46 | 86 |
| /api/supplier-items | 3288 | 24 | 46 | 85 |
| /api/submissions | 4377 | 29 | 51 | 88 |
| /api/products/200001 | 1909 | 34 | 55 | 82 |
| /api/products/200004 | 816 | 36 | 56 | 85 |
| **all** | 16417 | 35 | 66 | 5388 |

**Result:** p95 = 66 ms over 16,417 requests, well under the 1 second target, with no errors. The single 5.4 s maximum is
the very first server-side render after start (cold start), not a steady-state response.

**AI answer:** not part of this measurement. It shows a seconds counter while it runs, the server gives up after
`NUXT_LLM_TIMEOUT_MS` (25 s) with one retry inside the 30 s budget only if the first attempt fails fast, and then shows the
rule-based answer; tested in `tests/unit/ai.test.ts`.

The CI step "Capacity, 20 users for 30 s (PR-15)" repeats this on every push; its output is in the run log.
