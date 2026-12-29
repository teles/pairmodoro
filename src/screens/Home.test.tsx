import { screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createRoom } from '../api/client'
import { recordFocus } from '../room/history'
import { saveProfile } from '../room/identity'
import { renderApp } from '../test/render'
import { Home } from './Home'

vi.mock('../api/client', async (original) => ({
  ...(await original<typeof import('../api/client')>()),
  createRoom: vi.fn(),
}))

const create = vi.mocked(createRoom)

beforeEach(() => create.mockReset())

describe('Página inicial', () => {
  it('mostra a duração inteira de cada sessão, com a longa já escolhida', () => {
    renderApp(<Home />)
    const short = screen.getByRole('radio', { name: /Curta/ })
    const long = screen.getByRole('radio', { name: /Longa/ })
    expect(short).not.toBeChecked()
    expect(long).toBeChecked()
    expect(screen.getByText('30 min')).toBeInTheDocument()
    expect(screen.getByText('2h10')).toBeInTheDocument()
    // As pausas do meio entram na frase: 4 × 25 + 3 × 5 + 15 dá as 2h10 do total.
    expect(screen.getByText('4 focos de 25 min, pausas de 5 min e a última de 15 min')).toBeInTheDocument()
  })

  it('troca de sessão com um toque', async () => {
    const { user } = renderApp(<Home />)
    await user.click(screen.getByText('30 min'))
    expect(screen.getByRole('radio', { name: /Curta/ })).toBeChecked()
    expect(screen.getByRole('radio', { name: /Longa/ })).not.toBeChecked()
    expect(screen.getByText('Linha do tempo · sessão curta')).toBeInTheDocument()
  })

  it('pede o apelido antes de criar a sala', async () => {
    const { user } = renderApp(<Home />)
    await user.click(screen.getByRole('button', { name: 'Criar sala' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Escreva um apelido para criar a sala.')
    expect(screen.getByRole('textbox', { name: 'Seu apelido' })).toHaveAttribute('aria-invalid', 'true')
  })

  it('leva o link colado embaixo até a sala', async () => {
    const { user, history } = renderApp(<Home />)
    const field = screen.getByRole('textbox', { name: 'Link da sala' })
    await user.type(field, 'qualquer coisa')
    await user.click(screen.getByRole('button', { name: 'Ir para a sala' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Esse link não parece ser de uma sala.')
    await user.clear(field)
    await user.type(field, 'https://pairmodoro.com/r/lontra-calma-k7m2xq')
    await user.click(screen.getByRole('button', { name: 'Ir para a sala' }))
    expect(history.at(-1)).toBe('/r/lontra-calma-k7m2xq')
  })

  it('quem chega pela primeira vez pode ver a demonstração', async () => {
    const { user, history } = renderApp(<Home />)
    expect(screen.getByText('Sem cadastro. Você foca 2 ciclos curtos com 3 colegas simulados.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Ver demonstração · 3 min' }))
    expect(history.at(-1)).toBe('/demo')
  })

  it('o rodapé avisa que o app não tem relação com o dono das marcas Pomodoro', () => {
    renderApp(<Home />)
    expect(within(screen.getByRole('contentinfo')).getByText(/marcas registradas de Francesco Cirillo/)).toBeInTheDocument()
  })

  it('escreve a duração no formato de cada idioma', () => {
    renderApp(<Home />, { locale: 'en' })
    expect(screen.getByText('2h 10m')).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /Short/ })).toBeInTheDocument()
  })

  it('na primeira visita, a apresentação sem relógio de enfeite e o apelido vazio', () => {
    renderApp(<Home />)
    expect(screen.getByRole('heading', { level: 1, name: 'Pomodoro em grupo, no mesmo relógio.' })).toBeInTheDocument()
    expect(screen.queryByText('25:00')).not.toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Seu apelido' })).toHaveValue('')
    expect(screen.getByRole('textbox', { name: 'Seu apelido' })).toHaveAttribute('placeholder', 'Ex.: Teles')
    expect(screen.getByRole('heading', { name: 'Uma sessão, do começo ao fim' })).toBeInTheDocument()
  })
})

describe('Página inicial de quem já usou', () => {
  it('troca a apresentação pela saudação, com o apelido já preenchido', () => {
    saveProfile({ name: 'Bruno Lima', color: 'blue' })
    renderApp(<Home />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/^(Bom dia|Boa tarde|Boa noite), Bruno\.$/)
    expect(screen.getByText('Crie uma sala ou volte pra uma que já tem gente focando.')).toBeInTheDocument()
    expect(screen.queryByText('Pomodoro em grupo, no mesmo relógio.')).not.toBeInTheDocument()
    const room = screen.getByRole('region', { name: 'Nova sala' })
    expect(within(room).getByRole('textbox', { name: 'Seu apelido' })).toHaveValue('Bruno Lima')
    expect(within(room).getByText('Você cria a sala e recebe o link pra chamar até 7 pessoas.')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Uma sessão, do começo ao fim' })).not.toBeInTheDocument()
  })

  it('como funciona fica recolhido, e o passo a passo abre num toque', async () => {
    saveProfile({ name: 'Bruno', color: 'blue' })
    const { user } = renderApp(<Home />)
    const how = screen.getByRole('region', { name: 'Como funciona' })
    expect(within(how).getByRole('img')).toHaveAccessibleName(/^Linha do tempo · sessão longa\. Ciclo 1: Foco 25 min/)
    expect(within(how).getByText('Pausa longa')).toBeInTheDocument()
    const step = within(how).getByText('Antes: cada pessoa escreve no que vai focar.')
    expect(step).not.toBeVisible()
    await user.click(within(how).getByText('Ver o passo a passo'))
    expect(step).toBeVisible()
  })
})

describe('Nome da sala ao criar', () => {
  it('quem já usou pode dar um nome à sala, e ele vai junto no pedido', async () => {
    saveProfile({ name: 'Bruno', color: 'blue' })
    create.mockResolvedValue({ slug: 'time-de-design-k7m2xq', name: 'Time de design' })
    const { user, history } = renderApp(<Home />)
    const field = screen.getByRole('textbox', { name: /^Nome da sala/ })
    expect(field).toHaveAccessibleName('Nome da sala opcional')
    expect(field).toHaveAttribute('maxlength', '40')
    expect(field).toHaveAttribute('placeholder', 'Ex.: Time de design')
    expect(field).toHaveAccessibleDescription('Sem nome, a gente sorteia um, tipo Lontra Calma.')
    await user.type(field, '  Time de   design ')
    await user.click(screen.getByRole('button', { name: 'Criar sala' }))
    await waitFor(() => expect(history.at(-1)).toBe('/r/time-de-design-k7m2xq'))
    expect(create).toHaveBeenCalledTimes(1)
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ rhythm: 'long', locale: 'pt-BR', name: 'Time de design' }))
  })

  it('sem nome (ou só com espaços), o pedido vai sem ele e a sala ganha um sorteado', async () => {
    saveProfile({ name: 'Bruno', color: 'blue' })
    create.mockResolvedValue({ slug: 'lontra-calma-k7m2xq', name: 'Lontra Calma' })
    const { user, history } = renderApp(<Home />)
    await user.type(screen.getByRole('textbox', { name: /^Nome da sala/ }), '   ')
    await user.click(screen.getByRole('button', { name: 'Criar sala' }))
    await waitFor(() => expect(history.at(-1)).toBe('/r/lontra-calma-k7m2xq'))
    expect(create.mock.calls[0][0]).not.toHaveProperty('name')
  })

  it('na primeira visita o formulário fica curto, sem o campo do nome', () => {
    renderApp(<Home />)
    expect(screen.queryByRole('textbox', { name: /^Nome da sala/ })).not.toBeInTheDocument()
  })
})

