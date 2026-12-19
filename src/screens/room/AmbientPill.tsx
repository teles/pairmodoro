import { Volume2, VolumeX } from 'lucide-react'
import type { ComponentProps } from 'react'
import { Button, cx } from '../../design'
import { useT } from '../../i18n'
import type { PhaseProps } from './context'

type ButtonProps = ComponentProps<typeof Button>

/**
 * Liga e desliga o som ambiente com o último som escolhido. Vale só para quem clica, então
 * funciona mesmo sem conexão. Os outros sons e o volume ficam em Ajustes.
 */
export function AmbientPill({
  ambient,
  onAmbient,
  variant,
  size,
  className,
}: Pick<PhaseProps, 'ambient' | 'onAmbient'> & Pick<ButtonProps, 'variant' | 'size' | 'className'>) {
  const t = useT()
  const name = t.settings.ambientOption[ambient.kind]
  const Icon = ambient.on ? Volume2 : VolumeX
  return (
    <Button
      variant={variant}
      size={size}
      aria-pressed={ambient.on}
      aria-label={t.focus.ambientToggle(name)}
      className={cx(className, ambient.on && 'ring-2 ring-ink')}
      icon={<Icon className="size-4" aria-hidden="true" />}
      onClick={() => onAmbient({ ...ambient, on: !ambient.on })}
    >
      {name}
    </Button>
  )
}
