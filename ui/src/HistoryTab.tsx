/**
 * HistoryTab — past advisor sessions with feedback and search.
 *
 * Shows a timeline of conversations: problem → advice → products → feedback.
 * Search uses the RAG endpoint to find relevant past sessions.
 * Users can update feedback (liked/purchased/skipped) on products.
 *
 * Rows are written by "Save picks from a chat": the person pastes the advisor's
 * reply, the page shows each `personal-shopper` block in it as a one-line
 * preview (`pickBlock.ts`), and the block the person picks is posted to
 * `POST /history`. The page cannot read the chat itself.
 */

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Clock, Lightbulb, Save, Search, ShoppingCart, SkipForward, ThumbsUp } from 'lucide-react'
import { Btn, EmptyState, ErrorNotice, Input } from '@kirocrew/app-sdk/ui'
import { useShopApi, type ShopApi } from './api'
import { MAX_PASTE_CHARS, parsePickBlocks, type PickEntry, type PickError, type PickResult } from './pickBlock'
import { fmtCurrency } from './hostSdk'
import { t } from './i18n'

// ── Types ──

interface HistorySession {
  id: string
  date: string
  problem: string
  advice: string
  products: { name: string; price?: number }[]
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

  // Client-side search filter (simple substring; RAG search is via the preferences endpoint)
  const filtered = searchQuery.trim()
    ? sessions.filter(
        (s) =>
          s.problem.toLowerCase().includes(searchQuery.toLowerCase()) ||
          s.advice.toLowerCase().includes(searchQuery.toLowerCase()) ||
          s.products.some((p) => p.name.toLowerCase().includes(searchQuery.toLowerCase()))
      )
    : sessions

  if (isLoading) {
    return <div className="text-sm text-[var(--muted)] py-8 text-center">{t('historyTab.loading_history')}</div>
  }

  return (
    <div className="space-y-3">
      <SavePicks />

      {/* Search */}
      <div className="relative">
        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]" />
        <Input
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder={t('historyTab.search_past_sessions')}
          aria-label={t('historyTab.search_label')}
          className="pl-8"
        />
      </div>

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

      {/* A rejected thumbs-up / purchased / skipped used to vanish. Nothing here
          is a draft (the search box is a filter), so the hand-off loses nothing. */}
      {feedbackMutation.isError ? (
        <ErrorNotice message={(feedbackMutation.error as Error).message} askAgent />
      ) : null}

