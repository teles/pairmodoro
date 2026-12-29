import { ArrowRight, Check, ChevronDown, Link2, ListTodo, LogIn, MessagesSquare, Play, Timer } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useLocation } from 'wouter'
import { slugFromInput } from '@shared/names'
import { MAX_NAME_LENGTH, MAX_ROOM_NAME_LENGTH, PUBLIC_RHYTHMS, RHYTHMS, breakMsAfter, sessionMs, type RhythmId } from '@shared/protocol'
import { createRoom } from '../api/client'
import { Button, Card, cx, TextField } from '../design'
import { useI18n, useT } from '../i18n'
import { loadHabits } from '../room/habits'
import { browserKey, loadProfile, markJoined, saveProfile } from '../room/identity'
import { loadRecent } from '../room/recent'
import { durationParts } from '../room/time'
import { sessionFacts, shortDuration } from '../room/view'
import { HabitsSection } from './Habits'
import { HistoryCard } from './History'
import { InstallBanner, InstallButton } from './InstallBanner'
import { BackToRoom } from './RecentRooms'
import { SiteHeader } from './shell'
import { WelcomeBanner } from './WelcomeBanner'

export interface HomeProps {
  /** Mostra também o ritmo de demonstração (ciclos de segundos). */
  demoRhythm?: boolean
}

/** Já usou o Pairmodoro neste navegador: criou ou entrou numa sala, ou criou um hábito. */
function usedBefore(): boolean {
  return Boolean(loadProfile()) || loadHabits().length > 0 || loadRecent().length > 0
}

/**
 * Início. Quem chega pela primeira vez vê a apresentação: o bloco tomate, o formulário de
 * criar sala, o campo do link e a sessão explicada. Quem já usou vai direto ao que faz:
 * criar uma sala, voltar para uma recente, os hábitos e um resumo de como funciona.
 */
export function Home({ demoRhythm = false }: HomeProps) {
  // Decidido ao abrir a página: nada no meio da visita troca uma versão pela outra.
  const [returning] = useState(usedBefore)
  const [rhythm, setRhythm] = useState<RhythmId>('long')
  return returning ?
      <ReturningHome demoRhythm={demoRhythm} rhythm={rhythm} onRhythm={setRhythm} />
    : <FirstVisitHome demoRhythm={demoRhythm} rhythm={rhythm} onRhythm={setRhythm} />
}

interface PageProps {
  demoRhythm: boolean
  rhythm: RhythmId
  onRhythm: (rhythm: RhythmId) => void
}

/**
 * Primeira visita. No celular, tudo numa coluna, e o formulário de criar cabe inteiro na
 * primeira tela. No computador, a primeira tela vira duas colunas: o bloco tomate à
 * esquerda, com o título no meio, e os formulários à direita.
 */
function FirstVisitHome({ demoRhythm, rhythm, onRhythm }: PageProps) {
  const { t } = useI18n()
  const [, navigate] = useLocation()
  const [link, setLink] = useState('')
  const [linkInvalid, setLinkInvalid] = useState(false)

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
        <WelcomeBanner className="mx-4 mt-2 mb-1 lg:mx-0 lg:mt-4 lg:mb-2" />
        <div className="lg:mt-4 lg:grid lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-12">
          <section className="on-tomato mx-4 mt-2 rounded-3xl bg-tomato-strong px-5.5 pt-6 pb-6.5 text-white lg:mx-0 lg:mt-0 lg:flex lg:flex-col lg:justify-center lg:rounded-[2rem] lg:p-12">
            <h1 className="title text-[2.125rem] leading-[1.05] lg:text-[4rem] lg:leading-[1]">{t.home.title}</h1>
            <p className="mt-3 text-base leading-[1.45] text-pretty lg:mt-6 lg:max-w-md lg:text-xl">{t.home.subtitle}</p>
          </section>

          <div>
            <CreateRoomForm demoRhythm={demoRhythm} rhythm={rhythm} onRhythm={onRhythm} className="px-5 pt-7 pb-6 lg:px-0 lg:pt-2" />
            <TryDemo className="px-5 pb-7 lg:px-0" />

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

        <InstallBanner className="mx-4 mt-10 lg:mx-0 lg:mt-12 lg:px-6" />

        <section className="mt-12 px-4 lg:mt-20 lg:px-0" aria-labelledby="how-title">
          <h2 id="how-title" className="title text-2xl">
            {t.home.howTitle}
          </h2>
          <Timeline rhythm={rhythm} />
          <Card as="div" padding="md" className="mt-4 !p-0">
            <Steps className="divide-y divide-line lg:grid lg:grid-cols-3 lg:divide-x lg:divide-y-0" />
          </Card>
        </section>
      </main>
      <HomeFooter />
    </div>
  )
}

