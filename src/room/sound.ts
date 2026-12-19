/** Sinais sonoros curtos nas viradas de fase, feitos com Web Audio (sem arquivos). */

const STORAGE = 'pairmodoro:sound'

export type Cue = 'focus' | 'break' | 'warning' | 'end'

const NOTES: Record<Cue, number[]> = {
  focus: [523.25, 659.25],
  break: [659.25, 523.25, 392],
  warning: [440],
  end: [523.25, 659.25, 783.99],
}

let context: AudioContext | null = null
let waiting = false

/**
 * O contexto de áudio do app, criado na primeira vez e dividido entre os sinais e o som
 * ambiente. Volta `null` sem Web Audio. O navegador só libera o som depois de um clique
 * ou tecla: se a página abriu sem nenhum (recarregada no meio do foco), o áudio volta no
 * primeiro toque.
 */
export function audioContext(): AudioContext | null {
  try {
    context ??= new AudioContext()
  } catch {
    return null
  }
  if (context.state === 'suspended') {
    context.resume().catch(() => {})
    if (!waiting && typeof document !== 'undefined') {
      waiting = true
      const wake = () => {
        waiting = false
        context?.resume().catch(() => {})
        document.removeEventListener('pointerdown', wake)
        document.removeEventListener('keydown', wake)
      }
      document.addEventListener('pointerdown', wake)
      document.addEventListener('keydown', wake)
    }
  }
  return context
}

export function soundEnabled(): boolean {
  return localStorage.getItem(STORAGE) !== 'off'
}

export function setSoundEnabled(on: boolean): void {
  localStorage.setItem(STORAGE, on ? 'on' : 'off')
}

export function playCue(cue: Cue): void {
  const audio = audioContext()
  if (!audio) return
  try {
    const start = audio.currentTime + 0.02
    NOTES[cue].forEach((frequency, index) => {
      const at = start + index * 0.18
      const oscillator = audio.createOscillator()
      const gain = audio.createGain()
      oscillator.type = 'sine'
      oscillator.frequency.value = frequency
      gain.gain.setValueAtTime(0.0001, at)
      gain.gain.exponentialRampToValueAtTime(0.18, at + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.32)
      oscillator.connect(gain).connect(audio.destination)
      oscillator.start(at)
      oscillator.stop(at + 0.35)
    })
  } catch {
    // Sem áudio disponível: o timer na tela continua valendo.
  }
}
