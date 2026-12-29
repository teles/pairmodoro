import { ArrowRight, Lock } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'wouter'
import { Card, cx } from '../design'
import { useI18n } from '../i18n'
import { dayKey } from '../room/habits'
import {
  HISTORY_WEEKS,
  HISTORY_WEEKS_NARROW,
  historyWeeks,
  lastHistoryDays,
  totalOn,
  useHistory,
  weekTotal,
  type HistoryDay,
} from '../room/history'
import { longDuration } from '../room/view'

/** Âncora do cartão na página inicial: é para onde o "Ver meu histórico" do fim da sessão leva. */
const ANCHOR = 'pomodoros'

/**
 * Do dia sem pomodoro ao dia com quatro ou mais. O tomate entra por cima da cor do cartão,
 * então os tons acompanham o tema claro e o escuro sem cores novas.
 */
const LEVELS = ['bg-ash', 'bg-tomato/40', 'bg-tomato/60', 'bg-tomato/80', 'bg-tomato']

/** "18 de dez.", e com o ano quando não é o de agora. */
function useDates(now: number): (date: number | Date) => string {
  const { locale } = useI18n()
  return useMemo(() => {
    const short = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' })
    const long = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' })
    const year = new Date(now).getFullYear()
    return (date) => (new Date(date).getFullYear() === year ? short : long).format(date)
  }, [locale, now])
}

/** Um dia do histórico: mais tomate quanto mais pomodoros, e o contorno no dia de hoje. */
function Square({ day, title, className }: { day: HistoryDay; title: string; className?: string }) {
  return (
    <span
      title={day.future ? undefined : title}
      className={cx(
        'aspect-square rounded-[4px]',
        day.future ? 'invisible' : LEVELS[day.level],
        day.today && 'ring-2 ring-ink/75 ring-inset',
        className,
      )}
    />
  )
}

/**
 * "Seus pomodoros", na página inicial de quem já usou: quantos a pessoa fez hoje, na semana
 * e desde o começo, e o mapa das últimas semanas. Só aparece depois do primeiro pomodoro.
 */
