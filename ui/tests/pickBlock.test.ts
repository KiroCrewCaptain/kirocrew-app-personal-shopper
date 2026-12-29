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
    })
  })

  it(`reads at most ${MAX_BLOCKS} blocks from one paste`, () => {
    const parsed = parsePickBlocks(block('{"problem":"x"}').repeat(MAX_BLOCKS + 3))
    expect(parsed.ok && parsed.blocks.length).toBe(MAX_BLOCKS)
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
