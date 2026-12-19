import { describe, expect, it } from 'vitest'
import { ptBR as t } from '../i18n/pt-BR'
import { Scenario } from '../test/scenario'
import { buildView, longDuration, nameWithRole, shortDuration, summaryText, unique } from './view'

function viewOf(who: string, scenario: Scenario) {
  const view = buildView(scenario.state, scenario.id(who), scenario.now)
  if (!view) throw new Error('sem visão')
  return view
}

describe('buildView', () => {
  it('não monta nada para quem não está na sala', () => {
    const scenario = new Scenario()
    expect(buildView(scenario.state, 'ninguém', scenario.now)).toBeNull()
  })

  it('com controle só do admin, só o admin mexe no timer', () => {
    const scenario = new Scenario().focus()
    expect(viewOf('Ana', scenario).iControlTimer).toBe(true)
    expect(viewOf('Bruno', scenario).iControlTimer).toBe(false)
  })

  it('com controle de todos, qualquer pessoa mexe no timer, mas só o admin gerencia pessoas', () => {
    const scenario = new Scenario().act('Ana', { type: 'set_control', control: 'everyone' }).focus()
    const bruno = viewOf('Bruno', scenario)
    expect(bruno.iControlTimer).toBe(true)
    expect(bruno.iAmController).toBe(false)
  })

  it('quando o admin cai, quem assume passa a controlar', () => {
    const scenario = new Scenario().focus().drop('Ana')
    const bruno = viewOf('Bruno', scenario)
    expect(bruno.iAmController).toBe(true)
    expect(bruno.admin?.name).toBe('Ana')
    expect(bruno.controller?.name).toBe('Bruno')
  })

  it('conta o tempo que falta pelo relógio do servidor', () => {
    const scenario = new Scenario().focus(7 * 60_000)
    expect(viewOf('Ana', scenario).remaining).toBe(18 * 60_000)
  })

  it('liga o aviso só nos últimos 30 segundos da pausa', () => {
    expect(viewOf('Ana', new Scenario().break()).warning).toBe(false)
    expect(viewOf('Ana', new Scenario().warning()).warning).toBe(true)
    expect(viewOf('Ana', new Scenario().focus(24 * 60_000 + 50_000)).warning).toBe(false)
  })

  it('sabe quando é o último ciclo', () => {
    expect(viewOf('Ana', new Scenario().focus()).lastCycle).toBe(false)
    expect(viewOf('Ana', new Scenario({ rhythm: 'short' }).focus()).lastCycle).toBe(true)
  })

  it('sabe quando a pausa é a última e quanto dura a próxima pausa', () => {
    expect(viewOf('Ana', new Scenario().break()).finalBreak).toBe(false)
    expect(viewOf('Ana', new Scenario().focus()).nextBreakMs).toBe(5 * 60_000)
    expect(viewOf('Ana', new Scenario({ rhythm: 'short' }).break()).finalBreak).toBe(true)
    const lastFocus = new Scenario().break(0).wait(5 * 60_000).wait(25 * 60_000).wait(5 * 60_000).wait(25 * 60_000)
    expect(lastFocus.state.phase).toBe('break')
    expect(lastFocus.state.cycle).toBe(3)
    expect(viewOf('Ana', lastFocus.wait(5 * 60_000)).nextBreakMs).toBe(15 * 60_000)
  })
})

describe('textos derivados', () => {
  it('escreve durações curtas e longas', () => {
    expect(shortDuration(25 * 60_000, t)).toBe('25 min')
    expect(shortDuration(40_000, t)).toBe('40 s')
    expect(longDuration(100 * 60_000, t)).toBe('1 h 40')
    expect(longDuration(50 * 60_000, t)).toBe('50 min')
  })

  it('diz o papel de cada pessoa junto do nome', () => {
    const scenario = new Scenario().focus()
    const view = viewOf('Ana', scenario)
    const [ana, bruno] = scenario.state.members
    expect(nameWithRole(ana, view, t)).toBe('Ana (você, admin)')
    expect(nameWithRole(bruno, view, t)).toBe('Bruno')
  })

  it('tira repetições mantendo a ordem', () => {
    expect(unique(['a', 'b', 'a', 'c', 'b'])).toEqual(['a', 'b', 'c'])
  })

  it('monta o resumo da sessão para colar em qualquer lugar', () => {
    const scenario = new Scenario().ended().act('Ana', { type: 'set_goal_result', result: 'partial' })
    const summary = summaryText(viewOf('Ana', scenario), t)
    expect(summary).toContain('Pairmodoro · Lontra Calma')
    expect(summary).toContain('4 ciclos, 1 h 40 de foco em grupo.')
    expect(summary).toContain('Meta: Fechar o fluxo de checkout (Em parte)')
    expect(summary).toContain('Bruno\n  Concluiu: Testes do cupom de desconto')
    expect(summary).toContain('Carla\n  Em aberto: Tela de endereço no mobile')
  })
})
