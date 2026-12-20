import { Check, Copy, Headphones, Play, Share2 } from 'lucide-react'
import {
  MAX_GOAL_LENGTH,
  MAX_MEMBERS,
  MAX_TASK_LENGTH,
  PUBLIC_RHYTHMS,
  type Control,
  type RhythmId,
} from '@shared/protocol'
import { Button, Card, CardHeader, Chip, Clock, Segmented, TextField } from '../../design'
import { useT } from '../../i18n'
import { useCopied, useDraft } from '../../room/hooks'
import { formatClock } from '../../room/time'
import { sessionFacts, shortDuration } from '../../room/view'
import { AmbientPill } from './AmbientPill'
import { NotifyPrompt } from './NotifyPrompt'
import type { PhaseProps } from './context'
import { PersonRow } from './People'

/** Antes de começar: cada pessoa escreve a tarefa, a admin acerta meta, ritmo e controle. */
export function LobbyPhase({ view, send, offline, onMember, shareUrl, notify, onToggleNotify, ambient, onAmbient }: PhaseProps) {
  const t = useT()
  const { state, me, rhythm, admin, iAmController, iControlTimer } = view
  const [copied, copy] = useCopied()
  const goal = useDraft(state.goal, (text) => send({ type: 'set_goal', text }))
  const task = useDraft(me.task, (text) => send({ type: 'set_task', text }))

  const alone = state.members.length === 1
  const ready = state.members.filter((member) => member.task).length
  const info = t.lobby.info(t.home.sessionName[state.rhythm], state.cycle, rhythm.cycles)
  const canShare = typeof navigator.share === 'function'

  // O ritmo de demonstração só aparece se a sala já foi criada com ele.
  const rhythms: RhythmId[] = state.rhythm === 'demo' ? [...PUBLIC_RHYTHMS, 'demo'] : PUBLIC_RHYTHMS

  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
      <Card padding="lg">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Chip tone="tomato" dot="tomato" size="md">
            {t.room.phase.lobby}
          </Chip>
          <p className="text-xs font-bold">{info}</p>
        </div>

        {alone && (
          <div className="mt-5 rounded-lg bg-mist p-4">
            <p className="title text-base">{t.lobby.inviteTitle}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <p className="flex h-10 min-w-0 flex-1 basis-40 items-center truncate rounded-md border border-line bg-surface px-3 text-sm text-ink-soft">
                <span className="truncate">{shareUrl.replace(/^https?:\/\//, '')}</span>
              </p>
              {/* No celular, o link fica numa linha e os dois botões dividem a de baixo. O texto curto
                  ("Copiar") cabe ao lado de "Compartilhar"; o nome completo vai para o leitor de tela.
                  Numa tela estreita demais, o segundo botão desce, como antes. */}
              <div className="flex flex-wrap gap-2 max-sm:w-full">
                <Button
                  variant="primary"
                  className="max-sm:flex-1 max-sm:gap-1.5 max-sm:px-2.5"
                  aria-label={copied ? t.common.copied : t.common.copyLink}
                  onClick={() => copy(shareUrl)}
                  icon={copied ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
                >
                  {copied ? t.lobby.copiedShort : t.lobby.copy}
                </Button>
                {canShare && (
                  <Button
                    variant="outline"
                    className="max-sm:flex-1 max-sm:gap-1.5 max-sm:px-2.5"
                    icon={<Share2 className="size-4" aria-hidden="true" />}
                    onClick={() => {
                      void navigator.share({ text: t.common.shareText(state.name), url: shareUrl }).catch(() => {})
                    }}
                  >
                    {t.common.share}
                  </Button>
                )}
              </div>
            </div>
          </div>
        )}

        <div className="my-6 border-t border-line" />
        <Clock
          value={formatClock(rhythm.focusMs)}
          aria-label={shortDuration(rhythm.focusMs, t)}
          className="text-[clamp(4.5rem,18vw,8rem)]"
        />
        <p className="mt-3 text-center text-sm text-ink-soft">
          {t.lobby.clockNote(state.cycle, rhythm.cycles, shortDuration(view.nextBreakMs, t))}
        </p>
        <div className="my-6 border-t border-line" />

        <div className="grid grid-cols-1 gap-5">
          {iAmController ? (
            <TextField
              label={t.lobby.goalLabel}
              size="lg"
              maxLength={MAX_GOAL_LENGTH}
              placeholder={t.lobby.goalPlaceholder}
              disabled={offline}
              {...goal}
            />
          ) : (
            <div>
              <p className="mb-1.5 text-sm font-bold">{t.lobby.goalLabel}</p>
              <p className="flex min-h-12 items-center rounded-md border border-line bg-mist px-4 break-words">
                {state.goal || <span className="text-ink-mute">{t.lobby.goalEmpty}</span>}
              </p>
            </div>
          )}
          <TextField
            label={t.lobby.taskLabel}
            size="lg"
            maxLength={MAX_TASK_LENGTH}
            placeholder={t.lobby.taskPlaceholder}
            disabled={offline}
            {...task}
          />
        </div>

        {iControlTimer ? (
          <>
            <Button
              variant="primary"
              size="lg"
              block
              disabled={offline}
              className="mt-6 text-lg"
              icon={<Play className="size-5 fill-current" aria-hidden="true" />}
              onClick={() => send({ type: 'start' })}
            >
              {t.lobby.start}
            </Button>
            <p className="mt-3 text-center text-sm text-ink-soft">
              {alone ? t.lobby.aloneHint : t.lobby.readyCount(ready, state.members.length)}
            </p>
          </>
        ) : (
          <p role="status" className="mt-6 rounded-md bg-mist px-4 py-4 text-center text-sm font-bold text-ink-soft">
            {t.lobby.waitingAdmin(admin?.name ?? t.common.admin)}
          </p>
        )}
        <NotifyPrompt notify={notify} onToggleNotify={onToggleNotify} />
        <div className="mt-3 flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-center text-xs text-ink-soft">
          <span>
            <Headphones className="mr-1.5 inline size-3.5 align-[-2px]" aria-hidden="true" />
            {t.lobby.ambient}
          </span>
          <AmbientPill ambient={ambient} onAmbient={onAmbient} variant="outline" size="sm" className="!min-h-8 !px-3 !text-xs" />
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-6">
        <Card>
          <CardHeader
            title={t.lobby.peopleTitle}
            aside={<Chip tone="tomato">{t.lobby.peopleCount(state.members.length, MAX_MEMBERS)}</Chip>}
          />
          <ul className="grid grid-cols-1 gap-2">
            {state.members.map((member) => (
              <PersonRow
                key={member.id}
                member={member}
                view={view}
                onMember={onMember}
                detail={member.task || <em>{t.room.status.writing}</em>}
                status={
                  !member.connected ? (
                    <Chip dot="neutral">{t.room.status.offline}</Chip>
                  ) : member.task ? (
                    <Chip tone="go" dot="go">
                      {t.room.status.ready}
                    </Chip>
                  ) : (
                    <Chip dot="neutral">{t.room.status.notReady}</Chip>
                  )
                }
              />
            ))}
          </ul>
          <p className="mt-4 border-t border-line pt-4 text-sm text-ink-soft">
            {t.lobby.spotsLeft(MAX_MEMBERS - state.members.length)}
          </p>
        </Card>

        <Card>
          <CardHeader title={t.lobby.rhythmTitle} />
          <Segmented<RhythmId>
            label={t.lobby.rhythmTitle}
            value={state.rhythm}
            readOnly={!iAmController || offline}
            onChange={(next) => send({ type: 'set_rhythm', rhythm: next })}
            options={rhythms.map((id) => ({ value: id, label: t.lobby.rhythmOption[id] }))}
          />
          <p className="mt-3 text-sm text-ink-soft">{t.lobby.rhythmNote(sessionFacts(state.rhythm, t))}</p>
        </Card>

        <Card>
          <CardHeader title={t.lobby.controlTitle} />
          <Segmented<Control>
            label={t.lobby.controlTitle}
            value={state.control}
            readOnly={!iAmController || offline}
            onChange={(next) => send({ type: 'set_control', control: next })}
            options={[
              { value: 'admin', label: iAmController ? t.lobby.onlyMe : t.lobby.onlyAdmin(admin?.name ?? t.common.admin) },
              { value: 'everyone', label: t.lobby.everyone },
            ]}
          />
          <p className="mt-3 text-sm text-ink-soft">
            {state.control === 'everyone'
              ? t.lobby.controlNoteEveryone
              : iAmController
                ? t.lobby.controlNoteAdmin
                : t.lobby.controlNoteParticipant(admin?.name ?? t.common.admin)}
          </p>
        </Card>
      </div>
    </div>
  )
}
