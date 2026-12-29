/**
 * The start button opens the advisor through the host's chat launcher with the
 * advisor's session contract: persistent memory and no per-chat session folder.
 * The built-in got this by creating the slot itself; a bundle must ask the
 * launcher, and a launch without these two options would silently take the
 * owner's general chat defaults instead.
 *
 * It also stages the person's ask and their saved data as the composer text
 * (`message`), never auto-sent, because the advisor has no tool that reads the
 * app's store.
 */
import { beforeEach, describe, it, expect, vi } from 'vitest'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import PersonalShopperPage, { ADVISOR_LAUNCH } from '../src/PersonalShopperPage'
import { stubOpenChat } from './stubs/app-sdk'
import { renderWithProviders } from './helpers'

const data = vi.hoisted(() => ({
  preferences: [] as { id: string; text: string; tags: string[] }[],
  sites: [] as { id: string; name: string; url: string }[],
  sessions: [] as unknown[],
  fail: false,
}))

vi.mock('../src/api', () => ({
  useShopApi: () => ({
    get: (path: string) => {
      if (data.fail) return Promise.reject(new Error('http_500'))
      if (path === '/preferences') return Promise.resolve({ preferences: data.preferences })
      if (path === '/sites') return Promise.resolve({ sites: data.sites })
      if (path.startsWith('/history')) return Promise.resolve({ sessions: data.sessions })
      return new Promise(() => {})
    },
    post: () => Promise.resolve({ results: [] }),
    put: vi.fn(),
    del: vi.fn(),
  }),
}))

beforeEach(() => {
  data.preferences = []
  data.sites = []
  data.sessions = []
  data.fail = false
})

const startButton = () => screen.getByRole('button', { name: 'Start advisor conversation' })

describe('starting an advisor conversation', () => {
  it('opens a plain new session when nothing is saved and nothing typed', async () => {
    renderWithProviders(<PersonalShopperPage />)
    fireEvent.click(startButton())
    await waitFor(() => expect(stubOpenChat).toHaveBeenCalledTimes(1))
    expect(stubOpenChat).toHaveBeenCalledWith({
      agent: 'personal-shopper-advisor',
      memoryMode: 'persistent',
      sessionFolder: false,
    })
  })

  it('stages the ask and the saved notes in the composer, never auto-sent', async () => {
    data.preferences = [{ id: 'a', text: 'Shoe size US 10', tags: ['Sizes'] }]
    data.sites = [{ id: 's', name: 'Running Warehouse', url: 'https://www.runningwarehouse.com' }]
    renderWithProviders(<PersonalShopperPage />)
    fireEvent.change(screen.getByRole('textbox', { name: 'What do you need help with?' }), {
      target: { value: 'running shoes for bad knees' },
    })
    fireEvent.click(startButton())
    await waitFor(() => expect(stubOpenChat).toHaveBeenCalledTimes(1))
    const opts = stubOpenChat.mock.calls[0][0]!
    expect(opts).toMatchObject(ADVISOR_LAUNCH)
    expect(opts.autoSend).toBe(false)
    expect(opts).not.toHaveProperty('slotKey')
    expect(opts.message).toMatch(/^running shoes for bad knees\n/)
    expect(opts.message).toContain('- Shoe size US 10 [Sizes]')
    expect(opts.message).toContain('- Running Warehouse: https://www.runningwarehouse.com')
  })

  it('still opens the chat when every read fails', async () => {
    data.fail = true
    renderWithProviders(<PersonalShopperPage />)
    fireEvent.click(startButton())
    await waitFor(() => expect(stubOpenChat).toHaveBeenCalledTimes(1))
    expect(stubOpenChat).toHaveBeenCalledWith(ADVISOR_LAUNCH)
  })

  it('never targets an existing session or auto-sends a message', () => {
    // Both options are honoured only for a NEW session; a slotKey would drop them.
    expect(ADVISOR_LAUNCH).not.toHaveProperty('slotKey')
    expect(ADVISOR_LAUNCH).not.toHaveProperty('message')
    expect(ADVISOR_LAUNCH).not.toHaveProperty('autoSend')
  })

  it('shows the failure when the hand-off itself throws', async () => {
    stubOpenChat.mockImplementation(() => {
      throw new Error('launcher_unavailable')
    })
    renderWithProviders(<PersonalShopperPage />)
    fireEvent.click(startButton())
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Couldn't start the conversation (launcher_unavailable)",
    )
  })

  it('falls back to the localized generic message when the throw has none', async () => {
    stubOpenChat.mockImplementation(() => {
      throw new Error('')
    })
    renderWithProviders(<PersonalShopperPage />)
    fireEvent.click(startButton())
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Couldn't start the conversation (Something went wrong)",
    )
  })
})
