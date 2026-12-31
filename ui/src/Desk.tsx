/**
 * Desk — the conversation on the page: the app's own chat with the advisor.
 *
 * The chat is Kiro Crew's `ChatEmbed` on the desk chat the backend opened
 * (`backend/desk.py`). Its composer is the page's one text box; its send goes
 * through `onSend` to `POST /chat/send`, which adds the person's saved notes and
 * sends to the chat on the advisor agent. The generic `POST /api/chat` would
 * create a chat with no app owner, so the embed never sends itself.
 *
 * Above the composer, chips show what goes along: the saved preferences (the
 * person can leave any out for the rest of this visit), the stores and the
 * recent saved picks. Below the chat, the `personal-shopper` blocks in the
 * advisor's replies show as product cards (`GET /chat/picks`, read again
 * whenever the chat's rows change). Nothing is saved until the person presses
 * a block's Save, which posts it to `POST /history`, as a pasted block's Save
 * does on Saved picks.
 */

import { useCallback, useMemo, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Bookmark, Check, Lightbulb, X } from 'lucide-react'
import type { ChatEmbedProps, ChatEmbedSendMeta, ChatPanelStatus } from '@kirocrew/app-sdk'
import { Btn, ErrorNotice } from '@kirocrew/app-sdk/ui'
import type { ComponentType } from 'react'
import { useShopApi } from './api'
import { MAX_HISTORY, clean } from './advisorContext'
import type { PickEntry } from './pickBlock'
import { ProductCard } from './ProductCard'
import { t } from './i18n'

/** Chips shown before the rest fold into "+N more". */
export const MAX_CHIPS = 6
const HIDE = ['header'] as const

interface Preference {
  id: string
  text: string
}

export interface DeskPick extends PickEntry {
  /** `<reply row>:<block>`, stable while the reply is in the chat. */
  id: string
}

/**
 * The codes `POST /chat/send` answers when it refused before sending. Only these
 * prove the message did not go, so only these show the page's own line; any
 * other failure (a lost answer, a gateway error) may have landed, and the
 * embed's own "not confirmed" notice covers it and takes itself back.
 */
export const SEND_REFUSALS: ReadonlySet<string> = new Set([
  'desk_agent_changed',
  'desk_refused',
  'desk_loading',
  'not_ready',
  'old_host',
  'no_chat_slots',
  'owner_only',
  'invalid_field_type',
  'field_too_long',
  'unknown_field',
  'invalid_json',
  'body_not_object',
])

const PICKS_KEY = ['personal-shopper', 'desk-picks'] as const

