/**
 * The conversation on the page (`Desk.tsx`), on a host that has `ChatEmbed`.
 *
 * Pins: the page opens the backend's desk chat and shows it in the embed; the
 * page has exactly one text box, the embed's composer, in the conversation spot
 * (plan review M4); every send goes through the app's `POST /chat/send`, never
 * the embed's own; a left-out preference rides `leaveOut`; a refused send keeps
 * the text; picks show as cards and only a press of Save writes them; a page
 * whose desk cannot open falls back to the hand-off, still with one text box.
 */
import { beforeEach, describe, it, expect, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StubChatEmbed, lastEmbed } from './stubs/chatEmbed'
import { renderWithProviders } from './helpers'
import { t } from '../src/i18n'

vi.mock('@kirocrew/app-sdk', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ChatEmbed: StubChatEmbed,
}))

vi.mock('../src/AboutMe', async () => {
  const React = await import('react')
  return { AboutMe: () => React.createElement('div', null, 'about-stub') }
})

vi.mock('../src/HistoryTab', async () => {
  const React = await import('react')
  return { HistoryTab: () => React.createElement('div', null, 'history-stub') }
})

const api = vi.hoisted(() => ({
  open: null as null | (() => Promise<unknown>),
  send: null as null | ((body: unknown) => Promise<unknown>),
  picks: { picks: [] as unknown[], invalid: 0 },
  preferences: [] as { id: string; text: string }[],
  sites: [] as unknown[],
  sessions: [] as unknown[],
  posts: [] as { path: string; body: unknown }[],
  picksReads: 0,
}))

vi.mock('../src/api', () => ({
  useShopApi: () => ({
    get: (path: string) => {
      if (path === '/preferences') return Promise.resolve({ preferences: api.preferences })
      if (path === '/sites') return Promise.resolve({ sites: api.sites })
      if (path.startsWith('/history')) return Promise.resolve({ sessions: api.sessions })
      if (path === '/chat/picks') {
        api.picksReads += 1
        return Promise.resolve(api.picks)
      }
      return new Promise(() => {})
    },
    post: (path: string, body: unknown) => {
      api.posts.push({ path, body })
      if (path === '/chat/open') return api.open ? api.open() : Promise.resolve({ key: 'personal-shopper-desk' })
      if (path === '/chat/send') return api.send ? api.send(body) : Promise.resolve({ ok: true })
      if (path === '/history') return Promise.resolve({ id: 'h1' })
      return Promise.resolve({})
    },
    put: vi.fn(),
    del: vi.fn(),
  }),
}))

const { default: PersonalShopperPage } = await import('../src/PersonalShopperPage')

beforeEach(() => {
  api.open = null
  api.send = null
  api.picks = { picks: [], invalid: 0 }
  api.preferences = []
  api.sites = []
  api.sessions = []
  api.posts = []
  api.picksReads = 0
  lastEmbed.props = null
})

const sends = () => api.posts.filter((p) => p.path === '/chat/send').map((p) => p.body)

