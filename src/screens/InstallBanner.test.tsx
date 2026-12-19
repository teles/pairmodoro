import { act, screen, within } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { listenForInstall, resetInstall } from '../install'
import { renderApp } from '../test/render'
import { Scenario } from '../test/scenario'
import { InstallBanner } from './InstallBanner'
import { RoomScreen } from './room/RoomScreen'

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15'
const ANDROID = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/143.0 Mobile Safari/537.36'

function chromeOffersInstall() {
  const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
    prompt: vi.fn(() => Promise.resolve()),
    userChoice: Promise.resolve({ outcome: 'accepted' as const }),
  })
  act(() => {
    window.dispatchEvent(event)
  })
  return event
}

function room(extra: Partial<Parameters<typeof RoomScreen>[0]> = {}) {
  const scenario = new Scenario()
  return renderApp(
    <RoomScreen state={scenario.state} you={scenario.id('Bruno')} now={scenario.now} shareUrl="https://pairmodoro.com/r/x" send={() => {}} onLeave={() => {}} {...extra} />,
  )
}

beforeAll(() => listenForInstall())
afterEach(() => {
  resetInstall()
  vi.restoreAllMocks()
})

describe('faixa de instalar na página inicial', () => {
  it('não aparece quando não dá para instalar', () => {
    renderApp(<InstallBanner />)
    expect(screen.queryByRole('button', { name: 'Instalar' })).not.toBeInTheDocument()
  })

  it('no Chrome do computador, fala em janela própria e o botão abre a janela do navegador', async () => {
    const { user } = renderApp(<InstallBanner />)
    const event = chromeOffersInstall()
    expect(screen.getByText('Pairmodoro como app')).toBeInTheDocument()
    expect(screen.getByText('Abre numa janela própria, sem as abas do navegador.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Instalar' }))
    expect(event.prompt).toHaveBeenCalledTimes(1)
  })

  it('no iPhone, explica que liga os avisos e mostra os passos do Safari', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(IPHONE)
    const { user } = renderApp(<InstallBanner />)
    expect(screen.getByText('Pairmodoro no seu celular')).toBeInTheDocument()
    expect(screen.getByText('Abre pelo ícone, em tela cheia. No iPhone, é o que liga os avisos.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Instalar' }))
    const guide = screen.getByRole('dialog', { name: 'Instale no iPhone' })
    expect(within(guide).getAllByRole('listitem')).toHaveLength(3)
    expect(within(guide).getByText('Escolha Adicionar à Tela de Início, com Abrir como App Web ligado.')).toBeInTheDocument()
    await user.click(within(guide).getByRole('button', { name: 'Entendi' }))
    expect(screen.queryByRole('dialog', { name: 'Instale no iPhone' })).not.toBeInTheDocument()
  })

  it('no Android, antes de o navegador liberar, mostra o caminho pelo menu; depois, abre a janela', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ANDROID)
    const { user } = renderApp(<InstallBanner />)
    expect(screen.getByText('Pairmodoro no seu celular')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Instalar' }))
    const guide = screen.getByRole('dialog', { name: 'Instale no Android' })
    expect(within(guide).getByText('Escolha Instalar app ou Adicionar à tela inicial.')).toBeInTheDocument()
    await user.click(within(guide).getByRole('button', { name: 'Entendi' }))
    const event = chromeOffersInstall()
    await user.click(screen.getByRole('button', { name: 'Instalar' }))
    expect(event.prompt).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog', { name: 'Instale no Android' })).not.toBeInTheDocument()
  })

  it('dispensada, some e não volta', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(IPHONE)
    const { user, unmount } = renderApp(<InstallBanner />)
    await user.click(screen.getByRole('button', { name: 'Dispensar' }))
    expect(screen.queryByRole('button', { name: 'Instalar' })).not.toBeInTheDocument()
    unmount()
    renderApp(<InstallBanner />)
    expect(screen.queryByRole('button', { name: 'Instalar' })).not.toBeInTheDocument()
  })
})

describe('instalar de dentro da sala', () => {
  it('em Ajustes, a linha App abre a janela do navegador', async () => {
    const { user } = room()
    const event = chromeOffersInstall()
    await user.click(screen.getByRole('button', { name: 'Ajustes' }))
    await user.click(screen.getByRole('button', { name: 'Instalar o app' }))
    expect(event.prompt).toHaveBeenCalledTimes(1)
  })

  it('sem como instalar, a linha App não aparece', async () => {
    const { user } = room()
    await user.click(screen.getByRole('button', { name: 'Ajustes' }))
    expect(screen.queryByRole('button', { name: 'Instalar o app' })).not.toBeInTheDocument()
  })

  it('na antessala do iPhone, explica os avisos e leva aos passos', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(IPHONE)
    const { user } = room({ notify: 'unsupported' })
    expect(screen.getByText(/No iPhone, os avisos funcionam com o app instalado\./)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Como instalar' }))
    expect(screen.getByRole('dialog', { name: 'Instale no iPhone' })).toBeInTheDocument()
  })
})
