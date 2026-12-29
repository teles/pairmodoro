import { LoaderCircle, TimerReset, WifiOff } from 'lucide-react'
import { useId, useState, type FormEvent, type MouseEvent, type ReactNode } from 'react'
import { useLocation } from 'wouter'
import { MAX_ROOM_NAME_LENGTH, WARNING_MS, type ErrorCode, type Member, type RoomEvent, type RoomState } from '@shared/protocol'
import { Avatar, Button, cx, Dialog, Notice, TextField } from '../../design'
import { useT } from '../../i18n'
import { DEFAULT_AMBIENT, type AmbientSettings } from '../../room/ambient'
import type { NotifyStatus } from '../../room/notify'
import { useScrollTopOnPhaseChange, useTomatoFocus } from '../../room/hooks'
import { useRoomPref } from '../../room/prefs'
import { buildView, shortDuration, type RoomView } from '../../room/view'
import { BreakPhase } from './BreakPhase'
import type { ActiveReaction, PhaseProps } from './context'
import { EndedPhase } from './EndedPhase'
import { FocusPhase } from './FocusPhase'
import { LobbyPhase } from './LobbyPhase'
import { useMiniWindow } from '../../room/pip'
import { MiniWindowPortal } from './MiniWindow'
import { RoomHeader } from './RoomHeader'

export interface RoomScreenProps {
  state: RoomState
  /** Id público de quem está olhando. */
  you: string
  /** Relógio do servidor. */
  now: number
  /** Conexão caiu e está sendo refeita. */
  reconnecting?: boolean
  lastError?: ErrorCode | null
  reactions?: ActiveReaction[]
  sound?: boolean
  notify?: NotifyStatus
  ambient?: AmbientSettings
  shareUrl: string
  send: (event: RoomEvent) => void
  onLeave: (successorId?: string) => void
  onToggleSound?: () => void
  onToggleNotify?: () => void
  onAmbient?: (next: AmbientSettings) => void
  /** Faixa acima do cabeçalho (a da demonstração). */
  banner?: ReactNode
  /** Cartão-guia da demonstração, embaixo do relógio. */
  guide?: ReactNode
  /** Cartão do fim da demonstração. */
  finale?: ReactNode
}

/**
 * A sala, em qualquer fase. É um componente "puro": recebe o estado que veio
 * do servidor e devolve eventos por `send`. Quem cuida da conexão é `RoomRoute`.
 */