/** Quem chega sozinho vê a sala com gente dentro: três colegas simulados, em /demo. */
function TryDemo({ className }: { className?: string }) {
  const t = useT()
  const [, navigate] = useLocation()
  return (
    <div className={className}>
      <Button
        variant="outline"
        size="lg"
        block
        className="!rounded-2xl"
        icon={<Play className="size-5" aria-hidden="true" />}
        onClick={() => navigate('/demo')}
      >
        {t.home.tryDemo}
      </Button>
      <p className="mx-auto mt-3 max-w-75 text-center text-sm leading-[1.45] text-balance text-ink-soft">{t.home.tryDemoHint}</p>
    </div>
  )
}

/** Manhã, tarde ou noite, pela hora do aparelho. */
function partOfDay(date = new Date()): 'morning' | 'afternoon' | 'evening' {
  const hour = date.getHours()
  return hour >= 5 && hour < 12 ? 'morning' : hour >= 12 && hour < 18 ? 'afternoon' : 'evening'
}

/**
 * Quem já usou: a saudação no lugar da apresentação e, no computador, duas linhas de duas
 * colunas (7/5): criar sala e voltar para uma; os hábitos e como funciona, recolhido. No
 * celular, a mesma ordem numa coluna. Instalar o app vira um botão discreto no cabeçalho.
 */
function ReturningHome({ demoRhythm, rhythm, onRhythm }: PageProps) {
  const { t } = useI18n()
  const [part] = useState(() => partOfDay())
  const [firstName] = useState(() => loadProfile()?.name.split(' ')[0] ?? null)

  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader actions={<InstallButton />} />
      <main className="mx-auto w-full max-w-[30rem] flex-1 px-4 pb-12 lg:max-w-6xl lg:px-8 lg:pb-20">
        <WelcomeBanner className="mt-3 lg:mt-6" />
        <div className="mt-3 lg:mt-6">
          <h1 className="title text-[2rem] leading-[1.1] lg:text-5xl">{t.home.greeting(part, firstName)}</h1>
          <p className="mt-2 text-ink-soft text-pretty lg:text-lg">{t.home.greetingBody}</p>
        </div>

        {/*
          No computador, "Como funciona" fica na coluna da direita, embaixo de "Voltar pra uma sala":
          ele explica o ritmo da sala, perto de onde ela é criada. Ao lado dos hábitos, parecia
          falar deles. Os hábitos ficam sozinhos na linha de baixo. No celular a ordem é a do código.
        */}
        <div className="mt-6 grid gap-4 lg:mt-8 lg:grid-cols-12 lg:grid-rows-[auto_1fr] lg:gap-6">
          <Card className="lg:col-span-7 lg:row-span-2 lg:!p-7" aria-labelledby="new-room">
            <h2 id="new-room" className="title text-xl lg:text-2xl">
              {t.home.newRoom}
            </h2>
            <CreateRoomForm demoRhythm={demoRhythm} rhythm={rhythm} onRhythm={onRhythm} inline named className="mt-4" />
          </Card>
          <BackToRoom className="lg:col-span-5 lg:self-start" />
          {/* Só aparece depois do primeiro pomodoro: sem nada para mostrar, não ocupa a página. */}
          <HistoryCard className="lg:col-span-12" />

          <HabitsSection demoRhythm={demoRhythm} className="mt-4 lg:col-span-12 lg:mt-2" />
          <HowItWorks rhythm={rhythm} className="lg:col-span-5 lg:col-start-8 lg:row-start-2 lg:self-start" />
        </div>
      </main>
      <HomeFooter />
    </div>
  )
}

