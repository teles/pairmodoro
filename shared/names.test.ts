import { describe, expect, it } from 'vitest'
import {
  CODE_ALPHABET,
  CODE_LENGTH,
  isValidSlug,
  nameLocale,
  randomCode,
  roomCandidates,
  roomName,
  slugFromInput,
  slugify,
} from './names.ts'

/** Gerador previsível: devolve os valores na ordem e recomeça. */
function sequence(values: number[]): () => number {
  let index = 0
  return () => values[index++ % values.length]
}

describe('nomes de sala', () => {
  it('tira acentos e espaços para montar o endereço', () => {
    expect(slugify('Lontra Calma')).toBe('lontra-calma')
    expect(slugify('Preguiça Tranquila')).toBe('preguica-tranquila')
    expect(slugify('  Garça   Atenta! ')).toBe('garca-atenta')
  })

  it('segue a ordem das palavras de cada idioma', () => {
    expect(roomName('pt-BR', sequence([0, 0]))).toBe('Lontra Calma')
    expect(roomName('en', sequence([0, 0]))).toBe('Calm Otter')
    expect(roomName('es', sequence([0, 0]))).toBe('Nutria Calma')
  })

  it('todo endereço termina com um código aleatório', () => {
    const codes = ['k7m2xq', 'b3d5fg', 'h8j9kn']
    let next = 0
    const candidates = roomCandidates('pt-BR', sequence([0, 0]), 3, () => codes[next++])
    expect(candidates.map((item) => item.slug)).toEqual([
      'lontra-calma-k7m2xq',
      'lontra-calma-b3d5fg',
      'lontra-calma-h8j9kn',
    ])
    expect(candidates.every((item) => item.name === 'Lontra Calma')).toBe(true)
    expect(candidates.every((item) => isValidSlug(item.slug))).toBe(true)
  })

  it('o código padrão sai do alfabeto sem vogais e não se repete', () => {
    const codes = Array.from({ length: 200 }, () => randomCode())
    expect(codes.every((code) => code.length === CODE_LENGTH)).toBe(true)
    expect(codes.every((code) => [...code].every((char) => CODE_ALPHABET.includes(char)))).toBe(true)
    expect(new Set(codes).size).toBe(codes.length)
    expect(roomCandidates('en').every((item) => isValidSlug(item.slug))).toBe(true)
  })

  it('endereço sem o código não é uma sala possível', () => {
    expect(isValidSlug('lontra-calma-k7m2xq')).toBe(true)
    expect(isValidSlug('lontra-calma')).toBe(false)
    expect(isValidSlug('lontra-calma-123')).toBe(false)
    // Vogais, 0, 1 e l ficam fora do código.
    expect(isValidSlug('lontra-calma-aeiou0')).toBe(false)
    expect(isValidSlug('k7m2xq')).toBe(false)
    expect(isValidSlug('Lontra-Calma-k7m2xq')).toBe(false)
    expect(isValidSlug(`${'a'.repeat(48)}-k7m2xq`)).toBe(false)
  })
})

describe('idioma do nome da sala', () => {
  it('reconhece o idioma pelo nome sorteado', () => {
    expect(nameLocale('Lontra Calma')).toBe('pt-BR')
    expect(nameLocale('Calm Otter')).toBe('en')
    expect(nameLocale('Nutria Calma')).toBe('es')
    expect(nameLocale('Sala do Teles')).toBeNull()
  })

  it('todo nome sorteado volta para o idioma em que saiu', () => {
    for (const locale of ['pt-BR', 'en', 'es'] as const) {
      for (let i = 0; i < 200; i++) expect(nameLocale(roomName(locale))).toBe(locale)
    }
  })
})

describe('link colado na tela inicial', () => {
  it('aceita o link inteiro, o caminho ou só o endereço', () => {
    expect(slugFromInput('https://pairmodoro.example/r/lontra-calma-k7m2xq')).toBe('lontra-calma-k7m2xq')
    expect(slugFromInput('/r/lontra-calma-k7m2xq?x=1')).toBe('lontra-calma-k7m2xq')
    expect(slugFromInput('  lontra-calma-k7m2xq ')).toBe('lontra-calma-k7m2xq')
  })

  it('recusa o que não vira um endereço válido', () => {
    expect(slugFromInput('')).toBeNull()
    expect(slugFromInput('??')).toBeNull()
    expect(slugFromInput('a')).toBeNull()
    // Só o nome da sala, sem o código, não leva a lugar nenhum.
    expect(slugFromInput('Lontra Calma')).toBeNull()
    expect(slugFromInput('https://pairmodoro.example/r/lontra-calma')).toBeNull()
  })

  it('não quebra com "%" solto no texto colado', () => {
    expect(slugFromInput('100%')).toBeNull()
    expect(slugFromInput('/r/lontra-calma-k7m2xq%')).toBe('lontra-calma-k7m2xq')
  })
})
