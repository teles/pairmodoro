import type { GeneratedKind } from './ambient'

/**
 * Síntese do som ambiente, sem nada de navegador: roda no worker (ambient.worker.ts) e
 * nos testes. O resultado é um trecho de alguns segundos que se repete.
 */

/** Gerador pseudoaleatório com semente (mulberry32): o mesmo som sempre, e testável. */
function seeded(seed: number): () => number {
  let state = seed | 0
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

/** Filtro passa-faixa (receita RBJ), amostra a amostra. */
function bandpass(rate: number, frequency: number, q: number) {
  const w = (2 * Math.PI * frequency) / rate
  const alpha = Math.sin(w) / (2 * q)
  const a0 = 1 + alpha
  const b0 = alpha / a0
  const b2 = -alpha / a0
  const a1 = (-2 * Math.cos(w)) / a0
  const a2 = (1 - alpha) / a0
  let x1 = 0
  let x2 = 0
  let y1 = 0
  let y2 = 0
  return (x: number) => {
    const y = b0 * x + b2 * x2 - a1 * y1 - a2 * y2
    x2 = x1
    x1 = x
    y2 = y1
    y1 = y
    return y
  }
}

/** Passa-baixa de um polo. */
function lowpass(rate: number, frequency: number) {
  const k = 1 - Math.exp((-2 * Math.PI * frequency) / rate)
  let y = 0
  return (x: number) => (y += k * (x - y))
}

/** Passa-alta de um polo. */
function highpass(rate: number, frequency: number) {
  const low = lowpass(rate, frequency)
  return (x: number) => x - low(x)
}

/** Ruído marrom: grave e uniforme, como um ventilador longe. */
function brown(out: Float32Array, random: () => number) {
  let last = 0
  for (let i = 0; i < out.length; i++) {
    last = (last + 0.02 * (random() * 2 - 1)) / 1.02
    out[i] = last * 3.5
  }
}

/** Chuva: chiado rosa sem o grave, com rajadas lentas e muitas gotas curtas por cima. */
function rain(out: Float32Array, rate: number, random: () => number) {
  let p0 = 0
  let p1 = 0
  let p2 = 0
  const cut = highpass(rate, 350)
  const soften = lowpass(rate, 7000)
  const gust = lowpass(rate, 0.3)
  const drops: { at: number; amplitude: number; step: number; decay: number }[] = []
  const dropChance = 45 / rate
  for (let i = 0; i < out.length; i++) {
    const white = random() * 2 - 1
    // Ruído rosa (filtro de Paul Kellet, versão econômica).
    p0 = 0.99765 * p0 + white * 0.099046
    p1 = 0.963 * p1 + white * 0.2965164
    p2 = 0.57 * p2 + white * 1.0526913
    const pink = (p0 + p1 + p2 + white * 0.1848) * 0.2
    const swell = 0.8 + 0.6 * Math.abs(gust(random() * 2 - 1)) * 40
    let sample = soften(cut(pink)) * Math.min(swell, 1.4)

    if (random() < dropChance) {
      drops.push({
        at: 0,
        amplitude: 0.04 + 0.3 * random() ** 3,
        step: (2 * Math.PI * (1400 + 4200 * random())) / rate,
        decay: Math.exp(-1 / (rate * (0.002 + 0.006 * random()))),
      })
    }
    for (let d = drops.length - 1; d >= 0; d--) {
      const drop = drops[d]
      sample += drop.amplitude * Math.sin(drop.at)
      drop.at += drop.step
      drop.amplitude *= drop.decay
      if (drop.amplitude < 0.0005) drops.splice(d, 1)
    }
    out[i] = sample
  }
}

/**
 * Café: conversa abafada de várias mesas, sem palavras, sobre um fundo grave, com uma
 * xícara ou colher tilintando de vez em quando.
 */
function cafe(out: Float32Array, rate: number, random: () => number) {
  const room = new Float32Array(out.length)
  brown(room, random)
  const voices = Array.from({ length: 7 }, () => ({
    filter: bandpass(rate, 350 + 650 * random(), 1.2 + random()),
    level: 0.4 + 0.6 * random(),
    talking: random() < 0.5,
    left: Math.floor(rate * (0.5 + 2 * random())),
    syllable: 3.5 + 2.5 * random(),
    phase: random() * Math.PI * 2,
    envelope: 0,
  }))
  const muffle = lowpass(rate, 1600)
  const clinks: { at: number; amplitude: number; steps: number[]; decay: number }[] = []
  const clinkChance = 0.35 / rate
  // O ritmo das sílabas muda devagar: é calculado a cada bloco de amostras, não a cada uma.
  const BLOCK = 64
  const smooth = 1 - Math.exp(-1 / (rate * 0.04))
  const targets = new Float64Array(voices.length)

  for (let i = 0; i < out.length; i++) {
    if (i % BLOCK === 0) {
      voices.forEach((voice, v) => {
        voice.left -= BLOCK
        if (voice.left <= 0) {
          voice.talking = !voice.talking
          voice.left = Math.floor(rate * (voice.talking ? 1 + 3 * random() : 0.4 + 2.5 * random()))
          voice.syllable = 3.5 + 2.5 * random()
        }
        voice.phase += (2 * Math.PI * voice.syllable * BLOCK) / rate
        targets[v] = voice.talking ? (0.5 + 0.5 * Math.sin(voice.phase)) ** 2 : 0
      })
    }
    let murmur = 0
    for (let v = 0; v < voices.length; v++) {
      const voice = voices[v]
      voice.envelope += smooth * (targets[v] - voice.envelope)
      murmur += voice.filter(random() * 2 - 1) * voice.envelope * voice.level
    }
    let sample = muffle(murmur) * 1.6 + room[i] * 0.35

    if (random() < clinkChance) {
      const base = 1900 + 1500 * random()
      clinks.push({
        at: 0,
        amplitude: 0.03 + 0.07 * random(),
        steps: [1, 2.76, 5.4].map((ratio) => (2 * Math.PI * base * ratio) / rate),
        decay: Math.exp(-1 / (rate * (0.12 + 0.25 * random()))),
      })
    }
    for (let c = clinks.length - 1; c >= 0; c--) {
      const clink = clinks[c]
      sample += clink.amplitude * (Math.sin(clink.at * clink.steps[0]) + 0.5 * Math.sin(clink.at * clink.steps[1]) + 0.25 * Math.sin(clink.at * clink.steps[2]))
      clink.at += 1
      clink.amplitude *= clink.decay
      if (clink.amplitude < 0.0005) clinks.splice(c, 1)
    }
    out[i] = sample
  }
}

const SECONDS: Record<GeneratedKind, number> = { rain: 14, cafe: 20, brown: 10 }
const SEEDS: Record<GeneratedKind, number> = { rain: 11, cafe: 23, brown: 37 }
/** Volume médio de todos os sons, para trocar de um para outro sem susto. */
const TARGET_RMS = 0.16

/**
 * Calcula o trecho que se repete. Função pura: mesma entrada, mesmo som.
 */
export function renderAmbient(kind: GeneratedKind, rate: number, seconds = SECONDS[kind]): Float32Array<ArrayBuffer> {
  const length = Math.round(seconds * rate)
  const overlap = Math.min(Math.round(rate), Math.floor(length / 4))
  const raw = new Float32Array(new ArrayBuffer((length + overlap) * 4))
  const random = seeded(SEEDS[kind])
  if (kind === 'brown') brown(raw, random)
  else if (kind === 'rain') rain(raw, rate, random)
  else cafe(raw, rate, random)
  return seamAndLevel(raw, length, overlap)
}

/**
 * Uma gravação (a chuva) vira o mesmo tipo de trecho: sem o silêncio que o codificador põe
 * nas pontas, com o fim emendado no começo e no volume comum.
 */
export function loopRecording(samples: Float32Array, rate: number): Float32Array<ArrayBuffer> {
  let start = 0
  let end = samples.length
  while (start < end && Math.abs(samples[start]) < 1e-4) start++
  while (end > start && Math.abs(samples[end - 1]) < 1e-4) end--
  const total = end - start
  const overlap = Math.min(Math.round(rate), Math.floor(total / 4))
  return seamAndLevel(samples.subarray(start, end), total - overlap, overlap)
}

/**
 * `raw` tem `overlap` amostras além de `length`: elas entram por baixo do começo, num segundo
 * de transição, para a volta do laço não estalar. Depois tira o desvio e leva ao volume comum.
 */
function seamAndLevel(raw: Float32Array, length: number, overlap: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(new ArrayBuffer(length * 4))
  out.set(raw.subarray(0, length))
  for (let i = 0; i < overlap; i++) {
    const t = i / overlap
    out[i] = raw[i] * Math.sqrt(t) + raw[length + i] * Math.sqrt(1 - t)
  }

  let sum = 0
  let mean = 0
  for (const sample of out) mean += sample
  mean /= length
  for (let i = 0; i < length; i++) {
    out[i] -= mean
    sum += out[i] * out[i]
  }
  let peak = 0
  for (const sample of out) peak = Math.max(peak, Math.abs(sample))
  const rms = Math.sqrt(sum / length) || 1
  const gain = Math.min(TARGET_RMS / rms, 0.95 / (peak || 1))
  for (let i = 0; i < length; i++) out[i] *= gain
  return out
}
