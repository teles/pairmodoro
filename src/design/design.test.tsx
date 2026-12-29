import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { Avatar, Button, Clock, Dialog, initialOf, Notice, Segmented, TextField } from '.'

describe('Button', () => {
  it('é um botão comum, que não envia formulário sem querer', () => {
    render(<Button>Copiar link</Button>)
    expect(screen.getByRole('button', { name: 'Copiar link' })).toHaveAttribute('type', 'button')
  })

  it('não dispara quando está desabilitado', async () => {
    const onClick = vi.fn()
    render(
      <Button disabled onClick={onClick}>
        Começar foco
      </Button>,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Começar foco' }))
    expect(onClick).not.toHaveBeenCalled()
  })
})

describe('Avatar', () => {
  it('mostra a inicial em maiúscula', () => {
    expect(initialOf('  bruno')).toBe('B')
    expect(initialOf('élida')).toBe('É')
    expect(initialOf('')).toBe('?')
  })

  it('não quebra emoji ao meio', () => {
    expect(initialOf('🍅 tomate')).toBe('🍅')
  })

  it('é decorativo: o nome vem do texto ao lado', () => {
    const { container } = render(<Avatar name="Ana" color="tomato" />)
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true')
    expect(container).toHaveTextContent('A')
  })
})

describe('Segmented', () => {
  const options = [
    { value: 'a', label: '25 / 5' },
    { value: 'b', label: '50 / 10' },
    { value: 'c', label: 'Demo' },
  ]

  function Harness({ onChange, readOnly }: { onChange: (value: string) => void; readOnly?: boolean }) {
    const [value, setValue] = useState('a')
    return (
      <Segmented
        label="Ritmo da sala"
        value={value}
        options={options}
        readOnly={readOnly}
        onChange={(next) => {
          setValue(next)
          onChange(next)
        }}
      />
    )
  }

  it('funciona como um grupo de rádio', () => {
    render(<Harness onChange={() => {}} />)
    expect(screen.getByRole('radiogroup', { name: 'Ritmo da sala' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: '25 / 5' })).toBeChecked()
    expect(screen.getByRole('radio', { name: '50 / 10' })).not.toBeChecked()
  })

  it('troca com clique', async () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)
    await userEvent.click(screen.getByRole('radio', { name: '50 / 10' }))
    expect(onChange).toHaveBeenCalledWith('b')
    expect(screen.getByRole('radio', { name: '50 / 10' })).toBeChecked()
  })

  it('troca com as setas, dando a volta, e leva o foco junto', async () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)
    await userEvent.tab()
    expect(screen.getByRole('radio', { name: '25 / 5' })).toHaveFocus()
    await userEvent.keyboard('{ArrowLeft}')
    expect(onChange).toHaveBeenLastCalledWith('c')
    expect(screen.getByRole('radio', { name: 'Demo' })).toHaveFocus()
    await userEvent.keyboard('{ArrowRight}')
    expect(onChange).toHaveBeenLastCalledWith('a')
  })

  it('só mostra a escolha quando é somente leitura', async () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} readOnly />)
    await userEvent.click(screen.getByRole('radio', { name: '50 / 10' }))
    await userEvent.keyboard('{ArrowRight}')
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.getByRole('radiogroup')).toHaveAttribute('aria-readonly', 'true')
  })
})

describe('TextField', () => {
  it('liga o rótulo ao campo, mesmo escondido', () => {
    render(<TextField label="Link da sala" hideLabel />)
    expect(screen.getByLabelText('Link da sala')).toBeInTheDocument()
  })

  it('anuncia o erro e marca o campo como inválido', () => {
    render(<TextField label="Seu apelido" error="Escreva um apelido para criar a sala." />)
    const input = screen.getByLabelText('Seu apelido')
    expect(input).toBeInvalid()
    expect(input).toHaveAccessibleDescription('Escreva um apelido para criar a sala.')
    expect(screen.getByRole('alert')).toHaveTextContent('Escreva um apelido')
  })

  it('a dica descreve o campo sem virar alerta', () => {
    render(<TextField label="Seu apelido" hint="É como o grupo vê você." />)
    expect(screen.getByLabelText('Seu apelido')).toHaveAccessibleDescription('É como o grupo vê você.')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('o texto ao lado do rótulo entra no nome do campo, separado por um espaço', () => {
    render(<TextField label="Nome da sala" labelAside="opcional" />)
    expect(screen.getByRole('textbox')).toHaveAccessibleName('Nome da sala opcional')
  })

  it('com o rótulo escondido, o texto ao lado não aparece nem entra no nome', () => {
    render(<TextField label="Nome da sala" labelAside="opcional" hideLabel />)
    expect(screen.getByRole('textbox')).toHaveAccessibleName('Nome da sala')
    expect(screen.queryByText('opcional')).not.toBeInTheDocument()
  })
})

describe('Dialog', () => {
  it('abre com título e some quando fecha', () => {
    const { rerender } = render(
      <Dialog open title="Encerrar a sessão para todos?" onClose={() => {}}>
        O grupo vai direto para o resumo.
      </Dialog>,
    )
    expect(screen.getByRole('dialog', { name: 'Encerrar a sessão para todos?' })).toBeInTheDocument()
    rerender(<Dialog open={false} title="Encerrar a sessão para todos?" onClose={() => {}} />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('trava a rolagem da página enquanto está aberto', () => {
    const root = document.documentElement
    const { rerender } = render(<Dialog open title="Novo hábito" onClose={() => {}} />)
    expect(root.style.overflow).toBe('hidden')
    rerender(<Dialog open={false} title="Novo hábito" onClose={() => {}} />)
    expect(root.style.overflow).toBe('')
  })

  it('avisa quando o navegador fecha o diálogo (tecla Esc)', () => {
    const onClose = vi.fn()
    render(<Dialog open title="Remover Bruno da sala?" onClose={onClose} />)
    screen.getByRole('dialog').dispatchEvent(new Event('close'))
    expect(onClose).toHaveBeenCalled()
  })
})

describe('Notice', () => {
  it('avisa com calma por padrão e na hora quando é alerta', () => {
    const { rerender } = render(<Notice title="Reconectando" />)
    expect(screen.getByRole('status')).toHaveTextContent('Reconectando')
    rerender(<Notice title="O foco 2 de 4 começa em 30 segundos" role="alert" tone="tomato" />)
    expect(screen.getByRole('alert')).toHaveTextContent('começa em 30 segundos')
  })
})

describe('Clock', () => {
  it('é um timer que não é lido em voz alta a cada segundo', () => {
    render(<Clock value="24:59" />)
    const clock = screen.getByRole('timer')
    expect(clock).toHaveTextContent('24:59')
    expect(clock).toHaveAttribute('aria-live', 'off')
  })

  it('usa a classe dos dígitos de largura fixa e aceita tamanho de fora', () => {
    render(<Clock value="00:07" className="text-8xl" aria-label="7 segundos" />)
    const clock = screen.getByRole('timer', { name: '7 segundos' })
    expect(clock).toHaveClass('digits', 'text-center', 'text-8xl')
  })
})
