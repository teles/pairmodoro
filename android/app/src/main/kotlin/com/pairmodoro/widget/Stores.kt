package com.pairmodoro.widget

import android.content.Context
import androidx.core.content.edit

/** O que cada widget acompanha: uma sala fixa ou a última em que a pessoa entrou. */
class WidgetPrefs(context: Context) {
    private val prefs = context.getSharedPreferences("widgets", Context.MODE_PRIVATE)

    /** O widget já passou pela tela "Qual sala acompanhar?". */
    fun has(id: Int): Boolean = prefs.contains(key(id))

    /** A sala fixa do widget. Nulo: ele acompanha a última sala aberta. */
    fun fixed(id: Int): String? = prefs.getString(key(id), null)?.ifEmpty { null }

    fun set(id: Int, slug: String?) = prefs.edit { putString(key(id), slug.orEmpty()) }

    fun forget(ids: IntArray) = prefs.edit { ids.forEach { remove(key(it)) } }

    private fun key(id: Int) = "widget.$id"
}

/** A última resposta do servidor sobre cada sala acompanhada, para redesenhar sem rede. */
class EntryStore(context: Context) {
    private val prefs = context.getSharedPreferences("widget_rooms", Context.MODE_PRIVATE)

    operator fun get(slug: String): Entry? = Entry.parse(prefs.getString(slug, null))

    operator fun set(slug: String, entry: Entry) = prefs.edit { putString(slug, entry.toJson()) }

    /** Esquece as salas que nenhum widget acompanha mais. */
    fun keepOnly(slugs: Set<String>) = prefs.edit { (prefs.all.keys - slugs).forEach(::remove) }
}
