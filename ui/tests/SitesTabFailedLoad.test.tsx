import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import { QueryClient, QueryClientProvider, onlineManager } from '@tanstack/react-query'
import { SitesTab } from '../src/SitesTab'
import { t } from '../src/i18n'

// Every save PUTs the whole list, built from what the tab read. A read that
// failed leaves the tab holding no list at all, and a save built from that
// would replace every saved site with only the new one.
const shopApi = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  del: vi.fn(),
}))

vi.mock('../src/api', () => ({ useShopApi: () => shopApi }))

const K = 'sitesTab'
const acme = { id: 'acme', name: 'Acme Shop', url: 'https://acme.example', enabled: true, loggedIn: false }
const globex = { id: 'globex', name: 'Globex', url: 'https://globex.example', enabled: true, loggedIn: false }

function renderTab() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  const view = render(<QueryClientProvider client={client}>{<SitesTab />}</QueryClientProvider>)
  return { client, ...view }
}

const addControl = () => screen.queryByText(t(`${K}.add_shopping_site`))

beforeEach(() => {
  vi.clearAllMocks()
  shopApi.put.mockResolvedValue(undefined)
})

describe('SitesTab after its read failed', () => {
  it('never saves a list built from a failed read over the saved sites', async () => {
    shopApi.get.mockRejectedValue(new Error('backend unreachable'))
    renderTab()
    await waitFor(() => expect(screen.queryByText(t(`${K}.loading_sites`))).not.toBeInTheDocument())

    // Whatever the tab shows, a person who adds a site now must not erase the
    // ones already saved: the server holds them, the tab never read them.
    const add = addControl()
    if (add) {
      fireEvent.click(add)
      fireEvent.change(screen.getByPlaceholderText(t(`${K}.site_name_e_g_example_store`)), { target: { value: 'New' } })
      fireEvent.change(screen.getByPlaceholderText(t(`${K}.url_e_g_store_example_com`)), { target: { value: 'new.example' } })
      fireEvent.click(screen.getByRole('button', { name: t(`${K}.add_site`) }))
      await act(async () => {})
    }
    expect(shopApi.put).not.toHaveBeenCalled()
  })

  it('says the read failed instead of "No sites configured", and offers no add that would overwrite the saved sites', async () => {
    shopApi.get.mockRejectedValue(new Error('backend unreachable'))
    renderTab()

    expect(await screen.findByText(/backend unreachable/)).toBeInTheDocument()
    expect(screen.queryByText(t(`${K}.no_sites_configured`))).not.toBeInTheDocument()
    expect(addControl()).not.toBeInTheDocument()
    expect(shopApi.put).not.toHaveBeenCalled()
  })

  it('a later read that succeeds brings the list back, and an add keeps every saved site', async () => {
    shopApi.get.mockRejectedValueOnce(new Error('backend unreachable'))
    shopApi.get.mockResolvedValue({ sites: [acme, globex] })
    const { client } = renderTab()
    await screen.findByText(/backend unreachable/)

    await act(async () => {
      await client.refetchQueries({ queryKey: ['personal-shopper', 'sites'] })
    })
    expect(await screen.findByText('Acme Shop')).toBeInTheDocument()
    expect(screen.queryByText(/backend unreachable/)).not.toBeInTheDocument()

    fireEvent.click(screen.getByText(t(`${K}.add_shopping_site`)))
    fireEvent.change(screen.getByPlaceholderText(t(`${K}.site_name_e_g_example_store`)), { target: { value: 'New' } })
    fireEvent.change(screen.getByPlaceholderText(t(`${K}.url_e_g_store_example_com`)), { target: { value: 'new.example' } })
    fireEvent.click(screen.getByRole('button', { name: t(`${K}.add_site`) }))

    await waitFor(() =>
      expect(shopApi.put).toHaveBeenCalledWith('/sites', {
        sites: [acme, globex, expect.objectContaining({ name: 'New', url: 'https://new.example' })],
      }),
    )
  })

  it('a failed re-read keeps the list it already has, and its add still keeps every site', async () => {
    shopApi.get.mockResolvedValueOnce({ sites: [acme] })
    shopApi.get.mockRejectedValue(new Error('backend unreachable'))
    const { client } = renderTab()
    await screen.findByText('Acme Shop')

    await act(async () => {
      await client.refetchQueries({ queryKey: ['personal-shopper', 'sites'] })
    })
    expect(client.getQueryState(['personal-shopper', 'sites'])?.status).toBe('error')
    expect(screen.getByText('Acme Shop')).toBeInTheDocument()

    fireEvent.click(screen.getByText(t(`${K}.add_shopping_site`)))
    fireEvent.change(screen.getByPlaceholderText(t(`${K}.site_name_e_g_example_store`)), { target: { value: 'New' } })
    fireEvent.change(screen.getByPlaceholderText(t(`${K}.url_e_g_store_example_com`)), { target: { value: 'new.example' } })
    fireEvent.click(screen.getByRole('button', { name: t(`${K}.add_site`) }))

    await waitFor(() =>
      expect(shopApi.put).toHaveBeenCalledWith('/sites', {
        sites: [acme, expect.objectContaining({ name: 'New', url: 'https://new.example' })],
      }),
    )
  })

  it('a first read paused while offline shows the loading line, not an error, and loads once back online', async () => {
    shopApi.get.mockResolvedValue({ sites: [acme] })
    onlineManager.setOnline(false)
    try {
      renderTab()
      expect(await screen.findByText(t(`${K}.loading_sites`))).toBeInTheDocument()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(addControl()).not.toBeInTheDocument()
    } finally {
      act(() => onlineManager.setOnline(true))
    }
    expect(await screen.findByText(acme.name)).toBeInTheDocument()
  })

  it('an empty list that did load still offers the add', async () => {
    shopApi.get.mockResolvedValue({ sites: [] })
    renderTab()

    expect(await screen.findByText(t(`${K}.no_sites_configured`))).toBeInTheDocument()
    expect(addControl()).toBeInTheDocument()
  })
})
