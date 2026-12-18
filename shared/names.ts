/** Nomes de sala no estilo "Lontra Calma", e o endereço que sai deles. */

export type NameLocale = 'pt-BR' | 'en' | 'es'

interface WordList {
  animals: string[]
  moods: string[]
  /** Monta o nome na ordem natural do idioma. */
  compose: (animal: string, mood: string) => string
}

const WORDS: Record<NameLocale, WordList> = {
  'pt-BR': {
    animals: [
      'Lontra',
      'Capivara',
      'Coruja',
      'Arara',
      'Preguiça',
      'Tartaruga',
      'Raposa',
      'Baleia',
      'Garça',
      'Abelha',
      'Jaguatirica',
      'Andorinha',
    ],
    moods: [
      'Calma',
      'Atenta',
      'Serena',
      'Focada',
      'Tranquila',
      'Curiosa',
      'Paciente',
      'Esperta',
      'Gentil',
      'Valente',
    ],
    compose: (animal, mood) => `${animal} ${mood}`,
  },
  en: {
    animals: ['Otter', 'Owl', 'Heron', 'Fox', 'Whale', 'Turtle', 'Sparrow', 'Badger', 'Lynx', 'Bee'],
    moods: ['Calm', 'Steady', 'Quiet', 'Focused', 'Patient', 'Curious', 'Gentle', 'Bright', 'Bold'],
    compose: (animal, mood) => `${mood} ${animal}`,
  },
  es: {
    animals: [
      'Nutria',
      'Lechuza',
      'Tortuga',
      'Ballena',
      'Garza',
      'Abeja',
      'Golondrina',
      'Llama',
      'Rana',
      'Foca',
    ],
    moods: [
      'Calma',
      'Atenta',
      'Serena',
      'Tranquila',
      'Curiosa',
      'Paciente',
      'Valiente',
      'Amable',
      'Lista',
    ],
    compose: (animal, mood) => `${animal} ${mood}`,
  },
}

export function slugify(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export function isValidSlug(value: string): boolean {
  return value.length >= 3 && value.length <= 48 && SLUG_PATTERN.test(value)
}

function pick<T>(items: T[], random: () => number): T {
  return items[Math.floor(random() * items.length) % items.length]
}

export function roomName(locale: NameLocale, random: () => number = Math.random): string {
  const words = WORDS[locale] ?? WORDS['pt-BR']
  return words.compose(pick(words.animals, random), pick(words.moods, random))
}

/**
 * Candidatos de endereço para uma sala nova. Os primeiros são limpos
 * ("lontra-calma"); se todos estiverem ocupados, os últimos ganham um sufixo.
 */
export function roomCandidates(
  locale: NameLocale,
  random: () => number = Math.random,
  attempts = 6,
): { name: string; slug: string }[] {
  const out: { name: string; slug: string }[] = []
  for (let index = 0; index < attempts; index += 1) {
    const name = roomName(locale, random)
    const suffix = index < attempts - 2 ? '' : `-${Math.floor(random() * 900 + 100)}`
    out.push({ name, slug: `${slugify(name)}${suffix}` })
  }
  return out
}

/** Aceita o link inteiro, só o caminho ou só o nome da sala. */
export function slugFromInput(input: string): string | null {
  const trimmed = input.trim()
  if (!trimmed) return null
  const match = trimmed.match(/\/r\/([^/?#\s]+)/)
  const candidate = slugify(decodeURIComponent(match ? match[1] : trimmed))
  return isValidSlug(candidate) ? candidate : null
}
