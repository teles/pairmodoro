import { FlaskConical } from 'lucide-react'
import { useState } from 'react'
import { useT } from '../i18n'
import { botsEnabled, setBotsEnabled } from './bots'

/** Lembrete de que os dados são simulados, com o interruptor dos colegas de mentira. */
export default function DemoBar() {
  const t = useT()
  const [bots, setBots] = useState(botsEnabled)
  return (
    <aside className="flex items-center justify-center gap-3 bg-charcoal px-4 py-1.5 text-xs font-semibold text-white">
      <FlaskConical className="size-4 shrink-0" aria-hidden="true" />
      <span className="truncate">{t.demo.label}</span>
      <label className="flex shrink-0 cursor-pointer items-center gap-2 rounded-full bg-white/15 px-3 py-1">
        <input
          type="checkbox"
          checked={bots}
          onChange={(event) => {
            setBotsEnabled(event.target.checked)
            setBots(event.target.checked)
          }}
          className="size-3.5 accent-tomato"
        />
        {t.demo.bots}
      </label>
    </aside>
  )
}
