import { describe, expect, it } from 'vitest'
import { fitsInFrame, MAX_FRAME_BYTES, parseEvent } from './events.ts'

const KEY = 'a1b2c3d4e5f60718293a4b5c6d7e8f90'

function hello(key: unknown) {
  return parseEvent(JSON.stringify({ type: 'hello', key, name: 'Ana', color: 'tomato' }))
}

describe('o que chega pelo WebSocket', () => {
  it('aceita a chave no formato que o navegador gera', () => {
    expect(hello(KEY)).toEqual({ type: 'hello', key: KEY, name: 'Ana', color: 'tomato' })
  })

  it('esvazia chaves fora do formato, para a entrada ser recusada', () => {
    for (const bad of ['', 'curta', '__proto__', 'constructor', 'x'.repeat(65), `${KEY} `, `${KEY}\n`, 'com espaço no meio 123', 42, null, { a: 1 }]) {
      expect(hello(bad)).toMatchObject({ type: 'hello', key: '' })
    }
  })

  it('só devolve os campos conhecidos de cada evento', () => {
    expect(parseEvent('{"type":"chat","text":"oi","admin":true,"__proto__":{"x":1}}')).toEqual({
      type: 'chat',
      text: 'oi',
    })
    expect(parseEvent('{"type":"start","memberId":"m1"}')).toEqual({ type: 'start' })
  })

  it('recusa o que não é um evento', () => {
    for (const raw of ['', 'ping!', 'null', '[]', '"start"', '{"type":"apagar_tudo"}', '{"type":"chat","text":7}', '{"type":"set_rhythm","rhythm":"constructor"}', '{"type":"away","on":"sim"}']) {
      expect(parseEvent(raw)).toBeNull()
    }
  })

  it('recusa ids que a sala nunca distribuiria', () => {
    expect(parseEvent('{"type":"kick","memberId":"m2"}')).toEqual({ type: 'kick', memberId: 'm2' })
    expect(parseEvent('{"type":"kick","memberId":""}')).toBeNull()
    expect(parseEvent(JSON.stringify({ type: 'kick', memberId: 'm'.repeat(17) }))).toBeNull()
    expect(parseEvent(JSON.stringify({ type: 'resolve_request', id: 'r'.repeat(17), accept: true }))).toBeNull()
    expect(parseEvent(JSON.stringify({ type: 'leave', successorId: 7 }))).toBeNull()
    expect(parseEvent('{"type":"leave"}')).toEqual({ type: 'leave' })
  })

  it('mede o quadro em bytes, não em caracteres', () => {
    expect(fitsInFrame('a'.repeat(MAX_FRAME_BYTES))).toBe(true)
    expect(fitsInFrame('a'.repeat(MAX_FRAME_BYTES + 1))).toBe(false)
    // "ã" ocupa dois bytes.
    expect(fitsInFrame('ã'.repeat(MAX_FRAME_BYTES / 2))).toBe(true)
    expect(fitsInFrame('ã'.repeat(MAX_FRAME_BYTES / 2 + 1))).toBe(false)
  })
})
