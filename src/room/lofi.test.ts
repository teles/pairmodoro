import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/** Um AudioContext de mentira: só o que o lo-fi usa, com o ganho guardando o último alvo. */
function fakeContext() {
  const gain = {
    gain: { value: 0, target: 0, cancelScheduledValues: vi.fn(), setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() },
    connect: vi.fn((next) => next),
  }
  gain.gain.linearRampToValueAtTime.mockImplementation((value: number) => {
    gain.gain.target = value
  })
  return {
    gain,
    context: {
      currentTime: 0,
      destination: {},
      createGain: () => gain,
      createMediaElementSource: vi.fn(() => ({ connect: (next: unknown) => next })),
    },
  }
}

let fake: ReturnType<typeof fakeContext>
vi.mock('./sound', () => ({ audioContext: () => fake.context }))

const play = vi.fn(() => Promise.resolve())
const pause = vi.fn()

async function load() {
  vi.resetModules()
  return import('./lofi')
}

/** Deixa as promessas do download (fetch, blob) terminarem. */
async function settle() {
  for (let i = 0; i < 6; i++) await Promise.resolve()
}

beforeEach(() => {
  vi.useFakeTimers()
  fake = fakeContext()
  play.mockClear()
  pause.mockClear()
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(play)
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(pause)
  vi.spyOn(Math, 'random').mockReturnValue(0)
  let made = 0
  // Resposta mínima: o Response de verdade lê o corpo com temporizadores, e eles estão parados aqui.
  vi.stubGlobal('fetch', vi.fn(async (url: string) => ({ ok: true, blob: async () => new Blob([url]) })))
  URL.createObjectURL = vi.fn(() => `blob:faixa-${(made += 1)}`)
  URL.revokeObjectURL = vi.fn()
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('lo-fi', () => {
  it('baixa a faixa sorteada, toca de um endereço blob e já baixa a próxima', async () => {
    const { LOFI_TRACKS, playLofi } = await load()
    playLofi(0.5)
    await settle()
    expect(fetch).toHaveBeenNthCalledWith(1, LOFI_TRACKS[0])
    expect(fetch).toHaveBeenNthCalledWith(2, LOFI_TRACKS[1])
    expect(play).toHaveBeenCalledTimes(1)
    expect((play.mock.contexts[0] as unknown as HTMLAudioElement).src).toBe('blob:faixa-1')
    // O volume sobe devagar até o pedido, um pouco abaixo dos sons gerados.
    expect(fake.gain.gain.target).toBeCloseTo(0.4)
  })

  it('no fim de uma faixa toca a próxima, e depois da última volta para a primeira', async () => {
    const { LOFI_TRACKS, playLofi } = await load()
    vi.mocked(Math.random).mockReturnValue(0.99)
    playLofi(0.5)
    await settle()
    const element = play.mock.contexts[0] as unknown as HTMLAudioElement
    expect(fetch).toHaveBeenNthCalledWith(1, LOFI_TRACKS[LOFI_TRACKS.length - 1])
    element.dispatchEvent(new Event('ended'))
    await settle()
    expect(fetch).toHaveBeenCalledWith(LOFI_TRACKS[0])
    expect(play).toHaveBeenCalledTimes(2)
  })

  it('ao parar, esmaece e pausa; ao voltar, continua do ponto sem baixar de novo', async () => {
    const { playLofi, stopLofi } = await load()
    playLofi(0.5)
    await settle()
    stopLofi(1.2)
    expect(fake.gain.gain.target).toBe(0)
    expect(pause).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1300)
    expect(pause).toHaveBeenCalledTimes(1)

    const downloads = vi.mocked(fetch).mock.calls.length
    playLofi(0.5)
    expect(play).toHaveBeenCalledTimes(2)
    expect(vi.mocked(fetch).mock.calls.length).toBe(downloads)
  })

  it('parado antes de a faixa chegar, não começa a tocar', async () => {
    const { playLofi, stopLofi } = await load()
    playLofi(0.5)
    stopLofi(0.4)
    await settle()
    expect(play).not.toHaveBeenCalled()
  })

  it('sem internet, tenta cada faixa uma vez e desiste', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('offline'))))
    const { LOFI_TRACKS, playLofi } = await load()
    playLofi(0.5)
    for (let i = 0; i < LOFI_TRACKS.length * 2; i++) await settle()
    expect(fetch).toHaveBeenCalledTimes(LOFI_TRACKS.length)
    expect(play).not.toHaveBeenCalled()
  })

  it('muda o volume só enquanto toca', async () => {
    const { playLofi, setLofiLevel, stopLofi } = await load()
    setLofiLevel(0.9)
    expect(fake.gain.gain.target).toBe(0)
    playLofi(0.5)
    setLofiLevel(0.25)
    expect(fake.gain.gain.target).toBeCloseTo(0.2)
    stopLofi(0.4)
    setLofiLevel(0.9)
    expect(fake.gain.gain.target).toBe(0)
  })
})
