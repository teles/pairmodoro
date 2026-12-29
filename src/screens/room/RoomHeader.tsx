import { Check, Copy, LogOut, Pencil, PictureInPicture2 } from 'lucide-react'
import type { MouseEvent } from 'react'
import { Link } from 'wouter'
import { Button, cx, Logo } from '../../design'
import { useT } from '../../i18n'
import { useCopied, useTomatoFocus } from '../../room/hooks'
import type { AmbientSettings } from '../../room/ambient'
import type { NotifyStatus } from '../../room/notify'
import type { RoomView } from '../../room/view'
import { SettingsMenu } from './SettingsMenu'

export interface RoomHeaderProps {
  view: RoomView
  shareUrl: string
  sound: boolean
  notify: NotifyStatus
  ambient: AmbientSettings
  onToggleSound: () => void
  onToggleNotify: () => void
  onAmbient: (next: AmbientSettings) => void
  onLeave: () => void
  /**
   * O clique no logo, que leva à página inicial sem sair da sala (o lugar fica guardado).
   * Quem chama `preventDefault` segura a ida, para perguntar antes.
   */
  onHome?: (event: MouseEvent<HTMLAnchorElement>) => void
  /** Abre o diálogo de mudar o nome da sala. Só para quem decide sobre ela: sem isto, o nome é só texto. */
  onRename?: () => void
  /** Abre a mini janela do timer. Sem ela (navegador sem suporte), o botão some. */
  onMiniWindow?: () => void
}

/** Cabeçalho de dentro da sala: logo (que leva ao início), bolinha de status e nome da sala; link, ajustes e sair. */
export function RoomHeader({ view, shareUrl, onLeave, onHome, onRename, onMiniWindow, ...settings }: RoomHeaderProps) {
  const t = useT()
  const [copied, copy] = useCopied()
  const onTomato = useTomatoFocus(view.state.phase)
  const variant = onTomato ? 'inverse' : 'outline'

  return (
    <header className={cx(!onTomato && 'border-b border-line')}>
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:px-6">
        <Link href="/" aria-label={t.common.home} onClick={onHome} className="shrink-0 rounded-md">
          <Logo tone={onTomato ? 'white' : 'tomato'} compact />
        </Link>
        <span className={cx('h-5 w-px shrink-0', onTomato ? 'bg-white/40' : 'bg-ash')} aria-hidden="true" />
        <p className="flex min-w-0 items-center gap-2">
          <span
            className={cx('size-2 shrink-0 rounded-full', view.state.phase === 'break' ? 'bg-break' : 'bg-[#22c55e]')}
            aria-hidden="true"
          />
          {onRename ? (
            <button
              type="button"
              aria-label={t.room.rename(view.state.name)}
              onClick={onRename}
              className={cx(
                'group -mx-1.5 flex min-w-0 items-center gap-1.5 rounded-md px-1.5 py-1 transition',
                onTomato ? 'text-white hover:bg-white/15' : 'hover:bg-mist',
              )}
            >
              <span className="title truncate text-base sm:text-lg">{view.state.name}</span>
              <Pencil className="size-3.5 shrink-0 opacity-60 transition group-hover:opacity-100" aria-hidden="true" />
            </button>
          ) : (
            <span className={cx('title truncate pr-1.5 text-base sm:text-lg', onTomato && 'text-white')}>{view.state.name}</span>
          )}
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
          {onMiniWindow && (
            <Button
              size="sm"
              variant={variant}
              className="px-2.5"
              onClick={onMiniWindow}
              aria-label={t.room.miniWindow}
              title={t.room.miniWindow}
              icon={<PictureInPicture2 className="size-4" aria-hidden="true" />}
            />
          )}
          <SettingsMenu {...settings} variant={variant} />
          <Button size="sm" variant={variant} className="max-sm:px-2.5" onClick={onLeave} icon={<LogOut className="size-4" aria-hidden="true" />}>
            <span className="max-sm:sr-only">{t.common.leave}</span>
          </Button>
        </div>
      </div>
    </header>
  )
}
