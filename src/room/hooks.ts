import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent } from 'react'
import type { Phase } from '@shared/protocol'
import { usePrefersDark } from '../design/scheme'
import type { ServerClock } from './clock'
import { RoomConnection, type ConnectionOptions, type RoomSnapshot } from './connection'

/** Abre a conexão da sala enquanto o componente estiver na tela. */
export function useRoom(options: ConnectionOptions): {
  snapshot: RoomSnapshot
  connection: RoomConnection
} {
  const { slug, key, name, color, openSocket } = options
  // Criar a instância não abre nada: quem abre e fecha é o efeito abaixo.
  const connection = useMemo(
    () => new RoomConnection({ slug, key, name, color, openSocket }),
    [slug, key, name, color, openSocket],
  )

  useEffect(() => {
    connection.connect()
    return () => connection.dispose()
  }, [connection])

  // A aba que volta pode ter passado um tempo com o computador dormindo: acerta o relógio.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') connection.resync()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [connection])

  const snapshot = useSyncExternalStore(connection.subscribe, connection.getSnapshot)
  return { snapshot, connection }
}

/** Folga depois da virada do segundo, para o arredondamento já cair no número novo. */
const TICK_SLACK_MS = 2

/**
 * Relógio do servidor, atualizado algumas vezes por segundo para o timer andar liso.
 *
 * Com `anchor` (o fim da fase), as atualizações caem nas viradas de segundo da contagem, e não
 * num instante qualquer de cada pessoa: com o relógio acertado, todo mundo vê o número mudar junto.
 */
export function useServerNow(clock: ServerClock, intervalMs = 250, anchor: number | null = null): number {
  const [now, setNow] = useState(() => clock.now())
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null
    const update = () => {
      const current = clock.now()
      setNow(current)
      const wait = anchor === null ? intervalMs : nextTickIn(anchor - current, intervalMs)
      timer = setTimeout(update, wait)
    }
    update()
    return () => {
      if (timer) clearTimeout(timer)
    }
  }, [clock, intervalMs, anchor])
  return now
}

/** Espera até a próxima vez em que o que falta é múltiplo de `intervalMs`, com a folga. */
export function nextTickIn(leftMs: number, intervalMs: number): number {
  const rest = ((leftMs % intervalMs) + intervalMs) % intervalMs
  return rest + TICK_SLACK_MS
}

/**
 * Campo de texto que salva sozinho: manda para a sala um pouco depois de a
 * pessoa parar de digitar, ao sair do campo e no Enter. Enquanto o campo tem
 * foco, o que vem do servidor não sobrescreve o que está sendo digitado.
 */
export function useDraft(serverValue: string, commit: (text: string) => void, delayMs = 700) {
  const [text, setText] = useState(serverValue)
  const [focused, setFocused] = useState(false)
  const [seen, setSeen] = useState(serverValue)
  const sent = useRef(serverValue)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const commitRef = useRef(commit)

  // Valor novo vindo da sala: acompanha, a não ser que a pessoa esteja digitando.
  if (serverValue !== seen) {
    setSeen(serverValue)
    if (!focused) setText(serverValue)
  }

  useEffect(() => {
    commitRef.current = commit
    sent.current = serverValue
  }, [commit, serverValue])

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    [],
  )

  const flush = useCallback((value: string) => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    const clean = value.replace(/\s+/g, ' ').trim()
    if (clean === sent.current) return false
    sent.current = clean
    commitRef.current(clean)
    return true
  }, [])

  return {
    value: text,
    onChange: (event: { target: { value: string } }) => {
      const value = event.target.value
      setText(value)
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(() => flush(value), delayMs)
    },
    onFocus: () => setFocused(true),
    onBlur: () => {
      // Nada a mandar: volta a mostrar o que a sala tem.
      if (!flush(text)) setText(serverValue)
      setFocused(false)
    },
    onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => {
      if (event.key !== 'Enter') return
      flush(text)
      event.currentTarget.blur()
    },
  }
}

/** Texto "copiado" que volta ao normal sozinho. */
export function useCopied(resetMs = 2000): [boolean, (text: string) => Promise<void>] {
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    [],
  )
  const copy = useCallback(
    async (text: string) => {
      try {
        await navigator.clipboard.writeText(text)
      } catch {
        return
      }
      setCopied(true)
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(() => setCopied(false), resetMs)
    },
    [resetMs],
  )
  return [copied, copy]
}

export function useDocumentTitle(title: string): void {
  useEffect(() => {
    const before = document.title
    document.title = title
    return () => {
      document.title = before
    }
  }, [title])
}

/**
 * A tela de foco é toda tomate no modo claro. No escuro, o fundo fica escuro e o tomate
 * vai só para o anel do relógio: 25 minutos de vermelho vivo iluminariam o quarto.
 */
export function useTomatoFocus(phase: Phase): boolean {
  const dark = usePrefersDark()
  return phase === 'focus' && !dark
}

/**
 * Na virada de fase a página volta ao topo, onde fica o relógio. No celular, quem rolava a
 * antessala até "Começar foco" caía no foco com o relógio fora da tela. Na primeira
 * renderização não mexe: quem recarrega a página continua onde estava.
 */
export function useScrollTopOnPhaseChange(phase: Phase): void {
  const last = useRef(phase)
  useEffect(() => {
    if (last.current === phase) return
    last.current = phase
    window.scrollTo(0, 0)
  }, [phase])
}
