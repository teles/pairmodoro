import { Bell, Check, Pencil, Plus, Users } from 'lucide-react'
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { useLocation } from 'wouter'
import { Button, Card, Chip, cx, Dialog, Segmented, Switch, TextField } from '../design'
import { useI18n, useT, type Locale } from '../i18n'
import { openHabitRoom } from '../room/habitRoom'
import {
  addHabit,
  editHabit,
  EVERY_DAY,
  joinHabitName,
  lastDays,
  linkHabitRoom,
  loadHabits,
  MAX_HABIT_NAME,
  MAX_HABITS,
  MAX_PER_DAY,
  recordHabitProgress,
  reminderDays,
  removeHabit,
  setHabitReminder,
  splitHabitName,
  streak,
  today,
  useHabits,
  type Habit,
  type HabitReminder,
} from '../room/habits'
import { askPermission, removeReminder, saveReminder, usePushAvailable } from '../room/push'
import { HabitNameField } from './HabitNameField'

/** Nome do dia da semana (0 é domingo) no idioma do site, sem o ponto da abreviação. */
function weekdayName(locale: Locale, day: number, style: 'short' | 'long'): string {
  // 4/1/2026 foi um domingo.
  const name = new Intl.DateTimeFormat(locale, { weekday: style, timeZone: 'UTC' }).format(new Date(Date.UTC(2026, 0, 4 + day)))
  return name.replace(/\.$/, '')
}

/** Os dias da semana na ordem do idioma: domingo primeiro, ou segunda no espanhol. */
function weekOrder(start: number): number[] {
  return EVERY_DAY.map((_, index) => (start + index) % 7)
}

/** "lembrete às 20:00", com os dias quando não são todos: "dias úteis", "fins de semana" ou a lista. */
function useReminderLabel(): (reminder: HabitReminder) => string {
  const { t, locale } = useI18n()
  return (reminder) => {
    const days = reminderDays(reminder)
    if (days.length === 7) return t.habits.reminderAt(reminder.time)
    const key = days.join()
    const summary =
      key === '1,2,3,4,5'
        ? t.habits.weekdays
        : key === '0,6'
          ? t.habits.weekends
          : weekOrder(t.habits.weekStart)
              .filter((day) => days.includes(day))
              .map((day) => weekdayName(locale, day, 'short'))
              .join(', ')
    return t.habits.reminderSchedule(reminder.time, summary)
  }
}

/** Os dias do lembrete: um botão por dia, de ligar e desligar. Pelo menos um fica marcado. */
function WeekdayPicker({ value, onChange }: { value: number[]; onChange: (days: number[]) => void }) {
  const { t, locale } = useI18n()
  const toggle = (day: number) => {
    if (value.includes(day)) {
      if (value.length > 1) onChange(value.filter((item) => item !== day))
    } else {
      onChange([...value, day].sort((a, b) => a - b))
    }
  }
  return (
    <div className="mt-3">
      <p id="habit-reminder-days" className="mb-2 text-sm font-bold">
        {t.habits.reminderDays}
      </p>
      <div role="group" aria-labelledby="habit-reminder-days" className="grid grid-cols-7 gap-1.5">
        {weekOrder(t.habits.weekStart).map((day) => {
          const on = value.includes(day)
          return (
            <button
              key={day}
              type="button"
              aria-pressed={on}
              aria-label={weekdayName(locale, day, 'long')}
              onClick={() => toggle(day)}
              className={cx(
                'min-h-10 rounded-md px-0.5 text-center text-sm font-bold capitalize transition',
                on ? 'bg-tomato-strong text-white shadow-cta' : 'bg-fog text-ink hover:bg-ash',
              )}
            >
              {weekdayName(locale, day, 'short')}
            </button>
          )
        })}
      </div>
    </div>
  )
}

/**
 * Lembretes guardados antes da escolha dos dias não sabem abrir a sala do hábito. Na primeira
 * visita depois da mudança, cada um é trocado no servidor pelo mesmo, agora com o hábito e todos
 * os dias. Sem os avisos liberados, fica para a próxima visita.
 */
let upgrading = false
async function upgradeReminders(locale: Locale): Promise<void> {
  if (upgrading) return
  upgrading = true
  try {
    for (const habit of loadHabits()) {
      const reminder = habit.reminder
      if (!reminder || reminder.days) continue
      const days = [...EVERY_DAY]
      const id = await saveReminder({ id: reminder.id, habitId: habit.id, time: reminder.time, days, name: habit.name, locale })
      if (id) setHabitReminder(habit.id, { id, time: reminder.time, days })
    }
  } finally {
    upgrading = false
  }
}

