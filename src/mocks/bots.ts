/**
 * Colegas simulados (Bruno, Carla e Diego) para a sala não ficar vazia no modo
 * de demonstração. Eles usam as mesmas regras de qualquer pessoa: entram,
 * escrevem a tarefa, marcam como feita, conversam na pausa e pedem pausa.
 */
import type { AvatarColor, RoomEvent } from '@shared/protocol'
import { apply, canControl, join, phaseDurationMs, remainingMs, type RoomRecord } from '@shared/room'
import type { MockRoomHost } from './host'

const FLAG = 'pairmodoro:mock:bots'
const LOCK = 'pairmodoro:mock:bots-driver'

export type BotLocale = 'pt-BR' | 'en' | 'es'

interface Bot {
  key: string
  name: string
  color: AvatarColor
  joinAfterMs: number
  /** Fração do foco em que marca a tarefa como feita. `null`: não termina. */
  doneAt: number | null
  checkin: { afterMs: number; result: 'done' | 'continue' | 'distracted' }
  chatAfterMs: number
  tasks: Record<BotLocale, string[]>
  chat: Record<BotLocale, string>
}

const BOTS: Bot[] = [
  {
    key: 'bot:bruno',
    name: 'Bruno',
    color: 'blue',
    joinAfterMs: 2500,
    doneAt: 0.7,
    checkin: { afterMs: 2000, result: 'done' },
    chatAfterMs: 13000,
    tasks: {
      'pt-BR': ['Testes do cupom de desconto', 'Estado vazio do carrinho', 'Ajustar mensagens de erro'],
      en: ['Discount coupon tests', 'Empty cart state', 'Tidy up error messages'],
      es: ['Pruebas del cupón de descuento', 'Estado vacío del carrito', 'Ajustar mensajes de error'],
    },
    chat: {
      'pt-BR': 'Vou pegar um café e já volto.',
      en: 'Grabbing a coffee, back in a minute.',
      es: 'Voy por un café y vuelvo.',
    },
  },
  {
    key: 'bot:carla',
    name: 'Carla',
    color: 'orange',
    joinAfterMs: 6000,
    doneAt: null,
    checkin: { afterMs: 4000, result: 'continue' },
    chatAfterMs: 8000,
    tasks: {
      'pt-BR': ['Tela de endereço no mobile'],
      en: ['Address screen on mobile'],
      es: ['Pantalla de dirección en móvil'],
    },
    chat: {
      'pt-BR': 'Boa! Eu sigo na tela de endereço no próximo.',
      en: "Nice! I'll keep going on the address screen next round.",
      es: '¡Bien! Sigo con la pantalla de dirección en el próximo.',
    },
  },
  {
    key: 'bot:diego',
    name: 'Diego',
    color: 'green',
    joinAfterMs: 10000,
    doneAt: 0.9,
    checkin: { afterMs: 5000, result: 'done' },
    chatAfterMs: 4000,
    tasks: {
      'pt-BR': ['Corrigir cálculo de frete', 'Frete grátis acima de R$ 200', 'Testes do frete'],
      en: ['Fix shipping calculation', 'Free shipping over $50', 'Shipping tests'],
      es: ['Corregir el cálculo del envío', 'Envío gratis desde 50 €', 'Pruebas del envío'],
    },
    chat: {
      'pt-BR': 'Frete resolvido, era arredondamento.',
      en: 'Shipping is fixed, it was a rounding issue.',
      es: 'Envío resuelto, era el redondeo.',
    },
  },
]

const PAUSE_REQUEST_AT = 0.35
const NEXT_TASK_AFTER_MS = 10000

export function botsEnabled(): boolean {
  return localStorage.getItem(FLAG) !== 'off'
}

export function setBotsEnabled(on: boolean): void {
  localStorage.setItem(FLAG, on ? 'on' : 'off')
}

function locale(): BotLocale {
  const lang = document.documentElement.lang
  return lang === 'en' || lang === 'es' ? lang : 'pt-BR'
}

export function isBotKey(key: string): boolean {
  return key.startsWith('bot:')
}

export interface BotOptions {
  /** Sem a opção, vale o interruptor "Colegas simulados" da barra do modo de desenvolvimento. */
  enabled?: boolean
  /** O Diego pede pausa no primeiro foco. A demonstração desliga: o foco dela é curto demais. */
  askPause?: boolean
}

