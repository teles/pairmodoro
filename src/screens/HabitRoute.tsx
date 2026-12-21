import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'wouter'
import { useI18n } from '../i18n'
import { openHabitRoom } from '../room/habitRoom'
import { loadHabits } from '../room/habits'
import { RoomCreateError, RoomLoading } from './ClosedScreen'

/**
 * `/h/:id`: aonde o clique no lembrete de um hábito leva. Abre a sala fixa do hábito, ou cria
 * outra se ela expirou, como o botão do cartão. Hábito que não está neste navegador (apagado,
 * ou o aviso aberto em outro aparelho) cai na página inicial.
 */
export function HabitRoute({ id, demoRhythm = false }: { id: string; demoRhythm?: boolean }) {
  const { t, locale } = useI18n()
  const [, navigate] = useLocation()
  const [attempt, setAttempt] = useState(0)
  const [failed, setFailed] = useState(false)
  // Uma abertura por tentativa, mesmo com o efeito rodando duas vezes no modo estrito do React.
  const started = useRef(-1)

  useEffect(() => {
    if (started.current === attempt) return
    started.current = attempt
    const habit = loadHabits().find((item) => item.id === id)
    // O /h/ sai do histórico: voltar da sala não abre a sala de novo.
    if (!habit) return navigate('/', { replace: true })
    openHabitRoom(habit, { locale, demo: demoRhythm })
      .then((slug) => navigate(`/r/${slug}`, { replace: true }))
      .catch(() => setFailed(true))
  }, [attempt, id, locale, demoRhythm, navigate])

  if (failed) {
    return (
      <RoomCreateError
        onRetry={() => {
          setFailed(false)
          setAttempt((current) => current + 1)
        }}
      />
    )
  }
  return <RoomLoading label={t.habits.starting} />
}
