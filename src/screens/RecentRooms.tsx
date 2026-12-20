import { LogIn } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { useLocation } from 'wouter'
import { slugFromInput } from '@shared/names'
import { ROOM_TTL_MS } from '@shared/protocol'
import type { RoomPreview } from '@shared/preview'
import { createRoom, getRoomPreview } from '../api/client'
import { Button, Card, cx, TextField } from '../design'
import { useI18n, type Dictionary } from '../i18n'
import { browserKey, loadProfile, markJoined } from '../room/identity'
import { habitForRoom } from '../room/habits'
import { forgetRoom, loadRecent, type RecentRoom } from '../room/recent'

interface Entry {
  room: RecentRoom
  preview: RoomPreview | null
}

/** As salas recentes, menos as de hábito: essas já têm o cartão do hábito para voltar. */
function rooms(): RecentRoom[] {
  return loadRecent().filter((room) => !habitForRoom(room.slug))
}

/** Visitada dentro do prazo da sala: a própria visita conta como uso, então a sala ainda existe. */
function fresh(room: RecentRoom, now: number): boolean {
  return now - room.at < ROOM_TTL_MS
}

/**
 * As salas em que a pessoa esteve neste navegador e que ainda existem, com a prévia de cada
 * uma. Sem conta: a lista fica no navegador. As visitadas dentro do prazo aparecem na hora;
 * as outras, só se a prévia confirmar que a sala segue de pé.
 */
function useRecentRooms(): Entry[] {
  const [entries, setEntries] = useState<Entry[]>(() => {
    const now = Date.now()
    return rooms()
      .filter((room) => fresh(room, now))
      .map((room) => ({ room, preview: null }))
  })

  useEffect(() => {
    const recent = rooms()
    if (recent.length === 0) return
    const controller = new AbortController()
    void Promise.all(
      recent.map(async (room) => {
        try {
          return { room, preview: await getRoomPreview(room.slug, controller.signal), failed: false }
        } catch {
          return { room, preview: null, failed: true }
        }
      }),
    ).then((results) => {
      if (controller.signal.aborted) return
      const now = Date.now()
      // A sala que não existe mais sai da lista; numa falha de rede, fica como estava.
      for (const result of results) if (!result.failed && !result.preview) forgetRoom(result.room.slug)
      setEntries(
        results
          .filter((result) => result.preview || (result.failed && fresh(result.room, now)))
          .map(({ room, preview }) => ({ room, preview })),
      )
    })
    return () => controller.abort()
  }, [])

  return entries
}

/** Dias de calendário entre a última visita e hoje: 0 é hoje, 1 é ontem. */
function daysSince(at: number, now: number): number {
  const day = (time: number) => {
    const date = new Date(time)
    return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())
  }
  return Math.max(0, Math.round((day(now) - day(at)) / 86_400_000))
}

type Kind = 'active' | 'ended' | 'idle'

/** Uma linha da lista: com gente agora (em destaque), encerrada ou vazia. */
function describe(entry: Entry, now: number, t: Dictionary): { kind: Kind; text: string } {
  const { preview } = entry
  // O espaço fixo segura a altura enquanto a prévia não chega.
  if (!preview) return { kind: 'idle', text: '\u00a0' }
  if (preview.phase === 'ended') return { kind: 'ended', text: t.home.roomEnded(daysSince(entry.room.at, now)) }
  // Quem fechou a aba fica uns minutos guardando o lugar, mas já não está na sala.
  const people = preview.members.filter((member) => member.connected).length
  if (people === 0) return { kind: 'idle', text: t.home.roomEmpty }
  const who = t.common.people(people)
  const status = t.home.roomStatus
  const text =
    preview.paused ? status.paused(who)
    : preview.phase === 'focus' ? status.focus(who, preview.cycle, preview.cycles)
    : preview.phase === 'break' ? status.break(who, preview.cycle, preview.cycles)
    : status.lobby(who)
  return { kind: 'active', text }
}

const TEXT_ACTION =
  'shrink-0 rounded-md px-2 py-1 text-sm font-bold text-ink-soft transition hover:text-ink hover:underline disabled:opacity-60'

/**
 * "Voltar pra uma sala", na página inicial de quem já usou: as salas recentes, a que tem
 * gente agora em destaque, e embaixo o campo para colar um link ou código. Sem salas
 * recentes, fica só o campo.
 */
