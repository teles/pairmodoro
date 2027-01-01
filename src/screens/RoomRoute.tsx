import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useLocation } from 'wouter'
import type { RoomPreview } from '@shared/preview'
import { getRoomPreview } from '../api/client'
import { useI18n } from '../i18n'
import { browserKey, hasJoined, loadProfile, markJoined, saveProfile, type Profile } from '../room/identity'
import { useRoomFavicon } from '../room/favicon'
import { recordHabitProgress, takeHabitStart } from '../room/habits'
import { recordFocus } from '../room/history'
import { useRoomPref } from '../room/prefs'
import { useUnloadWarning } from '../room/unload'
import { useWakeLock } from '../room/wakeLock'
import { forgetRoom, rememberRoom } from '../room/recent'
import { tellApp } from '../room/twa'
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
import { ServerClock } from '../room/clock'
import { playCue, setSoundEnabled, soundEnabled, type Cue } from '../room/sound'
import { formatClock } from '../room/time'
import { roomUrl, shortDuration } from '../room/view'
import { canControl, phaseAfter, remainingMs } from '@shared/timer'
import { RHYTHMS, WARNING_MS, type Phase, type RoomState } from '@shared/protocol'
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
  | { kind: 'join'; preview: RoomPreview }
  | { kind: 'full'; preview: RoomPreview }
  | { kind: 'room'; profile: Profile }

const PREVIEW_REFRESH_MS = 8000
/** Longe do fim da fase, o som da virada confere o relógio de novo a cada tanto. */
const EARLY_RECHECK_MS = 30_000
/** Aba que acorda mais atrasada que isto depois da virada não toca: espera a confirmação. */
const EARLY_LATE_MS = 1000
/** Por quanto tempo o som tocado na hora marcada vale pela confirmação do servidor. */
const EARLY_CONFIRM_MS = 10_000

function cueFor(phase: Phase): Cue | null {
  if (phase === 'focus') return 'focus'
  if (phase === 'break') return 'break'
  if (phase === 'ended') return 'end'
  return null
}

