import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { applyTheme, setThemeChoice, themeChoice } from './scheme'

const css = readFileSync(resolve('src/index.css'), 'utf8')
const preload = readFileSync(resolve('public/theme.js'), 'utf8')

/** As declarações de um bloco do CSS, sem espaços nem ordem. */
function declarations(selector: string): string[] {
  const start = css.indexOf(`${selector} {`)
  expect(start).toBeGreaterThan(-1)
  const body = css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start))
  return body
    .split(';')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .sort()
}

describe('tema', () => {
  it('sem escolha guardada, segue o sistema', () => {
    expect(themeChoice()).toBe('system')
    localStorage.setItem('pairmodoro:theme', 'roxo')
    expect(themeChoice()).toBe('system')
  })

  it('guarda a escolha e põe o atributo no <html>; "sistema" tira os dois', () => {
    setThemeChoice('dark')
    expect(themeChoice()).toBe('dark')
    expect(document.documentElement.dataset.theme).toBe('dark')
    setThemeChoice('system')
    expect(localStorage.getItem('pairmodoro:theme')).toBeNull()
    expect(document.documentElement.dataset.theme).toBeUndefined()
  })

  it('a cor da barra do navegador acompanha o tema escolhido', () => {
    document.head.innerHTML =
      '<meta name="theme-color" content="#F4442E" media="(prefers-color-scheme: light)">' +
      '<meta name="theme-color" content="#1A1210" media="(prefers-color-scheme: dark)">'
    const colors = () => [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')].map((meta) => meta.content)
    applyTheme('dark')
    expect(colors()).toEqual(['#1A1210', '#1A1210'])
    applyTheme('system')
    expect(colors()).toEqual(['#F4442E', '#1A1210'])
    document.head.innerHTML = ''
  })

  it('o escuro escolhido e o escuro do sistema usam as mesmas cores', () => {
    const chosen = declarations(":root[data-theme='dark']")
    expect(chosen.length).toBeGreaterThan(10)
    expect(declarations(":root:not([data-theme='light'])")).toEqual(chosen)
  })

  it('o script de antes da pintura aplica a escolha guardada', () => {
    localStorage.setItem('pairmodoro:theme', 'dark')
    new Function(preload)()
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(themeChoice()).toBe('dark')
  })
})
