/**
 * PersonalShopperPage — management panel for the Personal Shopper advisor.
 *
 * Three tabs: Preferences, History, Sites. Chat lives in the main chat
 * surface — the "Start conversation" button opens a new session pinned to
 * the personal-shopper-advisor agent through the host's chat launcher, with
 * the person's ask and a bounded copy of their saved data staged in the
 * composer (`advisorContext.ts`). The advisor has no tool that reaches this
 * app's API, so this staged message is how it learns what is saved; the
 * person sees it and sends it themselves.
 */

import { useState, useCallback } from 'react'
import { MessageCirclePlus, ShoppingBag } from 'lucide-react'
import { useChatLauncher, useImeGuard } from '@kirocrew/app-sdk'
import { Btn, ErrorNotice, Input, PageHeader, SegmentedControl } from '@kirocrew/app-sdk/ui'
import { useShopApi } from './api'
import { formatAdvisorMessage, loadAdvisorContext } from './advisorContext'
import { PreferencesTab } from './PreferencesTab'
import { HistoryTab } from './HistoryTab'
import { SitesTab } from './SitesTab'
import { t } from './i18n'

type Tab = 'preferences' | 'history' | 'sites'

const SEGMENTS: { key: Tab; labelKey: string }[] = [
  { key: 'preferences', labelKey: 'personalShopperPage.tab_preferences' },
  { key: 'history', labelKey: 'personalShopperPage.tab_history' },
  { key: 'sites', labelKey: 'personalShopperPage.tab_sites' },
]

export const ADVISOR_AGENT = 'personal-shopper-advisor'

/**
 * The advisor's session contract. App-owned workstreams choose their memory
 * contract explicitly, so a general chat preference must not silently alter
 * their behaviour: persistent memory, and no per-chat session folder. Both are
 * honoured only for a NEW session (no `slotKey`), which is what this opens. A
 * host older than App Kit level 1 ignores them and opens a plain new chat with
 * the agent selected. `message` is added per launch with `autoSend: false`:
 * it is staged for the person to read and send, never sent for them.
 */
export const ADVISOR_LAUNCH = {
  agent: ADVISOR_AGENT,
  memoryMode: 'persistent',
  sessionFolder: false,
} as const

export default function PersonalShopperPage() {
  const [activeTab, setActiveTab] = useState<Tab>('preferences')
  const [createError, setCreateError] = useState<string | null>(null)
  const [ask, setAsk] = useState('')
  const [preparing, setPreparing] = useState(false)
  const { openChat } = useChatLauncher()
  const shopApi = useShopApi()
  const ime = useImeGuard()

  const startAdvisorSession = useCallback(async () => {
    if (preparing) return
    setCreateError(null)
    setPreparing(true)
    try {
      // A failed read leaves its section out; it never blocks the chat.
      const message = formatAdvisorMessage(ask, await loadAdvisorContext(shopApi, ask))
      // `autoSend: false` is explicit: a host older than the two options above
      // would otherwise send the staged text before the person has read it.
      openChat(message ? { ...ADVISOR_LAUNCH, message, autoSend: false } : ADVISOR_LAUNCH)
    } catch (e) {
      // The launcher hands off to the chat page, which owns creating the session
      // and reports its own failures there. A throw here is the hand-off itself
      // failing, so it is shown rather than leaving a button that did nothing.
      setCreateError((e instanceof Error && e.message) || t('common.something_went_wrong'))
    } finally {
      setPreparing(false)
    }
  }, [ask, openChat, preparing, shopApi])

  return (
    <div className="flex flex-col h-full">
      <PageHeader
        title={t('personalShopperPage.personal_shopper')}
        subtitle={t('personalShopperPage.your_life_problem_advisor_solves_first_shops_sec')}
      />

      {/* Hero CTA — prominent start-conversation area */}
      <div className="mx-4 mb-4 p-4 rounded-xl bg-[var(--card)] border border-[var(--border)] flex items-center gap-4">
        <div className="w-10 h-10 rounded-lg bg-[var(--accent-subtle)] flex items-center justify-center flex-shrink-0">
          <ShoppingBag size={20} className="text-[var(--accent)]" />
        </div>
        <div className="flex-1 min-w-0">
          <Input
            value={ask}
            onChange={(e) => setAsk(e.target.value)}
            {...ime.bindEnter({ onEnter: () => void startAdvisorSession() })}
            maxLength={500}
            placeholder={t('personalShopperPage.say_something_like_help_me_find_running_shoes_or')}
            aria-label={t('personalShopperPage.ask_label')}
          />
          <p className="text-xs text-[var(--muted)] mt-1">
            {t('personalShopperPage.start_with_saved_notes')}
          </p>
          {/* The hand-off is offered only on the History tab with an empty ask:
              the Preferences and Sites tabs mount forms whose typed text is
              unsaved, and so is a typed ask. */}
          <ErrorNotice
            className="mt-1"
            message={
              createError
                ? t('personalShopperPage.start_conversation_failed', { code: createError })
                : null
            }
            askAgent={activeTab === 'history' && !ask.trim()}
          />
        </div>
        <Btn onClick={() => void startAdvisorSession()} aria-disabled={preparing} aria-busy={preparing} primary>
          <MessageCirclePlus size={14} />
          {preparing ? t('personalShopperPage.preparing') : t('personalShopperPage.start_advisor_conversation')}
        </Btn>
      </div>

      <div className="px-4 pb-2">
        <SegmentedControl
          value={activeTab}
          onChange={(v) => setActiveTab(v as Tab)}
          segments={SEGMENTS.map((s) => ({ key: s.key, label: t(s.labelKey) }))}
        />
      </div>

      <div className="flex-1 overflow-y-auto px-4 pb-4">
        {activeTab === 'preferences' && <PreferencesTab />}
        {activeTab === 'history' && <HistoryTab />}
        {activeTab === 'sites' && <SitesTab />}
      </div>
    </div>
  )
}
