import type { RoomState } from '@shared/protocol'
import { phaseDurationMs } from '@shared/timer'
import { Avatar, Card, Tomato } from '../../design'
import { useT } from '../../i18n'
import { progress } from '../../room/time'
import type { RoomView } from '../../room/view'

/** Tomates desenhados na cesta do foco: o resto fica no número ao lado. */
const BASKET_ROW = 7
/** Tomates desenhados no fim da sessão, antes do "+N". */
const ROUND_GRID = 20

/**
 * A cesta da sala durante o foco, discreta, embaixo de quem está na sala: o que a sala já
 * colheu e o tomate deste foco, que amadurece com o relógio.
 */
export function Basket({ view }: { view: RoomView }) {
  const t = useT()
  const { state, me, remaining } = view
  const total = state.harvest ?? 0
  const ripeness = progress(remaining, phaseDurationMs(state))
  return (
    <section className="mt-4 rounded-md border border-line bg-fog px-3 py-3" aria-label={t.harvest.basketTitle}>
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-bold">{t.harvest.basketTitle}</h3>
        <span className="text-xs font-bold text-ink-soft">{t.harvest.basketCount(total)}</span>
      </div>
      <p className="sr-only">{t.harvest.basketLabel(total)}</p>
      <div aria-hidden="true" className="mt-2 flex flex-wrap items-center gap-1.5">
        {Array.from({ length: Math.min(total, BASKET_ROW) }, (_, index) => (
          <Tomato key={index} className="size-5" />
        ))}
        <Tomato ripeness={ripeness} className="size-5" />
      </div>
      <p className="mt-2 text-xs text-ink-soft">{me.lateForFocus ? t.harvest.late : t.harvest.ripening}</p>
    </section>
  )
}

/** Na pausa: quem colheu o tomate do foco que acabou de terminar. Some se ninguém colheu. */
export function CycleHarvest({ state }: { state: RoomState }) {
  const t = useT()
  const harvest = state.lastHarvest
  if (!harvest || harvest.pickers.length === 0) return null
  const names = harvest.pickers.map((picker) => picker.name).join(', ')
  const total = state.harvest ?? harvest.pickers.length
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <ul className="flex flex-wrap gap-2" aria-label={t.harvest.pickedBy(names)}>
          {harvest.pickers.map((picker) => (
            <li key={picker.id} className="relative" title={picker.name}>
              <Tomato className="size-10" />
              <Avatar
                name={picker.name}
                color={picker.color}
                size="sm"
                ring
                className="absolute -right-1 -bottom-1 !size-5 !text-[10px]"
              />
            </li>
          ))}
        </ul>
        <div className="min-w-0">
          <h2 className="text-lg font-extrabold">{t.harvest.cycle(harvest.cycle, harvest.pickers.length)}</h2>
          <p className="mt-0.5 text-sm text-ink-soft">
            {harvest.everyone && <strong className="font-bold text-go-ink">{t.harvest.everyone} · </strong>}
            {t.harvest.basketTotal(total)}
          </p>
        </div>
      </div>
    </Card>
  )
}

/** No fim da sessão: quantos tomates a rodada colheu. Some se não colheu nenhum. */
export function RoundHarvest({ state, className }: { state: RoomState; className?: string }) {
  const t = useT()
  const round = state.roundHarvest ?? 0
  if (round === 0) return null
  const drawn = Math.min(round, ROUND_GRID)
  return (
    <Card className={className}>
      <h2 className="title text-xl">{t.harvest.round(round)}</h2>
      <p className="mt-1 text-sm text-ink-soft">{t.harvest.roundNote}</p>
      <div aria-hidden="true" className="mt-4 flex flex-wrap items-center gap-2">
        {Array.from({ length: drawn }, (_, index) => (
          <Tomato key={index} className="size-7" />
        ))}
        {round > drawn && <span className="text-sm font-bold text-ink-soft">{t.harvest.more(round - drawn)}</span>}
      </div>
    </Card>
  )
}
