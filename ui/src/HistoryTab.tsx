/**
 * HistoryTab — "Saved picks": the picks the person kept, as product cards with
 * Liked / Bought / Skipped, and a search over them.
 *
 * Picks are added by "Add picks from a chat" (folded by default): the person
 * pastes the advisor's reply, the page shows each `personal-shopper` block in
 * it with its products as cards (`pickBlock.ts`), and each card's Save posts
 * that one product, with its block's problem and advice, to `POST /history`.
 * A block with no products saves its advice alone. The page cannot read the
 * chat itself; the on-page chat (a later step) replaces the paste.
 */

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ClipboardPaste, Clock, Lightbulb, Search, X } from 'lucide-react'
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
          <Btn onClick={() => setPasteOpen(true)} aria-expanded={false}>
            <ClipboardPaste size={14} /> {t('historyTab.add_from_chat')}
          </Btn>
        ) : null}
      </div>

      {pasteOpen ? <SavePicks onClose={() => setPasteOpen(false)} /> : null}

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
  // Which cards were saved, as "<block>:<product>" ("<block>:advice" for a block with none).
  const [saved, setSaved] = useState<ReadonlySet<string>>(new Set())

  const save = useMutation({
    mutationFn: ({ entry }: { entry: PickEntry; key: string }) => addHistory(shopApi, entry),
    onSuccess: (_data, { key }) => {
      setSaved((prev) => new Set(prev).add(key))
      queryClient.invalidateQueries({ queryKey: ['personal-shopper', 'history'] })
    },
  })

  const reset = () => {
    setCheckError(null)
    setBlocks(null)
    setSaved(new Set())
    save.reset()
  }

  const check = () => {
    if (!text.trim()) return
    reset()
    const parsed = parsePickBlocks(text)
    if (!parsed.ok) {
      setCheckError(parsed.error)
      return
    }
    setBlocks(parsed.blocks)
    setSkipped(parsed.skipped)
  }

  const saveOne = (entry: PickEntry, key: string) => {
    if (!save.isPending) save.mutate({ entry, key })
  }
  const stateOf = (key: string) =>
    saved.has(key) ? 'saved' : save.isPending && save.variables?.key === key ? 'saving' : 'idle'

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
        value={text}
        onChange={(e) => { setText(e.target.value); reset() }}
        maxLength={MAX_PASTE_CHARS}
        rows={3}
        aria-label={t('historyTab.save_picks_label')}
        className="w-full text-xs font-mono p-2 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border)] text-[var(--text)]"
      />
      <Btn onClick={check} aria-disabled={!text.trim()}>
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
      {blocks?.map((block, i) =>
        block.ok ? (
          <div key={i} className="space-y-2">
            <h4 className="text-sm font-medium text-[var(--text)]">“{block.entry.problem}”</h4>
            {block.entry.products.length > 0 ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {block.entry.products.map((product, j) => (
                  <ProductCard
                    key={j}
                    product={product}
                    onSave={() => saveOne({ ...block.entry, products: [product] }, `${i}:${j}`)}
                    saveState={stateOf(`${i}:${j}`)}
                  />
                ))}
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--muted)]">
                <Lightbulb size={12} /> {t('historyTab.advice_only_block')}
                {stateOf(`${i}:advice`) === 'saved' ? (
                  <span role="status" className="text-[var(--ok)]">{t('historyTab.save_picks_saved')}</span>
                ) : (
                  <Btn
                    onClick={() => saveOne(block.entry, `${i}:advice`)}
                    aria-disabled={save.isPending}
                    aria-label={t('historyTab.save_advice_named', { problem: block.entry.problem })}
                  >
                    {t('historyTab.save_advice')}
                  </Btn>
                )}
              </div>
            )}
          </div>
        ) : (
          <p key={i} className="text-xs text-[var(--muted)]">{pickErrorText(block.error)}</p>
        ),
      )}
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
