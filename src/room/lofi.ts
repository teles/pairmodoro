import { audioContext } from './sound'

/**
 * O lo-fi do som ambiente: as seis faixas do álbum Chill Beats, de HoliznaCC0, dedicadas ao
 * domínio público (CC0 1.0, https://opengameart.org/content/chill-beats-collection). Ficam
 * em public/audio/lofi, convertidas do MP3 de 320 kbps para AAC de 96 kbps, que toca em todos
 * os navegadores: `afconvert -f m4af -d aac -s 1 -b 96000 faixa.mp3 nome.m4a`. Um arquivo
 * trocado precisa de nome novo: o navegador guarda cada um por 30 dias (public/_headers).
 *
 * Tocam uma depois da outra, a partir de uma sorteada, e a lista recomeça no fim. Cada faixa
 * é baixada inteira e tocada de um endereço blob: os arquivos estáticos da Cloudflare não
 * respondem a pedido de um trecho (Range), e sem isso o Safari não toca áudio de um endereço.
 */
export const LOFI_TRACKS = ['autumn', 'city-in-the-rearview', 'dream-pop', 'families', 'old-age', 'opinions'].map(
  (name) => `/audio/lofi/${name}.m4a`,
)

/** As faixas soam uns 2 dB acima dos sons gerados: este ajuste deixa a troca entre eles sem susto. */
const LEVEL = 0.8

let element: HTMLAudioElement | null = null
let gain: GainNode | null = null
let index = -1
/** O ganho pedido; `null` com o lo-fi parado. */
let wanted: number | null = null
let pauseTimer: ReturnType<typeof setTimeout> | undefined
let waitingGesture = false
/** Faixas seguidas que não baixaram: com todas falhando (sem internet), desiste em vez de girar. */
let failures = 0
/** Endereço da faixa → endereço blob dela, já baixada. Guarda só a que toca e a próxima. */
const blobs = new Map<string, Promise<string>>()

function track(at: number): string {
  return LOFI_TRACKS[((at % LOFI_TRACKS.length) + LOFI_TRACKS.length) % LOFI_TRACKS.length]
}

function pickStart() {
  if (index < 0) index = Math.floor(Math.random() * LOFI_TRACKS.length)
}

function download(url: string): Promise<string> {
  let blob = blobs.get(url)
  if (!blob) {
    blob = fetch(url)
      .then((response) => {
        if (!response.ok) throw new Error(`lo-fi ${response.status}`)
        return response.blob()
      })
      .then((data) => URL.createObjectURL(data))
    blob.catch(() => blobs.delete(url))
    blobs.set(url, blob)
  }
  return blob
}

/** Solta da memória as faixas que não são a atual nem a próxima. */
function prune() {
  const keep = new Set([track(index), track(index + 1)])
  for (const [url, blob] of blobs) {
    if (keep.has(url)) continue
    blobs.delete(url)
    void blob.then((src) => URL.revokeObjectURL(src), () => {})
  }
}

function setup(): HTMLAudioElement {
  if (!element) {
    element = new Audio()
    element.preload = 'auto'
    element.addEventListener('ended', () => {
      index += 1
      startCurrent()
    })
  }
  // O volume passa pelo Web Audio: no iPhone, o `volume` do elemento não muda nada.
  const audio = audioContext()
  if (audio && !gain) {
    try {
      gain = audio.createGain()
      gain.gain.value = 0
      audio.createMediaElementSource(element).connect(gain).connect(audio.destination)
    } catch {
      gain = null
    }
  }
  return element
}

function rampTo(value: number, seconds: number) {
  const audio = audioContext()
  if (!gain || !audio) {
    if (element) element.volume = Math.min(1, value)
    return
  }
  const now = audio.currentTime
  gain.gain.cancelScheduledValues(now)
  gain.gain.setValueAtTime(gain.gain.value, now)
  gain.gain.linearRampToValueAtTime(value, now + seconds)
}

/** Sem um toque na página antes, o navegador recusa o play: tenta de novo no primeiro toque. */
function play(target: HTMLAudioElement) {
  target.play()?.catch(() => {
    if (waitingGesture || typeof document === 'undefined') return
    waitingGesture = true
    const retry = () => {
      waitingGesture = false
      document.removeEventListener('pointerdown', retry)
      document.removeEventListener('keydown', retry)
      if (wanted !== null) target.play()?.catch(() => {})
    }
    document.addEventListener('pointerdown', retry)
    document.addEventListener('keydown', retry)
  })
}

function startCurrent() {
  const target = setup()
  const url = track(index)
  void download(url).then(
    (src) => {
      // Enquanto baixava, a pessoa pode ter parado o som, ou a faixa pode ter mudado.
      if (wanted === null || track(index) !== url) return
      failures = 0
      target.src = src
      play(target)
      prune()
      void download(track(index + 1)).catch(() => {})
    },
    () => {
      // Faixa que não baixou: tenta a próxima, até ter tentado todas.
      failures += 1
      if (wanted === null || failures >= LOFI_TRACKS.length) return
      index += 1
      startCurrent()
    },
  )
}

/** Toca, ou volta a tocar do ponto onde parou, com o ganho já calculado pelo som ambiente. */
export function playLofi(level: number): void {
  clearTimeout(pauseTimer)
  const resuming = wanted === null
  wanted = level
  const target = setup()
  rampTo(level * LEVEL, resuming ? 1.5 : 0.15)
  if (!resuming) return
  failures = 0
  if (target.src) play(target)
  else {
    pickStart()
    startCurrent()
  }
}

export function setLofiLevel(level: number): void {
  if (wanted === null) return
  wanted = level
  rampTo(level * LEVEL, 0.15)
}

/** Esmaece e pausa, guardando o ponto da faixa para o próximo foco continuar dali. */
export function stopLofi(fadeSeconds: number): void {
  if (wanted === null) return
  wanted = null
  rampTo(0, fadeSeconds)
  clearTimeout(pauseTimer)
  pauseTimer = setTimeout(() => element?.pause(), fadeSeconds * 1000 + 50)
}

/** Baixa a primeira faixa antes da hora, para o som entrar sem espera quando o foco começar. */
export function warmLofi(): void {
  if (typeof fetch !== 'function' || typeof URL.createObjectURL !== 'function') return
  pickStart()
  void download(track(index)).catch(() => {})
}