      {/* Session cards */}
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

// ── Save picks ──

function pickErrorText(error: PickError): string {
  if (error === 'no_block') return t('historyTab.pick_error_no_block')
  if (error === 'too_large') return t('historyTab.pick_error_too_large')
  return t('historyTab.pick_error_invalid', { code: error })
}

function previewOf(entry: PickEntry): string {
  return t('historyTab.pick_preview', { problem: entry.problem, count: String(entry.products.length) })
}

function SavePicks() {
  const queryClient = useQueryClient()
  const shopApi = useShopApi()
  const [text, setText] = useState('')
  const [checkError, setCheckError] = useState<PickError | null>(null)
  const [blocks, setBlocks] = useState<PickResult[] | null>(null)
  const [skipped, setSkipped] = useState(0)

  const save = useMutation({
    mutationFn: (entry: PickEntry) => addHistory(shopApi, entry),
    onSuccess: () => {
      setText('')
      setBlocks(null)
      queryClient.invalidateQueries({ queryKey: ['personal-shopper', 'history'] })
    },
  })

  const check = () => {
    if (!text.trim()) return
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

  const valid = blocks?.filter((b) => b.ok).length ?? 0

  return (
    <section className="p-3 rounded-lg bg-[var(--card)] border border-[var(--border)] space-y-2">
      <h3 className="text-sm font-medium text-[var(--text)]">{t('historyTab.save_picks_title')}</h3>
      <p className="text-xs text-[var(--muted)]">{t('historyTab.save_picks_help')}</p>
      <textarea
        value={text}
        onChange={(e) => { setText(e.target.value); setCheckError(null); setBlocks(null) }}
        maxLength={MAX_PASTE_CHARS}
        rows={3}
        aria-label={t('historyTab.save_picks_label')}
        className="w-full text-xs font-mono p-2 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border)] text-[var(--text)]"
      />
      {/* No hand-off on these: the pasted text is unsaved. */}
      {checkError ? <ErrorNotice message={pickErrorText(checkError)} /> : null}
      {save.isError ? (
        <ErrorNotice message={t('historyTab.save_picks_failed', { code: (save.error as Error).message })} />
      ) : null}
      {save.isSuccess ? (
        <p role="status" className="text-xs text-[var(--ok)]">{t('historyTab.save_picks_saved')}</p>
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
      {blocks?.length ? (
        <ul className="space-y-1">
          {blocks.map((block, i) => (
            <li key={i} className="flex items-center gap-2 text-xs px-2 py-1.5 rounded bg-[var(--bg-elevated)]">
              {block.ok ? (
                <>
                  <span className="flex-1 min-w-0 truncate text-[var(--text)]">{previewOf(block.entry)}</span>
                  <Btn
                    onClick={() => { if (!save.isPending) save.mutate(block.entry) }}
                    aria-disabled={save.isPending}
                    aria-label={`${t('historyTab.save_picks_button')}: ${previewOf(block.entry)}`}
                  >
                    <Save size={12} /> {t('historyTab.save_picks_button')}
                  </Btn>
                </>
              ) : (
                <span className="flex-1 text-[var(--muted)]">{pickErrorText(block.error)}</span>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      <Btn onClick={check} aria-disabled={!text.trim()}>
        <Search size={14} /> {t('historyTab.check_picks_button')}
      </Btn>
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
    <div className="p-4 rounded-lg bg-[var(--card)] border border-[var(--border)]">
      {/* Header */}
      <div className="flex justify-between items-start mb-2">
        <h3 className="text-sm font-medium text-[var(--text)]">{session.problem}</h3>
        <span className="text-[10px] text-[var(--muted)] whitespace-nowrap ml-2">{session.date}</span>
      </div>

      {/* Advice */}
      {session.advice && (
        <p className="text-xs text-[var(--muted)] mb-3 pl-2 border-l-2 border-[var(--border)] leading-relaxed">
          {session.advice}
        </p>
      )}

      {/* Products */}
      {session.products.length > 0 && (
        <div className="space-y-1.5 mt-2">
          {session.products.map((product, i) => (
            <ProductRow
              key={i}
              name={product.name}
              price={product.price}
              feedback={session.feedback[product.name]}
              onFeedback={(fb) => onFeedback(product.name, fb)}
            />
          ))}
        </div>
      )}

      {/* No products — advice was the solution */}
      {session.products.length === 0 && session.advice && (
        <div className="flex items-center justify-center gap-1.5 text-[11px] text-[var(--muted)] mt-2 px-2 py-2 rounded bg-[var(--bg-elevated)]">
          <Lightbulb size={12} />
          {t('historyTab.no_products_recommended_advice_was_the_solution')}
        </div>
      )}
    </div>
  )
}

// ── Product Row ──

function ProductRow({
  name,
  price,
  feedback,
  onFeedback,
}: {
  name: string
  price?: number
  feedback?: string
  onFeedback: (fb: string) => void
}) {
  // Feedback was previously a one-way door: once set, the badge replaced the
  // buttons and no route existed to change it, so a single misclick permanently
  // recorded "purchased". Clicking the badge now reopens the choices.
  const [editing, setEditing] = useState(false)
  const showChoices = !feedback || editing

  return (
    <div className="flex items-center gap-2 text-xs px-3 py-2 rounded-lg bg-[var(--bg-elevated)]">
      <span className="flex-1 text-[var(--text)] font-medium">{name}</span>
      {price != null && (
        <span className="text-[var(--accent)] font-semibold">
          {fmtCurrency(price)}
        </span>
      )}

      {/* Feedback buttons or badge */}
      {!showChoices ? (
        <FeedbackBadge feedback={feedback as string} onEdit={() => setEditing(true)} />
      ) : (
        <div className="flex gap-1">
          <button
            onClick={() => { onFeedback('liked'); setEditing(false) }}
            className="p-1 rounded hover:bg-[var(--ok-subtle)] text-[var(--muted)] hover:text-[var(--ok)] transition-colors"
            title={t('historyTab.liked')}
            aria-label={t('historyTab.mark_liked')}
          >
            <ThumbsUp size={12} />
          </button>
          <button
            onClick={() => { onFeedback('purchased'); setEditing(false) }}
            className="p-1 rounded hover:bg-[var(--accent-subtle)] text-[var(--muted)] hover:text-[var(--accent)] transition-colors"
            title={t('historyTab.purchased')}
            aria-label={t('historyTab.mark_purchased')}
          >
            <ShoppingCart size={12} />
          </button>
          <button
            onClick={() => { onFeedback('skipped'); setEditing(false) }}
            className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--muted)] transition-colors"
            title={t('historyTab.skipped')}
            aria-label={t('historyTab.mark_skipped')}
          >
            <SkipForward size={12} />
          </button>
        </div>
      )}
    </div>
  )
}

// ── Feedback Badge ──

function FeedbackBadge({ feedback, onEdit }: { feedback: string; onEdit: () => void }) {
  // Labels come from the catalog, not literals: an object property is neither a
  // JSX attribute nor a text child, so the extraction codemod and the i18n lint
  // both walk past it -- which is how these shipped as lowercase English visible
  // in all 12 locales.
  const config: Record<
    string,
    { labelKey: string; icon: typeof ThumbsUp; className: string }
  > = {
    purchased: {
      labelKey: 'historyTab.purchased',
      icon: ShoppingCart,
      className: 'bg-[var(--accent-subtle)] text-[var(--accent)]',
    },
    liked: {
      labelKey: 'historyTab.liked',
      icon: ThumbsUp,
      className: 'bg-[var(--ok-subtle)] text-[var(--ok)]',
    },
    skipped: {
      labelKey: 'historyTab.skipped',
      icon: SkipForward,
      className: 'bg-[var(--bg-elevated)] text-[var(--muted)]',
    },
  }

  const c = config[feedback] ?? config.skipped
  const Icon = c.icon
  const label = t(c.labelKey)

  return (
    <button
      type="button"
      onClick={onEdit}
      title={t('historyTab.change_feedback')}
      aria-label={t('historyTab.change_feedback')}
      className={`inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full font-medium transition-opacity hover:opacity-80 ${c.className}`}
    >
      <Icon size={10} />
      {label}
    </button>
  )
}
