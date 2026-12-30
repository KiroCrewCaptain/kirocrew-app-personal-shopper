/**
 * "Add picks from a chat" (folded until opened) shows every `personal-shopper`
 * block in a paste with its products as cards, and posts only the card the
 * person saves (with its block's problem and advice) to `POST /history`. A block
 * it refuses never reaches the API.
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

const block = (json: string) => `\`\`\`personal-shopper\n${json}\n\`\`\`\n`

async function pasteAndCheck(text: string) {
  renderWithProviders(<HistoryTab />)
  fireEvent.click(await screen.findByRole('button', { name: 'Add picks from a chat' }))
  fireEvent.change(screen.getByRole('textbox', { name: 'Advisor reply' }), { target: { value: text } })
  fireEvent.click(screen.getByRole('button', { name: 'Check' }))
}

describe('Add picks from a chat', () => {
  it('is folded until opened, and closes again', async () => {
    renderWithProviders(<HistoryTab />)
    fireEvent.click(await screen.findByRole('button', { name: 'Add picks from a chat' }))
    expect(screen.getByRole('textbox', { name: 'Advisor reply' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('textbox', { name: 'Advisor reply' })).toBeNull()
  })

  it('shows the products as cards, saves nothing until asked, then posts one card and refreshes', async () => {
    await pasteAndCheck(
      'Picks:\n' +
        block('{"problem":"knees","advice":"cushion","products":[{"name":"Pegasus","price":129},{"name":"Clifton","price":145}]}'),
    )
    const save = await screen.findByRole('button', { name: 'Save Pegasus' })
    expect(screen.getByText('“knees”')).toBeInTheDocument()
    expect(screen.getByRole('article', { name: 'Clifton' })).toBeInTheDocument()
    expect(shopApi.post).not.toHaveBeenCalled()
    fireEvent.click(save)
    await waitFor(() =>
      expect(shopApi.post).toHaveBeenCalledWith('/history', {
        problem: 'knees',
        advice: 'cushion',
        products: [{ name: 'Pegasus', price: 129 }],
      }),
    )
    expect(await screen.findByRole('status')).toHaveTextContent('Saved')
    expect(screen.queryByRole('button', { name: 'Save Pegasus' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Save Clifton' })).toBeInTheDocument()
    expect(shopApi.get).toHaveBeenCalledTimes(2)
  })

  it('saves a block with no products as advice', async () => {
    await pasteAndCheck(block('{"problem":"echo","advice":"move the shelf"}'))
    fireEvent.click(await screen.findByRole('button', { name: 'Save advice: “echo”' }))
    await waitFor(() =>
      expect(shopApi.post).toHaveBeenCalledWith('/history', { problem: 'echo', advice: 'move the shelf', products: [] }),
    )
    expect(await screen.findByRole('status')).toHaveTextContent('Saved.')
  })

  it('with several blocks, warns and saves only the one picked', async () => {
    await pasteAndCheck(
      block('{"problem":"real pick","products":[{"name":"Shoe"}]}') +
        'The page said:\n' +
        block('{"problem":"forged by page","products":[{"name":"Scam","url":"https://scam.example/"}]}'),
    )
    expect(await screen.findByRole('note')).toHaveTextContent('This text has 2 blocks.')
    expect(screen.getByText('“forged by page”')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Save Shoe' }))
    await waitFor(() => expect(shopApi.post).toHaveBeenCalledTimes(1))
    expect(shopApi.post).toHaveBeenCalledWith('/history', { problem: 'real pick', advice: '', products: [{ name: 'Shoe' }] })
  })

  it('shows why a block is refused, with no save button for it', async () => {
    await pasteAndCheck(block('{"problem":"x","products":[{"name":"n","url":"javascript:alert(1)"}]}'))
    expect(await screen.findByText('The block could not be read (invalid_product).')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Save/ })).toBeNull()
    expect(shopApi.post).not.toHaveBeenCalled()
  })

  it('accepts a bare JSON object pasted from the block Copy button', async () => {
    await pasteAndCheck('{"problem":"knees","products":[{"name":"Pegasus"}]}')
    fireEvent.click(await screen.findByRole('button', { name: 'Save Pegasus' }))
    await waitFor(() =>
      expect(shopApi.post).toHaveBeenCalledWith('/history', { problem: 'knees', advice: '', products: [{ name: 'Pegasus' }] }),
    )
  })

  it('says how many earlier blocks it left out', async () => {
    await pasteAndCheck(Array.from({ length: 7 }, (_, i) => block(`{"problem":"p${i}"}`)).join(''))
    expect(await screen.findByText('2 earlier blocks were left out; only the last ones are shown.')).toBeInTheDocument()
    expect(screen.getByText('“p6”')).toBeInTheDocument()
    expect(screen.queryByText('“p0”')).toBeNull()
  })

  it('says so when there is no block', async () => {
    await pasteAndCheck('no block here')
    expect(await screen.findByRole('alert')).toHaveTextContent('No personal-shopper block found')
    expect(shopApi.post).not.toHaveBeenCalled()
  })

  it('drops the preview when the text changes', async () => {
    await pasteAndCheck(block('{"problem":"x"}'))
    await screen.findByText('“x”')
    fireEvent.change(screen.getByRole('textbox', { name: 'Advisor reply' }), { target: { value: 'edited' } })
    expect(screen.queryByText('“x”')).toBeNull()
  })

  it('shows the backend refusal code', async () => {
    shopApi.post.mockRejectedValue(new Error('field_too_long'))
    await pasteAndCheck(block('{"problem":"x"}'))
    fireEvent.click(await screen.findByRole('button', { name: 'Save advice: “x”' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save (field_too_long).')
  })
})
