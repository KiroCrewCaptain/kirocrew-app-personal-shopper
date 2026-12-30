/**
 * HistoryTab — "Saved picks": the picks the person kept, as product cards with
 * Liked / Bought / Skipped, and a search over them.
 *
 * Picks are added by "Add picks from a chat" (folded by default): the person
 * pastes the advisor's reply, the page shows each `personal-shopper` block in
 * it with its products as cards (`pickBlock.ts`). Every product starts kept;
 * the person can drop any with its Keep toggle, and the block's one Save posts
 * the block with the kept products to `POST /history` as ONE entry. One ask is
 * one entry: the advisor's next chat reads only the last few entries, so an
 * ask split into one entry per product would crowd out every other ask. A
 * block with no products saves its advice alone. The page cannot read the
 * chat itself; the on-page chat (a later step) replaces the paste.
 */

import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Bookmark, Check, ClipboardPaste, Clock, Lightbulb, Search, X } from 'lucide-react'
import { Btn, EmptyState, ErrorNotice, Input } from '@kirocrew/app-sdk/ui'
import { useShopApi, type ShopApi } from './api'
import { MAX_PASTE_CHARS, parsePickBlocks, type PickEntry, type PickError, type PickResult } from './pickBlock'
import { ProductCard, type CardProduct } from './ProductCard'
import { t } from './i18n'

// ── Types ──

interface HistorySession {
  id: string
  date: string
  problem: string
  advice: string
  products: CardProduct[]
  feedback: Record<string, string>
  created_at: string
}

// ── API ──

async function fetchHistory(shopApi: ShopApi, limit = 20): Promise<{ sessions: HistorySession[] }> {
  return shopApi.get(`/history?limit=${limit}`)
}

async function addHistory(shopApi: ShopApi, entry: PickEntry): Promise<void> {
  await shopApi.post('/history', entry)
}

async function updateFeedback(shopApi: ShopApi, historyId: string, product: string, feedback: string): Promise<void> {
  await shopApi.put(`/history/${historyId}/feedback`, { product, feedback })
}

// ── Component ──

export function HistoryTab() {
  const queryClient = useQueryClient()
  const shopApi = useShopApi()
  const [searchQuery, setSearchQuery] = useState('')
  const [pasteOpen, setPasteOpen] = useState(false)
  // Closing the panel removes the control that had focus; hand it back to the
  // button that opens the panel again, not to the page body.
  const openButton = useRef<HTMLButtonElement>(null)
  const focusOpen = useRef(false)
  useEffect(() => {
    if (!pasteOpen && focusOpen.current) {
      focusOpen.current = false
      openButton.current?.focus()
    }
  }, [pasteOpen])

  const { data, isLoading } = useQuery({
    queryKey: ['personal-shopper', 'history'],
    queryFn: () => fetchHistory(shopApi),
  })

  const feedbackMutation = useMutation({
    mutationFn: ({ historyId, product, feedback }: { historyId: string; product: string; feedback: string }) =>
      updateFeedback(shopApi, historyId, product, feedback),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['personal-shopper', 'history'] }),
  })

  const sessions: HistorySession[] = data?.sessions ?? []

  // Client-side search filter (simple substring)
  const q = searchQuery.trim().toLowerCase()
  const filtered = q
    ? sessions.filter(
        (s) =>
          s.problem.toLowerCase().includes(q) ||
          s.advice.toLowerCase().includes(q) ||
          s.products.some((p) => p.name.toLowerCase().includes(q))
      )
    : sessions

  if (isLoading) {
    return <div className="text-sm text-[var(--muted)] py-8 text-center">{t('historyTab.loading_history')}</div>
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {sessions.length > 0 ? (
          <div className="relative flex-1 min-w-[12rem]">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('historyTab.search_past_sessions')}
              aria-label={t('historyTab.search_label')}
              className="pl-8 w-full"
            />
          </div>
        ) : null}
        {!pasteOpen ? (
          <Btn ref={openButton} onClick={() => setPasteOpen(true)} aria-expanded={false}>
            <ClipboardPaste size={14} /> {t('historyTab.add_from_chat')}
          </Btn>
        ) : null}
      </div>

      {pasteOpen ? (
        <SavePicks onClose={() => { focusOpen.current = true; setPasteOpen(false) }} />
      ) : null}

      {/* Empty state */}
      {sessions.length === 0 && (
        <EmptyState
          icon={<Clock size={28} />}
          title={t('historyTab.no_history_yet')}
          subtitle={t('historyTab.your_past_advisor_conversations_and_recommendati')}
        />
      )}

      {/* No search results */}
      {sessions.length > 0 && filtered.length === 0 && (
        <p className="text-sm text-[var(--muted)] py-4 text-center">
          {t('historyTab.no_sessions_matching', { query: searchQuery })}
        </p>
      )}

      {/* A rejected feedback write used to vanish. Nothing here is a draft
          (the search box is a filter), so the hand-off loses nothing. */}
      {feedbackMutation.isError ? (
        <ErrorNotice message={(feedbackMutation.error as Error).message} askAgent />
      ) : null}

      {filtered.map((session) => (
        <SessionCard
          key={session.id}
          session={session}
          onFeedback={(product, feedback) =>
            feedbackMutation.mutate({ historyId: session.id, product, feedback })
          }
        />
      ))}
    </div>
  )
}

