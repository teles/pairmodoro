import { ArrowRight, Check, Link2, ListTodo, LogIn, MessagesSquare, Timer } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useLocation } from 'wouter'
import { slugFromInput } from '@shared/names'
import { MAX_NAME_LENGTH, PUBLIC_RHYTHMS, RHYTHMS, breakMsAfter, sessionMs, type RhythmId } from '@shared/protocol'
import { createRoom } from '../api/client'
import { Button, Card, cx, TextField } from '../design'
import { useI18n } from '../i18n'
import { browserKey, loadProfile, markJoined, saveProfile } from '../room/identity'
import { durationParts } from '../room/time'
import { sessionFacts, shortDuration } from '../room/view'
import { HabitsSection } from './Habits'
import { InstallBanner } from './InstallBanner'
import { RecentRooms } from './RecentRooms'
import { SiteHeader } from './shell'

export interface HomeProps {
  /** Mostra também o ritmo de demonstração (ciclos de segundos). */
  demoRhythm?: boolean
}

/**
 * Início: criar uma sala, e embaixo colar o link de uma que já existe. Quem tem hábitos
 * vê os cartões deles no alto; quem não tem, um convite para criar um. No celular, tudo
 * numa coluna, e o formulário de criar cabe inteiro na primeira tela. No computador, a
 * primeira tela vira duas colunas: o bloco tomate à esquerda, os formulários à direita.
 */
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
      <main className="mx-auto w-full max-w-[30rem] flex-1 pb-12 lg:max-w-6xl lg:px-8 lg:pb-20">
        <HabitsSection variant="top" demoRhythm={demoRhythm} className="mx-4 mt-2 mb-6 lg:mx-0 lg:mb-8" />
        <RecentRooms />
        <div className="lg:mt-4 lg:grid lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-12">
          <section className="on-tomato mx-4 mt-2 rounded-3xl bg-tomato-strong px-5.5 pt-6 pb-6.5 text-white lg:mx-0 lg:mt-0 lg:flex lg:flex-col lg:justify-between lg:gap-10 lg:rounded-[2rem] lg:p-12">
            {/* Só enfeite, no computador: o relógio de um foco, grande e apagado. */}
            <p aria-hidden="true" className="digits hidden text-[10rem] leading-[0.8] text-white/20 lg:block">
              25:00
            </p>
            <div>
              <h1 className="title text-[2.125rem] leading-[1.05] lg:text-[4rem] lg:leading-[1]">{t.home.title}</h1>
              <p className="mt-3 text-base leading-[1.45] text-pretty lg:mt-6 lg:max-w-md lg:text-xl">{t.home.subtitle}</p>
            </div>
          </section>

          <div>
            <form onSubmit={create} noValidate className="flex flex-col gap-5.5 px-5 pt-7 pb-6 lg:px-0 lg:pt-2">
              <TextField
                label={t.home.nickname}
                tone="outline"
                size="lg"
                value={name}
                maxLength={MAX_NAME_LENGTH}
                autoComplete="nickname"
                placeholder={t.home.nicknamePlaceholder}
                error={nameMissing ? t.home.nicknameRequired : undefined}
                labelClassName="!mb-2"
                onChange={(event) => {
                  setName(event.target.value)
                  setNameMissing(false)
                }}
              />

              <fieldset className="min-w-0">
                <legend className="mb-2.5 text-sm font-bold">{t.home.rhythm}</legend>
                <div className="grid grid-cols-2 gap-3">
                  {rhythms.map((id) => (
                    <SessionOption key={id} id={id} checked={rhythm === id} onChoose={setRhythm} />
                  ))}
                </div>
              </fieldset>

              <div>
                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  block
                  disabled={creating}
                  className="!rounded-2xl !text-lg !font-extrabold"
                  trailingIcon={<ArrowRight className="size-5" aria-hidden="true" />}
                >
                  {creating ? t.home.creating : t.home.create}
                </Button>
                {createFailed && (
                  <p role="alert" className="mt-3 text-center text-sm font-bold text-tomato-ink">
                    {t.home.createError}
                  </p>
                )}
                <p className="mx-auto mt-3 max-w-75 text-center text-sm leading-[1.45] text-balance text-ink-soft">
                  {t.home.createHint}
                </p>
              </div>
            </form>

            <section aria-labelledby="have-link" className="mx-5 border-t border-line pt-7 lg:mx-0">
              <h2 id="have-link" className="flex items-center gap-2 text-base font-extrabold">
                <Link2 className="size-5 shrink-0 text-tomato" aria-hidden="true" />
                {t.home.haveLink}
              </h2>
              <p className="mt-1.5 text-sm text-ink-soft text-pretty">{t.home.haveLinkBody}</p>
              <form onSubmit={open} noValidate className="mt-4">
                <TextField
                  label={t.home.linkLabel}
                  hideLabel
                  tone="outline"
                  size="lg"
                  value={link}
                  inputMode="url"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder={t.home.linkPlaceholder}
                  error={linkInvalid ? t.home.linkInvalid : undefined}
                  onChange={(event) => {
                    setLink(event.target.value)
                    setLinkInvalid(false)
                  }}
                />
                <Button
                  type="submit"
                  variant="outline"
                  size="lg"
                  block
                  className="mt-3 !rounded-2xl"
                  trailingIcon={<LogIn className="size-5" aria-hidden="true" />}
                >
                  {t.home.goToRoom}
                </Button>
              </form>
            </section>
          </div>
        </div>

        <HabitsSection
          variant="invite"
          demoRhythm={demoRhythm}
          className="mx-4 mt-10 w-[calc(100%-2rem)] lg:mx-0 lg:mt-12 lg:w-full lg:px-6"
        />

        <InstallBanner className="mx-4 mt-10 lg:mx-0 lg:mt-12 lg:px-6" />

        <section className="mt-12 px-4 lg:mt-20 lg:px-0" aria-labelledby="how-title">
          <h2 id="how-title" className="title text-2xl">
            {t.home.howTitle}
          </h2>
          <Timeline rhythm={rhythm} />
          <Card as="div" padding="md" className="mt-4 !p-0">
            <ol className="divide-y divide-line lg:grid lg:grid-cols-3 lg:divide-x lg:divide-y-0">
              {t.home.steps.map((step, index) => {
                const Icon = [ListTodo, Timer, MessagesSquare][index] ?? Timer
                return (
                  <li key={step} className="flex items-center gap-3.5 px-4 py-4 lg:px-6 lg:py-5">
                    <span className="title grid size-8 shrink-0 place-items-center rounded-lg bg-tomato-tint text-lg text-tomato-ink">
                      {index + 1}
                    </span>
                    <p className="flex-1 text-sm font-bold text-pretty">{step}</p>
                    <Icon className="size-5 shrink-0 text-tomato" aria-hidden="true" />
                  </li>
                )
              })}
            </ol>
          </Card>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto max-w-[30rem] px-4 py-6 text-sm text-ink-soft lg:max-w-6xl lg:px-8">
          <p>{t.home.footer}</p>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-line pt-4 text-xs">
            <p>© 2026 Pairmodoro. {t.home.tagline}</p>
            <nav aria-label={t.legal.more} className="flex gap-4 font-bold">
              <Link href="/privacy" className="hover:text-ink hover:underline">
                {t.legal.privacy}
              </Link>
              <Link href="/terms" className="hover:text-ink hover:underline">
                {t.legal.terms}
              </Link>
            </nav>
          </div>
        </div>
      </footer>
    </div>
  )
}

