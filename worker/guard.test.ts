import { describe, expect, it } from 'vitest'
import { clientKey, isFromAnotherSite } from './guard.ts'

function request(url: string, headers: Record<string, string> = {}): Request {
  return new Request(url, { headers })
}

describe('pedidos vindos de outro site', () => {
  const url = 'https://pairmodoro.example/api/rooms'

  it('aceita o próprio site', () => {
    expect(isFromAnotherSite(request(url, { origin: 'https://pairmodoro.example' }))).toBe(false)
  })

  it('aceita quem não é navegador, que não manda Origin', () => {
    expect(isFromAnotherSite(request(url))).toBe(false)
  })

  it('recusa outro endereço, mesmo parecido', () => {
    expect(isFromAnotherSite(request(url, { origin: 'https://evil.example' }))).toBe(true)
    expect(isFromAnotherSite(request(url, { origin: 'https://pairmodoro.example.evil.example' }))).toBe(true)
    expect(isFromAnotherSite(request(url, { origin: 'https://sub.pairmodoro.example' }))).toBe(true)
    expect(isFromAnotherSite(request(url, { origin: 'https://pairmodoro.example:8443' }))).toBe(true)
  })

  it('recusa Origin "null" e texto que não é endereço', () => {
    expect(isFromAnotherSite(request(url, { origin: 'null' }))).toBe(true)
    expect(isFromAnotherSite(request(url, { origin: 'pairmodoro.example' }))).toBe(true)
  })

  it('vale para o endereço local do desenvolvimento', () => {
    const local = 'http://localhost:5173/api/rooms'
    expect(isFromAnotherSite(request(local, { origin: 'http://localhost:5173' }))).toBe(false)
    expect(isFromAnotherSite(request(local, { origin: 'http://127.0.0.1:5173' }))).toBe(true)
  })
})

describe('chave dos limites por IP', () => {
  const url = 'https://pairmodoro.example/api/rooms'

  it('usa o IPv4 inteiro', () => {
    expect(clientKey(request(url, { 'cf-connecting-ip': '203.0.113.7' }))).toBe('203.0.113.7')
  })

  it('junta os endereços IPv6 do mesmo bloco /64', () => {
    const one = clientKey(request(url, { 'cf-connecting-ip': '2001:db8:abcd:12:1111:2222:3333:4444' }))
    const two = clientKey(request(url, { 'cf-connecting-ip': '2001:db8:abcd:12:aaaa:bbbb:cccc:dddd' }))
    const other = clientKey(request(url, { 'cf-connecting-ip': '2001:db8:abcd:13:1111:2222:3333:4444' }))
    expect(one).toBe('2001:db8:abcd:12')
    expect(two).toBe(one)
    expect(other).not.toBe(one)
  })

  it('sem o cabeçalho da Cloudflare, todos caem na mesma chave', () => {
    expect(clientKey(request(url))).toBe('unknown')
  })
})
