/**
 * The advisor's `personal-shopper` block, read back for "Save to History".
 *
 * The advisor ends a set of picks with a fenced block:
 *
 *     ```personal-shopper
 *     {"problem": "...", "advice": "...", "products": [{"name": "...", "price": 129, "url": "https://..."}]}
 *     ```
 *
 * The person pastes the reply (or just the block) into the History tab. That
 * text is untrusted: the advisor read store pages to write it, and a page can
 * carry text shaped like this block. So the parse is strict and bounded, keeps
 * only the fields History renders, refuses a non-http(s) link and a non-finite
 * or negative price, and the backend validates the result again.
 *
 * Every block in the paste is returned, in order, and the page shows each one
 * as a one-line preview. Nothing is saved until the person picks a block: the
 * page cannot tell the advisor's own block from one a quoted page carried, so
 * it never picks for them.
 */

import { clean } from './advisorContext'

export const MAX_PASTE_CHARS = 50_000
export const MAX_BLOCK_CHARS = 8_000
export const MAX_PROBLEM = 300
export const MAX_ADVICE = 1_000
export const MAX_PRODUCTS = 8
export const MAX_NAME = 200
export const MAX_URL = 2_048
export const MAX_PRICE = 1_000_000_000

export interface PickProduct {
  name: string
  url?: string
  price?: number
}

export interface PickEntry {
  problem: string
  advice: string
  products: PickProduct[]
}

export type PickError =
  | 'no_block'
  | 'too_large'
  | 'invalid_json'
  | 'not_object'
  | 'missing_problem'
  | 'too_many_products'
  | 'invalid_product'

export type PickResult = { ok: true; entry: PickEntry } | { ok: false; error: PickError }

/** At most this many blocks are read from one paste: the last ones. */
export const MAX_BLOCKS = 5

export type PickBlocks =
  | { ok: true; blocks: PickResult[]; skipped: number }
  | { ok: false; error: 'no_block' | 'too_large' }

const BLOCK = /```personal-shopper[ \t]*\r?\n([\s\S]*?)```/g

function safeUrl(value: unknown): string | null | undefined {
  if (value === undefined || value === null || value === '') return undefined
  if (typeof value !== 'string' || value.length > MAX_URL) return null
  let parsed: URL
  try {
    parsed = new URL(value.trim())
  } catch {
    return null
  }
  return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : null
}

/**
 * Every `personal-shopper` block in `text`, each validated on its own, in order.
 * Only the last `MAX_BLOCKS` are kept, since the advisor puts its own block at
 * the end; `skipped` says how many earlier ones were left out.
 *
 * A paste with no fence that is one bare JSON object is read as one block, with
 * the same checks: the chat's Copy button on a code block copies only the JSON
 * inside the fence.
 */
export function parsePickBlocks(text: string): PickBlocks {
  if (text.length > MAX_PASTE_CHARS) return { ok: false, error: 'too_large' }
  let bodies = [...text.matchAll(BLOCK)].map((m) => m[1])
  if (!bodies.length) {
    const bare = text.trim()
    if (bare.startsWith('{') && bare.endsWith('}')) bodies = [bare]
  }
  if (!bodies.length) return { ok: false, error: 'no_block' }
  const kept = bodies.slice(-MAX_BLOCKS)
  return { ok: true, blocks: kept.map(parseBody), skipped: bodies.length - kept.length }
}

function parseBody(body: string): PickResult {
  if (body.length > MAX_BLOCK_CHARS) return { ok: false, error: 'too_large' }

  let raw: unknown
  try {
    raw = JSON.parse(body)
  } catch {
    return { ok: false, error: 'invalid_json' }
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: 'not_object' }
  const record = raw as Record<string, unknown>

  const problem = clean(record.problem, MAX_PROBLEM)
  if (!problem) return { ok: false, error: 'missing_problem' }
  const advice = clean(record.advice, MAX_ADVICE)

  const list = record.products ?? []
  if (!Array.isArray(list)) return { ok: false, error: 'invalid_product' }
  if (list.length > MAX_PRODUCTS) return { ok: false, error: 'too_many_products' }

  const products: PickProduct[] = []
  for (const item of list) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return { ok: false, error: 'invalid_product' }
    const p = item as Record<string, unknown>
    const name = clean(p.name, MAX_NAME)
    if (!name) return { ok: false, error: 'invalid_product' }
    const product: PickProduct = { name }
    const url = safeUrl(p.url)
    if (url === null) return { ok: false, error: 'invalid_product' }
    if (url) product.url = url
    if (p.price !== undefined && p.price !== null) {
      if (typeof p.price !== 'number' || !Number.isFinite(p.price) || p.price < 0 || p.price > MAX_PRICE) {
        return { ok: false, error: 'invalid_product' }
      }
      product.price = p.price
    }
    products.push(product)
  }
  return { ok: true, entry: { problem, advice, products } }
}
