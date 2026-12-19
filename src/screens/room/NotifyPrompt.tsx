import { Bell, BellOff, Smartphone } from 'lucide-react'
import { Button } from '../../design'
import { useT } from '../../i18n'
import { useInstall } from '../useInstall'
import type { PhaseProps } from './context'

/** Linha discreta na antessala para ligar os avisos do navegador antes do primeiro foco. */
export function NotifyPrompt({ notify, onToggleNotify }: Pick<PhaseProps, 'notify' | 'onToggleNotify'>) {
  const t = useT()
  const install = useInstall()

  // No iPhone, o Safari só dá avisos ao app instalado: a linha explica e leva aos passos.
  if (notify === 'unsupported' && install.mode === 'ios') {
    return (
      <>
        <p className="mt-4 text-center text-xs text-ink-soft">
          <Smartphone className="mr-1.5 inline size-3.5 align-[-2px]" aria-hidden="true" />
          {t.install.iosNotify}{' '}
          <button type="button" onClick={install.start} className="font-bold text-tomato-ink underline underline-offset-2">
            {t.install.iosHow}
          </button>
        </p>
        {install.guide}
      </>
    )
  }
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
