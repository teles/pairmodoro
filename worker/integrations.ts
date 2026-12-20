/**
 * Integrações da sala com outros apps: o Slack e os avisos com a página fechada (push).
 * A sala não sabe quais existem: ela avisa o que mudou, acorda quando alguma integração
 * tem prazo e repassa os pedidos que chegam de fora. Cada integração guarda o que precisa numa chave própria, fora do
 * registro da sala (nada disso vai para o navegador), e faz as chamadas externas em
 * segundo plano.
 *
 * Uma integração nova (Discord, Teams...) é um módulo que implementa `RoomIntegration`
 * e uma linha em `INTEGRATIONS`. A sala não muda.
 */
import type { RoomRecord } from '../shared/room.ts'
import { pushIntegration } from './push/room.ts'
import { slackIntegration } from './slack/integration.ts'

/** O que a sala oferece a uma integração. */
export interface IntegrationHost {
  readonly env: Env
  /** Armazenamento da sala. Cada integração usa só a própria chave. */
  readonly storage: SyncKvStorage
  /** Trabalho em segundo plano: a sala não espera nem depende dele. */
  background(work: Promise<unknown>): void
}

export interface RoomIntegration {
  /** Um pedido vindo de fora, como "postar a sala neste canal". `record` é `null` se a sala não existe ou expirou. */
  request(input: unknown, record: RoomRecord | null): Promise<unknown>
  /** O registro da sala mudou. */
  changed(before: RoomRecord, after: RoomRecord, now: number): void
  /** Quando a integração precisa que o alarme da sala acorde. `Infinity`: não precisa. */
  deadline(record: RoomRecord, now: number): number
  /** O alarme da sala acordou. */
  alarm(record: RoomRecord, now: number): void
  /** A sala expirou e vai ser apagada: a última chance de avisar lá fora. */
  expired(record: RoomRecord): void
}

export const INTEGRATIONS = {
  slack: slackIntegration,
  push: pushIntegration,
} satisfies Record<string, (host: IntegrationHost) => RoomIntegration>

export type IntegrationKind = keyof typeof INTEGRATIONS

/**
 * As integrações de uma sala atrás de uma porta só. Erro numa integração fica registrado
 * e não derruba a sala: o relógio de quem está focando vem antes do aviso no Slack.
 */
export class Integrations {
  private readonly items: [IntegrationKind, RoomIntegration][]

  constructor(host: IntegrationHost) {
    this.items = (Object.keys(INTEGRATIONS) as IntegrationKind[]).map((kind) => [kind, INTEGRATIONS[kind](host)])
  }

  request(kind: IntegrationKind, input: unknown, record: RoomRecord | null): Promise<unknown> {
    const item = this.items.find(([name]) => name === kind)
    if (!item) return Promise.reject(new Error(`integração desconhecida: ${String(kind)}`))
    return item[1].request(input, record)
  }

  changed(before: RoomRecord, after: RoomRecord, now: number): void {
    this.each('changed', (item) => item.changed(before, after, now))
  }

  deadline(record: RoomRecord, now: number): number {
    let at = Number.POSITIVE_INFINITY
    this.each('deadline', (item) => {
      at = Math.min(at, item.deadline(record, now))
    })
    return at
  }

  alarm(record: RoomRecord, now: number): void {
    this.each('alarm', (item) => item.alarm(record, now))
  }

  expired(record: RoomRecord): void {
    this.each('expired', (item) => item.expired(record))
  }

  private each(hook: string, run: (item: RoomIntegration) => void): void {
    for (const [kind, item] of this.items) {
      try {
        run(item)
      } catch (error) {
        console.warn(JSON.stringify({ integration: kind, hook, error: error instanceof Error ? error.message : 'unknown' }))
      }
    }
  }
}