// ── Add picks from a chat ──

function pickErrorText(error: PickError): string {
  if (error === 'no_block') return t('historyTab.pick_error_no_block')
  if (error === 'too_large') return t('historyTab.pick_error_too_large')
  return t('historyTab.pick_error_invalid', { code: error })
}

function SavePicks({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient()
  const shopApi = useShopApi()
  const [text, setText] = useState('')
  const [checkError, setCheckError] = useState<PickError | null>(null)
  const [blocks, setBlocks] = useState<PickResult[] | null>(null)
  const [skipped, setSkipped] = useState(0)
  // Products the person dropped, as "<block>:<product>"; everything else is kept.
  const [dropped, setDropped] = useState<ReadonlySet<string>>(new Set())
  // Which paste the blocks below came from: it moves on with every edit of the
  // text. A save marks "<paste>:<block>", so a save still on its way when the
  // text changes marks its own paste only, never a block of the new one.
  const [paste, setPaste] = useState(0)
  // Blocks already saved, as "<paste>:<block>". Kept across Check on the same
  // text, so a second Check cannot offer the same block for saving twice.
  const [saved, setSaved] = useState<ReadonlySet<string>>(new Set())

  const save = useMutation({
    mutationFn: ({ entry }: { entry: PickEntry; key: string }) => addHistory(shopApi, entry),
    onSuccess: (_data, { key }) => {
      setSaved((prev) => new Set(prev).add(key))
      queryClient.invalidateQueries({ queryKey: ['personal-shopper', 'history'] })
    },
  })

  const check = () => {
    // Not while a save is on its way: resetting it here would re-enable Save
    // for the same block before the first request has answered.
    if (!text.trim() || save.isPending) return
    save.reset()
    const parsed = parsePickBlocks(text)
    if (!parsed.ok) {
      setCheckError(parsed.error)
      setBlocks(null)
      return
    }
    setCheckError(null)
    setBlocks(parsed.blocks)
    setSkipped(parsed.skipped)
  }

  const toggle = (key: string) =>
    setDropped((prev) => {
      const next = new Set(prev)
      if (!next.delete(key)) next.add(key)
      return next
    })

  const valid = blocks?.filter((b) => b.ok).length ?? 0

  return (
    <section
      aria-label={t('historyTab.save_picks_title')}
      className="p-4 rounded-xl bg-[var(--card)] border border-[var(--border)] space-y-3"
    >
      <div className="flex items-start gap-2">
        <div className="flex-1 min-w-0">
          <h3 className="text-sm font-medium text-[var(--text)]">{t('historyTab.save_picks_title')}</h3>
          <p className="text-xs text-[var(--muted)] mt-0.5">{t('historyTab.save_picks_help')}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('historyTab.close_paste')}
          className="p-1 rounded text-[var(--muted)] hover:text-[var(--text)]"
        >
          <X size={14} />
        </button>
      </div>
      <textarea
        autoFocus
        value={text}
        onChange={(e) => {
          // New text is a new paste: what was saved or dropped belonged to the old one.
          setText(e.target.value)
          setCheckError(null)
          setBlocks(null)
          setDropped(new Set())
          setPaste((n) => n + 1)
          if (!save.isPending) save.reset()
        }}
        maxLength={MAX_PASTE_CHARS}
        rows={3}
        aria-label={t('historyTab.save_picks_label')}
        className="w-full text-xs font-mono p-2 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border)] text-[var(--text)]"
      />
      <Btn onClick={check} aria-disabled={!text.trim() || save.isPending}>
        <Search size={14} /> {t('historyTab.check_picks_button')}
      </Btn>
      {/* No hand-off on these: the pasted text is unsaved. */}
      {checkError ? <ErrorNotice message={pickErrorText(checkError)} /> : null}
      {save.isError ? (
        <ErrorNotice message={t('historyTab.save_picks_failed', { code: (save.error as Error).message })} />
      ) : null}
      {/* More than one block: a page the advisor quoted can carry one, so the
          person picks; the page never guesses which is the advisor's own. */}
      {valid > 1 ? (
        <p role="note" className="text-xs text-[var(--text)]">
          {t('historyTab.several_blocks_note', { count: String(blocks!.length) })}
        </p>
      ) : null}
      {blocks && skipped > 0 ? (
        <p className="text-xs text-[var(--muted)]">
          {t('historyTab.blocks_left_out', { count: String(skipped) })}
        </p>
      ) : null}
      {blocks?.map((block, i) => {
        if (!block.ok) {
          return <p key={i} className="text-xs text-[var(--muted)]">{pickErrorText(block.error)}</p>
        }
        const { entry } = block
        const kept = entry.products.filter((_, j) => !dropped.has(`${i}:${j}`))
        const key = `${paste}:${i}`
        const isSaved = saved.has(key)
        const busy = save.isPending && save.variables?.key === key
        const label = entry.products.length === 0
          ? t('historyTab.save_advice')
          : kept.length === 1
            ? t('historyTab.save_kept_one')
            : t('historyTab.save_kept', { count: String(kept.length) })
        return (
          <div key={i} className="space-y-2 pt-3 border-t border-[var(--border)]">
            <h4 className="text-sm font-medium text-[var(--text)]">“{entry.problem}”</h4>
            {entry.advice ? <p className="text-xs text-[var(--muted)]">{entry.advice}</p> : null}
            {entry.products.length > 0 ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {entry.products.map((product, j) => (
                  <ProductCard
                    key={j}
                    product={product}
                    picked={!dropped.has(`${i}:${j}`)}
                    onPick={isSaved ? undefined : () => toggle(`${i}:${j}`)}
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
                  if (save.isPending || (entry.products.length > 0 && kept.length === 0)) return
                  save.mutate({ entry: { ...entry, products: kept }, key })
                }}
                aria-disabled={save.isPending || (entry.products.length > 0 && kept.length === 0)}
                aria-busy={busy}
                aria-label={`${label}: “${entry.problem}”`}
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

// ── Session Card ──

function SessionCard({
  session,
  onFeedback,
}: {
  session: HistorySession
  onFeedback: (product: string, feedback: string) => void
}) {
  return (
    <section className="space-y-3 p-4 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border)]">
      <div className="flex justify-between items-start gap-2">
        <h3 className="text-sm font-semibold text-[var(--text)]">{session.problem}</h3>
        <span className="text-xs text-[var(--muted)] whitespace-nowrap">{session.date}</span>
      </div>

      {session.advice && (
        <p className="text-sm text-[var(--muted)] leading-relaxed">{session.advice}</p>
      )}

      {session.products.length > 0 ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {session.products.map((product, i) => (
            <ProductCard
              key={i}
              product={product}
              feedback={session.feedback[product.name]}
              onFeedback={(fb) => onFeedback(product.name, fb)}
            />
          ))}
        </div>
      ) : session.advice ? (
        <div className="flex items-center gap-1.5 text-xs text-[var(--muted)]">
          <Lightbulb size={12} />
          {t('historyTab.no_products_recommended_advice_was_the_solution')}
        </div>
      ) : null}
    </section>
  )
}
