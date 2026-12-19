import { renderAmbient } from './ambient-render'
import { audioContext } from './sound'

/**
 * Som ambiente durante o foco: chuva, café ou ruído marrom. Cada pessoa escolhe o seu e
 * ajusta o volume; nada passa pelo servidor. Os sons são gerados no navegador, sem arquivo
 * e sem serviço de fora (veja ambient-render.ts), num worker para a tela não travar.
 */
export type AmbientKind = 'rain' | 'cafe' | 'brown'

export const AMBIENT_KINDS: AmbientKind[] = ['rain', 'cafe', 'brown']

export interface AmbientSettings {
  on: boolean
  /** O último som escolhido; vale também com o som desligado, para a pílula do foco religar o mesmo. */
  kind: AmbientKind
  /** De 0 a 1. */
  volume: number
}

export const DEFAULT_AMBIENT: AmbientSettings = { on: false, kind: 'rain', volume: 0.5 }

const STORAGE = 'pairmodoro:ambient'

export function loadAmbient(): AmbientSettings {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE) ?? 'null') as Partial<AmbientSettings> | null
    if (!saved || typeof saved !== 'object') return DEFAULT_AMBIENT
    return {
      on: saved.on === true,
      kind: AMBIENT_KINDS.includes(saved.kind as AmbientKind) ? (saved.kind as AmbientKind) : DEFAULT_AMBIENT.kind,
      volume: typeof saved.volume === 'number' && saved.volume >= 0 && saved.volume <= 1 ? saved.volume : DEFAULT_AMBIENT.volume,
    }
  } catch {
    return DEFAULT_AMBIENT
  }
}

export function saveAmbient(settings: AmbientSettings): void {
  try {
    localStorage.setItem(STORAGE, JSON.stringify(settings))
  } catch {
    // Sem armazenamento: a escolha vale só até sair da sala.
  }
}

// ---------------------------------------------------------------------------
// Tocar

/** Volume de 0 a 1 para o ganho: curva ao quadrado, que o ouvido sente como linear. */
export function ambientGain(volume: number): number {
  return 0.7 * volume * volume
}

interface Playing {
  kind: AmbientKind
  source: AudioBufferSourceNode
  gain: GainNode
  /** Amostra de poucos segundos, tocada ao escolher um som fora do foco. */
  preview: boolean
}

interface Wanted {
  kind: AmbientKind
  volume: number
  preview: boolean
  fadeSeconds: number
  previewSeconds: number
}

/** Taxa fixa do trecho gerado; o navegador converte se a saída de áudio usar outra. */
const RATE = 48000
const buffers = new Map<AmbientKind, Promise<AudioBuffer>>()
let worker: Worker | null | undefined
let nextJob = 0
const jobs = new Map<number, (data: Float32Array<ArrayBuffer>) => void>()

let playing: Playing | null = null
/** O som pedido enquanto o trecho ainda está sendo calculado. */
let wanted: Wanted | null = null
let previewTimer: ReturnType<typeof setTimeout> | undefined

function render(kind: AmbientKind): Promise<Float32Array<ArrayBuffer>> {
  if (worker === undefined) {
    try {
      worker = new Worker(new URL('./ambient.worker.ts', import.meta.url), { type: 'module' })
      worker.onmessage = (event: MessageEvent<{ id: number; data: Float32Array<ArrayBuffer> }>) => {
        jobs.get(event.data.id)?.(event.data.data)
        jobs.delete(event.data.id)
      }
    } catch {
      worker = null
    }
  }
  if (!worker) return Promise.resolve(renderAmbient(kind, RATE))
  const id = (nextJob += 1)
  return new Promise((resolve) => {
    jobs.set(id, resolve)
    worker!.postMessage({ id, kind, rate: RATE })
  })
}

/** O trecho pronto para tocar. Não depende do contexto de áudio, então dá para preparar antes de qualquer clique. */
function bufferFor(kind: AmbientKind): Promise<AudioBuffer> {
  let buffer = buffers.get(kind)
  if (!buffer) {
    buffer = render(kind).then((data) => {
      const made = new AudioBuffer({ numberOfChannels: 1, length: data.length, sampleRate: RATE })
      made.copyToChannel(data, 0)
      return made
    })
    buffer.catch(() => buffers.delete(kind))
    buffers.set(kind, buffer)
  }
  return buffer
}

