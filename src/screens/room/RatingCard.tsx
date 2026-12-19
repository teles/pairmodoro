import { Check, HeartHandshake, Lock } from 'lucide-react'
import { useId, useState } from 'react'
import { RATING_REASONS, SCORES, type RatingReason, type RoomEvent, type Score } from '@shared/protocol'
import { Button, Card, cx } from '../../design'
import { useT } from '../../i18n'
import type { Member } from '@shared/protocol'

interface RatingCardProps {
  me: Member
  send: (event: RoomEvent) => void
  offline: boolean
}

/**
 * Nota da sessão, dada por cada pessoa na tela final: um toque na nota e, se quiser,
 * o que pesou. A nota não volta no estado da sala, então ninguém vê a dos outros.
 */
export function RatingCard({ me, send, offline }: RatingCardProps) {
  const t = useT()
  const questionId = useId()
  // A nota escolhida só fica neste navegador, para marcar o botão enquanto a pessoa responde.
  const [score, setScore] = useState<Score | null>(null)
  const [reasons, setReasons] = useState<RatingReason[]>([])
  const step = me.feedback ?? null

  if (step === 'done') {
    return (
      <Card role="status" className="mt-6 flex items-center gap-3 !py-4">
        <HeartHandshake className="size-5 shrink-0 text-tomato" aria-hidden="true" />
        <p className="text-sm font-bold">{t.ended.rateThanks}</p>
      </Card>
    )
  }

  const rate = (value: Score) => {
    setScore(value)
    send({ type: 'rate', score: value })
  }
  const toggle = (reason: RatingReason) =>
    setReasons((current) => (current.includes(reason) ? current.filter((item) => item !== reason) : [...current, reason]))

  return (
    <Card className="mt-6">
      <h2 id={questionId} className="text-lg font-extrabold">
        {t.ended.rateQuestion}
      </h2>
      <div role="group" aria-labelledby={questionId} className="mt-3 grid grid-cols-5 gap-2">
        {SCORES.map((value) => {
          const selected = score === value
          return (
            <button
              key={value}
              type="button"
              aria-label={t.ended.rateScore(value)}
              aria-pressed={step === null ? undefined : selected}
              disabled={offline || step !== null}
              onClick={() => rate(value)}
              className={cx(
                'digits flex h-12 items-center justify-center rounded-xl border-2 text-xl transition',
                selected
                  ? 'border-tomato-strong bg-tomato-strong text-white'
                  : 'border-line bg-mist enabled:hover:border-tomato enabled:hover:bg-tomato-tint',
                step !== null && !selected && 'opacity-50',
              )}
            >
              {value}
            </button>
          )
        })}
      </div>
      <div aria-hidden="true" className="mt-1.5 flex justify-between text-xs font-bold text-ink-soft">
        <span>{t.ended.rateLow}</span>
        <span>{t.ended.rateHigh}</span>
      </div>

      {step === 'rated' && (
        <div className="mt-5 border-t border-line pt-5">
          <h3 className="text-sm font-bold">{t.ended.reasonsQuestion}</h3>
          <div role="group" aria-label={t.ended.reasonsQuestion} className="mt-3 flex flex-wrap gap-2">
            {RATING_REASONS.map((reason) => {
              const selected = reasons.includes(reason)
              return (
                <button
                  key={reason}
                  type="button"
                  aria-pressed={selected}
                  disabled={offline}
                  onClick={() => toggle(reason)}
                  className={cx(
                    'flex min-h-11 items-center gap-1.5 rounded-full border-2 px-4 text-sm font-bold transition',
                    selected ? 'border-tomato bg-tomato-tint text-tomato-ink' : 'border-line bg-surface hover:bg-mist',
                  )}
                >
                  {selected && <Check className="size-4" aria-hidden="true" />}
                  {t.ended.reasons[reason]}
                </button>
              )
            })}
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button
              variant="soft"
              disabled={offline || reasons.length === 0}
              onClick={() => send({ type: 'rate_reasons', reasons })}
            >
              {t.ended.reasonsSend}
            </Button>
            <Button variant="outline" disabled={offline} onClick={() => send({ type: 'rate_reasons', reasons: [] })}>
              {t.ended.reasonsSkip}
            </Button>
          </div>
        </div>
      )}

      <p className="mt-4 flex items-center gap-2 text-sm text-ink-soft">
        <Lock className="size-4 shrink-0 text-tomato" aria-hidden="true" />
        {t.ended.ratePrivate}
      </p>
    </Card>
  )
}
