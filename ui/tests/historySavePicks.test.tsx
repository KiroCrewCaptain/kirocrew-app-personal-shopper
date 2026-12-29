/**
 * "Save picks from a chat" writes the parsed block through `POST /history`, and
 * a block it refuses never reaches the API.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { HistoryTab } from '../src/HistoryTab'
import { renderWithProviders } from './helpers'

const shopApi = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), del: vi.fn() }))
vi.mock('../src/api', () => ({ useShopApi: () => shopApi }))

beforeEach(() => {
  vi.clearAllMocks()
  shopApi.get.mockResolvedValue({ sessions: [] })
  shopApi.post.mockResolvedValue({ id: 'new' })
})

async function paste(text: string) {
  renderWithProviders(<HistoryTab />)
  fireEvent.change(await screen.findByRole('textbox', { name: 'Advisor reply' }), { target: { value: text } })
  fireEvent.click(screen.getByRole('button', { name: 'Save to History' }))
}

describe('Save picks from a chat', () => {
  it('posts the parsed block and refreshes the list', async () => {
    await paste('Picks:\n```personal-shopper\n{"problem":"knees","products":[{"name":"Pegasus","price":129}]}\n```')
    await waitFor(() =>
      expect(shopApi.post).toHaveBeenCalledWith('/history', {
        problem: 'knees',
        advice: '',
        products: [{ name: 'Pegasus', price: 129 }],
      }),
    )
    expect(await screen.findByRole('status')).toHaveTextContent('Saved to History.')
    expect(shopApi.get).toHaveBeenCalledTimes(2)
  })

  it('shows why a block is refused and posts nothing', async () => {
    await paste('```personal-shopper\n{"problem":"x","products":[{"name":"n","url":"javascript:alert(1)"}]}\n```')
    expect(await screen.findByRole('alert')).toHaveTextContent('The block could not be read (invalid_product).')
    expect(shopApi.post).not.toHaveBeenCalled()
  })

  it('says so when there is no block', async () => {
    await paste('no block here')
    expect(await screen.findByRole('alert')).toHaveTextContent('No personal-shopper block found')
    expect(shopApi.post).not.toHaveBeenCalled()
  })

  it('shows the backend refusal code', async () => {
    shopApi.post.mockRejectedValue(new Error('field_too_long'))
    await paste('```personal-shopper\n{"problem":"x"}\n```')
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save (field_too_long).')
  })
})
