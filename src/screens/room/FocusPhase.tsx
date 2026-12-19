import { Check, ChevronDown, Clock as ClockIcon, Flag, Lock, Pencil, Volume2, VolumeX } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { MAX_TASK_LENGTH } from '@shared/protocol'
import { phaseDurationMs } from '@shared/room'
import { Button, Card, CardHeader, Chip, Clock, cx, TimerRing } from '../../design'
import { useT } from '../../i18n'
import { useTomatoFocus } from '../../room/hooks'
import { formatClock, progress } from '../../room/time'
import { shortDuration } from '../../room/view'
import type { PhaseProps } from './context'
import { PersonRow } from './People'

/** Foco: relógio grande e a conversa da sessão só para leitura. Escrever, só na pausa. */
export function FocusPhase({ view, send, offline, reactions, onMember, onEnd, ambient, onAmbient }: PhaseProps) {
  const t = useT()
  const { state, me, rhythm, controller, iControlTimer, remaining, lastCycle } = view
  const paused = state.paused
  const pausedBy = paused ? state.members.find((member) => member.id === paused.by) : undefined
  const asked = state.requests.some((request) => request.memberId === me.id && request.kind === 'pause')
  const controllerName = controller?.name ?? t.common.admin
  // No modo escuro, o foco não pinta a tela de tomate: o fundo é escuro e o anel é tomate.
  const onTomato = useTomatoFocus(state.phase)
  const chipTone = onTomato ? 'white' : 'tomato'

  return (
    <div className="grid items-center gap-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-12">
      <section className="flex flex-col items-center text-center">
        <Chip tone={chipTone} dot={paused ? 'break' : 'tomato'} size="md">
          {paused ? t.focus.pausedBy(pausedBy?.name ?? controllerName) : t.room.phase.focus}
        </Chip>

        <TimerRing
          progress={progress(remaining, phaseDurationMs(state))}
          paused={Boolean(paused)}
          tone={onTomato ? 'white' : 'tomato'}
          className="mt-6 w-[min(72vw,19rem)] lg:w-[21rem]"
        >
          <Clock
            value={formatClock(remaining)}
            className={cx('text-[clamp(3.75rem,17vw,5.75rem)]', onTomato ? 'text-white' : 'text-ink')}
          />
        </TimerRing>

        {paused ? (
          <>
            <p className="mt-6 text-lg font-extrabold">{t.focus.pausedNote}</p>
            {iControlTimer ? (
              <Button variant="inverse" size="lg" disabled={offline} className="mt-3" onClick={() => send({ type: 'resume' })}>
                {t.focus.resume}
              </Button>
            ) : (
              <Chip tone={chipTone} size="md" className="mt-3">
                {t.focus.waitingResume(controllerName)}
              </Chip>
            )}
            <Chip tone={chipTone} size="md" className="mt-3">
              {t.room.cycleOf(state.cycle, rhythm.cycles)}
            </Chip>
          </>
        ) : (
          <>
            <p className="mt-6 text-lg font-extrabold">{t.room.cycleOf(state.cycle, rhythm.cycles)}</p>
            <p className="mt-2 rounded-full bg-surface px-4 py-1.5 text-sm font-semibold text-ink">
              {lastCycle
                ? t.focus.lastCycle(shortDuration(rhythm.finalBreakMs, t))
                : t.focus.nextBreak(shortDuration(rhythm.breakMs, t))}
            </p>
          </>
        )}

        <div
          className={cx(
            'on-surface mt-6 w-full max-w-md rounded-lg bg-surface p-4 text-left text-ink',
            onTomato ? 'shadow-float' : 'border border-line shadow-card',
          )}
        >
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
          {/* Som ambiente: só de quem clica, então funciona mesmo sem conexão. */}
          <Button
            variant="inverse"
            size="lg"
            aria-pressed={ambient.on}
            aria-label={t.focus.ambientToggle(t.settings.ambientOption[ambient.kind])}
            className={cx('!min-h-12 !px-4 text-sm', ambient.on && 'ring-2 ring-ink')}
            icon={ambient.on ? <Volume2 className="size-4" aria-hidden="true" /> : <VolumeX className="size-4" aria-hidden="true" />}
            onClick={() => onAmbient({ ...ambient, on: !ambient.on })}
          >
            {t.settings.ambientOption[ambient.kind]}
          </Button>
        </div>
        {me.away && (
          <p className="mt-3 rounded-full bg-surface px-4 py-1.5 text-sm font-semibold text-ink">{t.focus.awayNote}</p>
        )}
      </section>

      <Card tone={onTomato ? 'cream' : 'plain'} className="on-surface text-ink">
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

        <SessionChat view={view} />

        <div className="mt-4 border-t border-line pt-4">
          {iControlTimer ? (
            <div className="flex flex-wrap gap-2">
              {!paused && (
                <Button size="sm" variant="outline" disabled={offline} onClick={() => send({ type: 'pause' })}>
                  {t.focus.pauseAll}
                </Button>
              )}
              <Button size="sm" variant="outline" disabled={offline} onClick={() => send({ type: 'skip' })}>
                {t.focus.skipToBreak}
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

/** A conversa das pausas, só para leitura durante o foco. Dá para recolher. */
function SessionChat({ view }: Pick<PhaseProps, 'view'>) {
  const t = useT()
  const { chat } = view.state
  const [open, setOpen] = useState(true)
  const list = useRef<HTMLOListElement>(null)

  useEffect(() => {
    const element = list.current
    if (element) element.scrollTop = element.scrollHeight
  }, [chat.length, open])

  if (chat.length === 0) {
    return (
      <p className="mt-4 flex items-center gap-2 rounded-md border border-line bg-fog px-3 py-3 text-sm text-ink-soft">
        <Lock className="size-4 shrink-0" aria-hidden="true" />
        {t.focus.chatClosed}
      </p>
    )
  }

  return (
    <section className="mt-4 rounded-md border border-line bg-fog">
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls="session-chat"
          onClick={() => setOpen(!open)}
          className="flex w-full items-center justify-between gap-2 px-3 py-3 text-left text-sm font-bold"
        >
          {t.focus.chatTitle(chat.length)}
          <ChevronDown className={cx('size-4 shrink-0 transition', open && 'rotate-180')} aria-hidden="true" />
        </button>
      </h3>
      {open && (
        <div id="session-chat" className="border-t border-line px-3 pt-2 pb-3">
          <ol ref={list} className="grid max-h-48 gap-1.5 overflow-y-auto">
            {chat.map((message) => (
              <li key={message.id} className="text-sm break-words">
                <strong className="font-bold">{message.name}:</strong> {message.text}
              </li>
            ))}
          </ol>
          <p className="mt-3 flex items-center gap-2 text-xs text-ink-soft">
            <Lock className="size-3.5 shrink-0" aria-hidden="true" />
            {t.focus.chatReadOnly}
          </p>
        </div>
      )}
    </section>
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
