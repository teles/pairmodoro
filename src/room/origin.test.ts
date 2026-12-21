import { afterEach, describe, expect, it } from 'vitest'
import { captureOrigin, loadOrigin, originOf } from './origin'

const HOST = 'pairmodoro.com'

describe('de onde veio a visita', () => {
  it('o botão "Visit website" do Product Hunt traz ref e utm_source, sem site de origem', () => {
    expect(originOf('?ref=producthunt&utm_source=producthunt', '', HOST)).toBe('producthunt')
  })

  it('aceita a marca em qualquer caixa e os apelidos comuns', () => {
    expect(originOf('?utm_source=LinkedIn', '', HOST)).toBe('linkedin')
    expect(originOf('?ref=hn', '', HOST)).toBe('hackernews')
    expect(originOf('?utm_source=twitter', '', HOST)).toBe('x')
  })

  it('sem marca, reconhece o site de onde a pessoa veio', () => {
    expect(originOf('', 'https://www.tabnews.com.br/teles/pitch', HOST)).toBe('tabnews')
    expect(originOf('', 'https://www.linkedin.com/', HOST)).toBe('linkedin')
    expect(originOf('', 'https://lnkd.in/abc', HOST)).toBe('linkedin')
    expect(originOf('', 'https://www.google.com.br/', HOST)).toBe('search')
    expect(originOf('', 'https://news.ycombinator.com/item?id=1', HOST)).toBe('hackernews')
  })

  it('fora da lista não vira origem: nem marca desconhecida, nem site qualquer, nem o próprio site', () => {
    expect(originOf('?ref=newsletter-da-ana', '', HOST)).toBeNull()
    expect(originOf('', 'https://blog.qualquer.dev/post', HOST)).toBeNull()
    expect(originOf('', 'https://pairmodoro.com/r/lontra', HOST)).toBeNull()
    expect(originOf('', 'not a url', HOST)).toBeNull()
    // Um nome parecido não engana o reconhecimento.
    expect(originOf('', 'https://producthunt.com.golpe.example/', HOST)).toBeNull()
    expect(originOf('?ref=__proto__', '', HOST)).toBeNull()
  })
})

describe('guardar a origem na aba', () => {
  afterEach(() => history.replaceState(null, '', '/'))

  it('guarda a origem, tira as marcas do endereço e mantém o resto', () => {
    history.replaceState(null, '', '/demo?ref=producthunt&utm_source=producthunt&utm_medium=x&lang=en#topo')
    captureOrigin()
    expect(loadOrigin()).toBe('producthunt')
    expect(`${location.pathname}${location.search}${location.hash}`).toBe('/demo?lang=en#topo')
  })

  it('vale a primeira origem da visita', () => {
    history.replaceState(null, '', '/?ref=producthunt')
    captureOrigin()
    history.replaceState(null, '', '/?ref=linkedin')
    captureOrigin()
    expect(loadOrigin()).toBe('producthunt')
  })

  it('sem marca, não mexe no endereço nem guarda nada', () => {
    history.replaceState(null, '', '/r/lontra-calma-k7m2xq')
    captureOrigin()
    expect(loadOrigin()).toBeNull()
    expect(location.pathname).toBe('/r/lontra-calma-k7m2xq')
  })

  it('ignora um valor guardado que não é da lista', () => {
    sessionStorage.setItem('pairmodoro:origin', 'outro')
    expect(loadOrigin()).toBeNull()
  })
})
