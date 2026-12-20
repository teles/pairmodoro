import { ArrowRight, BellRing, CircleCheck, CircleStop, MessagesSquare, Plus, SkipForward, TimerReset } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { MAX_CHAT_LENGTH, MAX_TASK_LENGTH, type Checkin } from '@shared/protocol'
import { Button, Card, CardHeader, Chip, Clock, cx, TextField } from '../../design'
import { useT } from '../../i18n'
import { useDraft } from '../../room/hooks'
import { formatClock } from '../../room/time'
import type { PhaseProps } from './context'
import { CycleHarvest } from './Harvest'
import { PersonRow } from './People'

/** Pausa: o chat abre, cada pessoa conta como foi e escreve a próxima tarefa. */
export function BreakPhase({ view, send, offline, reactions, onMember, onEnd, guide }: PhaseProps) {
  const t = useT()
  const { state, me, rhythm, controller, iControlTimer, remaining, finalBreak } = view
  const controllerName = controller?.name ?? t.common.admin
  const asked = state.requests.some((request) => request.memberId === me.id && request.kind === 'extend')
  const next = useDraft(me.task, (text) => send({ type: 'set_task', text }))

  const options: { value: Checkin; label: string; icon: ReactNode }[] = [
    { value: 'done', label: t.break.done, icon: <CircleCheck className="size-5 text-go" aria-hidden="true" /> },
    { value: 'continue', label: t.break.continue, icon: <ArrowRight className="size-5 text-tomato" aria-hidden="true" /> },
    { value: 'distracted', label: t.break.distracted, icon: <BellRing className="size-5 text-break" aria-hidden="true" /> },
  ]

  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <div className="grid grid-cols-1 gap-6">
        <Card padding="lg">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Chip tone="tomato" dot="tomato" size="md">
              {t.room.phase.break}
            </Chip>
            <p className="text-xs font-bold">{t.break.cycleDone(state.cycle)}</p>
          </div>
          <Clock value={formatClock(remaining)} className="mt-8 text-[clamp(4rem,16vw,6.5rem)]" />
          <p className="mx-auto mt-4 max-w-md text-center text-sm text-ink-soft">
            {finalBreak ? t.break.finalNote : t.break.nextFocus(state.cycle + 1, rhythm.cycles)}
          </p>
          <div className="mt-8 border-t border-line pt-5">
            {iControlTimer ? (
              <div className="flex flex-wrap justify-center gap-2">
                <Button disabled={offline} icon={<Plus className="size-4" aria-hidden="true" />} onClick={() => send({ type: 'extend' })}>
                  {t.break.plus5}
                </Button>
                <Button disabled={offline} icon={<SkipForward className="size-4" aria-hidden="true" />} onClick={() => send({ type: 'skip' })}>
                  {finalBreak ? t.break.toSummary : t.break.skipBreak}
                </Button>
                <Button disabled={offline} icon={<CircleStop className="size-4" aria-hidden="true" />} onClick={onEnd}>
                  {t.break.endSession}
                </Button>
              </div>
            ) : (
              <div className="text-center">
                <Button
                  disabled={offline || asked}
                  icon={<TimerReset className="size-4" aria-hidden="true" />}
                  onClick={() => send({ type: 'request', kind: 'extend' })}
                >
                  {asked ? t.break.askSent : t.break.askPlus5}
                </Button>
                <p className="mt-3 text-xs font-bold text-ink-soft">{t.break.onlyAdminExtends(controllerName)}</p>
              </div>
            )}
          </div>
        </Card>

        {guide}

        <CycleHarvest state={state} />

        <Card padding="lg">
          <h2 className="title text-xl">{t.break.checkinTitle}</h2>
          <p className="mt-1 text-sm text-ink-soft">{finalBreak ? t.break.checkinBodyLast : t.break.checkinBody}</p>
          <div className="mt-5 grid gap-2 sm:grid-cols-3">
            {options.map((option) => {
              const selected = me.checkin === option.value
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={selected}
                  disabled={offline}
                  onClick={() => send({ type: 'checkin', result: option.value })}
                  className={cx(
                    'flex items-center gap-3 rounded-lg border px-4 py-4 text-sm font-bold transition sm:flex-col sm:text-center',
                    selected ? 'border-tomato bg-tomato-tint ring-1 ring-tomato' : 'border-line bg-mist hover:bg-fog',
                  )}
                >
                  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-surface">{option.icon}</span>
                  {option.label}
                </button>
              )
            })}
          </div>
          {!finalBreak && (
          <TextField
            className="mt-5"
            label={t.break.nextTaskLabel}
            labelClassName="!text-xs"
            tone="tint"
            size="lg"
            maxLength={MAX_TASK_LENGTH}
            placeholder={t.break.nextTaskLabel}
            hint={view.warning ? t.break.nextTaskHint : undefined}
            disabled={offline}
            {...next}
          />
          )}
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6">
        <Card>
          <CardHeader title={t.break.everyoneTitle} aside={<Chip tone="tomato">{t.break.inRoom(state.members.length)}</Chip>} />
          <ul>
            {state.members.map((member) => (
              <PersonRow
                key={member.id}
                member={member}
                view={view}
                variant="plain"
                reactions={reactions}
                onMember={onMember}
                status={
                  !member.connected ? (
                    <Chip dot="neutral">{t.room.status.offline}</Chip>
                  ) : member.checkin === 'done' ? (
                    <Chip tone="go">{t.room.status.checkinDone}</Chip>
                  ) : member.checkin === 'continue' ? (
                    <Chip tone="tomato">{t.room.status.checkinContinue}</Chip>
                  ) : member.checkin === 'distracted' ? (
                    <Chip tone="break">{t.room.status.checkinDistracted}</Chip>
                  ) : (
                    <Chip>{t.room.status.answering}</Chip>
                  )
                }
              />
            ))}
          </ul>
        </Card>

        <Chat view={view} send={send} offline={offline} />
      </div>
    </div>
  )
}

