import { describe, expect, it } from 'vitest'
import { durationParts, formatClock, progress } from './time'

describe('formatClock', () => {
  it('mostra minutos e segundos com dois dígitos', () => {
    expect(formatClock(25 * 60_000)).toBe('25:00')
    expect(formatClock(9 * 60_000 + 5000)).toBe('09:05')
  })

  it('arredonda para cima: só mostra 00:00 quando acabou de verdade', () => {
    expect(formatClock(400)).toBe('00:01')
    expect(formatClock(59_001)).toBe('01:00')
    expect(formatClock(0)).toBe('00:00')
  })

  it('não mostra tempo negativo', () => {
    expect(formatClock(-3000)).toBe('00:00')
  })

  it('passa de uma hora sem quebrar', () => {
    expect(formatClock(100 * 60_000)).toBe('100:00')
  })
})

describe('durationParts', () => {
  it('separa horas, minutos e segundos', () => {
    expect(durationParts(100 * 60_000)).toEqual({ hours: 1, minutes: 40, seconds: 0 })
    expect(durationParts(80_000)).toEqual({ hours: 0, minutes: 1, seconds: 20 })
    expect(durationParts(-1)).toEqual({ hours: 0, minutes: 0, seconds: 0 })
  })
})

describe('progress', () => {
  it('vai de 0 a 1 conforme o tempo passa', () => {
    expect(progress(1000, 1000)).toBe(0)
    expect(progress(250, 1000)).toBe(0.75)
    expect(progress(0, 1000)).toBe(1)
  })

  it('fica entre 0 e 1 mesmo com números estranhos', () => {
    expect(progress(-500, 1000)).toBe(1)
    expect(progress(5000, 1000)).toBe(0)
    expect(progress(10, 0)).toBe(0)
  })
})