export function BackToRoom({ className }: { className?: string }) {
  const { t, locale } = useI18n()
  const [, navigate] = useLocation()
  const entries = useRecentRooms()
  const [now] = useState(Date.now)
  const [link, setLink] = useState('')
  const [linkInvalid, setLinkInvalid] = useState(false)
  const [recreating, setRecreating] = useState<string | null>(null)
  const [recreateFailed, setRecreateFailed] = useState(false)

  const described = entries.map((entry) => ({ entry, ...describe(entry, now, t) }))
  // Quem tem gente agora vem primeiro; de resto, a ordem da última visita.
  described.sort((a, b) => Number(b.kind === 'active') - Number(a.kind === 'active'))

  const enter = (slug: string) => {
    // Quem volta já tinha entrado: vai direto para a sala, sem a antessala.
    if (loadProfile()) markJoined(slug, true)
    navigate(`/r/${slug}`)
  }

  /** Uma sala nova, no mesmo ritmo e com a mesma meta da que acabou. */
  const recreate = async (preview: RoomPreview) => {
    setRecreating(preview.slug)
    setRecreateFailed(false)
    try {
      const room = await createRoom({ rhythm: preview.rhythm, locale, ownerKey: browserKey(), goal: preview.goal || undefined })
      enter(room.slug)
    } catch {
      setRecreateFailed(true)
      setRecreating(null)
    }
  }

  const open = (event: FormEvent) => {
    event.preventDefault()
    const slug = slugFromInput(link)
    if (!slug) return setLinkInvalid(true)
    navigate(`/r/${slug}`)
  }

  const hasRooms = entries.length > 0

  return (
    <Card className={cx('lg:!p-7', className)} aria-labelledby={hasRooms ? 'back-title' : 'code-title'}>
      {hasRooms && (
        <>
          <h2 id="back-title" className="title text-xl lg:text-2xl">
            {t.home.backTitle}
          </h2>
          <ul className="mt-4 flex flex-col gap-1.5">
            {described.map(({ entry, kind, text }) => {
              const { preview } = entry
              const name = preview?.name ?? entry.room.name
              return (
                <li
                  key={entry.room.slug}
                  className={cx(
                    'flex items-center gap-3 rounded-xl border px-3.5 py-3',
                    kind === 'active' ? 'border-line bg-mist' : 'border-transparent',
                  )}
                >
                  <span aria-hidden="true" className={cx('size-2.5 shrink-0 rounded-full', kind === 'active' ? 'bg-go' : 'bg-ash')} />
                  <span className="min-w-0 flex-1">
                    <span className={cx('block truncate font-extrabold', kind !== 'active' && 'text-ink-soft')}>{name}</span>
                    <span className="block truncate text-sm text-ink-soft">{text}</span>
                  </span>
                  {kind === 'active' ? (
                    <Button
                      variant="outline"
                      size="sm"
                      aria-label={t.home.enterRoom(name)}
                      className="shrink-0 !rounded-lg"
                      onClick={() => enter(entry.room.slug)}
                    >
                      {t.home.enter}
                    </Button>
                  ) : kind === 'ended' && preview ? (
                    <button
                      type="button"
                      aria-label={t.home.recreateRoom(name)}
                      disabled={recreating !== null}
                      onClick={() => void recreate(preview)}
                      className={TEXT_ACTION}
                    >
                      {recreating === entry.room.slug ? t.home.creating : t.home.recreate}
                    </button>
                  ) : (
                    <button type="button" aria-label={t.home.enterRoom(name)} onClick={() => enter(entry.room.slug)} className={TEXT_ACTION}>
                      {t.home.enter}
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
          {recreateFailed && (
            <p role="alert" className="mt-2 text-sm font-bold text-tomato-ink">
              {t.home.recreateError}
            </p>
          )}
        </>
      )}

      <form onSubmit={open} noValidate className={cx(hasRooms && 'mt-5 border-t border-line pt-5')}>
        <h3 id="code-title" className={hasRooms ? 'font-bold' : 'title text-xl lg:text-2xl'}>
          {t.home.codeTitle}
        </h3>
        <div className="mt-3 flex items-start gap-2">
          <TextField
            label={t.home.codeLabel}
            hideLabel
            tone="outline"
            value={link}
            inputMode="url"
            autoCapitalize="none"
            spellCheck={false}
            placeholder={t.home.codePlaceholder}
            error={linkInvalid ? t.home.linkInvalid : undefined}
            className="flex-1"
            onChange={(event) => {
              setLink(event.target.value)
              setLinkInvalid(false)
            }}
          />
          <Button
            type="submit"
            variant="outline"
            className="h-11 shrink-0 !rounded-xl"
            trailingIcon={<LogIn className="size-4" aria-hidden="true" />}
          >
            {t.home.enter}
          </Button>
        </div>
      </form>
    </Card>
  )
}
