import { EllipsisVertical, Share, SquarePlus } from 'lucide-react'
import { Button, Dialog } from '../design'
import { useT } from '../i18n'

export interface InstallGuideProps {
  /** iPhone e iPad: pelo Compartilhar do Safari. Android: pelo menu do navegador. */
  platform: 'ios' | 'android'
  open: boolean
  onClose: () => void
}

/** Os passos para pôr o Pairmodoro na tela de início quando o navegador não abre a janela dele. */
export function InstallGuide({ platform, open, onClose }: InstallGuideProps) {
  const t = useT()
  const ios = platform === 'ios'
  const icon = <img src="/apple-touch-icon.png" alt="" className="size-6 rounded-md" />
  const steps = ios
    ? [
        { text: t.install.guideStep1, icon: <Share className="size-5" /> },
        { text: t.install.guideStep2, icon: <SquarePlus className="size-5" /> },
        { text: t.install.guideStep3, icon },
      ]
    : [
        { text: t.install.androidStep1, icon: <EllipsisVertical className="size-5" /> },
        { text: t.install.androidStep2, icon: <SquarePlus className="size-5" /> },
        { text: t.install.guideStep3, icon },
      ]
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={ios ? t.install.guideTitle : t.install.androidTitle}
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
              className="grid size-7 shrink-0 place-items-center rounded-full bg-tomato-strong text-sm font-extrabold text-white"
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
      {ios && <p className="mt-4 text-xs">{t.install.guideOld}</p>}
    </Dialog>
  )
}