/** Calcula o trecho antes da hora, para o som entrar sem espera quando o foco começar. */
export function warmAmbient(kind: AmbientKind): void {
  if (typeof AudioBuffer !== 'undefined') bufferFor(kind).catch(() => {})
}

function rampTo(gain: GainNode, value: number, seconds: number, audio: AudioContext) {
  const now = audio.currentTime
  gain.gain.cancelScheduledValues(now)
  gain.gain.setValueAtTime(gain.gain.value, now)
  gain.gain.linearRampToValueAtTime(value, now + seconds)
}

function fadeOut(current: Playing, seconds: number, audio: AudioContext) {
  rampTo(current.gain, 0, seconds, audio)
  try {
    current.source.stop(audio.currentTime + seconds + 0.05)
  } catch {
    // Já tinha parado.
  }
}

function begin(audio: AudioContext, buffer: AudioBuffer, want: Wanted) {
  try {
    const source = audio.createBufferSource()
    source.buffer = buffer
    source.loop = true
    const gain = audio.createGain()
    gain.gain.setValueAtTime(0, audio.currentTime)
    gain.gain.linearRampToValueAtTime(ambientGain(want.volume), audio.currentTime + want.fadeSeconds)
    source.connect(gain).connect(audio.destination)
    // Cada vez começa num ponto diferente do trecho, para a repetição ser menos óbvia.
    source.start(audio.currentTime, Math.random() * buffer.duration)
    playing = { kind: want.kind, source, gain, preview: want.preview }
    if (want.preview) previewTimer = setTimeout(() => stopAmbient(0.8), want.previewSeconds * 1000)
  } catch {
    // Sem áudio disponível: o foco segue em silêncio.
  }
}

function start(want: Wanted) {
  const audio = audioContext()
  if (!audio) return
  clearTimeout(previewTimer)
  if (playing?.kind === want.kind) {
    playing.preview = playing.preview && want.preview
    rampTo(playing.gain, ambientGain(want.volume), 0.15, audio)
    if (playing.preview) previewTimer = setTimeout(() => stopAmbient(0.8), want.previewSeconds * 1000)
    return
  }
  if (playing) {
    fadeOut(playing, 0.4, audio)
    playing = null
  }
  wanted = want
  void bufferFor(want.kind).then(
    (buffer) => {
      // Enquanto calculava, a pessoa pode ter trocado de som, desligado ou saído.
      if (wanted !== want) return
      wanted = null
      begin(audio, buffer, want)
    },
    () => {
      if (wanted === want) wanted = null
    },
  )
}

/** Toca durante o foco, sem parar sozinho. Se já está tocando o mesmo som, só acerta o volume. */
export function playAmbient(kind: AmbientKind, volume: number): void {
  start({ kind, volume, preview: false, fadeSeconds: 2, previewSeconds: 0 })
}

/** Amostra de poucos segundos, para ouvir a escolha fora do foco. */
export function previewAmbient(kind: AmbientKind, volume: number, seconds = 4): void {
  // Já tocando de verdade (foco): a amostra vira só troca de som ou de volume.
  const session = (playing && !playing.preview) || (wanted && !wanted.preview)
  start({ kind, volume, preview: !session, fadeSeconds: session ? 0.6 : 0.3, previewSeconds: seconds })
}

export function setAmbientVolume(volume: number): void {
  if (wanted) wanted.volume = volume
  const audio = audioContext()
  if (audio && playing) rampTo(playing.gain, ambientGain(volume), 0.15, audio)
}

/** Para com um esmaecimento curto. */
export function stopAmbient(fadeSeconds = 1.2): void {
  clearTimeout(previewTimer)
  wanted = null
  const current = playing
  playing = null
  if (!current) return
  const audio = audioContext()
  if (audio) fadeOut(current, fadeSeconds, audio)
}

/** Para o som do foco, mas deixa terminar uma amostra que a pessoa acabou de pedir. */
export function stopSessionAmbient(): void {
  if ((playing && !playing.preview) || (wanted && !wanted.preview)) stopAmbient()
}
