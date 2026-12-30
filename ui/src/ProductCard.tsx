/**
 * ProductCard — one product as a card: name, store, price, and what the person
 * can do with it.
 *
 * Used for saved picks (History, with Liked / Bought / Skipped) and for picks
 * read from a pasted chat reply (with Keep, a toggle: the block's one Save
 * button saves the kept ones together as one entry). The on-page chat (a
 * later step) renders the same card for each pick in a reply.
 *
 * Nothing is written from the card itself: Keep and the feedback buttons call
 * the handlers the parent passes. The store link is shown only for an http(s)
 * URL (the backend refuses anything else too) and opens in the person's own
 * browser with no opener and no referrer.
 *
 * Watch is a placeholder until the watch list lands: it is shown so the card's
 * layout does not change later, says "Soon" on its face (a hover title does
 * not reach touch screens), and does nothing.
 */

import { Check, CirclePlus, ExternalLink, Eye, ShoppingCart, SkipForward, Store, ThumbsUp } from 'lucide-react'
import { Btn } from '@kirocrew/app-sdk/ui'
import { fmtCurrency } from './hostSdk'
import { t } from './i18n'

export interface CardProduct {
  name: string
  price?: number
  url?: string
}

export type Feedback = 'liked' | 'purchased' | 'skipped'

const FEEDBACK: { key: Feedback; labelKey: string; icon: typeof ThumbsUp }[] = [
  { key: 'liked', labelKey: 'productCard.liked', icon: ThumbsUp },
  { key: 'purchased', labelKey: 'productCard.bought', icon: ShoppingCart },
  { key: 'skipped', labelKey: 'productCard.skipped', icon: SkipForward },
]

/** The store's host name ("rei.com") for an http(s) link, else null. */
export function storeHost(url: string | undefined): string | null {
  if (!url) return null
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null
    return parsed.hostname.replace(/^www\./, '') || null
  } catch {
    return null
  }
}

export function ProductCard({
  product,
  feedback,
  onFeedback,
  picked,
  onPick,
}: {
  product: CardProduct
  feedback?: string
  onFeedback?: (feedback: Feedback) => void
  /** Whether the pick is kept for the block's Save; the toggle shows only with `onPick`. */
  picked?: boolean
  onPick?: () => void
}) {
  const host = storeHost(product.url)

  return (
    <article
      aria-label={product.name}
      className="flex flex-col gap-3 p-4 rounded-xl bg-[var(--card)] border border-[var(--border)]"
    >
      <div className="min-w-0">
        <h4 className="text-sm font-medium text-[var(--text)] break-words">{product.name}</h4>
        {product.price != null ? (
          <div className="mt-1 text-sm font-semibold text-[var(--accent)]">{fmtCurrency(product.price)}</div>
        ) : null}
        {host ? (
          <a
            href={product.url}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-1 py-1 min-h-6 inline-flex items-start gap-1 max-w-full text-xs text-[var(--accent)] hover:underline"
          >
            <Store size={12} className="flex-shrink-0 mt-0.5" />
            {/* Wraps instead of cutting: the end of a host name is the part that
                says whose site it is. */}
            <span className="min-w-0 break-all">{t('productCard.open_on', { host })}</span>
            <ExternalLink size={12} className="flex-shrink-0 mt-0.5" />
          </a>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {onPick ? (
          <Btn
            onClick={onPick}
            aria-pressed={!!picked}
            aria-label={t('productCard.keep_named', { name: product.name })}
          >
            {picked ? <Check size={14} /> : <CirclePlus size={14} />}
            {picked ? t('productCard.kept') : t('productCard.keep')}
          </Btn>
        ) : null}
        <Btn
          aria-disabled
          title={t('productCard.watch_soon')}
          aria-label={`${t('productCard.watch')}: ${t('productCard.watch_soon')}`}
          className="opacity-60 cursor-not-allowed"
        >
          <Eye size={14} /> {t('productCard.watch')}
          <span className="text-xs text-[var(--muted)]">· {t('productCard.watch_soon_short')}</span>
        </Btn>
      </div>

      {onFeedback ? (
        <div role="group" aria-label={t('productCard.how_did_it_go')} className="flex flex-wrap gap-1.5 pt-3 border-t border-[var(--border)]">
          {FEEDBACK.map(({ key, labelKey, icon: Icon }) => {
            const on = feedback === key
            return (
              <button
                key={key}
                type="button"
                aria-pressed={on}
                onClick={() => onFeedback(key)}
                className={`inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-full border transition-colors ${
                  on
                    ? 'bg-[var(--accent-subtle)] text-[var(--accent)] border-[var(--accent)]'
                    : 'border-[var(--border)] text-[var(--muted)] hover:text-[var(--text)]'
                }`}
              >
                <Icon size={12} /> {t(labelKey)}
              </button>
            )
          })}
        </div>
      ) : null}
    </article>
  )
}
