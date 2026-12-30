/**
 * "Add picks from a chat" (folded until opened) shows every `personal-shopper`
 * block in a paste with its products as cards. Every product starts kept; the
 * block's one Save posts the block with the kept products to `POST /history`
 * as ONE entry, so one ask never fills several of the few entries the
 * advisor's next chat reads. A block it refuses never reaches the API.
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
  it('is folded until opened, moves focus into it, and hands focus back on close', async () => {
    renderWithProviders(<HistoryTab />)
    const open = await screen.findByRole('button', { name: 'Add picks from a chat' })
    fireEvent.click(open)
    const box = screen.getByRole('textbox', { name: 'Advisor reply' })
    expect(box).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('textbox', { name: 'Advisor reply' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Add picks from a chat' })).toHaveFocus()
  })

  it('saves one ask as one entry with every kept product, and nothing before Save', async () => {
    await pasteAndCheck(
      'Picks:\n' +
        block(
          '{"problem":"knees","advice":"cushion","products":[{"name":"Pegasus","price":129},{"name":"Clifton","price":145},{"name":"Nimbus","price":160}]}',
        ),
    )
    expect(await screen.findByText('“knees”')).toBeInTheDocument()
    expect(screen.getByText('cushion')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Keep Pegasus' })).toHaveAttribute('aria-pressed', 'true')
    // Drop one pick; the other two stay kept.
    fireEvent.click(screen.getByRole('button', { name: 'Keep Clifton' }))
    expect(screen.getByRole('button', { name: 'Keep Clifton' })).toHaveAttribute('aria-pressed', 'false')
    expect(shopApi.post).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Save 2 picks: “knees”' }))
    await waitFor(() => expect(shopApi.post).toHaveBeenCalledTimes(1))
    expect(shopApi.post).toHaveBeenCalledWith('/history', {
      problem: 'knees',
      advice: 'cushion',
      products: [
        { name: 'Pegasus', price: 129 },
        { name: 'Nimbus', price: 160 },
      ],
    })
    expect(await screen.findByRole('status')).toHaveTextContent('Saved.')
    expect(screen.queryByRole('button', { name: /^Save/ })).toBeNull()
    expect(shopApi.get).toHaveBeenCalledTimes(2)
  })

  it('will not save a block with every product dropped', async () => {
    await pasteAndCheck(block('{"problem":"knees","products":[{"name":"Pegasus"}]}'))
    fireEvent.click(await screen.findByRole('button', { name: 'Keep Pegasus' }))
    const save = screen.getByRole('button', { name: 'Save 0 picks: “knees”' })
    expect(save).toHaveAttribute('aria-disabled', 'true')
    fireEvent.click(save)
    expect(shopApi.post).not.toHaveBeenCalled()
  })

  it('keeps a saved block saved when Check is pressed again on the same text', async () => {
    await pasteAndCheck(block('{"problem":"knees","products":[{"name":"Pegasus"}]}'))
    fireEvent.click(await screen.findByRole('button', { name: 'Save this pick: “knees”' }))
    await screen.findByRole('status')
    fireEvent.click(screen.getByRole('button', { name: 'Check' }))
    expect(screen.queryByRole('button', { name: /^Save/ })).toBeNull()
    expect(screen.getByRole('status')).toHaveTextContent('Saved.')
    expect(shopApi.post).toHaveBeenCalledTimes(1)
  })

  it('does not mark a block of a new paste saved when an older save answers late', async () => {
    let answer!: (v: unknown) => void
    shopApi.post.mockImplementationOnce(() => new Promise((r) => { answer = r }))
    await pasteAndCheck(block('{"problem":"reply A","products":[{"name":"Shoe A"}]}'))
    fireEvent.click(await screen.findByRole('button', { name: 'Save this pick: “reply A”' }))
    const box = screen.getByRole('textbox', { name: 'Advisor reply' })
    fireEvent.change(box, { target: { value: block('{"problem":"reply B","products":[{"name":"Shoe B"}]}') } })
    fireEvent.click(screen.getByRole('button', { name: 'Check' }))
    expect(await screen.findByText('“reply B”')).toBeInTheDocument()
    answer({ id: 'a' })
    await waitFor(() => expect(shopApi.get).toHaveBeenCalledTimes(2))
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.getByRole('button', { name: 'Save this pick: “reply B”' })).toBeInTheDocument()
  })

  it('cannot store the same block twice by pressing Check during a slow save', async () => {
    let answer!: (v: unknown) => void
    shopApi.post.mockImplementationOnce(() => new Promise((r) => { answer = r }))
    await pasteAndCheck(block('{"problem":"knees","products":[{"name":"Pegasus"}]}'))
    fireEvent.click(await screen.findByRole('button', { name: 'Save this pick: “knees”' }))
    const check = screen.getByRole('button', { name: 'Check' })
    await waitFor(() => expect(check).toHaveAttribute('aria-disabled', 'true'))
    fireEvent.click(check)
    fireEvent.click(screen.getByRole('button', { name: 'Save this pick: “knees”' }))
    expect(shopApi.post).toHaveBeenCalledTimes(1)
    answer({ id: 'a' })
    expect(await screen.findByRole('status')).toHaveTextContent('Saved.')
    expect(shopApi.post).toHaveBeenCalledTimes(1)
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
    fireEvent.click(screen.getByRole('button', { name: 'Save this pick: “real pick”' }))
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
    fireEvent.click(await screen.findByRole('button', { name: 'Save this pick: “knees”' }))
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
