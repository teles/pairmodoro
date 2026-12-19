import { Share, SquarePlus } from 'lucide-react'
import { Button, Dialog } from '../design'
import { useT } from '../i18n'

/** Os passos para pôr o Pairmodoro na tela de início do iPhone ou do iPad. */
export function InstallGuide({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT()
  const steps = [
    { text: t.install.guideStep1, icon: <Share className="size-5" /> },
    { text: t.install.guideStep2, icon: <SquarePlus className="size-5" /> },
    { text: t.install.guideStep3, icon: <img src="/apple-touch-icon.png" alt="" className="size-6 rounded-md" /> },
  ]
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t.install.guideTitle}
      actions={
        <Button variant="primary" block onClick={onClose}>
          {t.install.guideDone}
        </Button>
      }
    >
      <p>{t.install.guideSubtitle}</p>
      <ol className="mt-4 grid gap-3">
        {steps.map((step, index) => (
          <li key={step.text} className="flex items-center gap-3 text-ink">
            <span
              aria-hidden="true"
              className="grid size-7 shrink-0 place-items-center rounded-full bg-tomato text-sm font-extrabold text-white"
            >
              {index + 1}
            </span>
            <span className="flex-1 text-sm font-semibold">{step.text}</span>
            <span aria-hidden="true" className="shrink-0 text-ink-soft">
              {step.icon}
            </span>
          </li>
        ))}
      </ol>
      <p className="mt-4 text-xs">{t.install.guideOld}</p>
    </Dialog>
  )
}
