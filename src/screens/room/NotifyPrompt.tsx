import { Bell, BellOff } from 'lucide-react'
import { Button } from '../../design'
import { useT } from '../../i18n'
import type { PhaseProps } from './context'

/** Linha discreta na antessala para ligar os avisos do navegador antes do primeiro foco. */
export function NotifyPrompt({ notify, onToggleNotify }: Pick<PhaseProps, 'notify' | 'onToggleNotify'>) {
  const t = useT()
  if (notify === 'unsupported') return null

  if (notify === 'denied') {
    return (
      <p className="mt-4 text-center text-xs text-ink-soft">
        <BellOff className="mr-1.5 inline size-3.5 align-[-2px]" aria-hidden="true" />
        {t.lobby.notifyDenied}
      </p>
    )
  }

  const on = notify === 'on'
  return (
    <div className="mt-4 flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-center text-xs text-ink-soft">
      <span>
        <Bell className="mr-1.5 inline size-3.5 align-[-2px]" aria-hidden="true" />
        {on ? t.lobby.notifyOnNote : t.lobby.notify}
      </span>
      <Button size="sm" variant="outline" className="!min-h-8 !px-3 !text-xs" onClick={onToggleNotify}>
        {on ? t.lobby.notifyDisable : t.lobby.notifyEnable}
      </Button>
    </div>
  )
}
