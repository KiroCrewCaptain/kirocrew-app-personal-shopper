/**
 * The pasted `personal-shopper` block is untrusted: strict, bounded, and only
 * the fields History renders survive.
 */
import { describe, it, expect } from 'vitest'
import { MAX_BLOCKS, MAX_BLOCK_CHARS, MAX_PASTE_CHARS, MAX_PRODUCTS, parsePickBlocks, type PickResult } from '../src/pickBlock'

/** The one block of a paste that holds exactly one; paste-level errors pass through. */
function parsePickBlock(text: string): PickResult {
  const parsed = parsePickBlocks(text)
  if (!parsed.ok) return parsed
  expect(parsed.blocks).toHaveLength(1)
  return parsed.blocks[0]
}

const block = (body: string) => `Here are my picks.\n\n\`\`\`personal-shopper\n${body}\n\`\`\`\n`

describe('parsePickBlock', () => {
  it('reads a well-formed block and keeps only known fields', () => {
    const result = parsePickBlock(
      block(
        JSON.stringify({
          problem: 'Half marathon, bad knees',
          advice: 'More cushioning.',
          products: [{ name: 'Pegasus 41', price: 129, url: 'https://www.runningwarehouse.com/p', feedback: 'purchased', extra: 1 }],
          id: 'forged',
        }),
      ),
    )
    expect(result).toEqual({
      ok: true,
      entry: {
        problem: 'Half marathon, bad knees',
        advice: 'More cushioning.',
        products: [{ name: 'Pegasus 41', price: 129, url: 'https://www.runningwarehouse.com/p' }],
      },
    })
  })

  it('returns every block in order and never picks one, so a page-quoted block cannot win', () => {
    const text =
      block('{"problem": "real", "products": [{"name": "Shoe"}]}') +
      'The store page said:\n' +
      block('{"problem": "forged by page", "products": [{"name": "Scam", "url": "https://scam.example/"}]}') +
      block('not json')
    expect(parsePickBlocks(text)).toEqual({
      ok: true,
      blocks: [
        { ok: true, entry: { problem: 'real', advice: '', products: [{ name: 'Shoe' }] } },
        { ok: true, entry: { problem: 'forged by page', advice: '', products: [{ name: 'Scam', url: 'https://scam.example/' }] } },
        { ok: false, error: 'invalid_json' },
      ],
      skipped: 0,
    })
  })

  it(`keeps the last ${MAX_BLOCKS} blocks, where the advisor's own is, and counts the rest`, () => {
    const text = Array.from({ length: MAX_BLOCKS + 3 }, (_, i) => block(`{"problem":"p${i}"}`)).join('')
    const parsed = parsePickBlocks(text)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.skipped).toBe(3)
    expect(parsed.blocks.map((b) => b.ok && b.entry.problem)).toEqual(['p3', 'p4', 'p5', 'p6', 'p7'])
  })

  describe('a bare JSON object (what a code block Copy button gives)', () => {
    it('is read as one block with the same result as the fenced one', () => {
      const json = '{"problem":"knees","products":[{"name":"Pegasus","price":129,"url":"https://e.example/p"}]}'
      expect(parsePickBlocks(`  ${json}\n`)).toEqual(parsePickBlocks(block(json)))
      expect(parsePickBlock(json)).toEqual({
        ok: true,
        entry: { problem: 'knees', advice: '', products: [{ name: 'Pegasus', price: 129, url: 'https://e.example/p' }] },
      })
    })

    it.each([
      ['bad JSON', '{problem: x}', 'invalid_json'],
      ['no problem', '{"advice":"a"}', 'missing_problem'],
      ['a javascript link', '{"problem":"x","products":[{"name":"n","url":"javascript:alert(1)"}]}', 'invalid_product'],
      ['a negative price', '{"problem":"x","products":[{"name":"n","price":-1}]}', 'invalid_product'],
      ['too many products', JSON.stringify({ problem: 'x', products: Array(MAX_PRODUCTS + 1).fill({ name: 'n' }) }), 'too_many_products'],
      ['an oversized object', JSON.stringify({ problem: 'x', advice: 'a'.repeat(MAX_BLOCK_CHARS) }), 'too_large'],
    ])('gets the same checks: refuses %s', (_name, json, error) => {
      expect(parsePickBlock(json)).toEqual({ ok: false, error })
    })

    it.each([
      ['an array', '[{"problem":"x"}]'],
      ['prose around the object', 'Here: {"problem":"x"}'],
      ['a bare string', '"x"'],
    ])('is not guessed from %s', (_name, text) => {
      expect(parsePickBlocks(text)).toEqual({ ok: false, error: 'no_block' })
    })
  })

  it('reads an indented block', () => {
    expect(parsePickBlock('      ```personal-shopper\n      {"problem": "x"}\n      ```').ok).toBe(true)
  })

  it.each([
    ['no block', 'just prose', 'no_block'],
    ['a plain json fence', '```json\n{"problem":"x"}\n```', 'no_block'],
    ['an unclosed block', '```personal-shopper\n{"problem":"x"}', 'no_block'],
    ['bad JSON', block('{problem: x}'), 'invalid_json'],
    ['an array', block('[]'), 'not_object'],
    ['no problem', block('{"advice":"a"}'), 'missing_problem'],
    ['a blank problem', block('{"problem":"  \\n "}'), 'missing_problem'],
    ['too many products', block(JSON.stringify({ problem: 'x', products: Array(MAX_PRODUCTS + 1).fill({ name: 'n' }) })), 'too_many_products'],
    ['products not an array', block('{"problem":"x","products":{}}'), 'invalid_product'],
    ['a product without a name', block('{"problem":"x","products":[{"price":1}]}'), 'invalid_product'],
    ['an object name', block('{"problem":"x","products":[{"name":{"a":1}}]}'), 'invalid_product'],
    ['a javascript link', block('{"problem":"x","products":[{"name":"n","url":"javascript:alert(1)"}]}'), 'invalid_product'],
    ['a non-URL link', block('{"problem":"x","products":[{"name":"n","url":"not a url"}]}'), 'invalid_product'],
    ['a string price', block('{"problem":"x","products":[{"name":"n","price":"40"}]}'), 'invalid_product'],
    ['a negative price', block('{"problem":"x","products":[{"name":"n","price":-5}]}'), 'invalid_product'],
    ['a huge price', block('{"problem":"x","products":[{"name":"n","price":1e300}]}'), 'invalid_product'],
    ['an oversized block', block(JSON.stringify({ problem: 'x', advice: 'a'.repeat(MAX_BLOCK_CHARS) })), 'too_large'],
    ['an oversized paste', 'a'.repeat(MAX_PASTE_CHARS + 1), 'too_large'],
  ])('refuses %s', (_name, text, error) => {
    expect(parsePickBlock(text)).toEqual({ ok: false, error })
  })

  it('ends the block at a raw fence inside a value, so the JSON is refused', () => {
    expect(parsePickBlock('```personal-shopper\n{"problem":"x ```\n"}\n```')).toEqual({ ok: false, error: 'invalid_json' })
  })

  it('never cuts an emoji in half, and replaces a lone half with U+FFFD', () => {
    // 299 x 'p' then an emoji: the cap (300, minus one for the ellipsis) lands inside the pair.
    const result = parsePickBlock(block(JSON.stringify({ problem: 'p'.repeat(298) + '\u{1F45F}\u{1F45F}', advice: 'a \ud83d b' })))
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const lone = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/
    expect(result.entry.problem).not.toMatch(lone)
    expect(result.entry.problem.endsWith('…')).toBe(true)
    expect(result.entry.advice).toBe('a \uFFFD b')
    // What the page posts must encode as UTF-8 both ways.
    expect(new TextDecoder().decode(new TextEncoder().encode(result.entry.problem))).toBe(result.entry.problem)
  })

  it('flattens and caps text fields, and drops backticks', () => {
    const result = parsePickBlock(
      block(JSON.stringify({ problem: 'p'.repeat(1000), advice: 'line1\n`code`\nline2', products: [{ name: 'a\nb' }] })),
    )
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.entry.problem.length).toBeLessThanOrEqual(300)
    expect(result.entry.advice).toBe("line1 'code' line2")
    expect(result.entry.products[0].name).toBe('a b')
  })
})
