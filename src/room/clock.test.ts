import { describe, expect, it } from 'vitest'
import { ServerClock } from './clock'

/** Diferença real entre o relógio do servidor e o local nos testes. */
const BASE = 1_766_000_000_000

/** Relógio local de mentira, que o teste faz andar (ou parar, como num computador dormindo). */
function setup() {
  let local = 5_000
  const clock = new ServerClock(() => local)
  return {
    clock,
    get local() {
      return local
    },
    walk(ms: number) {
      local += ms
    },
    /** Uma ida e volta com `up` ms até o servidor e `down` ms de volta. */
    roundTrip(up: number, down: number) {
      const sentAt = local
      local += up
      const serverNow = local + BASE
      local += down
      clock.roundTrip(sentAt, local, serverNow)
    },
    /** Uma mensagem comum que levou `latency` ms para chegar. */
    arrival(latency: number) {
      const serverNow = local + BASE
      local += latency
      return clock.arrival(serverNow)
    },
    /** Quanto a estimativa erra agora: negativo é relógio atrasado. */
    error() {
      return clock.now() - (local + BASE)
    },
  }
}

describe('relógio do servidor', () => {
  it('sem informação nenhuma, usa o relógio do sistema', () => {
    const clock = new ServerClock(() => 0)
    const before = Date.now()
    expect(clock.now()).toBeGreaterThanOrEqual(before)
    expect(clock.now()).toBeLessThanOrEqual(Date.now())
    expect(clock.uncertainty).toBeNull()
  })

  it('a hora que vem numa mensagem comum deixa o relógio atrasado pela latência', () => {
    const t = setup()
    t.arrival(250)
    // É o que acontecia antes em toda mensagem: o relógio fica 250 ms atrás do servidor.
    expect(t.error()).toBe(-250)
  })

  it('com ida e volta simétrica, a estimativa acerta', () => {
    const t = setup()
    t.arrival(250)
    t.roundTrip(250, 250)
    expect(t.error()).toBe(0)
    expect(t.clock.uncertainty).toBe(250)
  })

  it('com ida e volta assimétrica, erra no máximo metade da ida e volta', () => {
    const t = setup()
    t.roundTrip(300, 20)
    // A ida demorou mais que a volta: a estimativa fica adiantada.
    expect(t.error()).toBe(140)
    expect(Math.abs(t.error())).toBeLessThanOrEqual(t.clock.uncertainty!)
  })

  it('fica com a ida e volta mais rápida da rodada', () => {
    const t = setup()
    t.roundTrip(400, 100)
    t.roundTrip(30, 30)
    t.roundTrip(200, 20)
    t.roundTrip(90, 90)
    expect(t.error()).toBe(0)
    expect(t.clock.uncertainty).toBe(30)
  })

  it('em rede ruim e variada, erra pouco mais que a assimetria da melhor amostra', () => {
    // Um 4G ruim: ida e volta entre 220 ms e 1,2 s, com idas e voltas desiguais.
    const samples: [number, number][] = [
      [600, 380],
      [140, 110],
      [500, 700],
      [260, 240],
    ]
    const t = setup()
    for (const [up, down] of samples) t.roundTrip(up, down)
    expect(t.clock.uncertainty).toBe(125)
    expect(t.error()).toBe(15)

    // A mesma rede, pela conta antiga (hora da mensagem menos a hora local).
    const naive = setup()
    naive.arrival(380)
    expect(naive.error()).toBe(-380)
  })

  it('estados novos não mexem mais na estimativa', () => {
    const t = setup()
    t.roundTrip(60, 60)
    for (const latency of [60, 400, 90, 1200]) {
      expect(t.arrival(latency)).toBe(false)
      expect(t.error()).toBe(0)
    }
  })

  it('não pula quando o relógio do sistema é ajustado', () => {
    const t = setup()
    t.roundTrip(60, 60)
    const before = t.error()
    // Date.now() andando uma hora para trás não muda nada: a contagem é pelo relógio local.
    const realNow = Date.now
    Date.now = () => realNow() - 3_600_000
    try {
      t.walk(1000)
      expect(t.error()).toBe(before)
    } finally {
      Date.now = realNow
    }
  })

  it('percebe quando o relógio local parou (computador dormindo)', () => {
    const t = setup()
    t.roundTrip(60, 60)
    // Dez minutos de sono: o servidor andou, o relógio local não.
    const asleep = 10 * 60_000
    const serverNow = t.local + BASE + asleep
    t.walk(80)
    expect(t.clock.arrival(serverNow)).toBe(true)
    // Já sobe até o piso: atrasado só pela latência daquela mensagem.
    expect(t.clock.now() - (t.local + BASE + asleep)).toBe(-80)
  })

  it('rodada nova mantém a estimativa até chegar ida e volta, e sem ela só sobe', () => {
    const t = setup()
    t.roundTrip(40, 40)
    t.clock.restart()
    expect(t.error()).toBe(0)
    // Uma mensagem lenta na rodada nova não puxa o relógio para trás.
    t.arrival(300)
    expect(t.error()).toBe(0)
    t.roundTrip(70, 30)
    expect(t.error()).toBe(20)
    expect(t.clock.uncertainty).toBe(50)
  })

  it('ida e volta abaixo do piso: o servidor mudou de máquina, vale a medida nova', () => {
    const t = setup()
    t.arrival(10)
    // O relógio da máquina nova está 200 ms atrás do anterior.
    const sentAt = t.local
    t.walk(40)
    const serverNow = t.local + BASE - 200
    t.walk(40)
    t.clock.roundTrip(sentAt, t.local, serverNow)
    expect(t.clock.now() - (t.local + BASE - 200)).toBe(0)
  })

  it('ignora ida e volta impossível', () => {
    const t = setup()
    t.roundTrip(50, 50)
    t.clock.roundTrip(t.local, t.local - 1, BASE)
    t.clock.roundTrip(t.local - 10, t.local, Number.NaN)
    expect(t.error()).toBe(0)
  })
})
