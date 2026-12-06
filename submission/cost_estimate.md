# Cost estimate

| | |
| --- | --- |
| Model | `gpt-5-mini` (set by `NUXT_LLM_MODEL`); comparison model `gpt-4.1-mini` |
| Prices read | 6 December 2026, https://developers.openai.com/api/docs/pricing |
| gpt-5-mini | USD 0.25 per 1M input tokens, USD 2.00 per 1M output tokens (output includes reasoning tokens) |
| gpt-4.1-mini | USD 0.40 per 1M input, USD 1.60 per 1M output |
| Run log | `ai_calls` table and `"msg":"ai.call"` log lines (model, tokens in and out, milliseconds, cost) |

## Tokens per question
The input is the prompt (about 650 tokens) plus the payload: the items that changed or have submissions, each with its submissions
(id, supplier, date, change %, reason). Only items with submissions carry text, so the input is small: about 1,500 tokens with a few submissions
and up to about 4,000 tokens when most of the 18 to 20 items have one. Output is about 600 to 1,500 tokens of JSON, plus reasoning tokens
(`reasoning_effort=low`). Working figure: **4,000 in, 2,000 out**.

## Cost
| | gpt-5-mini | gpt-4.1-mini |
| --- | --- | --- |
| One question | 4,000 × 0.25/1M + 2,000 × 2.00/1M = **USD 0.005** | 4,000 × 0.40/1M + 1,000 × 1.60/1M = USD 0.0032 |
| Month at 100 questions | **USD 0.50** | USD 0.32 |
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
| gpt-5-mini | | | | | |
| gpt-4.1-mini | | | | | |
