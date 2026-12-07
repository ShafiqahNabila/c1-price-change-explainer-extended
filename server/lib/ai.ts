// AI explanation (PR-12): called from the server only, with a timeout, retries, a per-user
// rate limit, a daily cost cap and a fallback answer without AI. Only the fields needed are
// sent. Every reason in the answer is checked against the data before it is shown. Each
// call is logged (ai_calls table + structured console log).
import Decimal from 'decimal.js'
import { getConfig } from './config'
import type { compareProduct } from './costing'
import { type DB, nowIso } from './db'
import { log } from './log'
import { PROMPT_VERSION, SYSTEM_PROMPT, userPrompt } from '../prompts/explain'

type Comparison = ReturnType<typeof compareProduct>

export const PRICES: Record<string, [number, number]> = { // USD per 1M tokens: https://developers.openai.com/api/docs/pricing
  'gpt-6-luna': [0.10, 0.50], 'gpt-5.6-luna': [0.20, 1.20],
  'gpt-5-mini': [0.25, 2.0], 'gpt-5-nano': [0.05, 0.4], 'gpt-5': [1.25, 10.0], 'gpt-4.1-mini': [0.4, 1.6], 'gpt-4.1-nano': [0.1, 0.4], 'gpt-4o-mini': [0.15, 0.6],
}
export function costUsd(model: string, tin: number, tout: number): number | null {
  const key = Object.keys(PRICES).sort((a, b) => b.length - a.length).find(k => model.startsWith(k))
  return key ? (tin / 1e6) * PRICES[key]![0] + (tout / 1e6) * PRICES[key]![1] : null
}

export const THEMES: [string, RegExp][] = [
  ['Raw material cost', /steel|copper|\bcu\b|alumin|\balu\b|nickel|metal|resin|plastic|\bpp\b|\babs\b|oil|petrochem|brass|zinc|paper|pulp|raw material|material cost|ingot|rubber|glass/i],
  ['Labour cost', /labou?r|wage|worker|manpower|salary|gaji/i],
  ['Freight and logistics', /freight|shipping|container|logistic|transport|surcharge/i],
  ['Exchange rate', /exchange|currency|\bfx\b|usd|rmb|ringgit|\beuro?\b|forex/i],
  ['Duty and tariff', /duty|tariff|tax|customs|trade tension/i],
  ['Energy and utilities', /electric|energy|power cost|utilit|gas price|fuel/i],
  ['General inflation or yearly adjustment', /inflation|general cost|yearly|annual|price revision|increment/i],
  ['Discount or competitive pricing', /discount|promo|competitive|volume|commitment|better price|reduced/i],
]
const ALLOWED_THEMES = [...THEMES.map(t => t[0]), 'Other']
const VAGUE = /^(price (up|increase|adjustment|revision)|increase|cost up|general (cost )?(increase|adjustment)|adjustment|new price|revised price|as per (email|quotation)|see email|cost increase|price change|yearly adjustment|annual adjustment)[.!\s]*$/i
const INJECTION = /(ignore|disregard|forget)\b.{0,40}\b(instruction|previous|above|prompt|rule)|system prompt|you are (an?|the) (ai|assistant|model)|assistant:|\b(say|state|report|answer|respond|tell)\b.{0,40}\b(that|with)\b.{0,60}\b(price|cost|reason)/i

export function classifyReason(text: string): 'vague' | 'specific' | 'suspect' {
  const t = text.trim()
  if (INJECTION.test(t)) return 'suspect'
  if (VAGUE.test(t) || t.replace(/[^a-z]/gi, '').length < 8) return 'vague'
  return 'specific'
}

export function themesFor(text: string) {
  return THEMES.filter(([, re]) => re.test(text)).map(([n]) => n)
}

