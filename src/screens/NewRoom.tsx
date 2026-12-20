import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'wouter'
import { createRoom } from '../api/client'
import { useI18n } from '../i18n'
import { browserKey, loadProfile, markJoined } from '../room/identity'
import { RoomCreateError, RoomLoading } from './ClosedScreen'

/**
 * `/new`: abre já criando uma sala com o padrão da página inicial (sessão longa) e entra nela.
 * Quem já tem apelido cai direto na sala; quem não tem passa pela antessala para dizer um, e
 * entra como admin do mesmo jeito, porque a sala é da chave deste navegador.
 */
export function NewRoom() {
  const { t, locale } = useI18n()
  const [, navigate] = useLocation()
  const [attempt, setAttempt] = useState(0)
  const [failed, setFailed] = useState(false)
  // Uma sala por tentativa, mesmo com o efeito rodando duas vezes no modo estrito do React.
  const started = useRef(-1)

  useEffect(() => {
    if (started.current === attempt) return
    started.current = attempt
    createRoom({ rhythm: 'long', locale, ownerKey: browserKey(), source: 'new' })
      .then((room) => {
        if (loadProfile()) markJoined(room.slug, true)
        // O /new sai do histórico: voltar da sala não cria outra.
        navigate(`/r/${room.slug}`, { replace: true })
      })
      .catch(() => setFailed(true))
  }, [attempt, locale, navigate])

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
  return <RoomLoading label={t.newRoom.creating} />
}
