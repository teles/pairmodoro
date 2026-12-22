package com.pairmodoro.widget

import com.pairmodoro.widget.RoomPreview.Phase

/** O que o widget mostra num instante. Sem nada do Android, para caber em teste. */
sealed interface WidgetState {
    /** Nenhuma sala para acompanhar, ou a sala não existe mais. */
    data object NoRoom : WidgetState

    /** Há uma sala, mas o servidor ainda não respondeu. */
    data object Loading : WidgetState

    data class Room(
        val slug: String,
        val name: String,
        val kind: Kind,
        /** Hora do celular em que a fase termina. Só com o relógio rodando. */
        val endsAt: Long?,
        val remainingMs: Long,
        /** Quanto da fase ainda falta, de 0 a 1. Nulo se o app não conhece o ritmo da sala. */
        val left: Float?,
        val cycle: Int,
        val cycles: Int,
        val pausedBy: String?,
        val admin: String?,
        /** Quem está na sala, com quem está conectado primeiro. */
        val people: List<Person>,
        val present: Int,
        val harvest: Int,
        val lastHarvest: Int?,
    ) : WidgetState {
        /** O relógio chegou a zero e o servidor ainda não contou qual é a fase seguinte. */
        val over: Boolean
            get() = endsAt != null && remainingMs == 0L
    }

    enum class Kind { FOCUS, BREAK, PAUSED, LOBBY, ENDED }

    data class Person(val initial: String, val color: String)
}

fun widgetState(slug: String?, entry: Entry?, now: Long): WidgetState {
    if (slug == null || entry?.gone == true) return WidgetState.NoRoom
    val snapshot = entry?.snapshot ?: return WidgetState.Loading
    val preview = snapshot.preview
    val kind = when {
        preview.phase == Phase.LOBBY -> WidgetState.Kind.LOBBY
        preview.phase == Phase.ENDED -> WidgetState.Kind.ENDED
        preview.paused -> WidgetState.Kind.PAUSED
        preview.phase == Phase.FOCUS -> WidgetState.Kind.FOCUS
        else -> WidgetState.Kind.BREAK
    }
    val endsAt = snapshot.endsAt
    val remainingMs = if (endsAt != null) (endsAt - now).coerceAtLeast(0) else preview.remainingMs
    return WidgetState.Room(
        slug = slug,
        name = preview.name,
        kind = kind,
        endsAt = endsAt,
        remainingMs = remainingMs,
        left = phaseMs(preview)?.let { (remainingMs.toFloat() / it).coerceIn(0f, 1f) },
        cycle = preview.cycle,
        cycles = preview.cycles,
        pausedBy = preview.pausedBy,
        admin = preview.members.firstOrNull { it.admin }?.name,
        people = preview.members.sortedByDescending { it.connected }.map {
            WidgetState.Person(it.name.trim().take(1).uppercase(), it.color)
        },
        present = preview.members.count { it.connected },
        harvest = preview.harvest,
        lastHarvest = preview.lastHarvest,
    )
}

private const val MINUTE = 60_000L

/**
 * Duração da fase atual, para o anel. São os números de `RHYTHMS`, em shared/protocol.ts. Um
 * ritmo que o app não conhece fica sem duração, e o anel aparece inteiro.
 */
internal fun phaseMs(preview: RoomPreview): Long? {
    val (focus, rest, lastRest) = when (preview.rhythm) {
        "short" -> Triple(25 * MINUTE, 5 * MINUTE, 5 * MINUTE)
        "long" -> Triple(25 * MINUTE, 5 * MINUTE, 15 * MINUTE)
        "demo" -> Triple(40_000L, 45_000L, 60_000L)
        else -> return null
    }
    return when (preview.phase) {
        Phase.FOCUS -> focus
        Phase.BREAK -> if (preview.cycle >= preview.cycles) lastRest else rest
        else -> null
    }
}

/** Os segundos que o relógio mostra: arredondados para cima, como no site. */
fun clockSeconds(ms: Long): Long = (ms.coerceAtLeast(0) + 999) / 1000
