import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { RHYTHMS } from '@shared/protocol'
import { Scenario } from '../test/scenario'
import { faviconFor, faviconSvg, useRoomFavicon } from './favicon'

const FOCUS = RHYTHMS.long.focusMs

function svgOf(href: string | null): string {
  if (!href) throw new Error('sem favicon')
  return decodeURIComponent(href.replace('data:image/svg+xml,', ''))
}

describe('favicon da sala', () => {
  it('fica o de sempre antes de começar e no fim', () => {
    expect(faviconFor(new Scenario().state, Date.now())).toBeNull()
    const ended = new Scenario().ended()
    expect(faviconFor(ended.state, ended.now)).toBeNull()
  })

  it('o tomate enche de vermelho conforme o foco passa', () => {
    const start = new Scenario().focus(0)
    const half = new Scenario().focus(FOCUS / 2)
    expect(svgOf(faviconFor(start.state, start.now))).toContain('y="107"')
    const middle = svgOf(faviconFor(half.state, half.now))
    expect(middle).toContain('fill="#F4442E"')
    // Metade do caminho entre a base (107) e o topo (38).
    expect(middle).toContain('y="73"')
  })

  it('anda em degraus: segundos de diferença não trocam o ícone', () => {
    const scenario = new Scenario().focus(FOCUS / 2)
    expect(faviconFor(scenario.state, scenario.now)).toBe(faviconFor(scenario.state, scenario.now + 5000))
  })

  it('a pausa enche de laranja', () => {
    const scenario = new Scenario().break(60_000)
    expect(svgOf(faviconFor(scenario.state, scenario.now))).toContain('fill="#F97316"')
  })

  it('o foco pausado fica cinza, com o sinal de pausa', () => {
    const scenario = new Scenario().focus(FOCUS / 2).act('Ana', { type: 'pause' })
    const svg = svgOf(faviconFor(scenario.state, scenario.now + 60_000))
    expect(svg).toContain('fill="#80625C"')
    expect(svg).toContain('fill="#FFFFFF"')
  })

  it('não passa do topo nem da base', () => {
    expect(faviconSvg('focus', 2)).toContain('y="38"')
    expect(faviconSvg('focus', -1)).toContain('y="107"')
  })
})

describe('troca do ícone na aba', () => {
  beforeEach(() => {
    const link = document.createElement('link')
    link.rel = 'icon'
    link.href = '/favicon.svg'
    document.head.append(link)
  })
  afterEach(() => document.head.querySelector('link[rel="icon"]')?.remove())

  it('troca durante o foco e devolve o de sempre ao sair da sala', () => {
    const scenario = new Scenario().focus(FOCUS / 2)
    const link = () => document.head.querySelector('link[rel="icon"]')?.getAttribute('href')
    const { unmount } = renderHook(() => useRoomFavicon(scenario.state, scenario.now))
    expect(link()).toMatch(/^data:image\/svg\+xml,/)
    unmount()
    expect(link()).toBe('/favicon.svg')
  })
})
