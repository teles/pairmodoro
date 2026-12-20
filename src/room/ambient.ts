import type { Phase } from '@shared/protocol'
import { loopRecording, renderAmbient } from './ambient-render'
import { playLofi, setLofiLevel, stopLofi, warmLofi } from './lofi'
import { audioContext } from './sound'

/**
 * Som ambiente na antessala e no foco (silencia nas pausas): lo-fi, chuva, café ou ruído
 * marrom. Cada pessoa escolhe o seu e ajusta o volume; nada passa pelo servidor. O lo-fi são
 * faixas em domínio público servidas pelo próprio site (veja lofi.ts). A chuva é uma gravação,
 * também do site, tocada em laço como os outros. Café e ruído marrom são gerados no navegador,
 * sem arquivo (veja ambient-render.ts), num worker para a tela não travar.
 */
export type GeneratedKind = 'rain' | 'cafe' | 'brown'
export type AmbientKind = 'lofi' | GeneratedKind

export const GENERATED_KINDS: GeneratedKind[] = ['rain', 'cafe', 'brown']
export const AMBIENT_KINDS: AmbientKind[] = ['lofi', ...GENERATED_KINDS]

export interface AmbientSettings {
  on: boolean
  /** O último som escolhido; vale também com o som desligado, para a pílula do foco religar o mesmo. */
  kind: AmbientKind
  /** De 0 a 1. */
  volume: number
}

export const DEFAULT_AMBIENT: AmbientSettings = { on: false, kind: 'lofi', volume: 0.5 }

/** Ligado, toca na antessala e no foco; silencia na pausa e no fim, e volta no foco seguinte. */
export function ambientPlaysIn(phase: Phase | undefined, on: boolean): boolean {
  return on && (phase === 'lobby' || phase === 'focus')
}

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
  kind: GeneratedKind
  source: AudioBufferSourceNode
  gain: GainNode
}

interface Wanted {
  kind: GeneratedKind
  volume: number
}

/** Taxa fixa do trecho gerado; o navegador converte se a saída de áudio usar outra. */
const RATE = 48000
const buffers = new Map<GeneratedKind, Promise<AudioBuffer>>()
let worker: Worker | null | undefined
let nextJob = 0
const jobs = new Map<number, { kind: GeneratedKind; resolve: (data: Float32Array<ArrayBuffer>) => void }>()

let playing: Playing | null = null
/** O som pedido enquanto o trecho ainda está sendo calculado. */
let wanted: Wanted | null = null

function render(kind: GeneratedKind): Promise<Float32Array<ArrayBuffer>> {
  if (worker === undefined) {
    try {
      worker = new Worker(new URL('./ambient.worker.ts', import.meta.url), { type: 'module' })
      worker.onmessage = (event: MessageEvent<{ id: number; data: Float32Array<ArrayBuffer> }>) => {
        jobs.get(event.data.id)?.resolve(event.data.data)
        jobs.delete(event.data.id)
      }
      // O arquivo do worker pode ter sumido (versão nova publicada com a página aberta):
      // calcula aqui mesmo, um pouco mais devagar, em vez de ficar sem som.
      worker.onerror = () => {
        worker = null
        for (const [id, job] of jobs) {
          job.resolve(renderAmbient(job.kind, RATE))
          jobs.delete(id)
        }
      }
    } catch {
      worker = null
    }
  }
  if (!worker) return Promise.resolve(renderAmbient(kind, RATE))
  const id = (nextJob += 1)
  return new Promise((resolve) => {
    jobs.set(id, { kind, resolve })
    worker!.postMessage({ id, kind, rate: RATE })
  })
}

/**
 * A chuva: 45 s gravados numa janela por Ylmir, em domínio público (CC0 1.0,
 * https://opengameart.org/content/rain-loopable). É a tomada 3 do pacote, a mais constante,
 * em mono e AAC de 96 kbps.
 */
const RAIN_URL = '/audio/rain/window.m4a'

async function recorded(url: string): Promise<Float32Array<ArrayBuffer>> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`som ambiente ${response.status}`)
  const data = await response.arrayBuffer()
  // O contexto offline decodifica sem esperar clique e já entrega na taxa do trecho.
  const decoded = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(data)
  return loopRecording(decoded.getChannelData(0), RATE)
}

/** O trecho pronto para tocar. Não depende do contexto de áudio, então dá para preparar antes de qualquer clique. */
function bufferFor(kind: GeneratedKind): Promise<AudioBuffer> {
  let buffer = buffers.get(kind)
  if (!buffer) {
    // Sem a gravação (sem internet, navegador antigo), a chuva gerada entra no lugar.
    const data = kind === 'rain' ? recorded(RAIN_URL).catch(() => render(kind)) : render(kind)
    buffer = data.then((data) => {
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
  if (kind === 'lofi') warmLofi()
  else if (typeof AudioBuffer !== 'undefined') bufferFor(kind).catch(() => {})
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
    gain.gain.linearRampToValueAtTime(ambientGain(want.volume), audio.currentTime + 1.5)
    source.connect(gain).connect(audio.destination)
    // Cada vez começa num ponto diferente do trecho, para a repetição ser menos óbvia.
    source.start(audio.currentTime, Math.random() * buffer.duration)
    playing = { kind: want.kind, source, gain }
  } catch {
    // Sem áudio disponível: a sala segue em silêncio.
  }
}

/** Toca sem parar, em laço. Se já está tocando o mesmo som, só acerta o volume; se é outro, troca. */
export function playAmbient(kind: AmbientKind, volume: number): void {
  if (kind === 'lofi') {
    stopGenerated(0.4)
    playLofi(ambientGain(volume))
    return
  }
  stopLofi(0.4)
  const audio = audioContext()
  if (!audio) return
  if (playing?.kind === kind) {
    rampTo(playing.gain, ambientGain(volume), 0.15, audio)
    return
  }
  if (wanted?.kind === kind) {
    wanted.volume = volume
    return
  }
  if (playing) {
    fadeOut(playing, 0.4, audio)
    playing = null
  }
  const want: Wanted = { kind, volume }
  wanted = want
  void bufferFor(kind).then(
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

export function setAmbientVolume(volume: number): void {
  setLofiLevel(ambientGain(volume))
  if (wanted) wanted.volume = volume
  const audio = audioContext()
  if (audio && playing) rampTo(playing.gain, ambientGain(volume), 0.15, audio)
}

/** Para com um esmaecimento curto. */
export function stopAmbient(fadeSeconds = 1.2): void {
  stopLofi(fadeSeconds)
  stopGenerated(fadeSeconds)
}

function stopGenerated(fadeSeconds: number): void {
  wanted = null
  const current = playing
  playing = null
  if (!current) return
  const audio = audioContext()
  if (audio) fadeOut(current, fadeSeconds, audio)
}
