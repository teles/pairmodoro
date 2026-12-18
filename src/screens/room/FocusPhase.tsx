import { Check, Clock as ClockIcon, Flag, Lock, Pencil } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { MAX_TASK_LENGTH } from '@shared/protocol'
import { phaseDurationMs } from '@shared/room'
import { Button, Card, CardHeader, Chip, Clock, cx, TimerRing } from '../../design'
import { useT } from '../../i18n'
import { formatClock, progress } from '../../room/time'
import { shortDuration } from '../../room/view'
import type { PhaseProps } from './context'
import { PersonRow } from './People'

/** Foco: tela tomate, relógio grande e nenhuma conversa. O chat só abre na pausa. */
export function FocusPhase({ view, send, offline, reactions, onMember, onEnd }: PhaseProps) {
  const t = useT()
  const { state, me, rhythm, controller, iControlTimer, remaining, lastCycle } = view
  const paused = state.paused
  const pausedBy = paused ? state.members.find((member) => member.id === paused.by) : undefined
  const asked = state.requests.some((request) => request.memberId === me.id && request.kind === 'pause')
  const controllerName = controller?.name ?? t.common.admin

  return (
    <div className="grid items-center gap-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-12">
      <section className="flex flex-col items-center text-center">
        <Chip tone="white" dot={paused ? 'break' : 'tomato'} size="md">
          {paused ? t.focus.pausedBy(pausedBy?.name ?? controllerName) : t.room.phase.focus}
        </Chip>

        <TimerRing
          progress={progress(remaining, phaseDurationMs(state))}
          paused={Boolean(paused)}
          className="mt-6 w-[min(72vw,19rem)] lg:w-[21rem]"
        >
          <Clock value={formatClock(remaining)} className="text-[clamp(3.75rem,17vw,5.75rem)] text-white" />
        </TimerRing>

        {paused ? (
          <>
            <p className="mt-6 text-lg font-extrabold">{t.focus.pausedNote}</p>
            {iControlTimer ? (
              <Button variant="inverse" size="lg" disabled={offline} className="mt-3" onClick={() => send({ type: 'resume' })}>
                {t.focus.resume}
              </Button>
            ) : (
              <Chip tone="white" size="md" className="mt-3">
                {t.focus.waitingResume(controllerName)}
              </Chip>
            )}
            <Chip tone="white" size="md" className="mt-3">
              {t.room.cycleOf(state.cycle, rhythm.cycles)}
            </Chip>
          </>
        ) : (
          <>
            <p className="mt-6 text-lg font-extrabold">{t.room.cycleOf(state.cycle, rhythm.cycles)}</p>
            <p className="mt-2 rounded-full bg-white px-4 py-1.5 text-sm font-semibold text-ink">
              {lastCycle ? t.focus.lastCycle : t.focus.nextBreak(shortDuration(rhythm.breakMs, t))}
            </p>
          </>
        )}

        <div className="mt-6 w-full max-w-md rounded-lg bg-white p-4 text-left text-ink shadow-float">
          <p className="flex items-start gap-3 text-sm">
            <Flag className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span className="min-w-0 break-words">
              <strong className="font-bold">{t.focus.goal}:</strong> {state.goal || t.focus.noGoal}
            </span>
          </p>
          <div className="my-3 border-t border-line" />
          <MyTask {...{ view, send, offline }} />
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          <Button
            variant="inverse"
            size="lg"
            aria-pressed={me.away}
            disabled={offline}
            className={cx('!min-h-12 !px-5 text-sm', me.away && 'ring-2 ring-ink')}
            icon={<ClockIcon className="size-4" aria-hidden="true" />}
            onClick={() => send({ type: 'away', on: !me.away })}
          >
            {me.away ? t.focus.back : t.focus.away}
          </Button>
          <Button
            variant="inverse"
            size="lg"
            aria-label={t.focus.reactThumbs}
            disabled={offline}
            className="!min-h-12 !px-4 text-xl"
            onClick={() => send({ type: 'react', emoji: 'thumbs_up' })}
          >
            👍
          </Button>
          <Button
            variant="inverse"
            size="lg"
            aria-label={t.focus.reactCoffee}
            disabled={offline}
            className="!min-h-12 !px-4 text-xl"
            onClick={() => send({ type: 'react', emoji: 'coffee' })}
          >
            ☕
          </Button>
        </div>
        {me.away && (
          <p className="mt-3 rounded-full bg-white px-4 py-1.5 text-sm font-semibold text-ink">{t.focus.awayNote}</p>
        )}
      </section>

      <Card tone="cream" className="text-ink">
        <CardHeader
          title={t.focus.nowTitle}
          aside={<Chip tone="white" className="border border-line">{t.common.people(state.members.length)}</Chip>}
        />
        <ul className="grid gap-2">
          {state.members.map((member) => (
            <PersonRow
              key={member.id}
              member={member}
              view={view}
              tone="white"
              reactions={reactions}
              onMember={onMember}
              detail={
                member.task ? (
                  <span className={cx(member.taskDone && 'line-through')}>{member.task}</span>
                ) : (
                  <em>{t.room.status.noTask}</em>
                )
              }
              status={
                !member.connected ? (
                  <Chip dot="neutral">{t.room.status.offline}</Chip>
                ) : member.away ? (
                  <Chip dot="break">{t.room.status.away}</Chip>
                ) : member.taskDone ? (
                  <Chip tone="tomato" icon={<Check className="size-3" aria-hidden="true" />}>
                    {t.room.status.done}
                  </Chip>
                ) : (
                  <Chip dot="go">{t.room.status.focusing}</Chip>
                )
              }
            />
          ))}
        </ul>

        <p className="mt-4 flex items-center gap-2 rounded-md border border-line bg-fog px-3 py-3 text-sm text-ink-soft">
          <Lock className="size-4 shrink-0" aria-hidden="true" />
          {t.focus.chatClosed}
        </p>

        <div className="mt-4 border-t border-line pt-4">
          {iControlTimer ? (
            <div className="flex flex-wrap gap-2">
              {!paused && (
                <Button size="sm" variant="outline" disabled={offline} onClick={() => send({ type: 'pause' })}>
                  {t.focus.pauseAll}
                </Button>
              )}
              <Button size="sm" variant="outline" disabled={offline} onClick={() => send({ type: 'skip' })}>
                {lastCycle ? t.focus.finishCycle : t.focus.skipToBreak}
              </Button>
              <Button size="sm" variant="outline" disabled={offline} className="sm:ml-auto" onClick={onEnd}>
                {t.focus.endSession}
              </Button>
            </div>
          ) : (
            <>
              <Button
                size="sm"
                variant="outline"
                disabled={offline || asked || Boolean(paused)}
                onClick={() => send({ type: 'request', kind: 'pause' })}
              >
                {asked ? t.focus.askSent : t.focus.askPause}
              </Button>
              <p className="mt-2 text-sm text-ink-soft">{t.focus.onlyAdminPauses(controllerName)}</p>
            </>
          )}
        </div>
      </Card>
    </div>
  )
}

