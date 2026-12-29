import { Check, CircleCheck, Clock, Copy, Hourglass, PieChart, RotateCcw, ShieldCheck } from 'lucide-react'
import { Fragment, useState, type ReactNode } from 'react'
import type { GoalResult } from '@shared/protocol'
import { Avatar, Button, Card, CardHeader, Chip, cx } from '../../design'
import { useT } from '../../i18n'
import { useHabitForRoom } from '../../room/habits'
import { useCopied } from '../../room/hooks'
import { longDuration, shortDuration, summaryText, unique } from '../../room/view'
import { HabitCard, JoinHabitCard } from '../Habits'
import { TodayCard } from '../History'
import type { PhaseProps } from './context'
import { RoundHarvest } from './Harvest'
import { RatingCard } from './RatingCard'

/** Fim da sessão: quanto o grupo focou, o que cada pessoa fez, se a meta saiu e, na sala de um hábito, como ele ficou. */
export function EndedPhase({ view, send, offline, guide, finale }: PhaseProps) {
  const t = useT()
  const { state, rhythm, admin, controller, iAmController, iControlTimer } = view
  const [copied, copy] = useCopied()
  const habit = useHabitForRoom(state.slug)
  const [now] = useState(Date.now)
  const cycles = Array.from({ length: state.cycle }, (_, index) => index + 1)

  const results: { value: GoalResult; label: string; icon: ReactNode }[] = [
    { value: 'reached', label: t.ended.reached, icon: <CircleCheck className="size-4" aria-hidden="true" /> },
    { value: 'partial', label: t.ended.partial, icon: <PieChart className="size-4" aria-hidden="true" /> },
    { value: 'later', label: t.ended.later, icon: <Clock className="size-4" aria-hidden="true" /> },
  ]

  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <div>
        {guide}
        <Chip tone="tomato" size="md" icon={<CircleCheck className="size-3.5" aria-hidden="true" />}>
          {t.ended.chip}
        </Chip>
        <h1 className="title mt-4 text-4xl sm:text-5xl">{t.ended.title(state.cycle, longDuration(state.focusedMs, t))}</h1>

        <RoundHarvest state={state} className="mt-6" />
        {/* O dia de quem está olhando, do histórico deste navegador. A demonstração não entra nele. */}
        {!finale && <TodayCard className="mt-6" />}

        {finale}

        {/* Sala fixa de um hábito deste navegador: como ficou o hábito com esta sessão. */}
        {habit && <HabitCard habit={habit} now={now} highlight className="mt-6" />}
        {/* Sala fixa do hábito de outra pessoa: dá para fazer dela um hábito seu. */}
        {!habit && state.habit && state.goal && (
          <JoinHabitCard
            room={{ slug: state.slug, name: state.name, goal: state.goal }}
            memberId={view.me.id}
            focusCount={view.me.focusCount ?? 0}
            className="mt-6"
          />
        )}

        <RatingCard me={view.me} send={send} offline={offline} />

        <Card className="mt-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold">{t.ended.timelineTitle}</h2>
            <p className="text-xs font-bold text-ink-soft">
              {t.ended.totals(longDuration(state.focusedMs, t), longDuration(state.restedMs, t))}
            </p>
          </div>
          <ol className="mt-4 flex items-start gap-2">
            {cycles.map((cycle) => (
              <Fragment key={cycle}>
                {cycle > 1 && (
                  <li aria-hidden="true" className="mt-0.5 h-2.5 w-6 shrink-0 rounded-full bg-break-soft" />
                )}
                <li className="min-w-0 flex-1">
                  <span className="block h-3.5 rounded-full bg-tomato" />
                  <span className="mt-2 block truncate text-xs font-bold">{t.ended.cycleLabel(cycle)}</span>
                  <span className="block text-[11px] text-ink-soft">{shortDuration(rhythm.focusMs, t)}</span>
                </li>
              </Fragment>
            ))}
          </ol>
        </Card>

        <Card className="mt-6">
          <p className="text-xs font-bold text-tomato-ink">{t.ended.goalLabel}</p>
          {state.goal ? (
            <>
              <p className="title mt-1 text-xl break-words sm:text-2xl">{state.goal}</p>
              <h2 className="mt-5 text-lg font-extrabold">{t.ended.goalQuestion}</h2>
              <div role="group" aria-label={t.ended.goalQuestion} className="mt-3 grid gap-2 sm:grid-cols-3">
                {results.map((result) => {
                  const selected = state.goalResult === result.value
                  return (
                    <button
                      key={result.value}
                      type="button"
                      aria-pressed={selected}
                      aria-disabled={!iAmController || undefined}
                      disabled={offline}
                      onClick={() => iAmController && send({ type: 'set_goal_result', result: result.value })}
                      className={cx(
                        'flex min-h-11 items-center justify-center gap-2 rounded-md px-3 text-sm font-bold transition',
                        selected ? 'bg-tomato-strong text-white shadow-cta' : 'border border-line bg-mist',
                        !iAmController && 'cursor-default',
                        !iAmController && !selected && 'opacity-60',
                        iAmController && !selected && 'hover:bg-fog',
                      )}
                    >
                      {result.icon}
                      {result.label}
                    </button>
                  )
                })}
              </div>
              <p className="mt-4 flex items-center gap-2 text-sm text-ink-soft">
                <ShieldCheck className="size-4 shrink-0 text-tomato" aria-hidden="true" />
                {iAmController ? t.ended.goalNoteAdmin : t.ended.goalNoteOther(controller?.name ?? t.common.admin)}
              </p>
            </>
          ) : (
            <p className="mt-1 text-ink-soft">{t.ended.noGoal}</p>
          )}
        </Card>

        <div className="mt-6 flex flex-wrap gap-3">
          {iControlTimer ? (
            <Button
              variant="primary"
              size="lg"
              disabled={offline}
              className="flex-1 basis-56"
              icon={<RotateCcw className="size-5" aria-hidden="true" />}
              onClick={() => send({ type: 'again' })}
            >
              {t.ended.again}
            </Button>
          ) : (
            <p role="status" className="flex min-h-14 flex-1 basis-56 items-center justify-center rounded-md bg-mist px-4 text-center text-sm font-bold text-ink-soft">
              {t.ended.waitingAgain(admin?.name ?? t.common.admin)}
            </p>
          )}
          <Button
            variant="outline"
            size="lg"
            icon={copied ? <Check className="size-5" aria-hidden="true" /> : <Copy className="size-5" aria-hidden="true" />}
            onClick={() => copy(summaryText(view, t))}
          >
            {copied ? t.ended.summaryCopied : t.ended.copySummary}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6">
        <Card>
          <CardHeader title={t.ended.whatEachDid} aside={<Chip tone="tomato">{t.common.people(state.members.length)}</Chip>} />
          <ul>
            {state.members.map((member) => {
              const done = unique(member.log.filter((entry) => entry.done).map((entry) => entry.task))
              const open = unique(member.log.filter((entry) => !entry.done).map((entry) => entry.task))
              return (
                <li key={member.id} className="border-b border-line py-4 first:pt-0 last:border-b-0 last:pb-0">
                  <p className="flex items-center gap-3">
                    <Avatar name={member.name} color={member.color} size="sm" />
                    <span className="text-lg font-bold">{member.name}</span>
                    {member.id === state.adminId && <Chip tone="tomato">{t.common.admin}</Chip>}
                  </p>
                  {done.length === 0 && open.length === 0 && (
                    <p className="mt-2 pl-10 text-sm text-ink-soft">{t.ended.nothingLogged}</p>
                  )}
                  <dl className="mt-2 grid gap-1.5 pl-10 text-sm">
                    {done.length > 0 && (
                      <div className="flex gap-2">
                        <dt className="shrink-0 text-xs leading-5 font-bold text-go-ink">{t.ended.doneLabel}:</dt>
                        <dd className="min-w-0 break-words">{done.join(', ')}</dd>
                      </div>
                    )}
                    {open.length > 0 && (
                      <div className="flex gap-2">
                        <dt className="shrink-0 text-xs leading-5 font-bold text-break-ink">{t.ended.openLabel}:</dt>
                        <dd className="min-w-0 break-words text-ink-soft">{open.join(', ')}</dd>
                      </div>
                    )}
                  </dl>
                </li>
              )
            })}
          </ul>
        </Card>

        {/* A demonstração (a única sala com cartão do fim) some com a página, não em 7 dias. */}
        {!finale && (
          <p className="flex gap-3 rounded-xl border border-dashed border-tomato-soft bg-mist p-5 text-sm text-ink-soft">
            <Hourglass className="mt-0.5 size-4 shrink-0 text-tomato" aria-hidden="true" />
            {t.ended.temporary}
          </p>
        )}
      </div>
    </div>
  )
}
