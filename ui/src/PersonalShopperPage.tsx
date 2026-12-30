/**
 * PersonalShopperPage — the Personal Shopper's one page.
 *
 * Top: the conversation spot, with one question ("What are you shopping
 * for?") and one button. Beside it, a short "how it works" card. Below, two
 * tabs: Saved picks (History, as product cards) and About me (preferences and
 * stores in one place).
 *
 * The button opens a new chat pinned to the personal-shopper-advisor agent
 * through the host's chat launcher, with the person's ask and a bounded copy of
 * their saved data staged in the composer (`advisorContext.ts`). The advisor
 * has no tool that reaches this app's API, so this staged message is how it
 * learns what is saved; the person sees it and sends it themselves.
 *
 * The conversation spot is where the on-page chat goes in a later step: that
 * step replaces this card's input with the chat embed's own composer, so the
 * page keeps exactly one text box for asking.
 */

import { useState, useCallback } from 'react'
import { Bookmark, MessageCircle, Search, ShieldCheck, UserRound } from 'lucide-react'
import { useChatLauncher, useImeGuard } from '@kirocrew/app-sdk'
import { Btn, ErrorNotice, Input, PageHeader, SegmentedControl } from '@kirocrew/app-sdk/ui'
import { useShopApi } from './api'
import { formatAdvisorMessage, loadAdvisorContext } from './advisorContext'
import { AboutMe } from './AboutMe'
import { HistoryTab } from './HistoryTab'
import { t } from './i18n'

type Tab = 'picks' | 'about'

const SEGMENTS: { key: Tab; labelKey: string }[] = [
  { key: 'picks', labelKey: 'personalShopperPage.tab_saved_picks' },
  { key: 'about', labelKey: 'personalShopperPage.tab_about_me' },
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
  const [activeTab, setActiveTab] = useState<Tab>('picks')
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
    <div className="h-full overflow-y-auto">
      <div className="max-w-5xl mx-auto pb-8">
        {/* PageHeader carries its own gutter; the content below uses the same one. */}
        <PageHeader
          title={t('personalShopperPage.personal_shopper')}
          subtitle={t('personalShopperPage.subtitle')}
        />

        <div className="px-4 md:px-6 space-y-6">
          <div className="flex flex-col gap-4 lg:flex-row">
            {/* The conversation spot. The on-page chat replaces this card's
                input with its own composer; nothing else asks for text here. */}
            <section
              data-slot="conversation"
              aria-labelledby="ps-ask-title"
              className="flex-1 min-w-0 lg:self-start p-5 rounded-xl bg-[var(--card)] border border-[var(--border)] space-y-3"
            >
              <h2 id="ps-ask-title" className="text-base font-semibold text-[var(--text)]">
                {t('personalShopperPage.ask_title')}
              </h2>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  value={ask}
                  onChange={(e) => setAsk(e.target.value)}
                  {...ime.bindEnter({ onEnter: () => void startAdvisorSession() })}
                  maxLength={500}
                  placeholder={t('personalShopperPage.ask_placeholder')}
                  aria-label={t('personalShopperPage.ask_label')}
                  className="w-full flex-1"
                />
                <Btn
                  onClick={() => void startAdvisorSession()}
                  aria-disabled={preparing}
                  aria-busy={preparing}
                  primary
                  className="justify-center"
                >
                  <MessageCircle size={14} />
                  {preparing ? t('personalShopperPage.preparing') : t('personalShopperPage.ask_button')}
                </Btn>
              </div>
              <p className="text-xs text-[var(--muted)]">{t('personalShopperPage.ask_note')}</p>
              {/* The hand-off is offered only on Saved picks with an empty ask:
                  About me mounts forms whose typed text is unsaved, and so is a
                  typed ask. */}
              <ErrorNotice
                message={
                  createError
                    ? t('personalShopperPage.start_conversation_failed', { code: createError })
                    : null
                }
                askAgent={activeTab === 'picks' && !ask.trim()}
              />
            </section>

            <HowItWorks />
          </div>

          <div className="space-y-4">
            <SegmentedControl
              value={activeTab}
              onChange={(v) => setActiveTab(v as Tab)}
              segments={SEGMENTS.map((s) => ({ key: s.key, label: t(s.labelKey) }))}
            />
            {activeTab === 'picks' && <HistoryTab />}
            {activeTab === 'about' && <AboutMe />}
          </div>
        </div>
      </div>
    </div>
  )
}

const STEPS = [
  { icon: MessageCircle, key: 'personalShopperPage.how_step_ask' },
  { icon: Search, key: 'personalShopperPage.how_step_look' },
  { icon: Bookmark, key: 'personalShopperPage.how_step_keep' },
  { icon: UserRound, key: 'personalShopperPage.how_step_buy' },
]

function HowItWorks() {
  return (
    <aside
      aria-labelledby="ps-how-title"
      className="lg:w-[340px] flex-shrink-0 lg:self-start flex flex-col gap-3 p-5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border)]"
    >
      {/* On a narrow screen only the "never buys" line shows, so the saved
          picks stay near the top; the steps show beside the ask card. */}
      <h2 id="ps-how-title" className="hidden lg:block text-sm font-semibold text-[var(--text)]">
        {t('personalShopperPage.how_title')}
      </h2>
      <ol className="hidden lg:block space-y-2">
        {STEPS.map(({ icon: Icon, key }) => (
          <li key={key} className="flex items-start gap-2 text-sm text-[var(--text)]">
            <Icon size={14} className="mt-0.5 flex-shrink-0 text-[var(--accent)]" />
            <span>{t(key)}</span>
          </li>
        ))}
      </ol>
      <p className="flex items-start gap-2 text-xs text-[var(--muted)]">
        <ShieldCheck size={14} className="flex-shrink-0 text-[var(--ok)]" />
        {t('personalShopperPage.never_buys')}
      </p>
    </aside>
  )
}