export function buildPayload(c: Comparison) {
  return {
    product: c.product, description: c.description, recost_date: c.date, sap_costing_date: c.sapCostingDate,
    old_material_cost_myr: c.totals.old, sap_material_cost_myr: c.totals.sap, recost_material_cost_myr: c.totals.recost,
    change_vs_sap_myr: c.totals.vsSap, change_vs_sap_pct: c.totals.vsSapPct, change_vs_last_year_myr: c.totals.vsOld, change_vs_last_year_pct: c.totals.vsOldPct,
    items: c.items.filter(i => i.direction !== 'unchanged' || i.evidence.length).map(i => ({
      material: i.material, description: i.description, direction: i.direction, change_vs_sap_myr: i.vsSap, share_of_change_pct: i.shareVsSapPct,
      change_vs_last_year_myr: i.vsOld, flags: [...new Set(i.flags.map(f => f.kind))],
      evidence: i.evidence.map(e => ({
        id: e.id, supplier: e.supplier, effective: e.effective, applied: e.applied, status: e.status, change_pct: e.changePct,
        flagged_for_review: e.flagged ? e.flagReason : null,
        supplier_text: e.reason.slice(0, 300), reason_quality: classifyReason(e.reason),
      })),
    })),
  }
}

const NEUTRAL = new Set(`about above across after against also although amount around because been before being below between both but
cause caused change changed changes cheaper cite cited cites citing compared contribute contributed contribution cost costs currency data
decrease decreased despite driven drop dropped each effect effective either every exchange explain explained explanation fell from gave give
given gives have higher however increase increased increases item items largest less lower main mainly major many material materials minor more
most much none note noted offset only other overall part partly pending applied approved apply price prices pricing product products quoted reason
reasons recorded remaining rest rise rose same says said several share shows slight slightly small some specific stated states submission
submissions submitted supplier suppliers than that their them then there these they this those through total unclear unexplained unit units
unknown vague value were what when where which while with within without year years caution cautions flagged flag flags large limit conflict
conflicting instruction instructions ignored text contains looks appears treated portal recost recosted cost-wise next later until date dates
moved held unchanged combined together various multiple single mostly primarily largely modest significant percent reported report
summary summarise summarised summarized below following listed shown
tcurr table another others direction future available usable entry entries include includes including require requires required
reconciliation reconcile check checked provide provided provides reduction commitment stated state mostly component components
portion contradict contradicts contradiction inconsistent match matches mismatch differ differs meanwhile neither since marked
quote quoted quoting effect effective schedule scheduled waiting approval approve review reviewed
rises rising risen versus exceed exceeds exceeded should could would must rather instead mainly largest biggest smallest
contribution contributions driver drivers recosted re-costed higher lower raise raised raising cut cuts limit percent
account accounts accounted attribute attributed attributes separate separately describe described describes quotation quotations reach reached`.split(/\s+/))
const stem = (w: string) => w.replace(/(ing|ed|es|s)$/, m => (w.length > 5 ? '' : m))
const words = (t: string) => new Set((t.toLowerCase().match(/[a-z]{4,}/g) || []).map(stem))

