import { describe, expect, it } from 'vitest'
import { toPreview } from './preview.ts'
import { RHYTHMS } from './protocol.ts'
import { apply, createRoom, join, tick, type RoomRecord } from './room.ts'

const T0 = 1_700_000_000_000
const FOCUS = RHYTHMS.long.focusMs
const BREAK = RHYTHMS.long.breakMs

/** Sala longa com Ana (admin), Bruno e Carla. */
function threePeople() {
  let record = createRoom({ slug: 'lontra-calma-k7m2xq', name: 'Lontra Calma', rhythm: 'long', ownerKey: 'key-ana', now: T0 })
  const ids: Record<string, string> = {}
  for (const who of ['Ana', 'Bruno', 'Carla']) {
    const result = join(record, { key: `key-${who.toLowerCase()}`, name: who, color: 'tomato' }, T0)
    if (!result.memberId) throw new Error(`entrada recusada: ${result.rejected}`)
    record = result.record
    ids[who] = result.memberId
  }
  return { record, ids }
}

function must(result: ReturnType<typeof apply>): RoomRecord {
  if (!result.ok) throw new Error(`evento recusado: ${result.error}`)
  return result.record
}

describe('prévia da sala', () => {
  it('não traz pausa nem colheita na antessala', () => {
    const { record } = threePeople()
    const preview = toPreview(record.state, T0)
    expect(preview.pausedBy).toBeNull()
    expect(preview.lastHarvest).toBeNull()
  })

  it('diz quem pausou o foco, pelo nome', () => {
    const { record, ids } = threePeople()
    const started = must(apply(record, ids.Ana, { type: 'start' }, T0))
    expect(toPreview(started.state, T0 + 1000).pausedBy).toBeNull()

    const paused = must(apply(started, ids.Ana, { type: 'pause' }, T0 + 60_000))
    const preview = toPreview(paused.state, T0 + 61_000)
    expect(preview.paused).toBe(true)
    expect(preview.pausedBy).toBe('Ana')
    // Só o nome: o id de quem pausou não sai da sala.
    expect(JSON.stringify(preview)).not.toContain(ids.Ana)

    const resumed = must(apply(paused, ids.Ana, { type: 'resume' }, T0 + 120_000))
    expect(toPreview(resumed.state, T0 + 121_000).pausedBy).toBeNull()
  })

  it('não inventa um nome quando quem pausou já saiu da sala', () => {
    const { record, ids } = threePeople()
    const started = must(apply(record, ids.Ana, { type: 'start' }, T0))
    const paused = must(apply(started, ids.Ana, { type: 'pause' }, T0 + 60_000))
    const left = must(apply(paused, ids.Ana, { type: 'leave', successorId: ids.Bruno }, T0 + 70_000))
    const preview = toPreview(left.state, T0 + 71_000)
    expect(preview.members.map((member) => member.name)).not.toContain('Ana')
    expect(preview.paused).toBe(true)
    expect(preview.pausedBy).toBeNull()
  })

  it('conta os tomates do foco que acabou só na pausa logo depois dele', () => {
    const { record, ids } = threePeople()
    const started = must(apply(record, ids.Ana, { type: 'start' }, T0))
    expect(toPreview(started.state, T0 + 1000).lastHarvest).toBeNull()

    const inBreak = tick(started, T0 + FOCUS).record
    const preview = toPreview(inBreak.state, T0 + FOCUS + 1000)
    expect(preview.phase).toBe('break')
    expect(preview.lastHarvest).toBe(3)
    expect(preview.harvest).toBe(3)

    const nextFocus = tick(inBreak, T0 + FOCUS + BREAK).record
    const after = toPreview(nextFocus.state, T0 + FOCUS + BREAK + 1000)
    expect(after.phase).toBe('focus')
    expect(after.lastHarvest).toBeNull()
    expect(after.harvest).toBe(3)
  })

  it('não conta colheita quando o foco foi pulado', () => {
    const { record, ids } = threePeople()
    const started = must(apply(record, ids.Ana, { type: 'start' }, T0))
    const skipped = must(apply(started, ids.Ana, { type: 'skip' }, T0 + 60_000))
    const preview = toPreview(skipped.state, T0 + 61_000)
    expect(preview.phase).toBe('break')
    expect(preview.lastHarvest).toBeNull()
  })
})