interface CreateRoomFormProps extends PageProps {
  /** Botão e explicação na mesma linha, no computador (o cartão "Nova sala"). */
  inline?: boolean
  /**
   * Mostra o campo opcional do nome da sala. Fica de fora na primeira visita, onde o formulário
   * precisa caber na primeira tela do celular: lá a sala ganha um nome sorteado, e dá para
   * trocar depois, dentro dela.
   */
  named?: boolean
  className?: string
}

/** Apelido, tamanho da sessão e o botão de criar: o único botão tomate cheio da página. */
function CreateRoomForm({ demoRhythm, rhythm, onRhythm, inline = false, named = false, className }: CreateRoomFormProps) {
  const { t, locale } = useI18n()
  const [, navigate] = useLocation()
  const [name, setName] = useState(() => loadProfile()?.name ?? '')
  const [roomName, setRoomName] = useState('')
  const [creating, setCreating] = useState(false)
  const [nameMissing, setNameMissing] = useState(false)
  const [createFailed, setCreateFailed] = useState(false)

  const rhythms: RhythmId[] = demoRhythm ? [...PUBLIC_RHYTHMS, 'demo'] : PUBLIC_RHYTHMS

  const create = async (event: FormEvent) => {
    event.preventDefault()
    const clean = name.replace(/\s+/g, ' ').trim()
    if (!clean) return setNameMissing(true)
    setCreating(true)
    setCreateFailed(false)
    try {
      const chosen = roomName.replace(/\s+/g, ' ').trim()
      const room = await createRoom({ rhythm, locale, ownerKey: browserKey(), ...(chosen ? { name: chosen } : {}) })
      saveProfile({ name: clean, color: loadProfile()?.color ?? 'tomato' })
      // Quem cria já disse o apelido aqui: entra direto, sem passar pela antessala.
      markJoined(room.slug, true)
      navigate(`/r/${room.slug}`)
    } catch {
      setCreateFailed(true)
      setCreating(false)
    }
  }

  return (
    <form onSubmit={create} noValidate className={cx('flex flex-col gap-5.5', className)}>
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
            <SessionOption key={id} id={id} checked={rhythm === id} onChoose={onRhythm} />
          ))}
        </div>
      </fieldset>

      {named && (
        <TextField
          label={t.home.roomName}
          labelAside={t.home.roomNameOptional}
          tone="outline"
          size="lg"
          value={roomName}
          maxLength={MAX_ROOM_NAME_LENGTH}
          autoComplete="off"
          placeholder={t.home.roomNamePlaceholder}
          hint={t.home.roomNameHint}
          labelClassName="!mb-2"
          onChange={(event) => setRoomName(event.target.value)}
        />
      )}

      <div className={cx(inline && 'lg:flex lg:items-center lg:gap-5')}>
        <Button
          type="submit"
          variant="primary"
          size="lg"
          block
          disabled={creating}
          className={cx('!rounded-2xl !text-lg !font-extrabold', inline && 'lg:!w-auto lg:shrink-0 lg:px-7')}
          trailingIcon={<ArrowRight className="size-5" aria-hidden="true" />}
        >
          {creating ? t.home.creating : t.home.create}
        </Button>
        {createFailed && (
          <p role="alert" className={cx('mt-3 text-center text-sm font-bold text-tomato-ink', inline && 'lg:mt-0 lg:text-left')}>
            {t.home.createError}
          </p>
        )}
        <p
          className={cx(
            'mx-auto mt-3 max-w-75 text-center text-sm leading-[1.45] text-balance text-ink-soft',
            inline && 'lg:mx-0 lg:mt-0 lg:max-w-none lg:text-left',
          )}
        >
          {inline ? t.home.newRoomHint : t.home.createHint}
        </p>
      </div>
    </form>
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

interface Block {
  kind: 'focus' | 'break' | 'final'
  label: string
  value: string
  ms: number
}