/** Um passo dos colegas simulados em uma sala. Exportado para os testes. */
export function stepBots(
  record: RoomRecord,
  now: number,
  memory: { joined: Set<string>; askedPause: boolean },
  lang: BotLocale = 'pt-BR',
  options: BotOptions = {},
): RoomRecord {
  let current = record
  const act = (botId: string, event: RoomEvent) => {
    const result = apply(current, botId, event, now)
    if (result.ok) current = result.record
  }

  const botIds = new Set(BOTS.map((bot) => current.keys[bot.key]).filter(Boolean))
  const humans = current.state.members.filter((member) => !botIds.has(member.id))
  const anyoneHere = humans.some((member) => member.connected)

  if (!anyoneHere || !(options.enabled ?? botsEnabledSafe())) {
    // Sem gente de verdade a sala precisa poder esvaziar e expirar.
    for (const id of botIds) act(id, { type: 'leave' })
    memory.joined.clear()
    return current
  }

  const since = now - Math.min(...humans.map((member) => member.joinedAt))

  for (const bot of BOTS) {
    let id = current.keys[bot.key]
    if (!id) {
      // Quem foi removido pela admin não volta sozinho.
      if (memory.joined.has(bot.key) || since < bot.joinAfterMs) continue
      const joined = join(current, { key: bot.key, name: bot.name, color: bot.color }, now)
      if (!joined.memberId) continue
      current = joined.record
      id = joined.memberId
      memory.joined.add(bot.key)
    }

    const state = current.state
    const me = state.members.find((member) => member.id === id)
    if (!me) continue
    const tasks = bot.tasks[lang]
    const taskFor = (cycle: number) => tasks[(cycle - 1) % tasks.length]

    if (state.phase === 'lobby' && !me.task && now - me.joinedAt >= 1500) {
      act(id, { type: 'set_task', text: taskFor(1) })
    }

    if (state.phase === 'focus' && !state.paused) {
      if (!me.task) act(id, { type: 'set_task', text: taskFor(state.cycle) })
      const done = 1 - remainingMs(state, now) / phaseDurationMs(state)
      if (bot.doneAt !== null && done >= bot.doneAt && me.task && !me.taskDone) {
        act(id, { type: 'toggle_done' })
      }
      const wantsPause =
        options.askPause !== false &&
        bot.key === 'bot:diego' &&
        !memory.askedPause &&
        state.cycle === 1 &&
        done >= PAUSE_REQUEST_AT &&
        !canControl(state, id)
      if (wantsPause) {
        memory.askedPause = true
        act(id, { type: 'request', kind: 'pause' })
      }
    }

    if (state.phase === 'break' && state.phaseStartedAt !== null) {
      const elapsed = now - state.phaseStartedAt
      if (!me.checkin && elapsed >= bot.checkin.afterMs) {
        act(id, { type: 'checkin', result: bot.checkin.result })
      }
      const spoke = state.chat.some((message) => message.memberId === id)
      if (!spoke && elapsed >= bot.chatAfterMs) act(id, { type: 'chat', text: bot.chat[lang] })
      const next = taskFor(state.cycle + 1)
      if (elapsed >= NEXT_TASK_AFTER_MS && me.checkin === 'done' && me.task !== next) {
        act(id, { type: 'set_task', text: next })
      }
    }

    if (state.phase === 'lobby') memory.askedPause = false
  }

  return current
}

/**
 * Põe os três colegas na sala de uma vez, já com a tarefa do primeiro foco. É assim que a
 * demonstração começa: quem chega encontra a sala cheia.
 */
export function seatBots(record: RoomRecord, now: number, lang: BotLocale = 'pt-BR'): RoomRecord {
  let current = record
  for (const bot of BOTS) {
    if (current.keys[bot.key]) continue
    const joined = join(current, { key: bot.key, name: bot.name, color: bot.color }, now)
    if (!joined.memberId) continue
    const task = apply(joined.record, joined.memberId, { type: 'set_task', text: bot.tasks[lang][0] }, now)
    current = task.ok ? task.record : joined.record
  }
  return current
}

/** As chaves dos colegas, para quem precisa reconhecê-los. */
export const BOT_KEYS: readonly string[] = BOTS.map((bot) => bot.key)

/** As cores dos colegas: quem visita a demonstração fica com outra. */
export const BOT_COLORS: readonly AvatarColor[] = BOTS.map((bot) => bot.color)

function botsEnabledSafe(): boolean {
  return typeof localStorage === 'undefined' ? true : botsEnabled()
}

/** Liga os colegas simulados. Com várias abas abertas, só uma os conduz. */
export function startBots(host: MockRoomHost): void {
  const memories = new Map<string, { joined: Set<string>; askedPause: boolean }>()
  const run = () => {
    setInterval(() => {
      for (const slug of host.activeSlugs()) {
        let memory = memories.get(slug)
        if (!memory) {
          memory = { joined: new Set(), askedPause: false }
          memories.set(slug, memory)
        }
        const state = memory
        host.mutate(slug, (record, now) => stepBots(record, now, state, locale()))
      }
    }, 1000)
  }
  if ('locks' in navigator) {
    void navigator.locks.request(LOCK, () => {
      run()
      // A trava fica com esta aba até ela fechar.
      return new Promise<void>(() => {})
    })
  } else {
    run()
  }
}
