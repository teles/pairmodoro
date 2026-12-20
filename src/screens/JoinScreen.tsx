import { ArrowRight, Flag } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { AVATAR_COLORS, MAX_NAME_LENGTH, type AvatarColor } from '@shared/protocol'
import type { RoomPreview } from '@shared/preview'
import { Avatar, AVATAR_BACKGROUNDS, AvatarStack, Button, Card, Chip, cx, TextField } from '../design'
import { useI18n } from '../i18n'
import { suggestColor, type Profile } from '../room/identity'
import { formatClock } from '../room/time'
import { CenteredPage } from './shell'

export interface JoinScreenProps {
  preview: RoomPreview
  /** Relógio do servidor, para a contagem bater com a de quem já está na sala. */
  now: number
  /** Apelido e cor usados da última vez neste navegador. */
  initial: Profile | null
  onJoin: (profile: Profile) => void
}

/** Antessala: quem recebeu o link vê a sala por fora e escolhe apelido e cor antes de entrar. */
export function JoinScreen({ preview, now, initial, onJoin }: JoinScreenProps) {
  const { t, list } = useI18n()
  const taken = preview.members.map((member) => member.color)
  const [name, setName] = useState(initial?.name ?? '')
  const [color, setColor] = useState<AvatarColor>(() =>
    initial && !taken.includes(initial.color) ? initial.color : suggestColor(taken),
  )
  const [missing, setMissing] = useState(false)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const clean = name.replace(/\s+/g, ' ').trim()
    if (!clean) return setMissing(true)
    onJoin({ name: clean, color })
  }

  const phase = preview.paused ? 'paused' : preview.phase
  const left = formatClock(Math.max(0, (preview.phaseEndsAt ?? now) - now))
  const status = preview.paused
    ? t.join.statusPaused(preview.cycle, preview.cycles)
    : preview.phase === 'focus'
      ? t.join.statusFocus(left, preview.cycle, preview.cycles)
      : preview.phase === 'break'
        ? t.join.statusBreak(left)
        : preview.phase === 'ended'
          ? t.join.statusEnded
          : preview.startsOnJoin
            ? t.join.statusStartsOnJoin
            : t.join.statusLobby

  // Sala criada por um assistente com "começar ao entrar": entrar já abre o primeiro foco.
  const hint = preview.phase === 'lobby' && preview.startsOnJoin ? t.join.hintStartsOnJoin : t.join.hint[preview.phase]

  // Quem fechou a aba fica uns minutos guardando o lugar, mas já não está na sala.
  const here = preview.members.filter((member) => member.connected)
  const names = here.map((member) =>
    member.admin ? `${member.name} (${t.common.admin})` : member.name,
  )

  return (
    <CenteredPage footer={t.join.footer}>
      <Card padding="lg">
        <div className="text-center">
          <p className="text-sm font-semibold text-ink-soft">{t.join.invited}</p>
          <h1 className="title mt-1 text-4xl break-words sm:text-5xl">{preview.name}</h1>
          <p className="mt-4 flex flex-wrap items-center justify-center gap-2 text-sm font-bold text-ink-soft">
            <Chip tone={preview.phase === 'focus' ? 'solid' : 'tomato'} dot={preview.phase === 'focus' ? 'white' : 'tomato'} size="md">
              {t.join.phase[phase]}
            </Chip>
            <span className="tabular-nums">{status}</span>
          </p>
        </div>

        <div className="my-6 border-t border-line" />

        <div className="flex flex-wrap items-center justify-center gap-3 text-sm">
          {here.length > 0 ? (
            <>
              <AvatarStack people={here} />
              <p className="text-ink-soft">
                <strong className="font-bold text-ink">{list(names)}</strong>{' '}
                {t.join.alreadyHere(here.length)}
              </p>
            </>
          ) : (
            <p className="text-ink-soft">{t.join.nobodyHere}</p>
          )}
        </div>

        {preview.goal && (
          <div className="mt-5 flex gap-3 rounded-lg border border-line bg-tomato-tint p-4">
            <Flag className="mt-0.5 size-5 shrink-0 text-tomato" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-xs font-bold text-tomato-ink">{t.join.goalLabel}</p>
              <p className="font-bold break-words">{preview.goal}</p>
            </div>
          </div>
        )}

        <form onSubmit={submit} noValidate className="mt-6">
          <div className="flex items-end gap-3">
            <Avatar name={name || '?'} color={color} size="lg" className="mb-0.5" />
            <TextField
              className="flex-1"
              label={t.join.nameLabel}
              tone="tint"
              size="lg"
              value={name}
              maxLength={MAX_NAME_LENGTH}
              autoComplete="nickname"
              autoFocus
              placeholder={t.join.namePlaceholder}
              onChange={(event) => {
                setName(event.target.value)
                setMissing(false)
              }}
            />
          </div>
          {missing && (
            <p role="alert" className="mt-2 text-xs font-bold text-tomato-ink">
              {t.join.nameRequired}
            </p>
          )}

          <fieldset className="mt-4 flex flex-wrap items-center gap-2">
            <legend className="float-left mr-2 text-xs font-bold text-ink-soft">{t.join.colorLabel}:</legend>
            {AVATAR_COLORS.map((option) => (
              <label key={option} className="cursor-pointer">
                <input
                  type="radio"
                  name="color"
                  value={option}
                  checked={option === color}
                  onChange={() => setColor(option)}
                  className="peer sr-only"
                />
                <span
                  title={t.join.colors[option]}
                  className={cx(
                    'block size-7 rounded-full ring-offset-2 ring-offset-white transition',
                    'peer-checked:ring-2 peer-checked:ring-ink peer-focus-visible:ring-2 peer-focus-visible:ring-ink',
                    AVATAR_BACKGROUNDS[option],
                  )}
                />
                <span className="sr-only">{t.join.colors[option]}</span>
              </label>
            ))}
          </fieldset>

          <Button
            type="submit"
            variant="primary"
            size="lg"
            block
            className="mt-6"
            trailingIcon={<ArrowRight className="size-5" aria-hidden="true" />}
          >
            {t.join.enter}
          </Button>
          <p className="mt-3 text-center text-sm text-ink-soft">{hint}</p>
        </form>
      </Card>
    </CenteredPage>
  )
}