/** A tarefa de quem está olhando: marcar como feita, ou escrever uma se ainda não tem. */
function MyTask({ view, send, offline }: Pick<PhaseProps, 'view' | 'send' | 'offline'>) {
  const t = useT()
  const { me } = view
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')

  if (!me.task || editing) {
    const submit = (event: FormEvent) => {
      event.preventDefault()
      const text = draft.replace(/\s+/g, ' ').trim()
      if (!text) return
      send({ type: 'set_task', text })
      setEditing(false)
      setDraft('')
    }
    return (
      <form onSubmit={submit} className="flex gap-2">
        <label htmlFor="focus-task" className="sr-only">
          {t.focus.yourFocus}
        </label>
        <input
          id="focus-task"
          value={draft}
          maxLength={MAX_TASK_LENGTH}
          disabled={offline}
          placeholder={t.focus.taskPlaceholder}
          onChange={(event) => setDraft(event.target.value)}
          className="h-10 min-w-0 flex-1 rounded-md bg-tomato-tint px-3 text-sm outline-none focus:ring-2 focus:ring-tomato"
        />
        <Button type="submit" variant="primary" disabled={offline} className="!shadow-none">
          {t.focus.setTask}
        </Button>
      </form>
    )
  }

  return (
    <div className="flex items-center gap-3">
      <input
        id="focus-done"
        type="checkbox"
        checked={me.taskDone}
        disabled={offline}
        // O nome diz o que a caixa faz; a tarefa em si entra como descrição.
        aria-label={t.focus.markDone}
        aria-describedby="focus-done-task"
        onChange={() => send({ type: 'toggle_done' })}
        className="size-5 shrink-0 cursor-pointer accent-tomato"
      />
      <label
        htmlFor="focus-done"
        id="focus-done-task"
        className="min-w-0 flex-1 cursor-pointer text-sm break-words"
      >
        <strong className="font-bold">{t.focus.yourFocus}:</strong>{' '}
        <span className={cx(me.taskDone && 'line-through')}>{me.task}</span>
      </label>
      <button
        type="button"
        aria-label={t.focus.editTask}
        disabled={offline}
        onClick={() => {
          setDraft(me.task)
          setEditing(true)
        }}
        className="grid size-8 shrink-0 place-items-center rounded-md text-ink-soft transition hover:bg-fog"
      >
        <Pencil className="size-4" aria-hidden="true" />
      </button>
    </div>
  )
}