export function Desk({ slotKey, Embed }: { slotKey: string; Embed: ComponentType<ChatEmbedProps> }) {
  const shopApi = useShopApi()
  const queryClient = useQueryClient()
  const [leaveOut, setLeaveOut] = useState<ReadonlySet<string>>(new Set())
  const [sendError, setSendError] = useState<string | null>(null)
  // A ref, so `onSend` keeps one identity while the chips change.
  const leaveOutRef = useRef(leaveOut)
  leaveOutRef.current = leaveOut
  const lastRows = useRef<string | null>(null)
  const chipsRef = useRef<HTMLDivElement>(null)

  const prefs = useQuery({
    queryKey: ['personal-shopper', 'preferences'],
    queryFn: () => shopApi.get<{ preferences: Preference[] }>('/preferences'),
  })
  // The other two things that go along, so the line above the box says what leaves.
  const sites = useQuery({
    queryKey: ['personal-shopper', 'sites'],
    queryFn: () => shopApi.get<{ sites: unknown[] }>('/sites'),
  })
  const recent = useQuery({
    queryKey: ['personal-shopper', 'history', 'desk'],
    queryFn: () => shopApi.get<{ sessions: unknown[] }>(`/history?limit=${MAX_HISTORY}`),
  })

  const onSend = useCallback(
    async (message: string, meta?: ChatEmbedSendMeta) => {
      setSendError(null)
      try {
        await shopApi.post('/chat/send', {
          message,
          leaveOut: [...leaveOutRef.current],
          ...(meta?.sendId ? { sendId: meta.sendId } : {}),
        })
      } catch (e) {
        const code = e instanceof Error ? e.message : ''
        if (SEND_REFUSALS.has(code)) setSendError(code)
        // Rethrown: the embed hands the text back to the composer.
        throw e
      }
    },
    [shopApi],
  )

  // A new row in the chat may carry picks, whoever's turn wrote it (this page or
  // Sessions): read them again whenever the rows the embed shows change.
  const onStatus = useCallback(
    (status: ChatPanelStatus) => {
      if (status.state !== 'shown') return
      const rows = `${status.mids.length}:${status.mids[status.mids.length - 1] ?? ''}`
      if (lastRows.current !== null && lastRows.current !== rows) {
        void queryClient.invalidateQueries({ queryKey: PICKS_KEY })
      }
      lastRows.current = rows
    },
    [queryClient],
  )

  const leave = (id: string) => {
    setLeaveOut((prev) => new Set(prev).add(id))
    // The pressed button goes away: keep the keyboard in the chips.
    requestAnimationFrame(() => {
      const next = chipsRef.current?.querySelector<HTMLButtonElement>('button')
      next?.focus()
    })
  }

  const all = prefs.data?.preferences ?? []
  const kept = all.filter((p) => !leaveOut.has(p.id))
  const storeCount = Array.isArray(sites.data?.sites) ? sites.data.sites.length : 0
  const hasPicks = Array.isArray(recent.data?.sessions) && recent.data.sessions.length > 0
  const loaded = prefs.isSuccess && sites.isSuccess && recent.isSuccess
  const goesAlong = kept.length > 0 || storeCount > 0 || hasPicks
  const plainChip = 'inline-flex items-center text-xs px-2.5 py-0.5 rounded-full bg-[var(--accent-subtle)] text-[var(--text)]'
  const chips = (
    <div ref={chipsRef} className="px-3 pb-2 space-y-1">
      {loaded && !goesAlong ? (
        <p className="text-xs text-[var(--muted)]">
          {all.length === 0 ? t('desk.no_notes') : t('desk.nothing_goes')}
        </p>
      ) : null}
      {goesAlong ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-[var(--muted)]">{t('desk.goes_along')}</span>
          {kept.slice(0, MAX_CHIPS).map((p) => {
            const text = clean(p.text, 40)
            return (
              <span
                key={p.id}
                className="inline-flex items-center gap-1 text-xs pl-2.5 pr-1 py-0.5 rounded-full bg-[var(--accent-subtle)] text-[var(--text)]"
              >
                {text}
                <button
                  type="button"
                  onClick={() => leave(p.id)}
                  aria-label={t('desk.leave_out', { text })}
                  className="p-1 rounded-full text-[var(--muted)] hover:text-[var(--text)]"
                >
                  <X size={12} />
                </button>
              </span>
            )
          })}
          {kept.length > MAX_CHIPS ? (
            <span className="text-xs text-[var(--muted)]">
              {t('desk.more', { count: String(kept.length - MAX_CHIPS) })}
            </span>
          ) : null}
          {storeCount > 0 ? <span className={plainChip}>{t('desk.stores_chip', { count: String(storeCount) })}</span> : null}
          {hasPicks ? <span className={plainChip}>{t('desk.picks_chip')}</span> : null}
        </div>
      ) : null}
      {leaveOut.size > 0 ? (
        <p className="text-xs text-[var(--muted)]">
          {t('desk.left_out', { count: String(leaveOut.size) })}{' '}
          <button type="button" onClick={() => setLeaveOut(new Set())} className="text-[var(--accent)] hover:underline">
            {t('desk.bring_back')}
          </button>
        </p>
      ) : null}
      {sendError ? (
        <ErrorNotice
          message={
            sendError === 'desk_agent_changed'
              ? t('desk.agent_changed_send')
              : t('desk.send_failed', { code: sendError })
          }
        />
      ) : null}
    </div>
  )

  return (
    <div className="space-y-4">
      <div className="flex flex-col" style={{ height: 480, maxHeight: '70vh' }}>
        <Embed
          slotKey={slotKey}
          placeholder={t('personalShopperPage.ask_placeholder')}
          startAtBottom
          hide={HIDE}
          onSend={onSend}
          onStatus={onStatus}
          aboveComposer={chips}
          composerMaxHeight={160}
        />
      </div>
      <DeskPicks />
    </div>
  )
}