export function RoomScreen({
  state,
  you,
  now,
  reconnecting = false,
  lastError = null,
  reactions = [],
  sound = true,
  notify = 'off',
  ambient = DEFAULT_AMBIENT,
  shareUrl,
  send,
  onLeave,
  onToggleSound = () => {},
  onToggleNotify = () => {},
  onAmbient = () => {},
  banner,
  guide,
  finale,
}: RoomScreenProps) {
  const t = useT()
  const [managing, setManaging] = useState<string | null>(null)
  const [removing, setRemoving] = useState<string | null>(null)
  const [leaving, setLeaving] = useState(false)
  const [ending, setEnding] = useState(false)
  const [successor, setSuccessor] = useState<string | null>(null)
  const [renaming, setRenaming] = useState(false)
  // Saída que ficou esperando a confirmação: para onde ia e quanto faltava do foco na hora do clique.
  const [exit, setExit] = useState<{ to: 'leave' | 'home'; left: number } | null>(null)
  const [confirmLeave] = useRoomPref('confirmLeave')
  const [, navigate] = useLocation()

  const onTomato = useTomatoFocus(state.phase)
  useScrollTopOnPhaseChange(state.phase)
  const mini = useMiniWindow(state.name)
  const view = buildView(state, you, now)
  if (!view) return null

  const others = state.members.filter((member) => member.id !== you)
  const managed = state.members.find((member) => member.id === managing)
  const removed = state.members.find((member) => member.id === removing)
  const chosen = others.find((member) => member.id === successor) ?? others[0]

  const leaveNow = () => {
    // Só a admin de verdade escolhe quem fica com a sala; os outros simplesmente saem.
    if (state.adminId === you && others.length > 0) setLeaving(true)
    else onLeave()
  }

  // Com "Confirmar antes de sair" ligado, o foco pede um segundo clique para ir embora.
  const guarded = confirmLeave && state.phase === 'focus'
  const leave = () => {
    if (guarded) setExit({ to: 'leave', left: view.remaining })
    else leaveNow()
  }
  // O logo leva à página inicial sem sair da sala: a conexão fecha, mas o lugar fica guardado.
  const home = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!guarded) return
    event.preventDefault()
    setExit({ to: 'home', left: view.remaining })
  }
  const exitAnyway = () => {
    const to = exit?.to
    setExit(null)
    if (to === 'home') navigate('/')
    else if (to === 'leave') leaveNow()
  }

  const phase: PhaseProps = {
    view,
    send,
    offline: reconnecting,
    reactions,
    shareUrl,
    notify,
    onToggleNotify,
    ambient,
    onAmbient,
    onMember: (member: Member) => setManaging(member.id),
    onEnd: () => setEnding(true),
    guide,
    finale,
  }

  return (
    <div className={cx('flex min-h-dvh flex-col', onTomato && 'on-tomato bg-tomato text-white')}>
      {banner}
      <RoomHeader
        view={view}
        shareUrl={shareUrl}
        sound={sound}
        notify={notify}
        ambient={ambient}
        onToggleSound={onToggleSound}
        onToggleNotify={onToggleNotify}
        onAmbient={onAmbient}
        onLeave={leave}
        onHome={home}
        onRename={view.iAmController && !reconnecting ? () => setRenaming(true) : undefined}
        onMiniWindow={mini.supported ? () => void mini.open() : undefined}
      />
      {mini.pip && <MiniWindowPortal pip={mini.pip} view={view} send={send} offline={reconnecting} />}

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-4 pb-12 sm:px-6 sm:pt-6">
        <Notices view={view} send={send} reconnecting={reconnecting} lastError={lastError} />
        {state.phase === 'lobby' && <LobbyPhase {...phase} />}
        {state.phase === 'focus' && <FocusPhase {...phase} />}
        {state.phase === 'break' && <BreakPhase {...phase} />}
        {state.phase === 'ended' && <EndedPhase {...phase} />}
      </main>

      <Dialog
        open={Boolean(managed) && !removed}
        onClose={() => setManaging(null)}
        title={managed?.name ?? ''}
        actions={<Button onClick={() => setManaging(null)}>{t.common.close}</Button>}
      >
        {managed && (
          <div className="grid gap-2">
            {state.adminId === you && (
              <Button
                variant="outline"
                block
                onClick={() => {
                  send({ type: 'transfer_admin', memberId: managed.id })
                  setManaging(null)
                }}
              >
                {t.room.member.makeAdmin(managed.name)}
              </Button>
            )}
            <Button variant="soft" block onClick={() => setRemoving(managed.id)}>
              {t.room.member.remove}
            </Button>
          </div>
        )}
      </Dialog>

      <Dialog
        open={Boolean(removed)}
        onClose={() => setRemoving(null)}
        title={removed ? t.room.member.removeTitle(removed.name) : ''}
        actions={
          <>
            <Button onClick={() => setRemoving(null)}>{t.common.cancel}</Button>
            <Button
              variant="primary"
              onClick={() => {
                if (removed) send({ type: 'kick', memberId: removed.id })
                setRemoving(null)
                setManaging(null)
              }}
            >
              {t.room.member.removeConfirm}
            </Button>
          </>
        }
      >
        {t.room.member.removeBody}
      </Dialog>

      <Dialog
        open={leaving}
        onClose={() => setLeaving(false)}
        title={t.room.leaveDialog.title}
        actions={
          <>
            <Button onClick={() => setLeaving(false)}>{t.common.cancel}</Button>
            <Button variant="primary" onClick={() => onLeave(chosen?.id)}>
              {t.room.leaveDialog.confirm}
            </Button>
          </>
        }
      >
        <div role="radiogroup" aria-label={t.room.leaveDialog.title} className="grid gap-2">
          {others.map((member) => {
            const selected = member.id === chosen?.id
            return (
              <label
                key={member.id}
                className={cx(
                  'flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-3 text-sm font-bold text-ink',
                  selected ? 'border-tomato bg-tomato-tint' : 'border-line bg-mist',
                )}
              >
                <Avatar name={member.name} color={member.color} size="sm" />
                <span className="min-w-0 flex-1 truncate">{member.name}</span>
                <input
                  type="radio"
                  name="successor"
                  checked={selected}
                  onChange={() => setSuccessor(member.id)}
                  className="size-4 accent-tomato"
                />
              </label>
            )
          })}
        </div>
        <p className="mt-4">{t.room.leaveDialog.body}</p>
      </Dialog>

      <Dialog open={renaming} onClose={() => setRenaming(false)} title={t.room.renameDialog.title}>
        <RenameForm
          name={state.name}
          onCancel={() => setRenaming(false)}
          onSave={(name) => {
            if (name !== state.name) send({ type: 'set_name', name })
            setRenaming(false)
          }}
        />
      </Dialog>

      {/* Fecha sozinho se o foco acabar com ele aberto: a pergunta já não vale. */}
      <Dialog
        open={exit !== null && guarded}
        onClose={() => setExit(null)}
        title={t.room.exitDialog.title}
        actions={
          <div className="grid w-full gap-2">
            <Button variant="primary" block onClick={() => setExit(null)}>
              {t.room.exitDialog.stay}
            </Button>
            <Button variant="outline" block onClick={exitAnyway}>
              {t.room.exitDialog.leave}
            </Button>
          </div>
        }
      >
        {exit &&
          (exit.to === 'home'
            ? t.room.exitDialog.bodyHome(shortDuration(exit.left, t))
            : t.room.exitDialog.bodyLeave(shortDuration(exit.left, t)))}
      </Dialog>

      <Dialog
        open={ending}
        onClose={() => setEnding(false)}
        title={t.room.endDialog.title}
        actions={
          <>
            <Button onClick={() => setEnding(false)}>{t.common.cancel}</Button>
            <Button
              variant="primary"
              onClick={() => {
                send({ type: 'end' })
                setEnding(false)
              }}
            >
              {t.room.endDialog.confirm}
            </Button>
          </>
        }
      >
        {t.room.endDialog.body}
      </Dialog>
    </div>
  )
}