/**
 * Uma opção de sessão: rádio de verdade, escondido, dentro de um cartão. A duração
 * inteira é o texto grande; a escolhida ganha borda tomate e um visto no canto.
 */
function SessionOption({ id, checked, onChoose }: { id: RhythmId; checked: boolean; onChoose: (id: RhythmId) => void }) {
  const { t } = useI18n()
  return (
    <label
      className={cx(
        'relative flex min-h-31 cursor-pointer flex-col gap-1 rounded-[1.125rem] border-2 px-3.5 pt-3.5 pb-4 transition',
        'has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink',
        checked ? 'border-tomato bg-tomato-tint' : 'border-line bg-surface hover:border-ash',
      )}
    >
      <input
        type="radio"
        name="rhythm"
        value={id}
        checked={checked}
        onChange={() => onChoose(id)}
        className="sr-only"
      />
      <span className="text-xs font-extrabold tracking-[0.08em] text-ink-soft uppercase">{t.home.sessionLabel[id]}</span>
      <span className="title text-[1.875rem] leading-[1.1]">{t.home.sessionLength(durationParts(sessionMs(RHYTHMS[id])))}</span>
      <span className="text-[0.8125rem] leading-snug text-ink-soft text-pretty">{t.home.sessionDetail(sessionFacts(id, t))}</span>
      {checked && (
        <span className="absolute top-3 right-3 grid size-5.5 place-items-center rounded-full bg-tomato text-white" aria-hidden="true">
          <Check className="size-3.5" strokeWidth={3.2} />
        </span>
      )}
    </label>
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
              block.kind === 'focus' && 'bg-tomato-strong text-white',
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
