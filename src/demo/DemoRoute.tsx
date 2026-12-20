import { ArrowRight, Lightbulb, RotateCcw } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useLocation } from 'wouter'
import type { Phase } from '@shared/protocol'
import { Button, Card, Chip, cx } from '../design'
import { useI18n, useT } from '../i18n'
import { BOT_COLORS } from '../mocks/bots'
import { useTomatoFocus } from '../room/hooks'
import { browserKey, loadProfile, type Profile } from '../room/identity'
import { ConnectedRoom, type DemoMode } from '../screens/RoomRoute'
import { createDemo } from './session'

const STEPS = 3

/**
 * `/demo`: a sala de demonstração, para quem chega sozinho (do Product Hunt, por exemplo)
 * ver o Pairmodoro com gente dentro. Três colegas simulados, dois focos curtos, e tudo
 * roda neste navegador. "Ver de novo" monta uma sala nova do zero.
 */
export default function DemoRoute() {
  const [run, setRun] = useState(0)
  const restart = () => {
    setRun((count) => count + 1)
    // A sala nova começa no foco: o relógio fica no topo.
    window.scrollTo(0, 0)
  }
  return <DemoRun key={run} onRestart={restart} />
}

/** Apelido e cor de quem já usou o Pairmodoro; a cor não pode ser a de um dos colegas. */
function visitor(fallbackName: string): Profile {
  const saved = loadProfile()
  const color = saved && !BOT_COLORS.includes(saved.color) ? saved.color : 'tomato'
  return { name: saved?.name ?? fallbackName, color }
}

function DemoRun({ onRestart }: { onRestart: () => void }) {
  const { t, locale } = useI18n()
  const [, navigate] = useLocation()
  const [profile] = useState(() => visitor(t.demo.you))
  const [session] = useState(() => createDemo({ locale, ownerKey: browserKey(), goal: t.demo.goal }))
  useEffect(() => session.start(), [session])

  const demo = useMemo<DemoMode>(() => {
    const create = () => {
      navigate('/')
      window.scrollTo(0, 0)
    }
    return {
      openSocket: session.openSocket,
      shareUrl: `${window.location.origin}/demo`,
      banner: <DemoBanner onCreate={create} />,
      extras: (state) => {
        if (state.phase === 'focus') {
          return { guide: <DemoGuide step={1} title={t.room.phase.focus} body={t.demo.stepFocus} phase="focus" className="mt-6 max-w-md" /> }
        }
        if (state.phase === 'break') {
          return { guide: <DemoGuide step={2} title={t.room.phase.break} body={t.demo.stepBreak} phase="break" /> }
        }
        if (state.phase === 'ended') {
          return {
            guide: <DemoGuide step={3} title={t.demo.stepEndedTitle} body={t.demo.stepEnded} phase="ended" className="mb-6" />,
            finale: <DemoFinale onCreate={create} onAgain={onRestart} />,
          }
        }
        return {}
      },
    }
  }, [session, t, navigate, onRestart])

  return (
    <ConnectedRoom
      slug={session.slug}
      profile={profile}
      demo={demo}
      onClosed={(reason) => (reason === 'left' ? navigate('/') : onRestart())}
    />
  )
}

/** Faixa acima do cabeçalho: diz que os colegas são simulados e leva para a sala de verdade. */
function DemoBanner({ onCreate }: { onCreate: () => void }) {
  const t = useT()
  return (
    <aside aria-label={t.demo.chip} className="on-surface border-b border-line bg-mist text-ink">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2 sm:px-6">
        <Chip tone="tomato">{t.demo.chip}</Chip>
        <p className="min-w-0 flex-1 basis-48 text-xs font-semibold sm:text-sm">{t.demo.banner}</p>
        <Button size="sm" variant="primary" onClick={onCreate}>
          {t.demo.createReal}
        </Button>
      </div>
    </aside>
  )
}

/** Cartão-guia: em que passo da demonstração a pessoa está e o que olhar agora. */
function DemoGuide({
  step,
  title,
  body,
  phase,
  className,
}: {
  step: number
  title: string
  body: string
  phase: Phase
  className?: string
}) {
  const t = useT()
  // No foco do tema claro a tela é tomate: o cartão flutua sobre ela, como o da meta.
  const onTomato = useTomatoFocus(phase)
  return (
    <div
      role="note"
      className={cx(
        'on-surface w-full rounded-lg bg-surface p-4 text-left text-ink',
        onTomato ? 'shadow-float' : 'border border-line shadow-card',
        className,
      )}
    >
      <div className="flex items-start gap-3">
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-tomato-tint text-tomato">
          <Lightbulb className="size-4" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex items-center justify-between gap-3 text-sm font-extrabold">
            <span>{t.demo.step(step, STEPS, title)}</span>
            <span className="flex shrink-0 gap-1" aria-hidden="true">
              {Array.from({ length: STEPS }, (_, index) => (
                <span key={index} className={cx('h-1.5 w-4 rounded-full', index < step ? 'bg-tomato' : 'bg-fog')} />
              ))}
            </span>
          </p>
          <p className="mt-1 text-sm text-ink-soft">{body}</p>
        </div>
      </div>
    </div>
  )
}

/** O fim da demonstração: o convite para fazer o mesmo com o próprio time. */
function DemoFinale({ onCreate, onAgain }: { onCreate: () => void; onAgain: () => void }) {
  const t = useT()
  return (
    <Card className="mt-6 !border-tomato">
      <div className="flex flex-wrap items-center gap-4">
        <div className="min-w-0 flex-1 basis-60">
          <h2 className="title text-2xl">{t.demo.finaleTitle}</h2>
          <p className="mt-1 text-sm text-ink-soft">{t.demo.finaleBody}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" size="lg" onClick={onCreate} trailingIcon={<ArrowRight className="size-5" aria-hidden="true" />}>
            {t.demo.createMine}
          </Button>
          <Button variant="outline" size="lg" onClick={onAgain} icon={<RotateCcw className="size-5" aria-hidden="true" />}>
            {t.demo.again}
          </Button>
        </div>
      </div>
    </Card>
  )
}
