import { Ban, SmilePlus } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { cx, TextField } from '../design'
import { useT } from '../i18n'
import { MAX_HABIT_NAME } from '../room/habits'

/**
 * Emojis de hábitos comuns, em quatro linhas de oito com o "sem emoji" na frente. Só emojis
 * de uma figura, sem bandeiras: bandeira vira duas letras no Windows. Outro emoji qualquer
 * dá para digitar no começo do nome, pelo teclado.
 */
const HABIT_EMOJIS = [
  '📖', '✍️', '📝', '💻', '🧠', '🗣️', '🌍', '🎧',
  '🎸', '🎹', '🎨', '📷', '🧘', '🏃', '🏋️', '🚴',
  '💪', '🍳', '🧹', '🌱', '💧', '🛏️', '💼', '📈',
  '🔬', '🧮', '🎯', '🙏', '❤️', '☕', '🎮',
]

export interface HabitNameFieldProps {
  emoji: string
  text: string
  onEmoji: (emoji: string) => void
  onText: (text: string) => void
  error?: string
}

/**
 * O nome do hábito com um botão de emoji à esquerda. O botão abre, logo abaixo do campo,
 * uma grade de emojis; escolher um fecha a grade. Esc fecha sem fechar o diálogo.
 */
export function HabitNameField({ emoji, text, onEmoji, onText, error }: HabitNameFieldProps) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const gridId = useId()
  const button = useRef<HTMLButtonElement>(null)
  const input = useRef<HTMLInputElement>(null)
  // O emoji e o espaço contam no limite do nome guardado.
  const max = MAX_HABIT_NAME - (emoji ? emoji.length + 1 : 0)

  const pick = (choice: string) => {
    onEmoji(choice)
    if (text.length > MAX_HABIT_NAME - (choice ? choice.length + 1 : 0)) onText(text.slice(0, MAX_HABIT_NAME - choice.length - 1))
    setOpen(false)
    // Sem nome ainda, segue para o nome; com nome, volta ao botão (no celular, sem abrir o teclado).
    if (text.trim()) button.current?.focus()
    else input.current?.focus()
  }

  return (
    <div
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !open) return
        // O Esc fecharia o <dialog> inteiro; aqui fecha só a grade.
        event.preventDefault()
        event.stopPropagation()
        setOpen(false)
        button.current?.focus()
      }}
    >
      <TextField
        ref={input}
        label={t.habits.name}
        tone="outline"
        size="lg"
        value={text}
        maxLength={max}
        placeholder={t.habits.namePlaceholder}
        error={error}
        labelClassName="!mb-2"
        onChange={(event) => onText(event.target.value)}
        start={
          <button
            ref={button}
            type="button"
            aria-label={emoji ? t.habits.emojiChange(emoji) : t.habits.emojiPick}
            aria-expanded={open}
            aria-controls={gridId}
            onClick={() => setOpen((value) => !value)}
            className={cx(
              'grid size-12 shrink-0 place-items-center rounded-xl border-2 border-field-line bg-surface text-2xl leading-none outline-none transition',
              'hover:border-tomato focus-visible:border-tomato focus-visible:ring-2 focus-visible:ring-tomato aria-expanded:border-tomato',
            )}
          >
            {emoji || <SmilePlus className="size-5 text-ink-soft" aria-hidden="true" />}
          </button>
        }
      />
      {open && (
        <div
          id={gridId}
          role="group"
          aria-label={t.habits.emojiChoices}
          className="mt-2 grid grid-cols-8 gap-1 rounded-xl border-2 border-field-line bg-surface p-1.5"
        >
          {['', ...HABIT_EMOJIS].map((choice) => (
            <button
              key={choice || 'none'}
              type="button"
              aria-pressed={choice === emoji}
              aria-label={choice ? undefined : t.habits.noEmoji}
              onClick={() => pick(choice)}
              className={cx(
                'grid aspect-square place-items-center rounded-lg text-2xl leading-none outline-none transition',
                'hover:bg-fog focus-visible:ring-2 focus-visible:ring-tomato aria-pressed:bg-tomato-tint aria-pressed:ring-2 aria-pressed:ring-tomato',
              )}
            >
              {choice || <Ban className="size-5 text-ink-soft" aria-hidden="true" />}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
