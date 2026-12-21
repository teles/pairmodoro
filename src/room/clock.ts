/**
 * A hora do servidor vista daqui.
 *
 * Toda hora que chega do servidor já está velha pelo tempo de rede. Duas fontes acertam o relógio:
 *
 * - Ida e volta (`sync` e `time`): o servidor marcou a hora em algum instante entre o envio e a
 *   resposta. O meio desse intervalo erra no máximo metade da ida e volta, então vale a amostra
 *   mais rápida da rodada (algoritmo de Cristian).
 * - Chegada de uma mensagem comum com `now`: a hora foi marcada antes de a mensagem chegar. Não
 *   diz quanto antes, mas é um piso: o relógio do servidor nunca está atrás dela.
 *
 * A contagem local usa `performance.now()`, que não pula quando o relógio do sistema é ajustado.
 * Em compensação, ele pode parar enquanto o computador dorme. Um piso acima da faixa da melhor
 * amostra mostra que isso aconteceu: a amostra deixa de valer e é hora de medir de novo.
 *
 * Este arquivo não importa nada, para rodar igual no navegador, nos testes e em scripts.
 */

/** Folga para o relógio de máquinas diferentes do servidor: a sala pode mudar de máquina. */
const SLACK_MS = 25

export class ServerClock {
  /** Hora do servidor menos o relógio local. `null` até a primeira informação. */
  private base: number | null = null
  /** Faixa em que a diferença certamente está, pela ida e volta mais rápida desta rodada. */
  private best: { low: number; high: number } | null = null
  /** Maior piso visto nesta rodada. */
  private floor = -Infinity
  /** Numa rodada nova sem ida e volta medida, a estimativa só sobe: descer seria um pulo à toa. */
  private measured = false
  private readonly local: () => number

  constructor(local: () => number = () => performance.now()) {
    this.local = local
  }

  /** Hora do servidor agora, em epoch ms. Sem nenhuma informação ainda, o relógio do sistema. */
  now(): number {
    return this.base === null ? Date.now() : this.local() + this.base
  }

  /** Relógio local, na escala que `roundTrip` e `arrival` esperam. */
  read(): number {
    return this.local()
  }

  /** Erro máximo da estimativa em ms, ou `null` se ainda não houve ida e volta nesta rodada. */
  get uncertainty(): number | null {
    return this.best ? (this.best.high - this.best.low) / 2 : null
  }

  /** A ida e volta mais rápida desta rodada, em ms, ou `null` se ainda não houve nenhuma. */
  get fastest(): number | null {
    return this.best ? this.best.high - this.best.low : null
  }

  /** Hora do servidor num instante do relógio local. `null` sem nenhuma informação ainda. */
  serverAt(local: number): number | null {
    return this.base === null ? null : local + this.base
  }

  /** Uma ida e volta: enviada em `sentAt`, respondida com `serverNow`, recebida em `receivedAt`. */
  roundTrip(sentAt: number, receivedAt: number, serverNow: number): void {
    if (!(receivedAt >= sentAt) || !Number.isFinite(serverNow)) return
    const low = serverNow - receivedAt
    const high = serverNow - sentAt
    // Um piso acima desta faixa veio de antes de o relógio do servidor mudar de máquina.
    if (this.floor > high + SLACK_MS) this.floor = -Infinity
    if (this.best && high - low >= this.best.high - this.best.low) return this.settle()
    this.best = { low, high }
    this.measured = true
    this.settle()
  }

  /**
   * A hora do servidor que veio numa mensagem comum. Devolve `true` quando ela desmente a
   * estimativa (o relógio local parou, por exemplo): é hora de medir de novo.
   */
  arrival(serverNow: number, receivedAt = this.local()): boolean {
    if (!Number.isFinite(serverNow)) return false
    const floor = serverNow - receivedAt
    let stale = false
    if (this.best && floor > this.best.high + SLACK_MS) {
      this.best = null
      stale = true
    }
    this.floor = Math.max(this.floor, floor)
    this.settle()
    return stale
  }

  /**
   * Começa uma rodada nova: as amostras antigas deixam de valer, porque o relógio local pode ter
   * parado ou andado em outro ritmo. A estimativa atual segue até chegar informação nova.
   */
  restart(): void {
    this.best = null
    this.floor = -Infinity
    this.measured = false
  }

  private settle(): void {
    const middle = this.best ? (this.best.low + this.best.high) / 2 : -Infinity
    const next = Math.max(middle, this.floor)
    if (!Number.isFinite(next)) return
    this.base = this.measured || this.base === null ? next : Math.max(this.base, next)
  }
}
