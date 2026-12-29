import { describe, expect, it } from 'vitest'
import { dayKey } from './habits'
import { historyWeeks, lastHistoryDays, loadHistory, recordFocus, totalOn, weekTotal } from './history'

/** Terça-feira, 29 de dezembro de 2026, 15h daqui. */
const NOW = new Date(2026, 11, 29, 15, 0, 0).getTime()
const DAY = 24 * 60 * 60 * 1000
const FOCUS = 25 * 60_000
const ROOM = 'lontra-calma-k7m2xq'
const OTHER = 'time-de-design-b3d5fg'

/** A sala conta mais um foco para a pessoa: o contador passa por cada valor, como na sala de verdade. */
function focuses(slug: string, memberId: string, upTo: number, now: number, from = 0) {
  for (let count = from; count <= upTo; count += 1) recordFocus(slug, memberId, count, FOCUS, now)
}

describe('histórico de pomodoros', () => {
  it('começa vazio', () => {
    expect(loadHistory()).toEqual({ days: {}, total: { count: 0, ms: 0 }, since: null, seen: {} })
  })

  it('soma cada foco que a sala conta, no dia de hoje, com o tempo de foco do ritmo', () => {
    focuses(ROOM, 'm1', 2, NOW)
    const history = loadHistory()
    expect(history.days).toEqual({ '2026-12-29': { count: 2, ms: 2 * FOCUS } })
    expect(history.total).toEqual({ count: 2, ms: 2 * FOCUS })
    expect(history.since).toBe(NOW)
  })

  it('o mesmo contador de novo não soma nada: o estado da sala chega várias vezes', () => {
    focuses(ROOM, 'm1', 1, NOW)
    const before = loadHistory()
    for (let again = 0; again < 5; again += 1) recordFocus(ROOM, 'm1', 1, FOCUS, NOW + again)
    expect(loadHistory()).toBe(before)
  })

  it('na primeira vez que vê uma sala, o que a pessoa já tinha lá não entra como se fosse de hoje', () => {
    recordFocus(ROOM, 'm1', 5, FOCUS, NOW)
    expect(loadHistory().total.count).toBe(0)
    recordFocus(ROOM, 'm1', 6, FOCUS, NOW + FOCUS)
    expect(loadHistory().total.count).toBe(1)
  })

  it('rodada nova zera o contador da sala, e o histórico segue somando', () => {
    focuses(ROOM, 'm1', 2, NOW)
    recordFocus(ROOM, 'm1', 0, FOCUS, NOW + 1)
    expect(loadHistory().total.count).toBe(2)
    recordFocus(ROOM, 'm1', 1, FOCUS, NOW + FOCUS)
    expect(loadHistory().days['2026-12-29'].count).toBe(3)
  })

  it('voltar à sala como outra pessoa (lugar perdido) recomeça a conta sem somar o que não é dela', () => {
    focuses(ROOM, 'm1', 2, NOW)
    recordFocus(ROOM, 'm7', 3, FOCUS, NOW + 1)
    expect(loadHistory().total.count).toBe(2)
    recordFocus(ROOM, 'm7', 4, FOCUS, NOW + 2)
    expect(loadHistory().total.count).toBe(3)
  })

  it('junta salas diferentes no mesmo dia e separa os dias', () => {
    focuses(ROOM, 'm1', 2, NOW - DAY)
    focuses(OTHER, 'm1', 1, NOW)
    focuses(ROOM, 'm1', 3, NOW, 3)
    const history = loadHistory()
    expect(history.days).toEqual({
      '2026-12-28': { count: 2, ms: 2 * FOCUS },
      '2026-12-29': { count: 2, ms: 2 * FOCUS },
    })
    expect(history.total.count).toBe(4)
    expect(history.since).toBe(NOW - DAY)
  })

  it('o tempo acompanha o ritmo de cada sala', () => {
    focuses(ROOM, 'm1', 1, NOW)
    recordFocus(OTHER, 'm1', 0, 40_000, NOW)
    recordFocus(OTHER, 'm1', 1, 40_000, NOW)
    expect(totalOn(loadHistory(), dayKey(NOW))).toEqual({ count: 2, ms: FOCUS + 40_000 })
  })

  it('o total continua contando os dias antigos que saem da lista', () => {
    for (let day = 0; day < 405; day += 1) {
      const slug = `sala-${'bcdfghjkmn'[day % 10]}-k7m2xq`
      const now = NOW - (404 - day) * DAY
      recordFocus(slug, `m${day}`, 0, FOCUS, now)
      recordFocus(slug, `m${day}`, 1, FOCUS, now)
    }
    const history = loadHistory()
    expect(Object.keys(history.days)).toHaveLength(400)
    expect(history.days[dayKey(NOW)]).toEqual({ count: 1, ms: FOCUS })
    expect(history.days[dayKey(NOW - 404 * DAY)]).toBeUndefined()
    expect(history.total.count).toBe(405)
    expect(history.since).toBe(NOW - 404 * DAY)
    // Das salas, só as últimas vistas ficam lembradas.
    expect(Object.keys(history.seen).length).toBeLessThanOrEqual(12)
  })

  it('ignora o que estiver guardado e não parecer um histórico', () => {
    for (const raw of ['', 'não é json', 'null', '[]', '7', '{"days":"x","total":null,"seen":7}']) {
      localStorage.setItem('pairmodoro:history', raw)
      expect(loadHistory()).toEqual({ days: {}, total: { count: 0, ms: 0 }, since: null, seen: {} })
    }
    localStorage.setItem(
      'pairmodoro:history',
      JSON.stringify({
        days: { '2026-12-29': { count: 2, ms: 3_000_000 }, ontem: { count: 1, ms: 1 }, '2026-12-28': { count: -1, ms: 0 }, '2026-12-27': { count: 1.5, ms: 0 } },
        total: { count: 2, ms: 3_000_000 },
        since: NOW,
        seen: { [ROOM]: { memberId: 'm1', count: 2, at: NOW }, 'sem-codigo': { memberId: 'm1', count: 1, at: NOW }, [OTHER]: { memberId: 7 } },
      }),
    )
    expect(loadHistory()).toEqual({
      days: { '2026-12-29': { count: 2, ms: 3_000_000 } },
      total: { count: 2, ms: 3_000_000 },
      since: NOW,
      seen: { [ROOM]: { memberId: 'm1', count: 2, at: NOW } },
    })
  })
})