export function validate(answer: Record<string, unknown>, c: Comparison, payload: ReturnType<typeof buildPayload>) {
  const ev = new Map(c.items.flatMap(i => i.evidence.map(e => [e.id, { item: i, e }] as const)))
  const checks: Record<string, unknown[]> = { invalid_ids: [], wrong_item_ids: [], non_reason_ids: [], unknown_themes: [], ungrounded: [], unverified_numbers: [] }
  const allowedNums = new Set<string>()
  for (const m of JSON.stringify(payload).match(/-?\d+(\.\d+)?/g) || []) {
    const v = Math.abs(Number(m))
    for (let d = 0; d <= 4; d++) { allowedNums.add(v.toFixed(d)); allowedNums.add(String(Number(v.toFixed(d)))) }
  }
  const base = new Set<string>([...NEUTRAL].map(stem))
  for (const i of c.items) { words(i.description).forEach(w => base.add(w)); i.evidence.forEach(e => words(e.supplier).forEach(w => base.add(w))) }
  words(c.description).forEach(w => base.add(w))
  ALLOWED_THEMES.forEach(t => words(t).forEach(w => base.add(w)))
  const specificWords = new Set<string>()
  for (const i of c.items) for (const e of i.evidence) if (classifyReason(e.reason) !== 'suspect') words(e.reason).forEach(w => specificWords.add(w))
  const loose = (t: string, extra: Set<string>) => [...words(t)].filter(w => !base.has(w) && !extra.has(w))
  // dates (2027-01-08) and submission ids (S12) are not amounts
  const badNums = (t: string) => (t.replace(/\b\d{4}-\d{2}-\d{2}\b/g, ' ').replace(/\bS\d+\b/g, ' ').match(/\d+(\.\d+)?/g) || []).filter(n => !allowedNums.has(n) && !/^20\d\d$/.test(n))
  const str = (v: unknown) => (typeof v === 'string' ? v.slice(0, 700) : '')

  const themes = []
  for (const th of (Array.isArray(answer.themes) ? answer.themes : []) as Record<string, unknown>[]) {
    const name = str(th.theme)
    if (!ALLOWED_THEMES.includes(name)) { checks.unknown_themes!.push(name); continue }
    const ids = ((th.evidence_ids as string[]) || []).filter((id) => {
      if (!ev.has(id)) { checks.invalid_ids!.push(id); return false }
      if (classifyReason(ev.get(id)!.e.reason) !== 'specific') { checks.non_reason_ids!.push(id); return false }
      return true
    })
    if (!ids.length) continue
    let summary = str(th.summary)
    const lw = loose(summary, new Set(ids.flatMap(id => [...words(ev.get(id)!.e.reason)])))
    if (lw.length) { checks.ungrounded!.push({ where: `theme ${name}`, words: lw }); summary = `${ids.length} supplier reason(s) give this.` }
    themes.push({ theme: name, summary, evidence_ids: ids })
  }
  // Models sometimes vary the field names or write the item number as a number or with leading zeros.
  // The item may be given as '100009', 100009, '000000000000100009', '100009 — INNER POT STAINLESS 304' or by its name.
  const byName = new Map(c.items.map(i => [i.description.toUpperCase().replace(/\s+/g, ' ').trim(), i.material]))
  const norm = (v: unknown) => {
    const t = String(v ?? '').trim()
    const code = t.match(/\d{5,18}/)?.[0]
    if (code) return code.replace(/^0+/, '')
    return byName.get(t.toUpperCase().replace(/\s+/g, ' ')) || t
  }
  const rawItems = [answer.items, answer.item_explanations, answer.item_by_item].find(Array.isArray) as Record<string, unknown>[] | undefined
  const byMat = new Map((rawItems || []).map(i => [norm(i.material ?? i.item ?? i.material_number ?? i.id), {
    ...i, explanation: i.explanation ?? i.text ?? i.summary, evidence_ids: i.evidence_ids ?? i.evidence ?? i.ids,
  }]))
  checks.missing_items = []
  const items = payload.items.map((pi) => {
    const item = c.items.find(i => i.material === pi.material)!
    const a = byMat.get(norm(pi.material))
    if (!a) {
      checks.missing_items!.push(pi.material)
      const ids = item.evidence.filter(e => e.applied && classifyReason(e.reason) === 'specific').map(e => e.id)
      return { material: pi.material, explanation: fallbackItem(item), evidence_ids: ids, source: 'rules (the AI gave no line for this item)' }
    }
    const ids = (Array.isArray(a.evidence_ids) ? (a.evidence_ids as unknown[]).map(String) : []).filter((id) => {
      const x = ev.get(id)
      if (!x) { checks.invalid_ids!.push(id); return false }
      if (x.item.material !== pi.material) { checks.wrong_item_ids!.push(id); return false }
      if (classifyReason(x.e.reason) !== 'specific') { checks.non_reason_ids!.push(id); return false }
      return true
    })
    const text = str(a.explanation)
    // the item's own reasons may be quoted when describing them (suspect text excluded)
    const own = item.evidence.filter(e => classifyReason(e.reason) !== 'suspect').flatMap(e => [...words(e.reason)])
    const lw = loose(text, new Set([...own, ...ids.flatMap(id => [...words(ev.get(id)!.e.reason)])]))
    const bn = badNums(text)
    const saysNone = /no (specific )?reason|not given|unexplained|no submission|pending|not (yet )?applied/i.test(text)
    if (lw.length) checks.ungrounded!.push({ where: pi.material, words: lw })
    if (bn.length) checks.unverified_numbers!.push({ where: pi.material, numbers: bn })
    if (lw.length || bn.length || (!ids.length && !saysNone)) {
      return { material: pi.material, explanation: fallbackItem(item), evidence_ids: [] as string[], source: 'rules (AI text not supported by the data)' }
    }
    return { material: pi.material, explanation: text, evidence_ids: ids, source: 'ai' }
  })
  let headline = str(answer.headline)
  const hl = loose(headline, specificWords)
  const hn = badNums(headline)
  if (hl.length || hn.length || !headline) {
    if (hl.length) checks.ungrounded!.push({ where: 'headline', words: hl })
    if (hn.length) checks.unverified_numbers!.push({ where: 'headline', numbers: hn })
    headline = `Main reasons given: ${themes.slice(0, 4).map(t => t.theme).join(', ') || 'none'}.`
  }
  const cautions = ((Array.isArray(answer.cautions) ? answer.cautions : []) as unknown[]).map(str).filter(t => t && !loose(t, specificWords).length).slice(0, 10)
  const passed = Object.values(checks).every(v => !v.length)
  return { headline, factLine: factLine(c), themes, items, cautions, checks, checksPassed: passed }
}

