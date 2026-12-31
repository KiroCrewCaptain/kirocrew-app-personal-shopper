/**
 * PersonalShopperPage — the Personal Shopper's one page.
 *
 * Top: the conversation spot, with one question ("What are you shopping
 * for?"). Beside it, a short "how it works" card. Below, two tabs: Saved picks
 * (History, as product cards) and About me (preferences and stores in one
 * place).
 *
 * The conversation happens here (`Desk.tsx`): the backend opens the app's own
 * chat on the personal-shopper-advisor agent (`POST /chat/open`) and the page
 * shows it with the host's chat embed, whose composer is the page's one text
 * box. A host that cannot give the page that chat (no embed, no app chat
 * slots, or one that cannot pin the agent) keeps the hand-off this page had
 * before: the ask box and Ask open a new chat on the advisor in Sessions, with
 * a bounded copy of the saved data staged in the composer (`advisorContext.ts`)
 * for the person to read and send. Either way the page has one text box.
 */

import { useState, useCallback } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Bookmark, MessageCircle, Search, ShieldCheck, UserRound } from 'lucide-react'
import { useChatLauncher, useImeGuard } from '@kirocrew/app-sdk'
import { Btn, ErrorNotice, Input, PageHeader, SegmentedControl } from '@kirocrew/app-sdk/ui'
import { useShopApi } from './api'
import { formatAdvisorMessage, loadAdvisorContext } from './advisorContext'
import { AboutMe } from './AboutMe'
import { Desk } from './Desk'
import { HistoryTab } from './HistoryTab'
import { ChatEmbed } from './hostSdk'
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
  const shopApi = useShopApi()
  // Opened once per visit. A POST in a query: it is idempotent (the same chat
  // every time), and a query gives it one loading and error state.
  const desk = useQuery({
    queryKey: ['personal-shopper', 'desk'],
    queryFn: async () => {
      const opened = await shopApi.post<{ key?: unknown }>('/chat/open', {})
      if (typeof opened?.key !== 'string' || !opened.key) throw new Error('bad_reply')
      return opened.key
    },
    enabled: ChatEmbed !== undefined,
    retry: false,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  })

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
            {/* The conversation spot: the page's one text box is in here. */}
            <section
              data-slot="conversation"
              aria-labelledby="ps-ask-title"
              className="flex-1 min-w-0 lg:self-start p-5 rounded-xl bg-[var(--card)] border border-[var(--border)] space-y-3"
            >
              <h2 id="ps-ask-title" className="text-base font-semibold text-[var(--text)]">
                {t('personalShopperPage.ask_title')}
              </h2>
              {ChatEmbed && desk.isSuccess ? (
                <>
                  <p className="text-xs text-[var(--muted)]">{t('personalShopperPage.ask_note')}</p>
                  <Desk slotKey={desk.data} Embed={ChatEmbed} />
                </>
              ) : ChatEmbed && desk.isPending ? (
                <p role="status" className="text-sm text-[var(--muted)] py-6">{t('desk.opening')}</p>
              ) : (
                <AskHandOff
                  note={
                    !desk.isError
                      ? null
                      : (desk.error as Error).message === 'desk_agent_changed'
                        ? // Switched in Sessions: the guard stays closed; say how to undo it.
                          t('desk.agent_changed_open')
                        : t('desk.fallback_note', { code: (desk.error as Error).message || 'http_0' })
                  }
                  offerHandOff={activeTab === 'picks'}
                />
              )}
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

/**
 * The hand-off for a host without the on-page chat: the ask box and Ask open a
 * new chat on the advisor in Sessions, the staged text never sent for the person.
 */
function AskHandOff({ note, offerHandOff }: { note: string | null; offerHandOff: boolean }) {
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
    <>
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
      <p className="text-xs text-[var(--muted)]">{t('personalShopperPage.ask_handoff_note')}</p>
      {note ? <p className="text-xs text-[var(--muted)]">{note}</p> : null}
      {/* The hand-off is offered only on Saved picks with an empty ask:
          About me mounts forms whose typed text is unsaved, and so is a
          typed ask. */}
      <ErrorNotice
        message={
          createError
            ? t('personalShopperPage.start_conversation_failed', { code: createError })
            : null
        }
        askAgent={offerHandOff && !ask.trim()}
      />
    </>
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
