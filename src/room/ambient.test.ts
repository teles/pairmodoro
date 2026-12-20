import { describe, expect, it } from 'vitest'
import { ambientGain, ambientPlaysIn, DEFAULT_AMBIENT, GENERATED_KINDS, loadAmbient, playAmbient, saveAmbient, stopAmbient } from './ambient'
import { loopRecording, renderAmbient } from './ambient-render'

describe('preferências do som ambiente', () => {
  it('começa desligado, com o lo-fi e volume no meio', () => {
    expect(loadAmbient()).toEqual({ on: false, kind: 'lofi', volume: 0.5 })
  })

  it('guarda e lê de volta', () => {
    saveAmbient({ on: true, kind: 'cafe', volume: 0.8 })
    expect(loadAmbient()).toEqual({ on: true, kind: 'cafe', volume: 0.8 })
  })

  it('ignora o que não reconhece', () => {
    localStorage.setItem('pairmodoro:ambient', JSON.stringify({ on: 'sim', kind: 'baleia', volume: 7 }))
    expect(loadAmbient()).toEqual(DEFAULT_AMBIENT)
    localStorage.setItem('pairmodoro:ambient', '{quebrado')
    expect(loadAmbient()).toEqual(DEFAULT_AMBIENT)
  })
})

describe('quando toca', () => {
  it('ligado, toca na antessala e no foco; silencia na pausa e no fim', () => {
    expect(ambientPlaysIn('lobby', true)).toBe(true)
    expect(ambientPlaysIn('focus', true)).toBe(true)
    expect(ambientPlaysIn('break', true)).toBe(false)
    expect(ambientPlaysIn('ended', true)).toBe(false)
    expect(ambientPlaysIn(undefined, true)).toBe(false)
  })

  it('desligado, não toca em fase nenhuma', () => {
    expect(ambientPlaysIn('lobby', false)).toBe(false)
    expect(ambientPlaysIn('focus', false)).toBe(false)
  })
})

describe('volume', () => {
  it('cresce do silêncio até o máximo, em curva', () => {
    expect(ambientGain(0)).toBe(0)
    expect(ambientGain(1)).toBeCloseTo(0.7)
    expect(ambientGain(0.5)).toBeLessThan(ambientGain(1) / 2)
  })
})

describe('síntese', () => {
  const RATE = 16000

  it.each(GENERATED_KINDS)('%s: trecho do tamanho pedido, sem valor inválido, no volume comum', (kind) => {
    const data = renderAmbient(kind, RATE, 3)
    expect(data.length).toBe(3 * RATE)
    let sum = 0
    let peak = 0
    for (const sample of data) {
      expect(Number.isFinite(sample)).toBe(true)
      sum += sample * sample
      peak = Math.max(peak, Math.abs(sample))
    }
    expect(peak).toBeLessThanOrEqual(0.95)
    // Todos no mesmo volume médio, para trocar de um para outro sem susto (o café pode ficar abaixo, se o pico limitar).
    expect(Math.sqrt(sum / data.length)).toBeGreaterThan(0.1)
    expect(Math.sqrt(sum / data.length)).toBeLessThanOrEqual(0.161)
  })

  it.each(GENERATED_KINDS)('%s: a volta do laço não dá salto maior que os do próprio som', (kind) => {
    const data = renderAmbient(kind, RATE, 3)
    let biggest = 0
    for (let i = 1; i < data.length; i++) biggest = Math.max(biggest, Math.abs(data[i] - data[i - 1]))
    expect(Math.abs(data[0] - data[data.length - 1])).toBeLessThanOrEqual(biggest)
  })

  it('o mesmo pedido gera sempre o mesmo som', () => {
    expect(renderAmbient('rain', RATE, 1)).toEqual(renderAmbient('rain', RATE, 1))
  })

  it('cada som é diferente dos outros', () => {
    const [rain, cafe, brown] = GENERATED_KINDS.map((kind) => renderAmbient(kind, RATE, 1))
    expect(rain).not.toEqual(cafe)
    expect(cafe).not.toEqual(brown)
  })
})

describe('chuva gravada', () => {
  const RATE = 16000

  /** Um "chiado" determinístico, baixo como a gravação, com o silêncio que o AAC põe nas pontas. */
  function recording(seconds: number) {
    const samples = new Float32Array(200 + seconds * RATE + 100)
    let state = 7
    for (let i = 200; i < samples.length - 100; i++) {
      state = (state * 1103515245 + 12345) % 2147483648
      samples[i] = 0.04 * (state / 1073741824 - 1)
    }
    return samples
  }

  it('corta o silêncio das pontas, emenda o fim no começo e leva ao volume comum', () => {
    const data = loopRecording(recording(3), RATE)
    // 3 s menos o trecho que entra por baixo do começo (um quarto do total, até 1 s).
    expect(data.length).toBe(3 * RATE - (3 * RATE) / 4)
    let sum = 0
    let biggest = 0
    for (let i = 0; i < data.length; i++) {
      sum += data[i] * data[i]
      if (i > 0) biggest = Math.max(biggest, Math.abs(data[i] - data[i - 1]))
    }
    expect(Math.sqrt(sum / data.length)).toBeGreaterThan(0.1)
    expect(Math.sqrt(sum / data.length)).toBeLessThanOrEqual(0.161)
    expect(Math.abs(data[0] - data[data.length - 1])).toBeLessThanOrEqual(biggest)
  })
})

describe('tocar sem áudio no navegador', () => {
  it('não quebra: o foco segue em silêncio', () => {
    expect(() => {
      playAmbient('rain', 0.5)
      stopAmbient()
    }).not.toThrow()
  })
})