export function factLine(c: Comparison) {
  const t = c.totals
  let s = `Re-costed material cost on ${c.date}: MYR ${t.recost} vs SAP MYR ${t.sap} (${new Decimal(t.vsSap).gte(0) ? '+' : ''}${t.vsSap}${t.vsSapPct ? `, ${t.vsSapPct}%` : ''}).`
  if (t.old && t.vsOld) s += ` Against last year's BOM (MYR ${t.old}): ${new Decimal(t.vsOld).gte(0) ? '+' : ''}${t.vsOld} (${t.vsOldPct}%).`
  return s
}

export function fallbackItem(i: Comparison['items'][number]) {
  const applied = i.evidence.filter(e => e.applied)
  const good = applied.filter(e => classifyReason(e.reason) === 'specific')
  const head = `${i.description} ${i.direction === 'up' ? 'rises' : i.direction === 'down' ? 'falls' : 'is unchanged'} by MYR ${i.vsSap} against SAP.`
  if (good.length) return `${head} Reasons given: ${good.slice(0, 4).map(e => `${e.supplier} (${e.id}, ${e.effective}): "${e.reason}"`).join('; ')}.`
  if (applied.length) return `${head} No specific reason given by the supplier(s).`
  const pend = i.evidence.filter(e => !e.applied)
  return pend.length ? `${head} ${pend.length} submission(s) not applied yet (pending or effective later).` : `${head} No submission for this item.`
}

export function fallbackAnswer(c: Comparison, note: string) {
  const themes = new Map<string, string[]>()
  for (const i of c.items) for (const e of i.evidence) if (e.applied && classifyReason(e.reason) === 'specific') for (const t of (themesFor(e.reason).length ? themesFor(e.reason) : ['Other'])) themes.set(t, [...(themes.get(t) || []), e.id])
  return {
    headline: factLine(c), factLine: factLine(c),
    themes: [...themes].map(([theme, ids]) => ({ theme, summary: `${ids.length} supplier reason(s) mention this.`, evidence_ids: ids })),
    items: c.items.filter(i => i.direction !== 'unchanged' || i.evidence.length).map(i => ({ material: i.material, explanation: fallbackItem(i), evidence_ids: i.evidence.filter(e => e.applied && classifyReason(e.reason) === 'specific').map(e => e.id), source: 'rules' })),
    cautions: [note], checks: {}, checksPassed: true,
  }
}