function Chat({ view, send, offline }: Pick<PhaseProps, 'view' | 'send' | 'offline'>) {
  const t = useT()
  const { chat } = view.state
  const [text, setText] = useState('')
  const list = useRef<HTMLOListElement>(null)

  // Mensagem nova: rola para o fim, como em qualquer chat.
  useEffect(() => {
    const element = list.current
    if (element) element.scrollTop = element.scrollHeight
  }, [chat.length])

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const clean = text.replace(/\s+/g, ' ').trim()
    if (!clean) return
    send({ type: 'chat', text: clean })
    setText('')
  }

  return (
    <Card>
      <CardHeader title={t.break.chatTitle} aside={<MessagesSquare className="size-5 text-tomato" aria-hidden="true" />} />
      <ol ref={list} aria-live="polite" className="grid max-h-72 grid-cols-1 gap-2 overflow-y-auto">
        {chat.length === 0 && <li className="py-4 text-center text-sm text-ink-soft">{t.break.chatEmpty}</li>}
        {chat.map((message) => (
          <li key={message.id} className="rounded-lg bg-fog px-3 py-2.5 text-sm break-words">
            <strong className="font-bold">{message.name}:</strong> {message.text}
          </li>
        ))}
      </ol>
      <form onSubmit={submit} className="mt-4 flex gap-2">
        <TextField
          className="flex-1"
          label={t.break.chatLabel}
          hideLabel
          tone="tint"
          value={text}
          maxLength={MAX_CHAT_LENGTH}
          autoComplete="off"
          disabled={offline}
          placeholder={t.break.chatPlaceholder}
          onChange={(event) => setText(event.target.value)}
        />
        <Button type="submit" variant="primary" disabled={offline} className="!min-h-11 !shadow-none">
          {t.break.send}
        </Button>
      </form>
      <p className="mt-3 text-center text-xs font-bold text-ink-soft">{t.break.chatNote}</p>
    </Card>
  )
}