export function HistoryCard({ className }: { className?: string }) {
  const { t, locale } = useI18n()
  const history = useHistory()
  const [now] = useState(Date.now)
  const dates = useDates(now)
  const has = history.total.count > 0

  // Quem chega pelo "Ver meu histórico" do fim da sessão cai com o cartão à vista.
  useEffect(() => {
    if (has && location.hash === `#${ANCHOR}`) document.getElementById(ANCHOR)?.scrollIntoView?.({ block: 'center' })
  }, [has])

  if (!has) return null

  const today = totalOn(history, dayKey(now))
  const week = weekTotal(history, now, t.habits.weekStart)
  const weeks = historyWeeks(history, now, HISTORY_WEEKS, t.habits.weekStart)
  const letters = new Intl.DateTimeFormat(locale, { weekday: 'narrow' })
  const active = weeks.flat().filter((day) => day.count > 0).length
  const stats = [
    { label: t.history.today, value: today.count, note: t.history.focusTime(longDuration(today.ms, t)) },
    { label: t.history.week, value: week.count, note: t.history.focusTime(longDuration(week.ms, t)) },
    { label: t.history.total, value: history.total.count, note: history.since === null ? '' : t.history.since(dates(history.since)) },
  ]

  return (
    <Card id={ANCHOR} className={cx('scroll-mt-6 lg:!p-7', className)} aria-labelledby="history-title">
      <h2 id="history-title" className="title text-xl lg:text-2xl">
        {t.history.title}
      </h2>

      <div className="mt-4 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between lg:gap-10">
        <dl className="grid grid-cols-3 gap-2 lg:flex lg:gap-12">
          {stats.map((stat) => (
            <div key={stat.label} className="min-w-0 rounded-xl bg-mist px-3 py-2.5 lg:bg-transparent lg:p-0">
              <dt className="text-[0.6875rem] leading-tight font-extrabold tracking-[0.08em] text-ink-soft uppercase">{stat.label}</dt>
              <dd className="mt-1.5">
                <span className="title block text-3xl leading-none lg:text-5xl">{stat.value}</span>
                <span className="mt-1.5 block text-xs text-ink-soft">{stat.note}</span>
              </dd>
            </div>
          ))}
        </dl>

        <div className="w-full lg:w-auto">
          <div className="flex items-stretch gap-1.5">
            {/* A coluna das letras estica até a altura do mapa: as sete linhas dela casam com as dele. */}
            <div aria-hidden="true" className="grid grid-rows-7 gap-1 text-[0.625rem] font-bold text-ink-soft">
              {weeks[0].map((day) => (
                <span key={day.key} className="flex items-center leading-none">
                  {letters.format(day.date)}
                </span>
              ))}
            </div>
            <div
              role="img"
              aria-label={t.history.mapSummary(active)}
              className="grid flex-1 auto-cols-fr grid-flow-col grid-rows-7 gap-1 lg:flex-none lg:auto-cols-[0.875rem]"
            >
              {weeks.map((days, index) =>
                days.map((day) => (
                  <Square
                    key={day.key}
                    day={day}
                    title={t.history.day(dates(day.date), day.count)}
                    // No celular cabem menos semanas: as mais antigas ficam de fora.
                    className={index < HISTORY_WEEKS - HISTORY_WEEKS_NARROW ? 'max-lg:hidden' : undefined}
                  />
                )),
              )}
            </div>
          </div>
          <p aria-hidden="true" className="mt-2 flex items-center justify-end gap-1 text-[0.625rem] font-bold text-ink-soft">
            <span className="mr-0.5">{t.history.less}</span>
            {LEVELS.map((level) => (
              <span key={level} className={cx('size-2.5 rounded-[3px]', level)} />
            ))}
            <span className="ml-0.5">{t.history.more}</span>
          </p>
        </div>
      </div>

      <p className="mt-4 flex items-center gap-2 border-t border-line pt-4 text-xs text-ink-soft">
        <Lock className="size-3.5 shrink-0" aria-hidden="true" />
        {t.history.local}
      </p>
    </Card>
  )
}

/**
 * "Seu dia", no fim da sessão: os pomodoros de hoje e da semana, os últimos sete dias e o
 * caminho para o histórico na página inicial. Sem pomodoro hoje, não aparece.
 */
export function TodayCard({ className }: { className?: string }) {
  const { t } = useI18n()
  const history = useHistory()
  const [now] = useState(Date.now)
  const dates = useDates(now)
  const today = totalOn(history, dayKey(now))
  if (today.count === 0) return null

  const week = weekTotal(history, now, t.habits.weekStart)
  const days = lastHistoryDays(history, now)
  const active = days.filter((day) => day.count > 0).length

  return (
    <Card className={className} aria-labelledby="today-title">
      <h2 id="today-title" className="text-sm font-bold">
        {t.history.todayTitle}
      </h2>
      <div className="mt-2 flex items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="title text-xl">{t.history.todayCount(today.count)}</p>
          <p className="mt-0.5 text-sm text-ink-soft">{t.history.weekCount(week.count)}</p>
        </div>
        <div role="img" aria-label={t.history.lastDays(active)} className="grid shrink-0 grid-cols-7 gap-1">
          {days.map((day) => (
            <Square key={day.key} day={day} title={t.history.day(dates(day.date), day.count)} className="w-4" />
          ))}
        </div>
      </div>
      <p className="mt-4 border-t border-line pt-3">
        <Link href={`/#${ANCHOR}`} className="inline-flex items-center gap-1.5 rounded-md text-sm font-bold text-tomato-ink hover:underline">
          {t.history.open}
          <ArrowRight className="size-4" aria-hidden="true" />
        </Link>
      </p>
    </Card>
  )
}
