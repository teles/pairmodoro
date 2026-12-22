package com.pairmodoro

import org.json.JSONException
import org.json.JSONObject

/** O que a página conta ao app. O outro lado está em `src/room/twa.ts`. */
sealed interface RoomNote {
    val slug: String

    /** A pessoa está nesta sala. */
    data class Entered(override val slug: String) : RoomNote

    /** A pessoa saiu de vez, foi removida ou a sala acabou. */
    data class Left(override val slug: String) : RoomNote

    companion object {
        private const val MAX_LENGTH = 64

        // Mais solto que o do site (`shared/names.ts`), de propósito: aqui só importa que o
        // endereço caiba numa URL sem escapar dela. Quem decide se a sala existe é o servidor.
        private val SLUG = Regex("[a-z0-9]+(-[a-z0-9]+)*")

        fun isSlug(value: String): Boolean = value.length <= MAX_LENGTH && SLUG.matches(value)

        /** Nulo para qualquer mensagem que não seja um aviso conhecido com um endereço válido. */
        fun parse(message: String): RoomNote? {
            val note = try {
                JSONObject(message)
            } catch (_: JSONException) {
                return null
            }
            val slug = note.optString("slug")
            if (!isSlug(slug)) return null
            return when (note.optString("type")) {
                "room" -> Entered(slug)
                "left" -> Left(slug)
                else -> null
            }
        }
    }
}

/** As salas que o app conhece: a atual e as últimas em que a pessoa entrou, da mais nova à mais velha. */
data class Rooms(val current: String? = null, val recent: List<String> = emptyList()) {
    fun after(note: RoomNote): Rooms = when (note) {
        is RoomNote.Entered -> Rooms(note.slug, (listOf(note.slug) + recent).distinct().take(MAX_RECENT))
        is RoomNote.Left -> without(note.slug)
    }

    /** Sem a sala de onde a pessoa saiu, ou que não existe mais. Sair de uma sala antiga não apaga a atual. */
    fun without(slug: String): Rooms = Rooms(current.takeIf { it != slug }, recent - slug)

    private companion object {
        const val MAX_RECENT = 5
    }
}