/** Os quadradinhos dos últimos dias: cheio com a meta cumprida, claro com parte dela. */
export function HabitDays({ habit, now }: { habit: Habit; now: number }) {
  const t = useT()
  const days = lastDays(habit, now)
  const done = days.filter((day) => day.state === 'done').length
  return (
    <div role="img" aria-label={t.habits.daysSummary(done, days.length)} className="mt-2 grid grid-cols-14 gap-1">
      {days.map((day) => (
        <span
          key={day.key}
          className={cx(
            'aspect-square rounded-[4px]',
            day.state === 'done' ? 'bg-tomato' : day.state === 'partial' ? 'bg-tomato-soft' : 'bg-ash',
            day.today && 'ring-2 ring-ink/75 ring-inset',
          )}
        />
      ))}
    </div>
  )
}

export interface HabitCardProps {
  habit: Habit
  now: number
  /** Botão no pé do cartão, como o "Começar". */
  action?: ReactNode
  onEdit?: () => void
  /** Borda tomate: o cartão em destaque na tela final. */
  highlight?: boolean
  className?: string
}

/** Um hábito: nome, meta, como está hoje, a sequência de dias e as duas últimas semanas. */
export function HabitCard({ habit, now, action, onEdit, highlight = false, className }: HabitCardProps) {
  const t = useT()
  const reminderLabel = useReminderLabel()
  const count = today(habit, now)
  const done = count >= habit.perDay
  const days = streak(habit, now)
  return (
    <article
      className={cx(
        'flex h-full flex-col rounded-2xl border-2 bg-surface p-4 lg:p-5',
        highlight ? 'border-tomato' : 'border-line',
        className,
      )}
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="title truncate text-xl leading-tight">{habit.name}</h3>
          <p className="mt-0.5 text-sm text-ink-soft">{t.habits.perDay(habit.perDay)}</p>
          {habit.reminder && (
            <p className="mt-0.5 flex items-center gap-1 text-xs font-semibold text-ink-soft">
              <Bell className="size-3.5 shrink-0" aria-hidden="true" />
              {reminderLabel(habit.reminder)}
            </p>
          )}
        </div>
        {done ? (
          <Chip tone="go" icon={<Check className="size-3" strokeWidth={3} aria-hidden="true" />}>
            {t.habits.doneToday}
          </Chip>
        ) : (
          <Chip tone="neutral">{t.habits.today(count, habit.perDay)}</Chip>
        )}
        {onEdit && (
          <button
            type="button"
            aria-label={t.habits.edit(habit.name)}
            onClick={onEdit}
            className="-mt-1.5 -mr-1.5 grid size-8 shrink-0 place-items-center rounded-full text-ink-soft transition hover:bg-fog hover:text-ink"
          >
            <Pencil className="size-4" aria-hidden="true" />
          </button>
        )}
      </div>
      <p className="mt-4 flex items-center justify-between gap-2 text-xs">
        <span className={cx('font-extrabold', days > 0 ? 'text-tomato-ink' : 'text-ink-soft')}>{t.habits.streak(days)}</span>
        <span className="font-semibold text-ink-soft">{t.habits.lastDays}</span>
      </p>
      <HabitDays habit={habit} now={now} />
      {action && <div className="mt-4 lg:mt-auto lg:pt-4">{action}</div>}
    </article>
  )
}

interface HabitDialogProps {
  habit: Habit | null
  onClose: () => void
  /** Nome sugerido para um hábito novo, como a meta da sala de outra pessoa. */
  initialName?: string
  onCreated?: (habit: Habit) => void
}

const DEFAULT_REMINDER_TIME = '20:00'

