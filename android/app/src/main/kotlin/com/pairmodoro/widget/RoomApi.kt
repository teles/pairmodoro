package com.pairmodoro.widget

import com.pairmodoro.BuildConfig
import java.io.IOException
import java.io.Reader
import java.net.HttpURLConnection
import java.net.URL

/** A prévia pública da sala, a mesma que o site mostra a quem ainda não entrou. */
object RoomApi {
    sealed interface Result {
        data class Found(val preview: RoomPreview) : Result

        /** A sala não existe ou expirou. */
        data object Gone : Result

        /** Sem rede, servidor ocupado ou resposta que o app não entendeu. */
        data object Failed : Result
    }

    private const val TIMEOUT_MS = 3000
    private const val MAX_CHARS = 64 * 1024

    private fun Reader.readUpTo(limit: Int): String {
        val buffer = CharArray(limit)
        var size = 0
        while (size < limit) {
            val count = read(buffer, size, limit - size)
            if (count < 0) break
            size += count
        }
        return String(buffer, 0, size)
    }

    /** Bloqueia até 6 s. O `slug` já passou por [com.pairmodoro.RoomNote]: cabe no caminho sem escape. */
    fun fetch(slug: String): Result {
        val connection = try {
            URL("${BuildConfig.API_BASE}/api/rooms/$slug").openConnection() as HttpURLConnection
        } catch (_: IOException) {
            return Result.Failed
        }
        return try {
            connection.connectTimeout = TIMEOUT_MS
            connection.readTimeout = TIMEOUT_MS
            connection.setRequestProperty("Accept", "application/json")
            when (connection.responseCode) {
                HttpURLConnection.HTTP_OK -> {
                    val body = connection.inputStream.bufferedReader().use { it.readUpTo(MAX_CHARS) }
                    RoomPreview.parse(body)?.let(Result::Found) ?: Result.Failed
                }
                HttpURLConnection.HTTP_NOT_FOUND -> Result.Gone
                else -> Result.Failed
            }
        } catch (_: IOException) {
            Result.Failed
        } finally {
            connection.disconnect()
        }
    }
}