/** A sessão inteira do ritmo, bloco a bloco: foco, pausa e a pausa do fim. */
function useBlocks(rhythm: RhythmId): Block[] {
  const { t } = useI18n()
  const current = RHYTHMS[rhythm]
  const { focusMs, cycles } = current
  const blocks: Block[] = []
  for (let cycle = 1; cycle <= cycles; cycle += 1) {
    blocks.push({ kind: 'focus', label: t.home.cycleLabel(cycle), value: t.home.focusBlock(shortDuration(focusMs, t)), ms: focusMs })
    const restMs = breakMsAfter(current, cycle)
    const rest = shortDuration(restMs, t)
    if (cycle < cycles) blocks.push({ kind: 'break', label: t.home.breakLabel(cycle), value: rest, ms: restMs })
    else blocks.push({ kind: 'final', label: t.home.finalBreakLabel(cycles > 1), value: rest, ms: restMs })
  }
  return blocks
}

/** A sessão inteira do ritmo escolhido, bloco a bloco. */
function Timeline({ rhythm }: { rhythm: RhythmId }) {
  const { t } = useI18n()
  const blocks = useBlocks(rhythm)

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

/** Os três momentos de cada ciclo: antes, foco e pausa. */
function Steps({ className, compact = false }: { className?: string; compact?: boolean }) {
  const { t } = useI18n()
  return (
    <ol className={className}>
      {t.home.steps.map((step, index) => {
        const Icon = [ListTodo, Timer, MessagesSquare][index] ?? Timer
        return (
          <li key={step} className={cx('flex items-center gap-3.5', compact ? 'py-2.5' : 'px-4 py-4 lg:px-6 lg:py-5')}>
            <span className="title grid size-8 shrink-0 place-items-center rounded-lg bg-tomato-tint text-lg text-tomato-ink">
              {index + 1}
            </span>
            <p className="flex-1 text-sm font-bold text-pretty">{step}</p>
            <Icon className="size-5 shrink-0 text-tomato" aria-hidden="true" />
          </li>
        )
      })}
    </ol>
  )
}

/**
 * "Como funciona", recolhido, para quem já usou: a sessão numa barra fina, com os blocos
 * no tamanho de cada um, e o passo a passo dentro de um "ver mais".
 */
function HowItWorks({ rhythm, className }: { rhythm: RhythmId; className?: string }) {
  const { t } = useI18n()
  const blocks = useBlocks(rhythm)
  const cycles = RHYTHMS[rhythm].cycles
  const summary = blocks.map((block) => `${block.label}: ${block.value}`).join(', ')

  return (
    <Card className={cx('lg:!p-7', className)} aria-labelledby="how-short">
      <h2 id="how-short" className="title text-xl lg:text-2xl">
        {t.home.howShort}
      </h2>
      <div role="img" aria-label={`${t.home.timeline(t.home.sessionNoun[rhythm])}. ${summary}`} className="mt-4 flex h-2.5 gap-1">
        {blocks.map((block, index) => (
          <span
            key={index}
            style={{ flexGrow: block.ms }}
            className={cx(
              'min-w-1.5 basis-0 rounded-full',
              block.kind === 'focus' ? 'bg-tomato' : block.kind === 'break' ? 'bg-break-soft' : 'bg-break',
            )}
          />
        ))}
      </div>
      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs font-bold text-ink-soft">
        <span className="flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-tomato" aria-hidden="true" />
          {t.home.focusLegend}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-break-soft ring-1 ring-break/40" aria-hidden="true" />
          {t.home.breakLegend}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-break" aria-hidden="true" />
          {t.home.finalBreakLabel(cycles > 1)}
        </span>
      </p>
      <details className="group mt-4">
        <summary className="inline-flex cursor-pointer list-none items-center gap-1 rounded-md text-sm font-bold text-ink-soft transition hover:text-ink [&::-webkit-details-marker]:hidden">
          {t.home.showSteps}
          <ChevronDown className="size-4 transition group-open:rotate-180" aria-hidden="true" />
        </summary>
        <Steps compact className="mt-2 divide-y divide-line" />
      </details>
    </Card>
  )
}

function HomeFooter() {
  const { t } = useI18n()
  return (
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
        <p className="mt-3 text-xs text-ink-mute">{t.home.trademark}</p>
      </div>
    </footer>
  )
}
