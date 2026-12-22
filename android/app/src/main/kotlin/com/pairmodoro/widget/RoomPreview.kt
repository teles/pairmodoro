package com.pairmodoro.widget

import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject

/**
 * O que o widget usa de `GET /api/rooms/{slug}` (schema `RoomPreview` em openapi/pairmodoro.yaml).
 *
 * A leitura é tolerante de propósito: o app já instalado precisa continuar funcionando quando o
 * site ganha um campo, uma cor ou um ritmo novo. Só é recusado o que o widget não teria como
 * desenhar. Os exemplos de openapi/fixtures/room-preview, que o site confere nos testes dele,
 * dizem se os dois lados ainda se entendem.
 */
data class RoomPreview(
    val name: String,
    val phase: Phase,
    val rhythm: String,
    val cycle: Int,
    val cycles: Int,
    val paused: Boolean,
    val pausedBy: String?,
    /** Tempo que falta na fase, já descontada a pausa. Na antessala, a duração do primeiro foco. */
    val remainingMs: Long,
    val members: List<Member>,
    val harvest: Int,
    /** Tomates do foco que acabou. Só na pausa logo depois dele. */
    val lastHarvest: Int?,
) {
    enum class Phase(val id: String) { LOBBY("lobby"), FOCUS("focus"), BREAK("break"), ENDED("ended") }

    data class Member(val name: String, val color: String, val admin: Boolean, val connected: Boolean)

    /** Só o que o widget usa: a meta da sala, por exemplo, não fica guardada no celular. */
    fun toJson(): JSONObject = JSONObject()
        .put("name", name)
        .put("phase", phase.id)
        .put("rhythm", rhythm)
        .put("cycle", cycle)
        .put("cycles", cycles)
        .put("paused", paused)
        .put("pausedBy", pausedBy ?: JSONObject.NULL)
        .put("remainingMs", remainingMs)
        .put("harvest", harvest)
        .put("lastHarvest", lastHarvest ?: JSONObject.NULL)
        .put(
            "members",
            JSONArray(
                members.map {
                    JSONObject().put("name", it.name).put("color", it.color).put("admin", it.admin).put("connected", it.connected)
                },
            ),
        )

    companion object {
        fun parse(json: String): RoomPreview? = try {
            from(JSONObject(json))
        } catch (_: JSONException) {
            null
        }

        fun from(json: JSONObject): RoomPreview? {
            val phase = Phase.entries.firstOrNull { it.id == json.optString("phase") } ?: return null
            val name = json.text("name") ?: return null
            val members = json.optJSONArray("members") ?: JSONArray()
            return RoomPreview(
                name = name,
                phase = phase,
                rhythm = json.text("rhythm").orEmpty(),
                cycle = json.optInt("cycle", 1),
                cycles = json.optInt("cycles", 1),
                paused = json.optBoolean("paused"),
                pausedBy = json.text("pausedBy"),
                remainingMs = json.optLong("remainingMs").coerceAtLeast(0),
                members = (0 until members.length()).mapNotNull { index ->
                    val member = members.optJSONObject(index) ?: return@mapNotNull null
                    Member(
                        name = member.text("name") ?: return@mapNotNull null,
                        color = member.text("color").orEmpty(),
                        admin = member.optBoolean("admin"),
                        connected = member.optBoolean("connected"),
                    )
                },
                harvest = json.optInt("harvest").coerceAtLeast(0),
                lastHarvest = if (json.isNull("lastHarvest")) null else json.optInt("lastHarvest"),
            )
        }

        /** Nulo para campo ausente, nulo ou vazio. O `optString` do Android devolve "null" para nulo. */
        private fun JSONObject.text(key: String): String? = if (isNull(key)) null else optString(key).ifEmpty { null }
    }
}
