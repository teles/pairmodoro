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

export function soundEnabled(): boolean {
  return localStorage.getItem(STORAGE) !== 'off'
}

export function setSoundEnabled(on: boolean): void {
  localStorage.setItem(STORAGE, on ? 'on' : 'off')
}

export function playCue(cue: Cue): void {
  try {
    context ??= new AudioContext()
    // O navegador só libera o áudio depois de um clique; a pessoa já clicou para entrar.
    if (context.state === 'suspended') void context.resume()
    const start = context.currentTime + 0.02
    NOTES[cue].forEach((frequency, index) => {
      const at = start + index * 0.18
      const oscillator = context!.createOscillator()
      const gain = context!.createGain()
      oscillator.type = 'sine'
      oscillator.frequency.value = frequency
      gain.gain.setValueAtTime(0.0001, at)
      gain.gain.exponentialRampToValueAtTime(0.18, at + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.32)
      oscillator.connect(gain).connect(context!.destination)
      oscillator.start(at)
      oscillator.stop(at + 0.35)
    })
  } catch {
    // Sem áudio disponível: o timer na tela continua valendo.
  }
}
