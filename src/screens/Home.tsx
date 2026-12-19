import { ArrowRight, Link2, ListTodo, LogIn, MessagesSquare, Timer } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useLocation } from 'wouter'
import { slugFromInput } from '@shared/names'
import { MAX_NAME_LENGTH, PUBLIC_RHYTHMS, RHYTHMS, breakMsAfter, type RhythmId } from '@shared/protocol'
import { createRoom } from '../api/client'
import { Button, Card, cx, Segmented, TextField } from '../design'
import { useI18n } from '../i18n'
import { browserKey, loadProfile, markJoined, saveProfile } from '../room/identity'
import { sessionFacts, shortDuration } from '../room/view'
import { InstallBanner } from './InstallBanner'
import { SiteHeader } from './shell'

export interface HomeProps {
  /** Mostra também o ritmo de demonstração (ciclos de segundos). */
  demoRhythm?: boolean
}

/** Início: criar uma sala ou colar o link de uma que já existe. */
export function Home({ demoRhythm = false }: HomeProps) {
  const { t, locale } = useI18n()
  const [, navigate] = useLocation()
  const [name, setName] = useState(() => loadProfile()?.name ?? '')
  const [rhythm, setRhythm] = useState<RhythmId>('long')
  const [creating, setCreating] = useState(false)
  const [nameMissing, setNameMissing] = useState(false)
  const [createFailed, setCreateFailed] = useState(false)
  const [link, setLink] = useState('')
  const [linkInvalid, setLinkInvalid] = useState(false)

  const rhythms: RhythmId[] = demoRhythm ? [...PUBLIC_RHYTHMS, 'demo'] : PUBLIC_RHYTHMS
  const label = (id: RhythmId) => (
    <span className="block py-1">
      <span className="block text-base font-extrabold">{t.home.sessionName[id]}</span>
      <span className="mt-1 block text-xs font-semibold text-balance">{t.home.sessionDetail(sessionFacts(id, t))}</span>
      <span className="mt-1 block text-xs font-extrabold">{t.home.sessionTotal(sessionFacts(id, t).total)}</span>
    </span>
  )

  const create = async (event: FormEvent) => {
    event.preventDefault()
    const clean = name.replace(/\s+/g, ' ').trim()
    if (!clean) return setNameMissing(true)
    setCreating(true)
    setCreateFailed(false)
    try {
      const room = await createRoom({ rhythm, locale, ownerKey: browserKey() })
      saveProfile({ name: clean, color: loadProfile()?.color ?? 'tomato' })
      // Quem cria já disse o apelido aqui: entra direto, sem passar pela antessala.
      markJoined(room.slug, true)
      navigate(`/r/${room.slug}`)
    } catch {
      setCreateFailed(true)
      setCreating(false)
    }
  }

  const open = (event: FormEvent) => {
    event.preventDefault()
    const slug = slugFromInput(link)
    if (!slug) return setLinkInvalid(true)
    navigate(`/r/${slug}`)
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-4 pb-12 sm:px-6">
        <section className="on-tomato rounded-xl bg-tomato px-5 py-8 text-white sm:px-10 sm:py-12">
          <h1 className="title max-w-2xl text-4xl sm:text-5xl">{t.home.title}</h1>
          <p className="mt-4 max-w-xl text-base font-medium sm:text-lg">{t.home.subtitle}</p>

          <div className="mt-8 grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <form onSubmit={create} noValidate className="rounded-lg bg-surface p-5 text-ink shadow-float sm:p-6">
              <TextField
                label={t.home.nickname}
                tone="tint"
                size="lg"
                value={name}
                maxLength={MAX_NAME_LENGTH}
                autoComplete="nickname"
                placeholder={t.home.nicknamePlaceholder}
                error={nameMissing ? t.home.nicknameRequired : undefined}
                onChange={(event) => {
                  setName(event.target.value)
                  setNameMissing(false)
                }}
              />
              <p className="mt-5 mb-1.5 text-sm font-bold" aria-hidden="true">
                {t.home.rhythm}
              </p>
              <Segmented
                label={t.home.rhythm}
                size="lg"
                value={rhythm}
                onChange={setRhythm}
                options={rhythms.map((id) => ({ value: id, label: label(id) }))}
                className="max-sm:!grid-cols-1"
              />
              <Button
                type="submit"
                variant="primary"
                size="lg"
                block
                disabled={creating}
                className="mt-5"
                trailingIcon={<ArrowRight className="size-5" aria-hidden="true" />}
              >
                {creating ? t.home.creating : t.home.create}
              </Button>
              {createFailed && (
                <p role="alert" className="mt-3 text-center text-sm font-bold text-tomato-ink">
                  {t.home.createError}
                </p>
              )}
              <p className="mt-3 text-center text-sm text-ink-soft">{t.home.createHint}</p>
            </form>

            {/* No celular, entre os dois cartões; no computador, numa linha inteira embaixo deles. */}
            <InstallBanner className="lg:order-last lg:col-span-2" />

            <form
              onSubmit={open}
              noValidate
              className="flex flex-col rounded-lg border border-white/25 bg-white/15 p-5 sm:p-6"
            >
              <span className="grid size-10 place-items-center rounded-md bg-white/20" aria-hidden="true">
                <Link2 className="size-5" />
              </span>
              <h2 className="title mt-4 text-xl">{t.home.haveLink}</h2>
              <p className="mt-2 text-sm font-medium">{t.home.haveLinkBody}</p>
              <div className="mt-auto pt-6">
                <TextField
                  label={t.home.linkLabel}
                  hideLabel
                  tone="glass"
                  size="lg"
                  value={link}
                  inputMode="url"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder={t.home.linkPlaceholder}
                  onChange={(event) => {
                    setLink(event.target.value)
                    setLinkInvalid(false)
                  }}
                />
                {linkInvalid && (
                  <p role="alert" className="mt-2 rounded-md bg-surface px-3 py-2 text-xs font-bold text-ink">
                    {t.home.linkInvalid}
                  </p>
                )}
                <Button
                  type="submit"
                  variant="inverse"
                  size="lg"
                  block
                  className="mt-3 !text-tomato-ink"
                  trailingIcon={<LogIn className="size-5" aria-hidden="true" />}
                >
                  {t.home.goToRoom}
                </Button>
              </div>
            </form>
          </div>
        </section>

        <section className="mt-12" aria-labelledby="how-title">
          <h2 id="how-title" className="title text-2xl">
            {t.home.howTitle}
          </h2>
          <Timeline rhythm={rhythm} />
          <ol className="mt-5 grid gap-4 md:grid-cols-3">
            {t.home.steps.map((step, index) => {
              const Icon = [ListTodo, Timer, MessagesSquare][index] ?? Timer
              return (
                <li key={step}>
                  <Card as="div" className="h-full">
                    <div className="flex items-center justify-between">
                      <span className="title grid size-8 place-items-center rounded-md bg-tomato-tint text-lg text-tomato-ink">
                        {index + 1}
                      </span>
                      <Icon className="size-5 text-tomato" aria-hidden="true" />
                    </div>
                    <p className="mt-4 font-bold">{step}</p>
                  </Card>
                </li>
              )
            })}
          </ol>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto max-w-6xl px-4 py-6 text-sm text-ink-soft sm:px-6">
          <p>{t.home.footer}</p>
          <p className="mt-4 border-t border-line pt-4 text-xs">© 2026 Pairmodoro. {t.home.tagline}</p>
        </div>
      </footer>
    </div>
  )
}

