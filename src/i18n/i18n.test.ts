import { describe, expect, it } from 'vitest'
import { DICTIONARIES, detectLocale, LOCALES } from './locales'

/** "home.title", "common.minutes()" etc.: o formato do dicionário, sem os textos. */
function shape(value: unknown, path = ''): string[] {
  if (typeof value === 'function') return [`${path}(${value.length})`]
  if (Array.isArray(value)) return [`${path}[${value.length}]`]
  if (value && typeof value === 'object') {
    return Object.entries(value).flatMap(([key, child]) => shape(child, path ? `${path}.${key}` : key))
  }
  return [path]
}

function texts(value: unknown): string[] {
  if (typeof value === 'string') return [value]
  if (value && typeof value === 'object') return Object.values(value).flatMap(texts)
  return []
}

describe('dicionários', () => {
  const reference = shape(DICTIONARIES['pt-BR']).sort()

  it.each(LOCALES)('%s tem as mesmas chaves e os mesmos parâmetros do português', (locale) => {
    expect(shape(DICTIONARIES[locale]).sort()).toEqual(reference)
  })

  it.each(LOCALES)('%s não tem texto vazio', (locale) => {
    expect(texts(DICTIONARIES[locale]).filter((text) => !text.trim())).toEqual([])
  })

  it.each(LOCALES)('%s declara o próprio idioma', (locale) => {
    expect(DICTIONARIES[locale].meta.locale).toBe(locale)
  })

  it('en e es estão traduzidos, não copiados do português', () => {
    const pt = DICTIONARIES['pt-BR']
    for (const locale of ['en', 'es'] as const) {
      const other = DICTIONARIES[locale]
      expect(other.home.title).not.toBe(pt.home.title)
      expect(other.lobby.start).not.toBe(pt.lobby.start)
      expect(other.break.checkinTitle).not.toBe(pt.break.checkinTitle)
    }
  })

  it('o plural acompanha o número', () => {
    expect(DICTIONARIES['pt-BR'].common.people(1)).toBe('1 pessoa')
    expect(DICTIONARIES['pt-BR'].common.people(4)).toBe('4 pessoas')
    expect(DICTIONARIES.en.common.people(1)).toBe('1 person')
    expect(DICTIONARIES['pt-BR'].lobby.spotsLeft(0)).toBe('A sala está cheia.')
  })
})

describe('detectLocale', () => {
  it('reconhece variações regionais', () => {
    expect(detectLocale(['pt-PT'])).toBe('pt-BR')
    expect(detectLocale(['es-AR', 'en'])).toBe('es')
    expect(detectLocale(['en-GB'])).toBe('en')
  })

  it('usa o primeiro idioma conhecido da lista', () => {
    expect(detectLocale(['fr-FR', 'de', 'es'])).toBe('es')
  })

  it('cai para inglês quando não conhece nenhum', () => {
    expect(detectLocale(['ja'])).toBe('en')
    expect(detectLocale([])).toBe('en')
  })
})