describe('semana e mapa do histórico', () => {
  /** Um pomodoro por dia nos últimos dez dias, de 20 a 29 de dezembro. */
  function tenDays() {
    for (let back = 9; back >= 0; back -= 1) {
      const slug = `sala-${'bcdfghjkmn'[back]}-k7m2xq`
      recordFocus(slug, 'm1', 0, FOCUS, NOW - back * DAY)
      recordFocus(slug, 'm1', 1, FOCUS, NOW - back * DAY)
    }
    return loadHistory()
  }

  it('a semana vai do primeiro dia dela até hoje, e o primeiro dia depende do idioma', () => {
    const history = tenDays()
    // 29/12/2026 é terça: com a semana no domingo são 3 dias; na segunda, 2.
    expect(weekTotal(history, NOW, 0)).toEqual({ count: 3, ms: 3 * FOCUS })
    expect(weekTotal(history, NOW, 1)).toEqual({ count: 2, ms: 2 * FOCUS })
    // No primeiro dia da semana, ela é só hoje.
    expect(weekTotal(history, NOW - 2 * DAY, 0).count).toBe(1)
  })

  it('o mapa tem as semanas inteiras, da mais antiga para a atual, e hoje cai na última', () => {
    const weeks = historyWeeks(tenDays(), NOW, 16, 0)
    expect(weeks).toHaveLength(16)
    expect(weeks.every((days) => days.length === 7)).toBe(true)
    expect(weeks.every((days) => days[0].date.getDay() === 0)).toBe(true)
    expect(weeks[0][0].key).toBe('2026-09-13')

    const last = weeks[15]
    expect(last.map((day) => day.key)).toEqual(['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'])
    expect(last.map((day) => day.today)).toEqual([false, false, true, false, false, false, false])
    expect(last.map((day) => day.future)).toEqual([false, false, false, true, true, true, true])
    expect(last.map((day) => day.count)).toEqual([1, 1, 1, 0, 0, 0, 0])
    expect(weeks.flat().filter((day) => day.count > 0)).toHaveLength(10)
  })

  it('com a semana na segunda, as colunas começam na segunda', () => {
    const weeks = historyWeeks(tenDays(), NOW, 12, 1)
    expect(weeks.every((days) => days[0].date.getDay() === 1)).toBe(true)
    expect(weeks[11].map((day) => day.key)).toContain('2026-12-29')
    expect(weeks[11][0].key).toBe('2026-12-28')
  })

  it('o tom do dia sobe com os pomodoros e para em quatro', () => {
    for (const [back, count] of [[0, 1], [1, 2], [2, 3], [3, 4], [4, 9]]) {
      const slug = `sala-${'bcdfghjkmn'[back]}-k7m2xq`
      focuses(slug, 'm1', count, NOW - back * DAY)
    }
    const days = lastHistoryDays(loadHistory(), NOW)
    expect(days).toHaveLength(7)
    expect(days.map((day) => day.key)[6]).toBe('2026-12-29')
    expect(days.map((day) => day.level)).toEqual([0, 0, 4, 4, 3, 2, 1])
    expect(days.map((day) => day.count)).toEqual([0, 0, 9, 4, 3, 2, 1])
    expect(days.at(-1)?.today).toBe(true)
    expect(days.some((day) => day.future)).toBe(false)
  })
})