function DeskPicks() {
  const shopApi = useShopApi()
  const queryClient = useQueryClient()
  // Products the person dropped, as "<pick>:<product>"; everything else is kept.
  const [dropped, setDropped] = useState<ReadonlySet<string>>(new Set())
  const [saved, setSaved] = useState<ReadonlySet<string>>(new Set())

  const picks = useQuery({
    queryKey: PICKS_KEY,
    queryFn: () => shopApi.get<{ picks: DeskPick[]; invalid: number }>('/chat/picks'),
    // The host's client keeps data fresh forever by default; these are read
    // again on every visit and every change of the chat's rows (`onStatus`).
    staleTime: 0,
    refetchOnMount: 'always',
  })

  const save = useMutation({
    mutationFn: ({ entry }: { entry: PickEntry; id: string }) => shopApi.post('/history', entry),
    onSuccess: (_data, { id }) => {
      setSaved((prev) => new Set(prev).add(id))
      void queryClient.invalidateQueries({ queryKey: ['personal-shopper', 'history'] })
    },
  })

  const toggle = (key: string) =>
    setDropped((prev) => {
      const next = new Set(prev)
      if (!next.delete(key)) next.add(key)
      return next
    })

  const list = useMemo(() => picks.data?.picks ?? [], [picks.data])
  const invalid = picks.data?.invalid ?? 0
  if (list.length === 0 && invalid === 0) return null

  return (
    <section aria-labelledby="ps-desk-picks" className="space-y-3">
      <div>
        <h3 id="ps-desk-picks" className="text-sm font-semibold text-[var(--text)]">{t('desk.picks_title')}</h3>
        <p className="text-xs text-[var(--muted)]">{t('desk.picks_help')}</p>
      </div>
      {invalid > 0 ? (
        <p className="text-xs text-[var(--muted)]">{t('desk.picks_invalid', { count: String(invalid) })}</p>
      ) : null}
      {save.isError ? (
        <ErrorNotice message={t('historyTab.save_picks_failed', { code: (save.error as Error).message })} />
      ) : null}
      {list.map((pick) => {
        const keptProducts = pick.products.filter((_, j) => !dropped.has(`${pick.id}:${j}`))
        const isSaved = saved.has(pick.id)
        const busy = save.isPending && save.variables?.id === pick.id
        const empty = pick.products.length > 0 && keptProducts.length === 0
        const label = pick.products.length === 0
          ? t('historyTab.save_advice')
          : keptProducts.length === 1
            ? t('historyTab.save_kept_one')
            : t('historyTab.save_kept', { count: String(keptProducts.length) })
        return (
          <div key={pick.id} className="space-y-2 p-4 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border)]">
            <h4 className="text-sm font-medium text-[var(--text)]">“{pick.problem}”</h4>
            {pick.advice ? <p className="text-sm text-[var(--muted)]">{pick.advice}</p> : null}
            {pick.products.length > 0 ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {pick.products.map((product, j) => (
                  <ProductCard
                    key={j}
                    product={product}
                    picked={!dropped.has(`${pick.id}:${j}`)}
                    onPick={isSaved ? undefined : () => toggle(`${pick.id}:${j}`)}
                  />
                ))}
              </div>
            ) : (
              <p className="flex items-center gap-1.5 text-xs text-[var(--muted)]">
                <Lightbulb size={12} /> {t('historyTab.advice_only_block')}
              </p>
            )}
            {isSaved ? (
              <p role="status" className="inline-flex items-center gap-1 text-xs text-[var(--ok)]">
                <Check size={14} /> {t('historyTab.save_picks_saved')}
              </p>
            ) : (
              <Btn
                primary
                onClick={() => {
                  if (save.isPending || empty) return
                  const { id, ...entry } = pick
                  save.mutate({ entry: { ...entry, products: keptProducts }, id })
                }}
                aria-disabled={save.isPending || empty}
                aria-busy={busy}
                aria-label={`${label}: “${pick.problem}”`}
              >
                <Bookmark size={14} /> {label}
              </Btn>
            )}
          </div>
        )
      })}
    </section>
  )
}