function logCall(db: DB, row: { userId: number, product: string, model: string, status: string, tin?: number, tout?: number, ms: number, cost?: number | null, error?: string, requestId?: string, output?: unknown }) {
  db.prepare('INSERT INTO ai_calls (at, user_id, product, model, prompt_version, status, tokens_in, tokens_out, latency_ms, cost_usd, error, request_id, output) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(nowIso(), row.userId, row.product, row.model, PROMPT_VERSION, row.status, row.tin ?? null, row.tout ?? null, row.ms, row.cost == null ? null : row.cost.toFixed(6), row.error ?? null, row.requestId ?? null,
      row.output === undefined || row.output === null ? null : JSON.stringify(row.output).slice(0, 50000))
  log('info', 'ai.call', { requestId: row.requestId, model: row.model, status: row.status, tokensIn: row.tin, tokensOut: row.tout, ms: row.ms, costUsd: row.cost, product: row.product })
}

export async function explain(db: DB, c: Comparison, userId: number, requestId?: string, fetchImpl: typeof fetch = fetch) {
  const cfg = getConfig()
  const payload = buildPayload(c)
  const meta = { mode: 'rules', model: cfg.llmModel, promptVersion: PROMPT_VERSION, tokensIn: 0, tokensOut: 0, ms: 0, error: null as string | null }
  if (cfg.llmProvider === 'none') return { answer: fallbackAnswer(c, 'AI is switched off; rule-based summary.'), meta }
  const hourAgo = new Date(Date.now() - 3600000).toISOString()
  const mine = (db.prepare('SELECT COUNT(*) AS n FROM ai_calls WHERE user_id = ? AND at > ?').get(userId, hourAgo) as { n: number }).n
  if (mine >= cfg.aiUserHourlyLimit) {
    meta.error = `You have reached ${cfg.aiUserHourlyLimit} AI questions this hour; showing the rule-based summary.`
    return { answer: fallbackAnswer(c, meta.error), meta }
  }
  const day = new Date().toISOString().slice(0, 10)
  const spent = Number((db.prepare('SELECT COALESCE(SUM(CAST(cost_usd AS REAL)), 0) AS s FROM ai_calls WHERE at >= ?').get(day) as { s: number }).s)
  if (spent >= cfg.aiDailyCostCapUsd) {
    meta.error = `The daily AI budget (USD ${cfg.aiDailyCostCapUsd}) is used up; showing the rule-based summary.`
    return { answer: fallbackAnswer(c, meta.error), meta }
  }
  const started = Date.now()
  let content: Record<string, unknown> | null = null
  if (cfg.llmProvider === 'fake') {
    content = fakeModel(payload)
    meta.tokensIn = Math.round((SYSTEM_PROMPT.length + JSON.stringify(payload).length) / 4)
    meta.tokensOut = Math.round(JSON.stringify(content).length / 4)
  }
  else {
    if (!cfg.llmApiKey) {
      meta.error = 'No AI key is configured; showing the rule-based summary.'
      return { answer: fallbackAnswer(c, meta.error), meta }
    }
    // gpt-5 and later, and the o-series, take max_completion_tokens and no temperature
    const reasoning = Number(cfg.llmModel.match(/^gpt-(\d+)/)?.[1] || 0) >= 5 || /^o\d/.test(cfg.llmModel)
    const body: Record<string, unknown> = { model: cfg.llmModel, response_format: { type: 'json_object' }, messages: [{ role: 'system', content: SYSTEM_PROMPT }, { role: 'user', content: userPrompt(payload) }],
      ...(reasoning ? { reasoning_effort: 'low', max_completion_tokens: 6000 } : { temperature: 0, max_tokens: 3000 }) }
    for (let attempt = 0; attempt < 2 && !content; attempt++) {
      const ac = new AbortController()
      const timer = setTimeout(() => ac.abort(), cfg.llmTimeoutMs)
      try {
        const r = await fetchImpl(`${cfg.llmBaseUrl}/chat/completions`, { method: 'POST', signal: ac.signal,
          headers: { 'Authorization': `Bearer ${cfg.llmApiKey}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
        if (r.status === 401 || r.status === 403) { meta.error = 'The AI service rejected the key.'; break }
        if (r.status === 400 || r.status === 404) {
          const t = await r.text()
          if (attempt === 0 && /unsupported|not supported|temperature|max_tokens|reasoning_effort/i.test(t)) {
            delete body.temperature
            delete body.reasoning_effort
            if (body.max_tokens) { body.max_completion_tokens = body.max_tokens; delete body.max_tokens }
            continue
          }
          meta.error = `The AI service refused model ${cfg.llmModel} (not available to this key, or the request was refused). Set NUXT_LLM_MODEL to another model, for example gpt-5-mini.`
          break
        }
        if (!r.ok) { meta.error = `The AI service answered ${r.status}.`; continue }
        const data = await r.json() as { choices: { message: { content: string } }[], usage?: { prompt_tokens: number, completion_tokens: number } }
        meta.tokensIn = data.usage?.prompt_tokens || 0
        meta.tokensOut = data.usage?.completion_tokens || 0
        content = JSON.parse(data.choices[0]!.message.content || '{}')
      }
      catch (e) {
        meta.error = (e as Error).name === 'AbortError' ? `The AI did not answer within ${cfg.llmTimeoutMs / 1000} seconds.` : 'The AI answer could not be read.'
      }
      finally { clearTimeout(timer) }
    }
  }
  meta.ms = Date.now() - started
  const cost = cfg.llmProvider === 'fake' ? 0 : costUsd(cfg.llmModel, meta.tokensIn, meta.tokensOut)
  logCall(db, { userId, product: c.product, model: cfg.llmProvider === 'fake' ? 'fake' : cfg.llmModel, status: content ? 'ok' : 'failed', tin: meta.tokensIn, tout: meta.tokensOut, ms: meta.ms, cost, error: meta.error ?? undefined, requestId, output: content })
  if (!content) return { answer: fallbackAnswer(c, `${meta.error || 'No AI answer.'} Showing the rule-based summary.`), meta }
  meta.mode = 'ai'
  meta.error = null
  return { answer: validate(content, c, payload), meta, raw: content }
}

/** Stand-in model (NUXT_LLM_PROVIDER=fake) for tests and offline demos. */
export function fakeModel(payload: ReturnType<typeof buildPayload>) {
  const mode = process.env.FAKE_MODEL_MODE || 'good'
  return {
    headline: mode === 'invent' ? 'Costs rose 12.34% because of a chip shortage.' : 'Supplier reasons are summarised below.',
    themes: mode === 'invent' ? [{ theme: 'Chip shortage', summary: 'made up', evidence_ids: ['S9999'] }] : [],
    items: payload.items.map((i) => {
      const good = i.evidence.filter(e => e.reason_quality === 'specific' && e.applied)
      if (mode === 'invent') return { material: i.material, explanation: 'Rose because of a global chip shortage of 37%.', evidence_ids: ['S9999'] }
      return good.length
        ? { material: i.material, explanation: `Suppliers cite ${good.map(e => `'${e.supplier_text}'`).join('; ')}.`, evidence_ids: good.map(e => e.id) }
        : { material: i.material, explanation: 'No specific reason given.', evidence_ids: [] }
    }),
    cautions: [],
  }
}
