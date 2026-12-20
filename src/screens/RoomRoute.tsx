import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useLocation } from 'wouter'
import type { RoomPreview } from '@shared/preview'
import { getRoomPreview } from '../api/client'
import { useI18n } from '../i18n'
import { browserKey, hasJoined, loadProfile, markJoined, saveProfile, type Profile } from '../room/identity'
import { useRoomFavicon } from '../room/favicon'
import { recordHabitProgress, takeHabitStart } from '../room/habits'
import { forgetRoom, rememberRoom } from '../room/recent'
import { useDocumentTitle, useRoom, useServerNow } from '../room/hooks'
import { disableNotify, enableNotify, notifyStatus, showNotice, warmUpNotify } from '../room/notify'
import { followRoom, unfollowRoom } from '../room/push'
import {
  ambientPlaysIn,
  loadAmbient,
  playAmbient,
  saveAmbient,
  stopAmbient,
  warmAmbient,
  type AmbientSettings,
} from '../room/ambient'
import { playCue, setSoundEnabled, soundEnabled } from '../room/sound'
import { formatClock } from '../room/time'
import { roomUrl, shortDuration } from '../room/view'
import { canControl, remainingMs } from '@shared/timer'
import { RHYTHMS, WARNING_MS, type RoomState } from '@shared/protocol'
import type { SocketLike } from '../room/connection'
import { RoomError, RoomFull, RoomKicked, RoomLoading, RoomMissing } from './ClosedScreen'
import { JoinScreen } from './JoinScreen'
import type { ActiveReaction } from './room/context'
import { RoomScreen } from './room/RoomScreen'

type Stage =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'missing' }
  | { kind: 'kicked' }
  | { kind: 'join'; preview: RoomPreview; clockOffset: number }
  | { kind: 'full'; preview: RoomPreview }
  | { kind: 'room'; profile: Profile }

const PREVIEW_REFRESH_MS = 8000

/** Tudo o que acontece em `/r/:slug`: prévia, antessala, a sala e os becos sem saída. */
export function RoomRoute({ slug }: { slug: string }) {
  const [, navigate] = useLocation()
  const [stage, setStage] = useState<Stage>(() => {
    const profile = loadProfile()
    // Quem já entrou nesta aba (ou acabou de criar a sala) volta direto, sem antessala.
    return hasJoined(slug) && profile ? { kind: 'room', profile } : { kind: 'loading' }
  })

  const look = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const preview = await getRoomPreview(slug, signal)
        if (!preview) {
          forgetRoom(slug)
          return setStage({ kind: 'missing' })
        }
        // A diferença entre o relógio do servidor e o daqui é medida quando a prévia chega.
        const clockOffset = preview.now - Date.now()
        setStage((current) => {
          if (current.kind === 'room' || current.kind === 'kicked') return current
          return preview.full ? { kind: 'full', preview } : { kind: 'join', preview, clockOffset }
        })
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return
        setStage((current) => (current.kind === 'loading' ? { kind: 'error' } : current))
      }
    },
    [slug],
  )

  // Fora da sala, a prévia é renovada para a contagem e as vagas não ficarem velhas.
  const watching = stage.kind === 'loading' || stage.kind === 'join' || stage.kind === 'full'
  useEffect(() => {
    if (!watching) return
    const controller = new AbortController()
    // oxlint-disable-next-line react/set-state-in-effect -- busca de dados: o estado só muda quando a resposta chega
    void look(controller.signal)
    const id = setInterval(() => void look(controller.signal), PREVIEW_REFRESH_MS)
    return () => {
      controller.abort()
      clearInterval(id)
    }
  }, [watching, look])

  const closed = useCallback(
    (reason: 'full' | 'not_found' | 'kicked' | 'invalid' | 'left') => {
      markJoined(slug, false)
      // Quem saiu de vez, foi removido ou achou a sala vazia não vê mais o "Voltar" na página inicial.
      if (reason === 'left' || reason === 'kicked' || reason === 'not_found') forgetRoom(slug)
      if (reason === 'left') navigate('/')
      else if (reason === 'kicked') setStage({ kind: 'kicked' })
      else if (reason === 'not_found') setStage({ kind: 'missing' })
      else setStage({ kind: 'loading' })
    },
    [slug, navigate],
  )

  switch (stage.kind) {
    case 'loading':
      return <RoomLoading />
    case 'error':
      return <RoomError onRetry={() => setStage({ kind: 'loading' })} />
    case 'missing':
      return <RoomMissing />
    case 'kicked':
      return <RoomKicked onRejoin={() => setStage({ kind: 'loading' })} />
    case 'full':
      return <RoomFull preview={stage.preview} />
    case 'join':
      return (
        <Antechamber
          preview={stage.preview}
          clockOffset={stage.clockOffset}
          onJoin={(profile) => {
            saveProfile(profile)
            markJoined(slug, true)
            setStage({ kind: 'room', profile })
          }}
        />
      )
    case 'room':
      return <ConnectedRoom slug={slug} profile={stage.profile} onClosed={closed} />
  }
}

