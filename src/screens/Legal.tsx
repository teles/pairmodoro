import { Link } from 'wouter'
import { useI18n } from '../i18n'
import { CONTACT_URL, LEGAL, UPDATED, type LegalKind } from '../legal/content'
import { useDocumentTitle } from '../room/hooks'
import { SiteHeader } from './shell'

const LEGAL_PATHS: Record<LegalKind, string> = { privacy: '/privacy', terms: '/terms' }

const linkClass = 'font-bold text-tomato-ink underline decoration-tomato-soft underline-offset-4 hover:decoration-tomato'

/** Privacidade ou termos, no idioma escolhido. Carregada só quando alguém abre uma delas. */
export default function LegalPage({ kind }: { kind: LegalKind }) {
  const { t, locale } = useI18n()
  const doc = LEGAL[locale][kind]
  const other: LegalKind = kind === 'privacy' ? 'terms' : 'privacy'
  useDocumentTitle(`${doc.title} | Pairmodoro`)
  const updated = new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(UPDATED))

  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-10 lg:py-14">
        <h1 className="title text-4xl sm:text-5xl">{doc.title}</h1>
        <p className="mt-3 text-sm font-semibold text-ink-mute">{t.legal.updated(updated)}</p>
        <p className="mt-6 text-lg text-pretty">{doc.intro}</p>
        {doc.sections.map((section) => (
          <section key={section.title} className="mt-9">
            <h2 className="text-xl font-extrabold">{section.title}</h2>
            {section.paragraphs.map((paragraph) => (
              <p key={paragraph.slice(0, 32)} className="mt-3 leading-relaxed text-ink-soft text-pretty">
                {paragraph}
              </p>
            ))}
          </section>
        ))}
        <nav aria-label={t.legal.more} className="mt-12 flex flex-wrap gap-x-6 gap-y-3 border-t border-line pt-6 text-sm">
          <a href={CONTACT_URL} target="_blank" rel="noreferrer" className={linkClass}>
            {t.legal.contact}
          </a>
          <Link href={LEGAL_PATHS[other]} className={linkClass}>
            {t.legal[other]}
          </Link>
          <Link href="/" className={linkClass}>
            {t.common.home}
          </Link>
        </nav>
      </main>
    </div>
  )
}