async function typeAndSend(text: string) {
  fireEvent.change(screen.getByRole('textbox', { name: 'Message' }), { target: { value: text } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
}

describe('the desk chat on the page', () => {
  it('opens the desk chat and shows it in the embed', async () => {
    const { container } = renderWithProviders(<PersonalShopperPage />)
    await screen.findByRole('textbox', { name: 'Message' })
    expect(api.posts[0]).toEqual({ path: '/chat/open', body: {} })
    expect(container.querySelector('[data-embed="personal-shopper-desk"]')).not.toBeNull()
    expect(lastEmbed.props?.hide).toContain('header')
  })

  it('has exactly one text box, the embed composer, in the conversation spot', async () => {
    const { container } = renderWithProviders(<PersonalShopperPage />)
    await screen.findByRole('textbox', { name: 'Message' })
    const boxes = screen.getAllByRole('textbox')
    expect(boxes).toHaveLength(1)
    expect(container.querySelector('[data-slot="conversation"]')).toContainElement(boxes[0])
    // The old ask box and its Ask button are gone in this mode.
    expect(screen.queryByRole('button', { name: t('personalShopperPage.ask_button') })).toBeNull()
  })

  it('sends through the app route with the send id, never the embed itself', async () => {
    renderWithProviders(<PersonalShopperPage />)
    await screen.findByRole('textbox', { name: 'Message' })
    expect(lastEmbed.props?.onSend).toBeTypeOf('function')
    await typeAndSend('rain boots under $120')
    await waitFor(() => expect(sends()).toHaveLength(1))
    expect(sends()[0]).toEqual({ message: 'rain boots under $120', leaveOut: [], sendId: 'send-1' })
  })

  it('leaves out a preference the person removed, and brings it back', async () => {
    api.preferences = [
      { id: 'p1', text: 'Shoe size US 10' },
      { id: 'p2', text: 'Under $150' },
    ]
    renderWithProviders(<PersonalShopperPage />)
    expect(await screen.findByText('Shoe size US 10')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: t('desk.leave_out', { text: 'Shoe size US 10' }) }))
    expect(screen.queryByText('Shoe size US 10')).toBeNull()
    await typeAndSend('boots')
    await waitFor(() => expect(sends()).toHaveLength(1))
    expect(sends()[0]).toMatchObject({ leaveOut: ['p1'] })

    fireEvent.click(screen.getByRole('button', { name: t('desk.bring_back') }))
    expect(screen.getByText('Shoe size US 10')).toBeInTheDocument()
    await typeAndSend('more boots')
    await waitFor(() => expect(sends()).toHaveLength(2))
    expect(sends()[1]).toMatchObject({ leaveOut: [] })
  })

  it('says nothing saved only when nothing at all goes along', async () => {
    renderWithProviders(<PersonalShopperPage />)
    expect(await screen.findByText(t('desk.no_notes'))).toBeInTheDocument()
  })

  it('shows saved stores and picks as going along, with no preference saved', async () => {
    api.sites = [{ id: 's1', name: 'REI', url: 'https://www.rei.com' }]
    api.sessions = [{ id: 'h1', problem: 'boots' }]
    renderWithProviders(<PersonalShopperPage />)
    expect(await screen.findByText(t('desk.stores_chip', { count: '1' }))).toBeInTheDocument()
    expect(screen.getByText(t('desk.picks_chip'))).toBeInTheDocument()
    expect(screen.getByText(t('desk.goes_along'))).toBeInTheDocument()
    expect(screen.queryByText(t('desk.no_notes'))).toBeNull()
  })

  it('says nothing goes along once the last preference is left out', async () => {
    api.preferences = [{ id: 'p1', text: 'Shoe size US 10' }]
    renderWithProviders(<PersonalShopperPage />)
    fireEvent.click(await screen.findByRole('button', { name: t('desk.leave_out', { text: 'Shoe size US 10' }) }))
    expect(await screen.findByText(t('desk.nothing_goes'))).toBeInTheDocument()
    expect(screen.queryByText(t('desk.no_notes'))).toBeNull()
  })

  it('keeps the keyboard in the chips after a chip is left out', async () => {
    api.preferences = [
      { id: 'p1', text: 'Shoe size US 10' },
      { id: 'p2', text: 'Under $150' },
    ]
    renderWithProviders(<PersonalShopperPage />)
    fireEvent.click(await screen.findByRole('button', { name: t('desk.leave_out', { text: 'Shoe size US 10' }) }))
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: t('desk.leave_out', { text: 'Under $150' }) })),
    )
  })

  it('shows no red line for a send whose answer was lost', async () => {
    api.send = () => Promise.reject(new TypeError('Failed to fetch'))
    renderWithProviders(<PersonalShopperPage />)
    await screen.findByRole('textbox', { name: 'Message' })
    await typeAndSend('boots')
    await waitFor(() => expect(sends()).toHaveLength(1))
    // The embed's own "not confirmed" notice covers it and takes itself back.
    expect(screen.queryByRole('alert')).toBeNull()
    api.send = () => Promise.reject(new Error('http_504'))
    await typeAndSend('boots')
    await waitFor(() => expect(sends()).toHaveLength(2))
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('keeps the text and says why when a send is refused', async () => {
    api.send = () => Promise.reject(new Error('not_ready'))
    renderWithProviders(<PersonalShopperPage />)
    await screen.findByRole('textbox', { name: 'Message' })
    await typeAndSend('boots')
    expect(await screen.findByRole('alert')).toHaveTextContent(t('desk.send_failed', { code: 'not_ready' }))
    expect(screen.getByRole('textbox', { name: 'Message' })).toHaveValue('boots')
  })

  it('says how to switch the chat back when its agent was changed', async () => {
    api.send = () => Promise.reject(new Error('desk_agent_changed'))
    renderWithProviders(<PersonalShopperPage />)
    await screen.findByRole('textbox', { name: 'Message' })
    await typeAndSend('boots')
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(t('desk.agent_changed_send'))
    expect(alert).toHaveTextContent('personal-shopper-advisor')
    expect(alert).not.toHaveTextContent('desk_agent_changed')
    expect(screen.getByRole('textbox', { name: 'Message' })).toHaveValue('boots')
  })

  it('keeps the desk closed after an agent switch and says how to switch it back', async () => {
    api.open = () => Promise.reject(new Error('desk_agent_changed'))
    renderWithProviders(<PersonalShopperPage />)
    const note = await screen.findByText(t('desk.agent_changed_open'))
    expect(note).toHaveTextContent('personal-shopper-advisor')
    expect(screen.queryByText(/desk_agent_changed/)).toBeNull()
    expect(lastEmbed.props).toBeNull()
    expect(screen.getAllByRole('textbox')).toHaveLength(1)
  })

  it('falls back to the hand-off, with one text box, when the desk cannot open', async () => {
    api.open = () => Promise.reject(new Error('old_host'))
    const { container } = renderWithProviders(<PersonalShopperPage />)
    expect(await screen.findByText(t('desk.fallback_note', { code: 'old_host' }))).toBeInTheDocument()
    const boxes = screen.getAllByRole('textbox')
    expect(boxes).toHaveLength(1)
    expect(container.querySelector('[data-slot="conversation"]')).toContainElement(boxes[0])
    expect(screen.getByRole('button', { name: t('personalShopperPage.ask_button') })).toBeInTheDocument()
  })
})

