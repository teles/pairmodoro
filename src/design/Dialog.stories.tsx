import { useState } from 'react'
import preview from '../../.storybook/preview'
import { Button } from './Button'
import { Dialog } from './Dialog'

const meta = preview.meta({
  title: 'Design/Dialog',
  component: Dialog,
  tags: ['autodocs'],
  args: { open: true, title: 'Remover Bruno da sala?', onClose: () => {} },
  argTypes: { actions: { control: false } },
  render: function Render(args) {
    const [open, setOpen] = useState(args.open)
    return (
      <>
        <Button variant="outline" onClick={() => setOpen(true)}>
          Abrir diálogo
        </Button>
        <Dialog
          {...args}
          open={open}
          onClose={() => setOpen(false)}
          actions={
            <>
              <Button variant="secondary" onClick={() => setOpen(false)}>
                Cancelar
              </Button>
              <Button variant="primary" onClick={() => setOpen(false)}>
                Remover
              </Button>
            </>
          }
        >
          <p>Bruno sai agora e pode voltar pelo link. O timer continua para o resto do grupo.</p>
        </Dialog>
      </>
    )
  },
})

/** Usa o `<dialog>` nativo: foco preso, Esc fecha, fundo escurecido. */
export const Confirm = meta.story()
