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

  it('nome da sala: só texto, e só o campo conhecido', () => {
    expect(parseEvent('{"type":"set_name","name":"Time de design","slug":"outra-sala-k7m2xq"}')).toEqual({
      type: 'set_name',
      name: 'Time de design',
    })
    for (const name of [7, null, ['Time'], { a: 1 }, undefined]) {
      expect(parseEvent(JSON.stringify({ type: 'set_name', name }))).toBeNull()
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

  it('nota da sessão: de 1 a 5, e motivos só da lista fixa', () => {
    expect(parseEvent('{"type":"rate","score":3}')).toEqual({ type: 'rate', score: 3 })
    for (const score of [0, 6, 2.5, '3', null]) {
      expect(parseEvent(JSON.stringify({ type: 'rate', score }))).toBeNull()
    }
    expect(parseEvent('{"type":"rate_reasons","reasons":["too_few","too_few","chat_helped"]}')).toEqual({
      type: 'rate_reasons',
      reasons: ['too_few', 'chat_helped'],
    })
    expect(parseEvent('{"type":"rate_reasons","reasons":[]}')).toEqual({ type: 'rate_reasons', reasons: [] })
    for (const reasons of [['texto livre'], 'too_few', [1], Array(7).fill('too_few'), null]) {
      expect(parseEvent(JSON.stringify({ type: 'rate_reasons', reasons }))).toBeNull()
    }
  })

  it('acerto de relógio: só com um número de verdade em `t`', () => {
    expect(parseEvent('{"type":"sync","t":1234.5,"now":1}')).toEqual({ type: 'sync', t: 1234.5 })
    for (const raw of ['{"type":"sync"}', '{"type":"sync","t":"1"}', '{"type":"sync","t":null}', '{"type":"sync","t":1e400}']) {
      expect(parseEvent(raw)).toBeNull()
    }
  })

  it('relato do relógio: números dentro de um minuto, atraso opcional', () => {
    expect(parseEvent('{"type":"clock","rtt":140,"lag":-3.5,"x":1}')).toEqual({ type: 'clock', rtt: 140, lag: -3.5 })
    expect(parseEvent('{"type":"clock","rtt":0}')).toEqual({ type: 'clock', rtt: 0 })
    for (const raw of [
      '{"type":"clock"}',
      '{"type":"clock","rtt":-1}',
      '{"type":"clock","rtt":60001}',
      '{"type":"clock","rtt":"140"}',
      '{"type":"clock","rtt":140,"lag":null}',
      '{"type":"clock","rtt":140,"lag":-60001}',
    ]) {
      expect(parseEvent(raw)).toBeNull()
    }
  })

  it('mede o quadro em bytes, não em caracteres', () => {
    expect(fitsInFrame('a'.repeat(MAX_FRAME_BYTES))).toBe(true)
    expect(fitsInFrame('a'.repeat(MAX_FRAME_BYTES + 1))).toBe(false)
    // "ã" ocupa dois bytes.
    expect(fitsInFrame('ã'.repeat(MAX_FRAME_BYTES / 2))).toBe(true)
    expect(fitsInFrame('ã'.repeat(MAX_FRAME_BYTES / 2 + 1))).toBe(false)
  })
})
