import { describe, expect, it } from 'vitest'
import { isValidSlug, roomCandidates, roomName, slugFromInput, slugify } from './names.ts'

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

  it('só põe sufixo nas últimas tentativas', () => {
    const candidates = roomCandidates('pt-BR', sequence([0.1, 0.2, 0.5]), 6)
    expect(candidates).toHaveLength(6)
    expect(candidates.slice(0, 4).every((item) => !/\d/.test(item.slug))).toBe(true)
    expect(candidates.slice(4).every((item) => /-\d{3}$/.test(item.slug))).toBe(true)
    expect(candidates.every((item) => isValidSlug(item.slug))).toBe(true)
  })
})

describe('link colado na tela inicial', () => {
  it('aceita o link inteiro, o caminho ou só o nome', () => {
    expect(slugFromInput('https://pairmodoro.example/r/lontra-calma')).toBe('lontra-calma')
    expect(slugFromInput('/r/lontra-calma?x=1')).toBe('lontra-calma')
    expect(slugFromInput('  Lontra Calma ')).toBe('lontra-calma')
  })

  it('recusa o que não vira um endereço válido', () => {
    expect(slugFromInput('')).toBeNull()
    expect(slugFromInput('??')).toBeNull()
    expect(slugFromInput('a')).toBeNull()
  })
})