describe('Seus pomodoros, na página inicial', () => {
  /** A sala conta `count` focos de 25 min para a pessoa, no dia de `now`. */
  function focuses(slug: string, count: number, now: number) {
    for (let seen = 0; seen <= count; seen += 1) recordFocus(slug, 'm1', seen, 25 * 60_000, now)
  }
  const DAY = 24 * 60 * 60 * 1000

  it('sem nenhum pomodoro, o cartão não ocupa a página', () => {
    saveProfile({ name: 'Bruno', color: 'blue' })
    renderApp(<Home />)
    expect(screen.queryByRole('region', { name: 'Seus pomodoros' })).not.toBeInTheDocument()
  })

  it('mostra hoje, a semana e o total, com o tempo de foco e o mapa das últimas semanas', () => {
    saveProfile({ name: 'Bruno', color: 'blue' })
    const now = Date.now()
    focuses('lontra-calma-k7m2xq', 3, now - 30 * DAY)
    focuses('time-de-design-b3d5fg', 2, now)
    renderApp(<Home />)
    const card = screen.getByRole('region', { name: 'Seus pomodoros' })
    const stat = (label: string) => within(card).getByText(label).parentElement!
    expect(stat('Hoje')).toHaveTextContent('Hoje250 min de foco')
    expect(stat('Esta semana')).toHaveTextContent(/^Esta semana2/)
    expect(stat('Total')).toHaveTextContent(/^Total5desde /)
    expect(within(card).getByRole('img')).toHaveAccessibleName('Últimas semanas: 2 dias com pomodoro')
    expect(within(card).getByText('Guardado só neste aparelho, sem conta.')).toBeInTheDocument()
    // 16 semanas de 7 dias; as 4 mais antigas ficam de fora no celular.
    const squares = within(card).getByRole('img').children
    expect(squares).toHaveLength(16 * 7)
    expect([...squares].filter((square) => square.className.includes('max-lg:hidden'))).toHaveLength(4 * 7)
    expect([...squares].filter((square) => square.className.includes('ring-2'))).toHaveLength(1)
  })

  it('aparece também em inglês e espanhol', () => {
    saveProfile({ name: 'Bruno', color: 'blue' })
    focuses('lontra-calma-k7m2xq', 1, Date.now())
    const en = renderApp(<Home />, { locale: 'en' })
    expect(screen.getByRole('region', { name: 'Your pomodoros' })).toHaveTextContent('Saved only on this device, no account.')
    en.unmount()
    renderApp(<Home />, { locale: 'es' })
    expect(screen.getByRole('region', { name: 'Tus pomodoros' })).toBeInTheDocument()
  })
})
