/**
 * ProductCard: the store link appears only for an http(s) URL, Watch is a
 * placeholder that says so on its face, and Keep is a toggle.
 */
import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { ProductCard, storeHost } from '../src/ProductCard'
import { fmtCurrency } from '../src/hostSdk'

describe('storeHost', () => {
  it('reads the host of an http(s) link without www', () => {
    expect(storeHost('https://www.rei.com/p/1')).toBe('rei.com')
    expect(storeHost('http://shop.example/x')).toBe('shop.example')
  })

  it('refuses anything else', () => {
    expect(storeHost(undefined)).toBeNull()
    expect(storeHost('javascript:alert(1)')).toBeNull()
    expect(storeHost('data:text/html,hi')).toBeNull()
    expect(storeHost('not a url')).toBeNull()
    expect(storeHost('ftp://shop.example/file')).toBeNull()
  })
})

describe('ProductCard', () => {
  it('shows name and price, and no link without an http(s) URL', () => {
    render(<ProductCard product={{ name: 'Boot', price: 89, url: 'javascript:alert(1)' }} />)
    expect(screen.getByRole('article', { name: 'Boot' })).toHaveTextContent(fmtCurrency(89))
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('names the store in its link', () => {
    render(<ProductCard product={{ name: 'Boot', url: 'https://www.rei.com/boot' }} />)
    expect(screen.getByRole('link', { name: /Open on rei\.com/ })).toHaveAttribute('href', 'https://www.rei.com/boot')
  })

  it('shows Watch as a placeholder that is marked unavailable', () => {
    render(<ProductCard product={{ name: 'Boot' }} />)
    expect(screen.getByRole('button', { name: 'Watch price: Coming soon' })).toHaveAttribute('aria-disabled', 'true')
  })

  it('says "soon" on the Watch button itself, not only in a hover title', () => {
    render(<ProductCard product={{ name: 'Boot' }} />)
    expect(screen.getByRole('button', { name: 'Watch price: Coming soon' })).toHaveTextContent('Watch price· soon')
  })

  it('shows Keep as a toggle that calls back on each press', () => {
    const onPick = vi.fn()
    const { rerender } = render(<ProductCard product={{ name: 'Boot' }} picked onPick={onPick} />)
    const keep = screen.getByRole('button', { name: 'Keep Boot' })
    expect(keep).toHaveAttribute('aria-pressed', 'true')
    expect(keep).toHaveTextContent('Kept')
    fireEvent.click(keep)
    expect(onPick).toHaveBeenCalledTimes(1)
    rerender(<ProductCard product={{ name: 'Boot' }} picked={false} onPick={onPick} />)
    expect(screen.getByRole('button', { name: 'Keep Boot' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('keeps Kept a plain button with a check, so the block Save is the one filled button', () => {
    render(<ProductCard product={{ name: 'Boot' }} picked onPick={() => {}} />)
    const keep = screen.getByRole('button', { name: 'Keep Boot' })
    expect(keep).not.toHaveAttribute('data-primary')
    expect(keep.querySelector('svg')).not.toBeNull()
  })

  it('shows the whole store host, never cut at its end', () => {
    render(<ProductCard product={{ name: 'Boot', url: 'https://shop.very-long-store-name-that-says-whose-site.example/p' }} />)
    const text = screen.getByText('Open on shop.very-long-store-name-that-says-whose-site.example')
    expect(text.className).not.toMatch(/\btruncate\b/)
  })

  it('has no Keep and no feedback unless asked for', () => {
    render(<ProductCard product={{ name: 'Boot' }} />)
    expect(screen.queryByRole('button', { name: /^Keep/ })).toBeNull()
    expect(screen.queryByRole('group')).toBeNull()
  })
})
