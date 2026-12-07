# Cost estimate

| | |
| --- | --- |
| Model | `gpt-6-luna` (set by `NUXT_LLM_MODEL`); comparison model `gpt-5.6-luna` |
| Prices read | 7 December 2026, https://developers.openai.com/api/docs/pricing |
| gpt-6-luna | USD 0.10 per 1M input tokens, USD 0.50 per 1M output tokens (output includes reasoning tokens) |
| gpt-5.6-luna | USD 0.20 per 1M input, USD 1.20 per 1M output |
| Run log | `ai_calls` table and `"msg":"ai.call"` log lines (model, tokens in and out, milliseconds, cost) |

## Tokens per question
The input is the prompt (about 650 tokens) plus the payload: the items that changed or have submissions, each with its submissions
(id, supplier, date, change %, reason). Only items with submissions carry text, so the input is small: about 1,500 tokens with a few submissions
and up to about 4,000 tokens when most of the 18 to 20 items have one. Output is about 600 to 1,500 tokens of JSON, plus reasoning tokens
(`reasoning_effort=low`). Working figure: **4,000 in, 2,000 out**.

## Cost
| | gpt-6-luna | gpt-5.6-luna |
| --- | --- | --- |
| One question | 4,000 × 0.10/1M + 2,000 × 0.50/1M = **USD 0.0014** | 4,000 × 0.20/1M + 2,000 × 1.20/1M = USD 0.0032 |
| Month at 100 questions | **USD 0.14** | USD 0.32 |
| Worst case per day | capped by `NUXT_AI_DAILY_COST_CAP_USD` (default USD 2) | |

**Volume:** 12 products. Questions peak after the yearly price round, at about 2 to 3 per product per month from distributors and
sales, plus re-asks after new approvals: about 100 a month. The per-user limit (20 an hour) stops accidental loops.

**Hosting:** a small virtual machine (1 vCPU, 1 GB) at about USD 6 to 10 a month. The capacity test shows 20 users at a p95 of 66 ms on 2 vCPUs.

## Check against the run log
After a real run (`node scripts/evaluate.mjs ...`, or using the procurement page), read the totals:
```sql
SELECT model, COUNT(*) AS calls, AVG(tokens_in), AVG(tokens_out), AVG(latency_ms), SUM(CAST(cost_usd AS REAL)) FROM ai_calls WHERE status = 'ok' GROUP BY model;
```
_Fill in the measured row here. A gap of more than about 20% from the estimate needs an explanation, most likely the number of reasoning tokens._

| Model | Calls | Tokens in per question | Tokens out per question | ms per question | USD per question |
| --- | --- | --- | --- | --- | --- |
| gpt-6-luna | | | | | |
| gpt-5.6-luna | | | | | |