/** Criar ou editar um hábito. Montado a cada abertura, para começar do que está guardado. */
function HabitDialog({ habit, onClose, initialName = '', onCreated }: HabitDialogProps) {
  const { t, locale } = useI18n()
  const [initial] = useState(() => splitHabitName(habit?.name ?? initialName.slice(0, MAX_HABIT_NAME)))
  const [emoji, setEmoji] = useState(initial.emoji)
  const [text, setText] = useState(initial.text)
  const [perDay, setPerDay] = useState(String(habit?.perDay ?? 1))
  const [missing, setMissing] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const pushAvailable = usePushAvailable()
  const [remind, setRemind] = useState(Boolean(habit?.reminder))
  const [time, setTime] = useState(habit?.reminder?.time ?? DEFAULT_REMINDER_TIME)
  const [days, setDays] = useState(() => (habit?.reminder ? reminderDays(habit.reminder) : [...EVERY_DAY]))
  const [saving, setSaving] = useState(false)
  const [reminderError, setReminderError] = useState<string | null>(null)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!text.trim()) return setMissing(true)
    const input = { name: joinHabitName(emoji, text), perDay: Number(perDay) }
    let saved = habit
    if (habit) editHabit(habit.id, input)
    else {
      saved = addHabit(input)
      if (saved) onCreated?.(saved)
    }
    if (saved && pushAvailable) {
      const current = loadHabits().find((item) => item.id === saved.id)
      if (remind && current) {
        setSaving(true)
        const allowed = await askPermission()
        const id = allowed
          ? await saveReminder({ id: current.reminder?.id ?? null, habitId: current.id, time, days, name: current.name, locale })
          : null
        setSaving(false)
        if (!id) {
          // O hábito já foi guardado; o que falhou foi só o lembrete. A pessoa tenta de novo pelo lápis.
          setRemind(false)
          return setReminderError(allowed ? t.habits.reminderError : t.habits.reminderBlocked)
        }
        setHabitReminder(current.id, { id, time, days })
      } else if (!remind && current?.reminder) {
        void removeReminder(current.reminder.id)
        setHabitReminder(current.id, null)
      }
    }
    onClose()
  }

  const options = Array.from({ length: MAX_PER_DAY }, (_, index) => ({ value: String(index + 1), label: String(index + 1) }))

  return (
    <Dialog open sheet onClose={onClose} title={habit ? t.habits.editTitle : t.habits.newTitle}>
      {confirming && habit ? (
        <div className="text-ink">
          <p className="text-base text-pretty">{t.habits.removeConfirm(habit.name)}</p>
          <div className="mt-6 flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={() => setConfirming(false)}>
              {t.habits.cancel}
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                removeHabit(habit.id)
                onClose()
              }}
            >
              {t.habits.removeYes}
            </Button>
          </div>
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="flex flex-col gap-5 pt-2 text-ink">
          <HabitNameField
            emoji={emoji}
            text={text}
            onEmoji={setEmoji}
            onText={(value) => {
              setText(value)
              setMissing(false)
            }}
            error={missing ? t.habits.nameRequired : undefined}
          />
          <div>
            <p aria-hidden="true" className="mb-2 text-sm font-bold">
              {t.habits.perDayLabel}
            </p>
            <Segmented label={t.habits.perDayLabel} size="lg" value={perDay} options={options} onChange={setPerDay} />
          </div>
          {pushAvailable && (
            <div>
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p id="habit-reminder" className="text-sm font-bold">
                    {t.habits.reminder}
                  </p>
                  <p className="text-xs text-ink-soft text-pretty">{t.habits.reminderNote}</p>
                </div>
                <Switch
                  aria-labelledby="habit-reminder"
                  checked={remind}
                  onChange={(on) => {
                    setRemind(on)
                    setReminderError(null)
                  }}
                />
              </div>
              {remind && (
                <TextField
                  label={t.habits.reminderTime}
                  type="time"
                  tone="outline"
                  value={time}
                  required
                  className="mt-3"
                  labelClassName="!mb-2"
                  onChange={(event) => setTime(event.target.value || DEFAULT_REMINDER_TIME)}
                />
              )}
              {remind && <WeekdayPicker value={days} onChange={setDays} />}
              {reminderError && (
                <p role="alert" className="mt-2 text-sm font-semibold text-tomato-ink">
                  {reminderError}
                </p>
              )}
            </div>
          )}
          <div className="text-sm text-ink-soft">
            <p className="text-pretty">{t.habits.roomNote}</p>
            <p className="mt-1 text-xs text-ink-mute">{t.habits.localNote}</p>
          </div>
          <div className="flex flex-col gap-2">
            <Button type="submit" variant="primary" size="lg" block disabled={saving} className="!rounded-2xl">
              {habit ? t.habits.save : t.habits.create}
            </Button>
            {habit && (
              <Button type="button" variant="soft" block onClick={() => setConfirming(true)}>
                {t.habits.remove}
              </Button>
            )}
          </div>
        </form>
      )}
    </Dialog>
  )
}

export interface JoinHabitCardProps {
  room: { slug: string; name: string; goal: string }
  /** Quem está vendo, na sala: o foco que a pessoa já fez nela conta no hábito novo. */
  memberId: string
  focusCount: number
  className?: string
}

/**
 * Na sala fixa do hábito de outra pessoa: faz dela um hábito deste navegador também. O
 * hábito novo fica ligado à mesma sala, e o que a pessoa já focou nela hoje já conta.
 */
