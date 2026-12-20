import { Pause, Play } from 'lucide-react'
import { createPortal } from 'react-dom'
import type { RoomEvent } from '@shared/protocol'
import { phaseDurationMs } from '@shared/timer'
import { Clock, cx } from '../../design'
import { useT } from '../../i18n'
import { useTomatoFocus } from '../../room/hooks'
import { formatClock, progress } from '../../room/time'
import type { RoomView } from '../../room/view'

/** O que aparece na mini janela: fase, relógio, ciclo e, para quem mexe no timer, pausar e retomar. */
export function MiniTimer({ view, send, offline }: { view: RoomView; send: (event: RoomEvent) => void; offline: boolean }) {
  const t = useT()
  const { state, rhythm, remaining, iControlTimer } = view
  const onTomato = useTomatoFocus(state.phase)
  const running = state.phase === 'focus' || state.phase === 'break'
  const paused = Boolean(state.paused)
  const done = running ? progress(remaining, phaseDurationMs(state)) : 0
  const tone = state.phase === 'break' ? 'bg-break' : onTomato ? 'bg-white' : 'bg-tomato'

  return (
    <div
      className={cx(
        'flex h-dvh flex-col justify-between overflow-hidden p-4 select-none',
        onTomato ? 'bg-tomato text-white' : state.phase === 'break' ? 'bg-break-soft text-ink' : 'bg-surface text-ink',
      )}
    >
      <div className="flex items-center justify-between gap-3 text-xs font-bold">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className={cx('size-2 shrink-0 rounded-full', paused ? 'bg-current opacity-60' : tone)} aria-hidden="true" />
          <span className="truncate">{paused ? t.room.miniPaused : t.room.phase[state.phase]}</span>
        </span>
        {running && <span className="shrink-0 opacity-80">{t.room.cycleOf(state.cycle, rhythm.cycles)}</span>}
      </div>

      <div className="flex items-center justify-center gap-3">
        {/* Antes de começar, o tamanho do primeiro foco; no fim, zerado. */}
        <Clock
          value={formatClock(running ? remaining : state.phase === 'lobby' ? rhythm.focusMs : 0)}
          className="text-[clamp(2.5rem,22vw,4.5rem)] leading-none"
        />
        {running && state.phase === 'focus' && iControlTimer && (
          <button
            type="button"
            disabled={offline}
            onClick={() => send({ type: paused ? 'resume' : 'pause' })}
            aria-label={paused ? t.focus.resume : t.focus.pauseAll}
            title={paused ? t.focus.resume : t.focus.pauseAll}
            className={cx(
              'grid size-10 shrink-0 place-items-center rounded-full transition disabled:opacity-50',
              onTomato ? 'bg-white/20 hover:bg-white/30' : 'bg-mist hover:bg-ash',
            )}
          >
            {paused ? <Play className="size-5" aria-hidden="true" /> : <Pause className="size-5" aria-hidden="true" />}
          </button>
        )}
      </div>

      <div>
        <p className="truncate text-center text-xs font-semibold opacity-80">{state.name}</p>
        <div className={cx('mt-2 h-1.5 overflow-hidden rounded-full', onTomato ? 'bg-white/25' : 'bg-ash')} aria-hidden="true">
          <div className={cx('h-full rounded-full', tone)} style={{ width: `${Math.round(done * 100)}%` }} />
        </div>
      </div>
    </div>
  )
}

/** Desenha o `MiniTimer` dentro da mini janela, pelo mesmo React da página. */
export function MiniWindowPortal({ pip, ...props }: { pip: Window; view: RoomView; send: (event: RoomEvent) => void; offline: boolean }) {
  return createPortal(<MiniTimer {...props} />, pip.document.body)
}