/**
 * O campo de mudar o nome da sala. Vive dentro do diálogo, que só monta o conteúdo quando
 * abre: cada abertura começa do nome atual.
 */
function RenameForm({ name, onCancel, onSave }: { name: string; onCancel: () => void; onSave: (name: string) => void }) {
  const t = useT()
  const [draft, setDraft] = useState(name)
  const countId = useId()
  const clean = draft.replace(/\s+/g, ' ').trim()

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (clean) onSave(clean)
  }

  return (
    <form onSubmit={submit} noValidate>
      <TextField
        label={t.room.renameDialog.title}
        hideLabel
        tone="outline"
        value={draft}
        maxLength={MAX_ROOM_NAME_LENGTH}
        autoComplete="off"
        autoFocus
        aria-describedby={countId}
        onChange={(event) => setDraft(event.target.value)}
        onFocus={(event) => event.target.select()}
      />
      <p id={countId} className="mt-1.5 text-right text-xs font-semibold">
        {t.room.renameDialog.count(draft.length, MAX_ROOM_NAME_LENGTH)}
      </p>
      <p className="mt-2">{t.room.renameDialog.note}</p>
      <div className="mt-6 flex flex-wrap justify-end gap-2">
        <Button onClick={onCancel}>{t.common.cancel}</Button>
        <Button type="submit" variant="primary" disabled={!clean}>
          {t.room.renameDialog.save}
        </Button>
      </div>
    </form>
  )
}

/** Avisos no topo da sala, do mais urgente para o menos. */
function Notices({
  view,
  send,
  reconnecting,
  lastError,
}: {
  view: RoomView
  send: (event: RoomEvent) => void
  reconnecting: boolean
  lastError: ErrorCode | null
}) {
  const t = useT()
  const { state, me, admin, controller, iControlTimer, rhythm, warning, finalBreak } = view
  const adminOffline = admin && !admin.connected && state.actingAdminId !== null
  const requests = iControlTimer ? state.requests : []
  const items = []

  if (reconnecting) {
    items.push(
      <Notice
        key="reconnecting"
        icon={<LoaderCircle className="size-5 animate-spin text-tomato" aria-hidden="true" />}
        title={t.room.reconnecting}
      />,
    )
  }

  if (adminOffline && admin && controller) {
    items.push(
      <Notice
        key="admin-offline"
        icon={<WifiOff className="size-5 text-ink-soft" aria-hidden="true" />}
        title={
          controller.id === me.id
            ? t.room.adminOfflineYou(admin.name, me.name)
            : t.room.adminOfflineOther(admin.name, controller.name)
        }
      />,
    )
  }

  if (warning) {
    items.push(
      <Notice
        key="warning"
        tone="tomato"
        role="alert"
        // O número fica fixo: quem conta os segundos é o relógio grande, e um aviso que
        // muda a cada segundo seria lido em voz alta sem parar por leitores de tela.
        title={
          finalBreak
            ? t.break.finalWarning(WARNING_MS / 1000)
            : t.break.warning(state.cycle + 1, rhythm.cycles, WARNING_MS / 1000)
        }
        actions={
          iControlTimer && (
            <Button variant="inverse" disabled={reconnecting} onClick={() => send({ type: 'extend' })}>
              {t.break.plus5}
            </Button>
          )
        }
      />,
    )
  }

  for (const request of requests) {
    const author = state.members.find((member) => member.id === request.memberId)
    if (!author) continue
    const isPause = request.kind === 'pause'
    items.push(
      <Notice
        key={request.id}
        role="alert"
        icon={
          isPause ? (
            <Avatar name={author.name} color={author.color} size="sm" />
          ) : (
            <span className="grid size-9 place-items-center rounded-md bg-tomato-tint text-tomato">
              <TimerReset className="size-5" aria-hidden="true" />
            </span>
          )
        }
        title={isPause ? t.focus.pauseRequest(author.name) : t.break.extendRequest(author.name)}
        body={isPause ? undefined : t.break.extendRequestBody}
        actions={
          <>
            <Button
              variant="primary"
              disabled={reconnecting}
              className="!shadow-none"
              onClick={() => send({ type: 'resolve_request', id: request.id, accept: true })}
            >
              {isPause ? t.focus.accept : t.break.give5}
            </Button>
            <Button
              disabled={reconnecting}
              onClick={() => send({ type: 'resolve_request', id: request.id, accept: false })}
            >
              {isPause ? t.focus.notNow : t.break.notNow}
            </Button>
          </>
        }
      />,
    )
  }

  if (lastError) {
    items.push(<Notice key="error" role="alert" title={t.errors[lastError]} />)
  }

  if (items.length === 0) return null
  return <div className="mb-5 grid gap-3">{items}</div>
}
