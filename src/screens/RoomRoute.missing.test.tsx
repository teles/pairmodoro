import { screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { receivePort, resetApp } from '../room/twa'
import { renderApp } from '../test/render'
import { RoomRoute } from './RoomRoute'

vi.mock('../api/client', async (original) => ({
  ...(await original<typeof import('../api/client')>()),
  getRoomPreview: vi.fn(async () => null),
}))

afterEach(() => {
  resetApp()
})

it('conta ao app Android que a sala do link não existe mais, para o widget largar dela', async () => {
  const postMessage = vi.fn()
  receivePort(
    { origin: 'android-app://pairmodoro.com/com.pairmodoro', ports: [{ postMessage }] as unknown as MessagePort[] },
    'pairmodoro.com',
  )
  renderApp(<RoomRoute slug="lontra-calma-k7m2xq" />)
  await screen.findByRole('heading')
  await vi.waitFor(() => expect(postMessage).toHaveBeenCalledWith('{"type":"left","slug":"lontra-calma-k7m2xq"}'))
})
