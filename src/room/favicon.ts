import { useEffect } from 'react'
import type { RoomState } from '@shared/protocol'
import { phaseDurationMs, remainingMs } from '@shared/timer'

/**
 * O ícone da aba acompanha o relógio da sala: o tomate do favicon vai enchendo de baixo para
 * cima conforme a fase passa. Vermelho-tomate no foco, laranja na pausa, cinza com o foco
 * pausado. Antes de começar e no fim, volta o ícone de sempre.
 */

/** Degraus de enchimento: o tomate tem uns 11 pixels de altura na aba, mais que isso não aparece. */
export const FAVICON_STEPS = 16

/** O mesmo tomate de `public/favicon.svg`. */
const BODY = 'M60 44C82 37 105 42 106 68C107 94 88 107 60 107C32 107 13 94 14 68C15 42 38 37 60 44Z'
const LEAF = 'M0 0C8-8.5 21-8.5 29 0C21 8.5 8 8.5 0 0Z'
const TOP = 38
const BOTTOM = 107

export type FaviconKind = 'focus' | 'break' | 'paused'

const COLORS: Record<FaviconKind, { fill: string; empty: string; line: string }> = {
  focus: { fill: '#F4442E', empty: '#FFDAD3', line: '#F4442E' },
  break: { fill: '#F97316', empty: '#FFE8DC', line: '#F97316' },
  paused: { fill: '#80625C', empty: '#C9BCB8', line: '#80625C' },
}

/** O favicon em SVG, com o tomate cheio até `progress` (de 0 a 1). */
export function faviconSvg(kind: FaviconKind, progress: number): string {
  const { fill, empty, line } = COLORS[kind]
  const level = Math.round(BOTTOM - Math.min(1, Math.max(0, progress)) * (BOTTOM - TOP))
  const leaves = [-32, -148, 24, 156]
    .map((angle) => `<path d="${LEAF}" transform="translate(60 44) rotate(${angle})"/>`)
    .join('')
  const pause =
    kind === 'paused' ? '<g fill="#FFFFFF"><rect x="44" y="58" width="11" height="34" rx="3"/><rect x="65" y="58" width="11" height="34" rx="3"/></g>' : ''
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="12 14 96 96">' +
    `<defs><clipPath id="t"><path d="${BODY}"/></clipPath></defs>` +
    `<path d="${BODY}" fill="${empty}"/>` +
    `<rect x="12" y="${level}" width="96" height="${BOTTOM - level + 2}" fill="${fill}" clip-path="url(#t)"/>` +
    `<path d="${BODY}" fill="none" stroke="${line}" stroke-width="6"/>` +
    pause +
    `<g fill="#2E7D32"><rect x="57.4" y="17" width="5.2" height="24" rx="2.6"/>${leaves}</g>` +
    '</svg>'
  )
}

/**
 * O endereço do favicon para a sala agora, ou `null` para o ícone de sempre. O enchimento
 * anda em degraus, então o endereço só muda algumas vezes por fase.
 */
export function faviconFor(state: RoomState, now: number): string | null {
  if (state.phase !== 'focus' && state.phase !== 'break') return null
  const total = phaseDurationMs(state)
  if (total <= 0) return null
  const progress = 1 - remainingMs(state, now) / total
  const step = Math.floor(Math.min(1, Math.max(0, progress)) * FAVICON_STEPS) / FAVICON_STEPS
  const kind: FaviconKind = state.paused ? 'paused' : state.phase
  return `data:image/svg+xml,${encodeURIComponent(faviconSvg(kind, step))}`
}

function iconLink(): HTMLLinkElement | null {
  return document.querySelector<HTMLLinkElement>('link[rel="icon"]')
}

/** Troca o ícone da aba enquanto a sala corre e devolve o de sempre ao sair dela. */
export function useRoomFavicon(state: RoomState | null, now: number): void {
  const href = state ? faviconFor(state, now) : null

  useEffect(() => {
    const link = iconLink()
    if (!link) return
    const original = link.getAttribute('href') ?? '/favicon.svg'
    return () => link.setAttribute('href', original)
  }, [])

  useEffect(() => {
    const link = iconLink()
    if (!link) return
    link.setAttribute('href', href ?? '/favicon.svg')
  }, [href])
}
