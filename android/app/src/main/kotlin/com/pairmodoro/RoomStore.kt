package com.pairmodoro

import android.content.Context
import androidx.core.content.edit

/** As salas em que a pessoa entrou pelo app, para o widget acompanhar. */
class RoomStore(context: Context) {
    private val prefs = context.getSharedPreferences("room", Context.MODE_PRIVATE)

    var rooms: Rooms
        get() = Rooms(
            current = prefs.getString(CURRENT, null),
            recent = prefs.getString(RECENT, null).orEmpty().split(',').filter(RoomNote::isSlug),
        )
        private set(value) = prefs.edit { putString(CURRENT, value.current).putString(RECENT, value.recent.joinToString(",")) }

    fun apply(note: RoomNote) {
        rooms = rooms.after(note)
    }

    /** O servidor disse que a sala não existe mais. */
    fun forget(slug: String) {
        rooms = rooms.without(slug)
    }

    private companion object {
        const val CURRENT = "slug"
        const val RECENT = "recent"
    }
}