describe('picks from the desk chat', () => {
  const PICK = {
    id: 'm1:0',
    problem: 'Wet feet on the walk to work',
    advice: 'Get boots with a gusseted tongue.',
    products: [
      { name: 'Trail Boot', price: 119, url: 'https://www.rei.com/product/1' },
      { name: 'City Boot', price: 99, url: 'https://www.rei.com/product/2' },
    ],
  }

  it('shows them as cards and writes nothing until Save', async () => {
    api.picks = { picks: [PICK], invalid: 0 }
    renderWithProviders(<PersonalShopperPage />)
    const section = await screen.findByRole('region', { name: t('desk.picks_title') })
    expect(within(section).getByRole('article', { name: 'Trail Boot' })).toBeInTheDocument()
    expect(api.posts.filter((p) => p.path === '/history')).toHaveLength(0)

    // Drop one, then save the block: one entry with the kept product.
    fireEvent.click(within(section).getByRole('button', { name: t('productCard.keep_named', { name: 'City Boot' }) }))
    fireEvent.click(within(section).getByRole('button', { name: new RegExp(t('historyTab.save_kept_one')) }))
    await waitFor(() => expect(api.posts.filter((p) => p.path === '/history')).toHaveLength(1))
    expect(api.posts.find((p) => p.path === '/history')?.body).toEqual({
      problem: PICK.problem,
      advice: PICK.advice,
      products: [PICK.products[0]],
    })
    expect(await within(section).findByRole('status')).toHaveTextContent(t('historyTab.save_picks_saved'))
  })

  it('reads them again on a new visit, under a host client that never goes stale', async () => {
    // The dashboard's client keeps data fresh forever; the cache below is old.
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
    client.setQueryData(['personal-shopper', 'desk-picks'], { picks: [], invalid: 0 })
    api.picks = { picks: [PICK], invalid: 0 }
    render(<QueryClientProvider client={client}><PersonalShopperPage /></QueryClientProvider>)
    expect(await screen.findByRole('region', { name: t('desk.picks_title') })).toBeInTheDocument()
    expect(api.picksReads).toBe(1)
  })

  it('reads them again when the chat shows new rows, whoever wrote them', async () => {
    renderWithProviders(<PersonalShopperPage />)
    await screen.findByRole('textbox', { name: 'Message' })
    await waitFor(() => expect(api.picksReads).toBe(1))
    act(() => lastEmbed.props?.onStatus?.({ state: 'shown', mids: ['u1'] }))
    act(() => lastEmbed.props?.onStatus?.({ state: 'shown', mids: ['u1'] }))
    expect(api.picksReads).toBe(1)
    api.picks = { picks: [PICK], invalid: 0 }
    // A reply written by a turn run in Sessions: no running/idle edge on this page.
    act(() => lastEmbed.props?.onStatus?.({ state: 'shown', mids: ['u1', 'a1'] }))
    expect(await screen.findByRole('region', { name: t('desk.picks_title') })).toBeInTheDocument()
    expect(api.picksReads).toBe(2)
  })
})
