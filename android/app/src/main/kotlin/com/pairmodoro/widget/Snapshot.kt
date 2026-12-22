package com.pairmodoro.widget

import com.pairmodoro.widget.RoomPreview.Phase
import org.json.JSONException
import org.json.JSONObject

/** A última resposta do servidor sobre uma sala, com a hora do celular em que ela chegou. */
data class Snapshot(
    val preview: RoomPreview,
    val fetchedAt: Long,
    /** Desde quando a sala está nesta fase, neste ciclo e com o relógio assim, até onde o app viu. */
    val changedAt: Long,
) {
    val running: Boolean
        get() = !preview.paused && (preview.phase == Phase.FOCUS || preview.phase == Phase.BREAK)

    /**
     * Hora do celular em que a fase termina. Nulo com o relógio parado.
     *
     * Sai do tempo que falta, e não da hora do servidor: assim o relógio do celular pode estar
     * errado. A resposta leva um instante para chegar, então a conta fica esse instante atrasada.
     * É o lado seguro: quando o app pergunta de novo, a fase já virou no servidor.
     */
    val endsAt: Long?
        get() = if (running) fetchedAt + preview.remainingMs else null

    /** A resposta seguinte da mesma sala. */
    fun next(preview: RoomPreview, now: Long): Snapshot {
        val same = preview.phase == this.preview.phase && preview.paused == this.preview.paused && preview.cycle == this.preview.cycle
        return Snapshot(preview, fetchedAt = now, changedAt = if (same) changedAt else now)
    }

    companion object {
        fun first(preview: RoomPreview, now: Long) = Snapshot(preview, fetchedAt = now, changedAt = now)
    }
}

/** O que o app sabe de uma sala que algum widget acompanha. */
data class Entry(
    val snapshot: Snapshot? = null,
    /** Última vez que o app perguntou ao servidor, com ou sem resposta. */
    val triedAt: Long = 0,
    /** O servidor disse que a sala não existe mais. Sala que some não volta. */
    val gone: Boolean = false,
) {
    fun saw(preview: RoomPreview, now: Long) =
        Entry(snapshot?.next(preview, now) ?: Snapshot.first(preview, now), triedAt = now)

    fun failed(now: Long) = copy(triedAt = now)

    fun toJson(): String = JSONObject()
        .put("tried", triedAt)
        .put("gone", gone)
        .apply {
            snapshot?.let { put("preview", it.preview.toJson()).put("at", it.fetchedAt).put("changed", it.changedAt) }
        }
        .toString()

    companion object {
        val GONE = Entry(gone = true)

        fun parse(json: String?): Entry? {
            val stored = try {
                JSONObject(json ?: return null)
            } catch (_: JSONException) {
                return null
            }
            val preview = stored.optJSONObject("preview")?.let(RoomPreview::from)
            return Entry(
                snapshot = preview?.let { Snapshot(it, stored.optLong("at"), stored.optLong("changed")) },
                triedAt = stored.optLong("tried"),
                gone = stored.optBoolean("gone"),
            )
        }
    }
}