/** A sessão inteira do ritmo escolhido, bloco a bloco. */
function Timeline({ rhythm }: { rhythm: RhythmId }) {
  const { t } = useI18n()
  const current = RHYTHMS[rhythm]
  const { focusMs, cycles } = current
  const blocks: { kind: 'focus' | 'break' | 'final'; label: string; value: string }[] = []
  for (let cycle = 1; cycle <= cycles; cycle += 1) {
    blocks.push({ kind: 'focus', label: t.home.cycleLabel(cycle), value: t.home.focusBlock(shortDuration(focusMs, t)) })
    const rest = shortDuration(breakMsAfter(current, cycle), t)
    if (cycle < cycles) blocks.push({ kind: 'break', label: t.home.breakLabel(cycle), value: rest })
    else blocks.push({ kind: 'final', label: t.home.finalBreakLabel(cycles > 1), value: rest })
  }

  return (
    <Card as="div" className="mt-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-extrabold tracking-wide text-ink-soft uppercase">{t.home.timeline(t.home.sessionNoun[rhythm])}</p>
        <p className="flex gap-4 text-xs font-bold">
          <span className="flex items-center gap-1.5 text-tomato-ink">
            <span className="size-2 rounded-full bg-tomato" aria-hidden="true" />
            {t.home.focusLegend}
          </span>
          <span className="flex items-center gap-1.5 text-break-ink">
            <span className="size-2 rounded-full bg-break" aria-hidden="true" />
            {t.home.breakLegend}
          </span>
        </p>
      </div>
      <ol className="flex gap-2 overflow-x-auto pb-1">
        {blocks.map((block, index) => (
          <li
            key={index}
            className={cx(
              'min-w-24 flex-1 rounded-md px-3 py-2.5',
              block.kind === 'focus' && 'bg-tomato text-white',
              block.kind === 'break' && 'border border-break-soft bg-break-soft text-break-ink',
              block.kind === 'final' && 'bg-break text-charcoal',
            )}
          >
            <span className="block text-[10px] font-semibold">{block.label}</span>
            <span className="mt-1.5 block text-sm font-extrabold whitespace-nowrap">{block.value}</span>
          </li>
        ))}
      </ol>
    </Card>
  )
}