export function JoinHabitCard({ room, memberId, focusCount, className }: JoinHabitCardProps) {
  const t = useT()
  const habits = useHabits()
  const [open, setOpen] = useState(false)
  const dialog = open && (
    <HabitDialog
      habit={null}
      initialName={room.goal}
      onClose={() => setOpen(false)}
      onCreated={(habit) => {
        linkHabitRoom(habit.id, room)
        recordHabitProgress(room.slug, memberId, focusCount)
      }}
    />
  )
  // Com o hábito criado, o cartão some, mas o diálogo fica aberto até a pessoa fechar.
  if (habits.length >= MAX_HABITS || habits.some((habit) => habit.room?.slug === room.slug)) return dialog || null

  return (
    <Card className={className}>
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-tomato-tint text-tomato">
          <Users className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-extrabold">{t.habits.joinTitle}</h2>
          <p className="mt-1 text-sm text-ink-soft text-pretty">{t.habits.joinBody(room.goal)}</p>
          <Button variant="primary" className="mt-4 !rounded-xl" onClick={() => setOpen(true)}>
            {t.habits.joinCta}
          </Button>
        </div>
      </div>
      {dialog}
    </Card>
  )
}

export interface HabitsSectionProps {
  /** Sala de hábito com o ritmo de demonstração (só no desenvolvimento). */
  demoRhythm?: boolean
  className?: string
}

/**
 * "Seus hábitos", na página inicial de quem já usou: um cartão por hábito e o cartão
 * tracejado para criar outro. O botão de cada um volta para a sala fixa do hábito ou, se
 * ela expirou ou ainda não existe, cria outra com o nome do hábito como meta.
 */
export function HabitsSection({ demoRhythm = false, className }: HabitsSectionProps) {
  const { t, locale } = useI18n()
  const [, navigate] = useLocation()
  const habits = useHabits()
  const [editing, setEditing] = useState<{ habit: Habit | null; key: number } | null>(null)
  const [starting, setStarting] = useState<string | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  // A hora de quando a página abriu basta para dizer o que é "hoje" nos cartões.
  const [now] = useState(Date.now)

  const open = (habit: Habit | null) => setEditing((current) => ({ habit, key: (current?.key ?? 0) + 1 }))
  const dialog = editing && <HabitDialog key={editing.key} habit={editing.habit} onClose={() => setEditing(null)} />

  // Lembretes de antes da escolha dos dias passam a abrir a sala do hábito.
  useEffect(() => {
    void upgradeReminders(locale)
  }, [locale])

  const start = async (habit: Habit) => {
    setStarting(habit.id)
    setFailed(null)
    try {
      navigate(`/r/${await openHabitRoom(habit, { locale, demo: demoRhythm })}`)
    } catch {
      setFailed(habit.id)
      setStarting(null)
    }
  }

  return (
    <section aria-labelledby="habits-title" className={className}>
      <h2 id="habits-title" className="title mb-3 px-1 text-xl lg:text-2xl">
        {t.habits.title}
      </h2>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 lg:gap-4">
        {habits.map((habit) => (
          <li key={habit.id}>
            <HabitCard
              habit={habit}
              now={now}
              onEdit={() => open(habit)}
              action={
                <>
                  {/* Contorno: na página, o único botão tomate cheio é o de criar sala. */}
                  <Button
                    variant="outline"
                    block
                    disabled={starting !== null}
                    className="!rounded-xl"
                    onClick={() => void start(habit)}
                  >
                    {starting === habit.id ? t.habits.starting : habit.room ? t.habits.openRoomFor(habit.name) : t.habits.createRoomFor(habit.name)}
                  </Button>
                  {failed === habit.id && (
                    <p role="alert" className="mt-2 text-center text-sm font-bold text-tomato-ink">
                      {t.habits.startError}
                    </p>
                  )}
                </>
              }
            />
          </li>
        ))}
        {habits.length < MAX_HABITS && (
          <li>
            <button
              type="button"
              onClick={() => open(null)}
              className="flex h-full w-full items-center justify-center gap-2.5 rounded-2xl border-2 border-dashed border-tomato-soft px-4 py-3.5 font-extrabold text-tomato-ink transition hover:bg-tomato-tint lg:min-h-52 lg:flex-col lg:gap-3"
            >
              <span className="grid size-8 place-items-center rounded-full border-2 border-tomato-soft lg:size-11">
                <Plus className="size-4 lg:size-5" aria-hidden="true" />
              </span>
              {t.habits.add}
              <span className="hidden max-w-56 text-center text-sm font-normal text-ink-soft text-pretty lg:block">
                {t.habits.addHint}
              </span>
            </button>
          </li>
        )}
      </ul>
      {dialog}
    </section>
  )
}
