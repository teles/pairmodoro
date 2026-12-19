import type { HTMLAttributes } from 'react'
import { cx } from './cx'

export interface ClockProps extends HTMLAttributes<HTMLParagraphElement> {
  /** O tempo já formatado: "24:59". */
  value: string
}

/**
 * Os dígitos grandes do timer.
 *
 * A classe `digits` usa a fonte dos títulos com todos os números da mesma largura,
 * para o relógio não tremer quando 00:08 vira 00:07.
 *
 * O leitor de tela não anuncia cada segundo (`aria-live="off"`); os avisos
 * importantes são falados à parte.
 */
export function Clock({ value, className, ...rest }: ClockProps) {
  return (
    <p role="timer" aria-live="off" className={cx('digits text-center', className)} {...rest}>
      {value}
    </p>
  )
}
