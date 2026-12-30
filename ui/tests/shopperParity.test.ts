/**
 * The page's two text rules still give what `tests/fixtures/shopper-parity.json`
 * records. The backend's Python copy (`backend/shopper_context.py`, used by Quick
 * ask) is checked against the same file by `tests/test_shopper_context.py`, so an
 * edit to one copy alone fails one of the two.
 */
import { describe, expect, it } from 'vitest'
import cases from '../../tests/fixtures/shopper-parity.json'
import { formatAdvisorMessage, type AdvisorContext } from '../src/advisorContext'
import { parsePickBlocks } from '../src/pickBlock'

describe('parity cases shared with the backend', () => {
  it.each(cases.format.map((c) => [c.name, c] as const))('format: %s', (_name, c) => {
    expect(formatAdvisorMessage(c.ask, c.ctx as unknown as AdvisorContext)).toEqual(c.expected)
  })
  it.each(cases.parse.map((c) => [c.name, c] as const))('parse: %s', (_name, c) => {
    expect(parsePickBlocks(c.text)).toEqual(c.expected)
  })
})
