/**
 * AboutMe — what the Shopper knows about the person, in one place: their
 * preferences (sizes, budget, must-avoids, in groups) and the stores they use.
 *
 * It wraps the existing Preferences and Sites editors unchanged; this file only
 * gives them one heading each, side by side on a wide window and stacked on a
 * narrow one.
 */

import { Heart, Store } from 'lucide-react'
import type { ReactNode } from 'react'
import { PreferencesTab } from './PreferencesTab'
import { SitesTab } from './SitesTab'
import { t } from './i18n'

function Part({ icon, title, help, children }: { icon: ReactNode; title: string; help: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="min-w-0 space-y-3">
      <div>
        <h3 className="flex items-center gap-2 text-sm font-semibold text-[var(--text)]">
          {icon}
          {title}
        </h3>
        <p className="text-xs text-[var(--muted)] mt-0.5">{help}</p>
      </div>
      {children}
    </section>
  )
}

export function AboutMe() {
  return (
    <div className="grid gap-8 xl:grid-cols-2">
      <Part
        icon={<Heart size={16} className="text-[var(--accent)]" />}
        title={t('aboutMe.likes_title')}
        help={t('aboutMe.likes_help')}
      >
        <PreferencesTab />
      </Part>
      <Part
        icon={<Store size={16} className="text-[var(--accent)]" />}
        title={t('aboutMe.stores_title')}
        help={t('aboutMe.stores_help')}
      >
        <SitesTab />
      </Part>
    </div>
  )
}