/** Tudo o que acontece em `/r/:slug`: prévia, antessala, a sala e os becos sem saída. */
export function RoomRoute({ slug }: { slug: string }) {
  const [, navigate] = useLocation()
  // A prévia vem por HTTP: a ida e volta de cada consulta acerta este relógio.
  const [clock] = useState(() => new ServerClock())
  const [stage, setStage] = useState<Stage>(() => {
    const profile = loadProfile()
    // Quem já entrou nesta aba (ou acabou de criar a sala) volta direto, sem antessala.
    return hasJoined(slug) && profile ? { kind: 'room', profile } : { kind: 'loading' }
  })

  const look = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const sentAt = clock.read()
        const preview = await getRoomPreview(slug, signal)
        if (!preview) {
          forgetRoom(slug)
          tellApp({ type: 'left', slug })
          return setStage({ kind: 'missing' })
        }
        clock.roundTrip(sentAt, clock.read(), preview.now)
        setStage((current) => {
          if (current.kind === 'room' || current.kind === 'kicked') return current
          return preview.full ? { kind: 'full', preview } : { kind: 'join', preview }
        })
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return
        setStage((current) => (current.kind === 'loading' ? { kind: 'error' } : current))
      }
    },
    [slug, clock],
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
      // Quem saiu de vez, foi removido ou achou a sala vazia não vê mais o "Voltar" na página inicial,
      // e o widget do app Android para de acompanhar a sala.
      if (reason === 'left' || reason === 'kicked' || reason === 'not_found') {
        forgetRoom(slug)
        tellApp({ type: 'left', slug })
      }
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
          clock={clock}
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
  clock,
  onJoin,
}: {
  preview: RoomPreview
  clock: ServerClock
  onJoin: (profile: Profile) => void
}) {
  const now = useServerNow(clock, 500)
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
  const { state, status, closedReason } = snapshot
  const now = useServerNow(connection.clock, 250, state?.phaseEndsAt ?? null)
  const [sound, setSound] = useState(soundEnabled)
  const [notify, setNotify] = useState(notifyStatus)
  const [ambient, setAmbient] = useState(loadAmbient)
  const [reactions, setReactions] = useState<ActiveReaction[]>([])

  // A sala entra no topo do "Voltar para a sala" da página inicial, e o widget do app Android
  // passa a acompanhá-la.
  const roomName = state?.name
  const real = !demo
  useEffect(() => {
    if (!roomName || !real) return
    rememberRoom({ slug, name: roomName })
    tellApp({ type: 'room', slug })
  }, [slug, roomName, real])

  useEffect(() => {
    if (status === 'closed' && closedReason) onClosed(closedReason)
  }, [status, closedReason, onClosed])

  // Cada foco que a sala conta para esta pessoa entra no histórico dela e, se esta for a sala
  // de um hábito, no hábito. Os dois ficam só neste navegador.
  const you = snapshot.you
  const focusCount = state?.members.find((member) => member.id === you)?.focusCount
  const focusMs = state ? RHYTHMS[state.rhythm].focusMs : 0
  useEffect(() => {
    if (!you || focusCount === undefined || !real) return
    // O dia do histórico sai do relógio já acertado com o servidor, não do relógio local, que
    // pode estar torto e creditar o foco no dia errado perto da meia-noite.
    const at = connection.clock.now()
    recordHabitProgress(slug, you, focusCount, at)
    recordFocus(slug, you, focusCount, focusMs, at)
  }, [slug, you, focusCount, focusMs, real, connection])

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

  // Preferências de Ajustes. A tela fica ligada enquanto a sessão roda, foco e pausas: se o
  // celular dormisse na pausa, o sinal do foco seguinte não tocaria. A pergunta antes de fechar
  // a aba vale só no foco.
  const [keepAwake] = useRoomPref('keepAwake')
  const [confirmLeave] = useRoomPref('confirmLeave')
  useWakeLock(keepAwake && (phase === 'focus' || phase === 'break'))
  useUnloadWarning(confirmLeave && phase === 'focus')

  // Com os avisos ligados, o servidor também avisa com a aba fechada, até a sessão acabar.
  // Na rodada seguinte (a sala volta de "encerrada"), o pedido é feito de novo.
  const ended = state?.phase === 'ended'
  useEffect(() => {
    if (notify === 'on' && you && !ended && real) void followRoom(slug, you, locale)
  }, [slug, you, notify, ended, locale, real])

  // Som e aviso nas viradas de fase. A primeira fase vista ao entrar não toca nada.
  const seen = useRef<string | null>(null)
  // O som que já tocou na hora marcada, antes de o servidor confirmar a fase (ver abaixo).
  const early = useRef<{ mark: string; at: number } | null>(null)
  useEffect(() => {
    if (!phase || !state) return
    const mark = `${phase}:${cycle}`
    const before = seen.current
    seen.current = mark
    const played = early.current
    early.current = null
    if (before === null || before === mark) return
    const confirmed =
      played !== null && played.mark === mark && connection.clock.read() - played.at < EARLY_CONFIRM_MS
    const cue = cueFor(phase)
    if (sound && cue && !confirmed) playCue(cue)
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

  // O som da virada toca na hora marcada pelo relógio acertado, sem esperar o estado novo
  // chegar: assim soa junto para todo mundo, seja qual for a rede de cada um. Quando o servidor
  // confirma a fase, o som não se repete. O aviso e a tela mudam só com a confirmação.
  const endsAt = state?.phaseEndsAt ?? null
  const after = state ? phaseAfter(state) : null
  const afterPhase = after?.phase ?? null
  const afterMark = after ? `${after.phase}:${after.cycle}` : null
  const open = status === 'open'
  useEffect(() => {
    if (!sound || !open || endsAt === null || !afterPhase || !afterMark) return
    const from = `${phase}:${cycle}`
    let timer: ReturnType<typeof setTimeout> | null = null
    const wait = () => {
      const left = endsAt - connection.clock.now()
      // Longe da virada, confere de novo depois: o relógio pode ser acertado no caminho.
      if (left > 0) {
        timer = setTimeout(wait, Math.min(left, EARLY_RECHECK_MS))
        return
      }
      // Aba que acordou bem depois da virada, ou fase que o servidor já virou: a confirmação cuida.
      if (left < -EARLY_LATE_MS || seen.current !== from) return
      early.current = { mark: afterMark, at: connection.clock.read() }
      const cue = cueFor(afterPhase)
      if (cue) playCue(cue)
    }
    wait()
    return () => {
      if (timer) clearTimeout(timer)
    }
  }, [endsAt, phase, cycle, afterPhase, afterMark, sound, open, connection])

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
