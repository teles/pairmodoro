import { ChevronRight } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'wouter'
import { ROOM_TTL_MS } from '@shared/protocol'
import type { RoomPreview } from '@shared/preview'
import { getRoomPreview } from '../api/client'
import { cx } from '../design'
import { useI18n } from '../i18n'
import { loadProfile, markJoined } from '../room/identity'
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
 * "Voltar para a sala", no topo da página inicial: as salas em que a pessoa esteve neste
 * navegador e que ainda existem, com a fase e quantas pessoas estão nelas. Sem conta: a
 * lista fica no navegador. As visitadas dentro do prazo aparecem na hora; as outras,
 * só se a prévia confirmar que a sala segue de pé.
 */
export function RecentRooms() {
  const { t } = useI18n()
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

  if (entries.length === 0) return null

  return (
    <section aria-labelledby="recent-title" className="mx-4 mt-2 mb-4 lg:mx-0 lg:mb-6">
      <h2 id="recent-title" className="mb-2 px-1 text-sm font-bold">
        {t.home.recentTitle(entries.length)}
      </h2>
      <ul className="flex flex-col gap-2 lg:grid lg:grid-cols-3 lg:gap-3">
        {entries.map(({ room, preview }) => {
          const phase = preview ? (preview.paused ? 'paused' : preview.phase) : null
          // Quem fechou a aba fica uns minutos guardando o lugar, mas já não está na sala.
          const people = preview?.members.filter((member) => member.connected).length ?? 0
          return (
            <li key={room.slug}>
              <Link
                href={`/r/${room.slug}`}
                // Quem volta já tinha entrado: vai direto para a sala, sem a antessala.
                onClick={() => {
                  if (loadProfile()) markJoined(room.slug, true)
                }}
                className="flex items-center gap-3 rounded-2xl border-2 border-line bg-surface px-4 py-3 transition hover:border-ash"
              >
                <span
                  aria-hidden="true"
                  className={cx(
                    'size-2.5 shrink-0 rounded-full',
                    phase === 'focus' ? 'bg-tomato' : phase === 'break' || phase === 'paused' ? 'bg-break' : 'bg-ash',
                  )}
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-extrabold">{preview?.name ?? room.name}</span>
                  {/* O espaço fixo segura a altura enquanto a prévia não chega. */}
                  <span className="block truncate text-sm text-ink-soft">
                    {phase ? `${t.join.phase[phase]} · ${people > 0 ? t.common.people(people) : t.home.recentNobody}` : '\u00a0'}
                  </span>
                </span>
                <ChevronRight className="size-5 shrink-0 text-tomato" aria-hidden="true" />
              </Link>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
