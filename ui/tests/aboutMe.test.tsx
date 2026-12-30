/**
 * About me holds both editors under one tab: preferences and stores, each
 * under its own heading.
 */
import { describe, it, expect, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { AboutMe } from '../src/AboutMe'
import { renderWithProviders } from './helpers'

vi.mock('../src/PreferencesTab', async () => {
  const React = await import('react')
  return { PreferencesTab: () => React.createElement('div', null, 'preferences-stub') }
})

vi.mock('../src/SitesTab', async () => {
  const React = await import('react')
  return { SitesTab: () => React.createElement('div', null, 'sites-stub') }
})

describe('AboutMe', () => {
  it('shows preferences and stores together, each under its heading', () => {
    renderWithProviders(<AboutMe />)
    expect(screen.getByRole('region', { name: 'What you like' })).toHaveTextContent('preferences-stub')
    expect(screen.getByRole('region', { name: 'Your stores' })).toHaveTextContent('sites-stub')
  })
})
