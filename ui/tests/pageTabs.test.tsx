/**
 * The page opens on asking and the saved picks, not on a settings form, and
 * swaps Saved picks and About me on selection. The tab bodies are stubbed, so
 * this checks the page's own layout and switching only.
 *
 * It also pins one text box for asking: the on-page chat (a later step) takes
 * the conversation spot with its own composer, so the page must not grow a
 * second ask box beside it.
 */
import { describe, it, expect, vi } from 'vitest'
import { screen, fireEvent } from '@testing-library/react'
import PersonalShopperPage from '../src/PersonalShopperPage'
import { t } from '../src/i18n'
import { renderWithProviders } from './helpers'

vi.mock('../src/AboutMe', async () => {
  const React = await import('react')
  return { AboutMe: () => React.createElement('div', null, 'about-stub') }
})

vi.mock('../src/HistoryTab', async () => {
  const React = await import('react')
  return { HistoryTab: () => React.createElement('div', null, 'history-stub') }
})

const tab = (key: string) => screen.getByRole('tab', { name: t(`personalShopperPage.${key}`) })

describe('PersonalShopperPage layout', () => {
  it('opens on the saved picks and switches to About me and back', async () => {
    renderWithProviders(<PersonalShopperPage />)

    expect(screen.getByText('history-stub')).toBeInTheDocument()
    expect(screen.queryByText('about-stub')).not.toBeInTheDocument()

    fireEvent.click(tab('tab_about_me'))
    expect(await screen.findByText('about-stub')).toBeInTheDocument()
    expect(screen.queryByText('history-stub')).not.toBeInTheDocument()

    fireEvent.click(tab('tab_saved_picks'))
    expect(await screen.findByText('history-stub')).toBeInTheDocument()
  })

  it('has exactly one text box, in the conversation spot', () => {
    const { container } = renderWithProviders(<PersonalShopperPage />)
    const boxes = screen.getAllByRole('textbox')
    expect(boxes).toHaveLength(1)
    expect(container.querySelector('[data-slot="conversation"]')).toContainElement(boxes[0])
  })

  it('says it never buys for the person', () => {
    renderWithProviders(<PersonalShopperPage />)
    expect(screen.getByText(t('personalShopperPage.never_buys'))).toBeInTheDocument()
  })
})
