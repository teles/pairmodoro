/**
 * Nomes de sala no estilo "Lontra Calma", e o endereço que sai deles.
 *
 * O nome é para gente ler; quem protege a sala é o código aleatório no fim do endereço
 * ("lontra-calma-k7m2xq"). Sem ele, bastaria testar as poucas centenas de combinações
 * de bicho e humor para achar, espiar e entrar na sala dos outros.
 */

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

/**
 * Idioma em que o nome da sala foi sorteado ("Lontra Calma" é português, "Calm Otter" é inglês).
 * A sala não guarda o idioma: o nome basta, e vale também para as salas que já existem.
 */
export function nameLocale(name: string): NameLocale | null {
  for (const [locale, words] of Object.entries(WORDS) as [NameLocale, WordList][]) {
    if (words.animals.some((animal) => words.moods.some((mood) => words.compose(animal, mood) === name))) return locale
  }
  return null
}

export function slugify(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/**
 * Letras e números do código. Sem vogais, para não formar palavras, e sem 0, 1 e l,
 * que se confundem quando alguém dita o endereço.
 */
export const CODE_ALPHABET = 'bcdfghjkmnpqrstvwxz23456789'
/** 27 símbolos em 6 posições: perto de 387 milhões de códigos para cada nome de sala. */
export const CODE_LENGTH = 6

export const MAX_SLUG_LENGTH = 48
export const SLUG_PATTERN = new RegExp(
  `^[a-z0-9]+(?:-[a-z0-9]+)*-[${CODE_ALPHABET}]{${CODE_LENGTH}}$`,
)

/** Só endereços com o código no fim são salas possíveis: o resto nem chega a ser procurado. */
export function isValidSlug(value: string): boolean {
  return value.length <= MAX_SLUG_LENGTH && SLUG_PATTERN.test(value)
}

/**
 * Código do endereço, tirado do gerador criptográfico do ambiente. `Math.random`
 * não serve aqui: os próximos valores dele podem ser previstos.
 */
export function randomCode(length = CODE_LENGTH): string {
  const size = CODE_ALPHABET.length
  // Bytes acima do último múltiplo de 27 são descartados, senão alguns símbolos sairiam mais.
  const ceiling = 256 - (256 % size)
  let out = ''
  while (out.length < length) {
    for (const byte of crypto.getRandomValues(new Uint8Array(length * 2))) {
      if (byte < ceiling && out.length < length) out += CODE_ALPHABET[byte % size]
    }
  }
  return out
}

function pick<T>(items: T[], random: () => number): T {
  return items[Math.floor(random() * items.length) % items.length]
}

export function roomName(locale: NameLocale, random: () => number = Math.random): string {
  const words = WORDS[locale] ?? WORDS['pt-BR']
  return words.compose(pick(words.animals, random), pick(words.moods, random))
}

/**
 * Candidatos de endereço para uma sala nova. Com o código aleatório, dois iguais são
 * quase impossíveis; as tentativas extras existem só para esse acaso.
 */
export function roomCandidates(
  locale: NameLocale,
  random: () => number = Math.random,
  attempts = 3,
  code: () => string = randomCode,
): { name: string; slug: string }[] {
  const out: { name: string; slug: string }[] = []
  for (let index = 0; index < attempts; index += 1) {
    const name = roomName(locale, random)
    out.push({ name, slug: `${slugify(name)}-${code()}` })
  }
  return out
}

/** O que sobra do tamanho do endereço para o nome, tirados o código e o traço antes dele. */
const MAX_SLUG_BASE = MAX_SLUG_LENGTH - CODE_LENGTH - 1

/**
 * Candidatos de endereço para uma sala com o nome escolhido por quem cria. O endereço sai do
 * próprio nome ("time-de-design-k7m2xq"). Se nada dele cabe num endereço (só emoji, ou um
 * alfabeto sem letras latinas), sai de um nome sorteado. O nome da sala é sempre o escolhido,
 * e o código do fim continua sendo o que protege a sala.
 */
export function namedCandidates(
  name: string,
  locale: NameLocale,
  random: () => number = Math.random,
  attempts = 3,
  code: () => string = randomCode,
): { name: string; slug: string }[] {
  const base = slugify(name).slice(0, MAX_SLUG_BASE).replace(/-+$/, '')
  return Array.from({ length: attempts }, () => ({ name, slug: `${base || slugify(roomName(locale, random))}-${code()}` }))
}

/** Aceita o link inteiro ou só o endereço da sala. Sem o código do fim, não é um link de sala. */
export function slugFromInput(input: string): string | null {
  const trimmed = input.trim()
  if (!trimmed) return null
  const match = trimmed.match(/\/r\/([^/?#\s]+)/)
  let raw = match ? match[1] : trimmed
  try {
    raw = decodeURIComponent(raw)
  } catch {
    // "%" solto no meio do texto colado: segue com o texto como veio.
  }
  const candidate = slugify(raw)
  return isValidSlug(candidate) ? candidate : null
}
