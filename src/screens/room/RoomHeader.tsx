import { Bell, BellOff, Check, Copy, LogOut, Volume2, VolumeX } from 'lucide-react'
import { Button, cx, Logo } from '../../design'
import { useT } from '../../i18n'
import { useCopied, useTomatoFocus } from '../../room/hooks'
import type { NotifyStatus } from '../../room/notify'
import type { RoomView } from '../../room/view'

export interface RoomHeaderProps {
  view: RoomView
  shareUrl: string
  sound: boolean
  notify: NotifyStatus
  onToggleSound: () => void
  onToggleNotify: () => void
  onLeave: () => void
}

/** Cabeçalho de dentro da sala: logo, bolinha de status e nome da sala; link, som, avisos e sair. */
export function RoomHeader({ view, shareUrl, sound, notify, onToggleSound, onToggleNotify, onLeave }: RoomHeaderProps) {
  const t = useT()
  const [copied, copy] = useCopied()
  const onTomato = useTomatoFocus(view.state.phase)
  const variant = onTomato ? 'inverse' : 'outline'
  const SoundIcon = sound ? Volume2 : VolumeX
  const notifyOn = notify === 'on'
  const NotifyIcon = notifyOn ? Bell : BellOff

  return (
    <header className={cx(!onTomato && 'border-b border-line')}>
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:px-6">
        <Logo tone={onTomato ? 'white' : 'tomato'} compact />
        <span className={cx('h-5 w-px shrink-0', onTomato ? 'bg-white/40' : 'bg-ash')} aria-hidden="true" />
        <p className="flex min-w-0 items-center gap-2">
          <span
            className={cx('size-2 shrink-0 rounded-full', view.state.phase === 'break' ? 'bg-break' : 'bg-[#22c55e]')}
            aria-hidden="true"
          />
          <span className={cx('title truncate pr-1.5 text-base sm:text-lg', onTomato && 'text-white')}>{view.state.name}</span>
        </p>
        <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
          <Button
            size="sm"
            className="max-sm:px-2.5"
            variant={onTomato ? 'inverse' : 'soft'}
            onClick={() => copy(shareUrl)}
            icon={copied ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
          >
            <span className="max-md:sr-only">{copied ? t.common.copied : t.common.copyLink}</span>
          </Button>
          <Button
            size="sm"
            className="max-sm:px-2.5"
            variant={variant}
            aria-pressed={sound}
            onClick={onToggleSound}
            icon={<SoundIcon className="size-4" aria-hidden="true" />}
          >
            <span className="max-md:sr-only">{sound ? t.common.soundOn : t.common.soundOff}</span>
          </Button>
          {notify !== 'unsupported' && (
            <Button
              size="sm"
              className="max-sm:px-2.5"
              variant={variant}
              aria-pressed={notifyOn}
              title={notify === 'denied' ? t.lobby.notifyDenied : undefined}
              onClick={onToggleNotify}
              icon={<NotifyIcon className="size-4" aria-hidden="true" />}
            >
              <span className="max-md:sr-only">{notifyOn ? t.common.notifyOn : t.common.notifyOff}</span>
            </Button>
          )}
          <Button size="sm" variant={variant} className="max-sm:px-2.5" onClick={onLeave} icon={<LogOut className="size-4" aria-hidden="true" />}>
            <span className="max-sm:sr-only">{t.common.leave}</span>
          </Button>
        </div>
      </div>
    </header>
  )
}
