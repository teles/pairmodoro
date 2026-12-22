package com.pairmodoro

import android.content.Context
import androidx.core.content.edit

/** A última sala em que a pessoa entrou, para o widget acompanhar. */
class RoomStore(context: Context) {
    private val prefs = context.getSharedPreferences("room", Context.MODE_PRIVATE)

    val current: String?
        get() = prefs.getString(KEY, null)

    fun apply(note: RoomNote) {
        prefs.edit { putString(KEY, roomAfter(current, note)) }
    }

    private companion object {
        const val KEY = "slug"
    }
}
