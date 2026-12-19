import { toPreview, type RoomPreview } from '@shared/preview'
import {
  AVATAR_COLORS,
  RHYTHMS,
  WARNING_MS,
  breakMsAfter,
  type RhythmId,
  type RoomEvent,
  type RoomState,
} from '@shared/protocol'
import { apply, createRoom, disconnect, join, tick, type RoomRecord } from '@shared/room'

/** Quinta-feira, 18 de dezembro de 2026, 11h em Brasília. */
export const T0 = Date.UTC(2026, 11, 18, 14, 0, 0)

const NAMES = ['Ana', 'Bruno', 'Carla', 'Diego', 'Elisa', 'Fábio', 'Gabi', 'Hugo']

const TASKS: Record<string, string> = {
  Ana: 'Revisar PR do carrinho',
  Bruno: 'Testes do cupom de desconto',
  Carla: 'Tela de endereço no mobile',
  Diego: 'Corrigir cálculo de frete',
}

/**
 * Monta estados de sala para histórias e testes jogando eventos nas regras de
 * verdade (`shared/room.ts`). Assim nenhum cenário mostra algo que a sala não produz.
 */
export class Scenario {
  record: RoomRecord
  now = T0
  private ids: Record<string, string> = {}

  constructor(options: { rhythm?: RhythmId; people?: number } = {}) {
    this.record = createRoom({
      slug: 'lontra-calma-k7m2xq',
      name: 'Lontra Calma',
      rhythm: options.rhythm ?? 'long',
      ownerKey: 'key-ana',
      now: T0,
    })
    for (const name of NAMES.slice(0, options.people ?? 4)) this.enter(name)
  }

  get state(): RoomState {
    return this.record.state
  }

  id(who: string): string {
    const id = this.ids[who]
    if (!id) throw new Error(`${who} não está na sala`)
    return id
  }

  preview(): RoomPreview {
    return toPreview(this.state, this.now)
  }

  enter(name: string): this {
    const color = AVATAR_COLORS[Object.keys(this.ids).length % AVATAR_COLORS.length]
    const result = join(this.record, { key: `key-${name.toLowerCase()}`, name, color }, this.now)
    if (!result.memberId) throw new Error(`entrada de ${name} recusada: ${result.rejected}`)
    this.record = result.record
    this.ids[name] = result.memberId
    return this
  }

  act(who: string, event: RoomEvent): this {
    const result = apply(this.record, this.id(who), event, this.now)
    if (!result.ok) throw new Error(`${who} não pôde ${event.type}: ${result.error}`)
    this.record = result.record
    return this
  }

  /** Avança o relógio, deixando as fases virarem como virariam no servidor. */
  wait(ms: number): this {
    this.now += ms
    this.record = tick(this.record, this.now).record
    return this
  }

  drop(who: string): this {
    this.record = disconnect(this.record, this.id(who), this.now)
    return this
  }

  /** Todo mundo escreve a tarefa e a sala ganha uma meta. */
  prepare(): this {
    this.act('Ana', { type: 'set_goal', text: 'Fechar o fluxo de checkout' })
    for (const [who, text] of Object.entries(TASKS)) {
      if (this.ids[who]) this.act(who, { type: 'set_task', text })
    }
    return this
  }

  /** Foco rodando, com `elapsedMs` já percorridos. */
  focus(elapsedMs = 7 * 60_000): this {
    return this.prepare().act('Ana', { type: 'start' }).wait(elapsedMs)
  }

  /** Pausa do primeiro ciclo, com check-ins e conversa. */
  break(elapsedMs = 60_000): this {
    const rhythm = RHYTHMS[this.state.rhythm]
    this.prepare().act('Ana', { type: 'start' }).wait(rhythm.focusMs - 60_000)
    if (this.ids.Bruno) this.act('Bruno', { type: 'toggle_done' })
    this.wait(60_000)
    if (this.ids.Bruno) this.act('Bruno', { type: 'checkin', result: 'done' })
    if (this.ids.Carla) this.act('Carla', { type: 'checkin', result: 'continue' })
    if (this.ids.Diego) this.act('Diego', { type: 'chat', text: 'Frete resolvido, era arredondamento.' })
    if (this.ids.Carla) this.act('Carla', { type: 'chat', text: 'Boa! Vou precisar de mais um ciclo.' })
    return this.wait(elapsedMs)
  }

  /** Últimos 30 segundos da pausa. */
  warning(): this {
    const rhythm = RHYTHMS[this.state.rhythm]
    return this.break(0).wait(breakMsAfter(rhythm, 1) - WARNING_MS + 8000)
  }

  /** Sessão inteira, até o resumo. */
  ended(): this {
    const rhythm = RHYTHMS[this.state.rhythm]
    this.break(0).wait(breakMsAfter(rhythm, 1))
    for (let cycle = 2; cycle <= rhythm.cycles; cycle += 1) {
      if (this.ids.Diego && cycle === 2) this.act('Diego', { type: 'toggle_done' })
      this.wait(rhythm.focusMs)
      // A última pausa é a longa; quando ela zera, vem o resumo.
      this.wait(breakMsAfter(rhythm, cycle))
    }
    return this
  }
}
