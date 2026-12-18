import type { HTMLAttributes } from 'react'
import { cx } from './cx'

export interface ClockProps extends HTMLAttributes<HTMLParagraphElement> {
  /** O tempo já formatado: "24:59". */
  value: string
}

/**
 * Os dígitos grandes do timer.
 *
 * Dois cuidados moram aqui (na classe `digits`): todos os números ocupam a mesma
 * largura, para o relógio não tremer quando 00:08 vira 00:07, e o conjunto é
 * recuado um pouco para a esquerda, porque o itálico inclina os dígitos para a
 * direita e eles pareceriam fora do centro.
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
