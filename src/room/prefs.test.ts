import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { roomPref, setRoomPref, useRoomPref } from './prefs'

describe('preferências da sala neste navegador', () => {
  afterEach(() => vi.restoreAllMocks())

  it('as duas começam desligadas', () => {
    expect(roomPref('keepAwake')).toBe(false)
    expect(roomPref('confirmLeave')).toBe(false)
  })

  it('cada uma liga e desliga sozinha, e fica guardada', () => {
    setRoomPref('keepAwake', true)
    expect(roomPref('keepAwake')).toBe(true)
    expect(roomPref('confirmLeave')).toBe(false)
    expect(localStorage.getItem('pairmodoro:keep-awake')).toBe('on')
    setRoomPref('keepAwake', false)
    expect(roomPref('keepAwake')).toBe(false)
    expect(localStorage.getItem('pairmodoro:keep-awake')).toBeNull()
  })

  it('quem usa em dois pontos da tela vê a mesma escolha', () => {
    const menu = renderHook(() => useRoomPref('confirmLeave'))
    const room = renderHook(() => useRoomPref('confirmLeave'))
    expect(room.result.current[0]).toBe(false)
    act(() => menu.result.current[1](true))
    expect(menu.result.current[0]).toBe(true)
    expect(room.result.current[0]).toBe(true)
  })

  it('acompanha a mudança feita em outra aba', () => {
    const { result } = renderHook(() => useRoomPref('keepAwake'))
    act(() => {
      localStorage.setItem('pairmodoro:keep-awake', 'on')
      window.dispatchEvent(new StorageEvent('storage', { key: 'pairmodoro:keep-awake' }))
    })
    expect(result.current[0]).toBe(true)
  })

  it('sem armazenamento, a escolha vale até recarregar', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('sem espaço')
    })
    setRoomPref('confirmLeave', true)
    expect(roomPref('confirmLeave')).toBe(true)
    vi.restoreAllMocks()
    // Com o armazenamento de volta, o que vale é o que for gravado.
    setRoomPref('confirmLeave', false)
    expect(roomPref('confirmLeave')).toBe(false)
  })
})
