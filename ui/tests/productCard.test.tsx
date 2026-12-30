/**
 * ProductCard: the store link appears only for an http(s) URL, Watch is a
 * placeholder that does nothing yet, and Save calls back once per press.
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

  it('calls Save once per press, not while saving, and shows Saved after', () => {
    const onSave = vi.fn()
    const { rerender } = render(<ProductCard product={{ name: 'Boot' }} onSave={onSave} />)
    fireEvent.click(screen.getByRole('button', { name: 'Save Boot' }))
    expect(onSave).toHaveBeenCalledTimes(1)
    rerender(<ProductCard product={{ name: 'Boot' }} onSave={onSave} saveState="saving" />)
    fireEvent.click(screen.getByRole('button', { name: 'Save Boot' }))
    expect(onSave).toHaveBeenCalledTimes(1)
    rerender(<ProductCard product={{ name: 'Boot' }} onSave={onSave} saveState="saved" />)
    expect(screen.getByRole('status')).toHaveTextContent('Saved')
  })

  it('has no Save and no feedback unless asked for', () => {
    render(<ProductCard product={{ name: 'Boot' }} />)
    expect(screen.queryByRole('button', { name: /^Save/ })).toBeNull()
    expect(screen.queryByRole('group')).toBeNull()
  })
})