function Antechamber({
  preview,
  clockOffset,
  onJoin,
}: {
  preview: RoomPreview
  clockOffset: number
  onJoin: (profile: Profile) => void
}) {
  const now = useServerNow(clockOffset, 500)
  return <JoinScreen preview={preview} now={now} initial={loadProfile()} onJoin={onJoin} />
}

/**
 * A sala da demonstração: roda no navegador e não existe no servidor. Fica de fora tudo o
 * que fala com o servidor ou guarda a sala neste navegador (avisos com a aba fechada,
 * "Voltar para a sala", hábitos).
 */
export interface DemoMode {
  openSocket: (slug: string) => SocketLike
  /** O link que o "Copiar link" copia. */
  shareUrl: string
  /** Faixa acima do cabeçalho. */
  banner: ReactNode
  /** Cartão-guia de cada fase e o cartão do fim. */
  extras: (state: RoomState) => { guide?: ReactNode; finale?: ReactNode }
}

export function ConnectedRoom({
  slug,
  profile,
  onClosed,
  demo,
}: {
  slug: string
  profile: Profile
  onClosed: (reason: 'full' | 'not_found' | 'kicked' | 'invalid' | 'left') => void
  demo?: DemoMode
}) {
  const { t, locale } = useI18n()
  const { snapshot, connection } = useRoom({ slug, key: browserKey(), ...profile, openSocket: demo?.openSocket })
  const now = useServerNow(snapshot.clockOffset)
  const [sound, setSound] = useState(soundEnabled)
  const [notify, setNotify] = useState(notifyStatus)
  const [ambient, setAmbient] = useState(loadAmbient)
  const [reactions, setReactions] = useState<ActiveReaction[]>([])
  const { state, status, closedReason } = snapshot

  // A sala entra no topo do "Voltar para a sala" da página inicial.
  const roomName = state?.name
  const real = !demo
  useEffect(() => {
    if (roomName && real) rememberRoom({ slug, name: roomName })
  }, [slug, roomName, real])

  useEffect(() => {
    if (status === 'closed' && closedReason) onClosed(closedReason)
  }, [status, closedReason, onClosed])

  // Hábitos: cada foco que a sala conta para esta pessoa entra no hábito desta sala, se houver.
  const you = snapshot.you
  const focusCount = state?.members.find((member) => member.id === you)?.focusCount
  useEffect(() => {
    if (you && focusCount !== undefined && real) recordHabitProgress(slug, you, focusCount)
  }, [slug, you, focusCount, real])

  // O "Começar" de um hábito que cai na sessão já encerrada volta a sala para o começo.
  const ready = Boolean(state && you)
  useEffect(() => {
    if (!ready || !state || !you || !real || !takeHabitStart(slug)) return
    if (state.phase === 'ended' && canControl(state, you)) connection.send({ type: 'again' })
    // Só na chegada à sala: o recado vale uma vez.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [ready])

  // Reações passam pela tela e somem: não fazem parte do estado da sala.
  useEffect(() => {
    let next = 0
    return connection.onReaction((event) => {
      const id = (next += 1)
      setReactions((list) => [...list, { id, ...event }])
      setTimeout(() => setReactions((list) => list.filter((item) => item.id !== id)), 2400)
    })
  }, [connection])

  const remaining = state ? remainingMs(state, now) : 0
  const phase = state?.phase
  const cycle = state?.cycle
  const warning = phase === 'break' && remaining <= WARNING_MS

  useEffect(() => warmUpNotify(), [])

  // Com os avisos ligados, o servidor também avisa com a aba fechada, até a sessão acabar.
  // Na rodada seguinte (a sala volta de "encerrada"), o pedido é feito de novo.
  const ended = state?.phase === 'ended'
  useEffect(() => {
    if (notify === 'on' && you && !ended && real) void followRoom(slug, you, locale)
  }, [slug, you, notify, ended, locale, real])

  // Som e aviso nas viradas de fase. A primeira fase vista ao entrar não toca nada.
  const seen = useRef<string | null>(null)
  useEffect(() => {
    if (!phase || !state) return
    const mark = `${phase}:${cycle}`
    const before = seen.current
    seen.current = mark
    if (before === null || before === mark) return
    if (sound) {
      if (phase === 'focus') playCue('focus')
      else if (phase === 'break') playCue('break')
      else if (phase === 'ended') playCue('end')
    }
    const rhythm = RHYTHMS[state.rhythm]
    const room = state.name
    if (phase === 'focus') void showNotice(t.notify.focusTitle, t.notify.focusBody(room, state.cycle, rhythm.cycles))
    else if (phase === 'break' && state.cycle >= rhythm.cycles)
      void showNotice(t.notify.finalBreakTitle, t.notify.finalBreakBody(room, shortDuration(rhythm.finalBreakMs, t)))
    else if (phase === 'break') void showNotice(t.notify.breakTitle, t.notify.breakBody(room, shortDuration(rhythm.breakMs, t)))
    else if (phase === 'ended') void showNotice(t.notify.endedTitle, t.notify.endedBody(room))
    // Só a virada de fase dispara; o resto do estado muda o tempo todo.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, cycle])

  useEffect(() => {
    if (warning && sound) playCue('warning')
  }, [warning, sound])

  // Som ambiente: toca na antessala e no foco, silencia na pausa e no fim, e volta sozinho
  // no foco seguinte. O trecho já é calculado de antemão, para a volta não ter espera.
  const ambientPlays = ambientPlaysIn(phase, ambient.on)
  useEffect(() => {
    if (ambient.on) warmAmbient(ambient.kind)
  }, [ambient.on, ambient.kind])
  useEffect(() => {
    if (ambientPlays) playAmbient(ambient.kind, ambient.volume)
    else stopAmbient()
  }, [ambientPlays, ambient.kind, ambient.volume])
  useEffect(() => () => stopAmbient(0.3), [])

  const changeAmbient = (next: AmbientSettings) => {
    saveAmbient(next)
    setAmbient(next)
  }

  const label =
    !state || phase === 'lobby' || phase === 'ended'
      ? (state?.name ?? 'Pairmodoro')
      : `${formatClock(remaining)} · ${phase === 'focus' ? t.room.phase.focus : t.room.phase.break} · ${state.name}`
  useDocumentTitle(state ? `${label} | Pairmodoro` : 'Pairmodoro')
  // O tomate da aba enche conforme a fase passa: dá para ver o relógio de outra aba.
  useRoomFavicon(state ?? null, now)

  if (!state || !snapshot.you) return <RoomLoading />

  const extras = demo?.extras(state)
  return (
    <RoomScreen
      banner={demo?.banner}
      guide={extras?.guide}
      finale={extras?.finale}
      state={state}
      you={snapshot.you}
      now={now}
      reconnecting={status === 'reconnecting'}
      lastError={snapshot.lastError}
      reactions={reactions}
      sound={sound}
      shareUrl={demo?.shareUrl ?? roomUrl(slug)}
      send={(event) => connection.send(event)}
      onLeave={(successorId) => {
        if (real) void unfollowRoom(slug)
        connection.leave(successorId)
      }}
      onToggleSound={() => {
        setSoundEnabled(!sound)
        setSound(!sound)
      }}
      notify={notify}
      ambient={ambient}
      onAmbient={changeAmbient}
      onToggleNotify={() => {
        if (notify === 'on') {
          setNotify(disableNotify())
          if (real) void unfollowRoom(slug)
        } else void enableNotify().then(setNotify)
      }}
    />
  )
}
