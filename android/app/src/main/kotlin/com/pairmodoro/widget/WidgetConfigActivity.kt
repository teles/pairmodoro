package com.pairmodoro.widget

import android.app.Activity
import android.appwidget.AppWidgetManager
import android.content.Intent
import android.os.Bundle
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.FrameLayout
import android.widget.TextView
import com.pairmodoro.R
import com.pairmodoro.RoomStore
import com.pairmodoro.widget.WidgetState.Kind
import java.util.concurrent.Executors

/**
 * "Qual sala acompanhar?", ao pôr o widget na tela inicial ou ao editá-lo. A escolha padrão é a
 * última sala em que a pessoa entrou pelo app; as outras são as salas recentes que o app conhece.
 */
class WidgetConfigActivity : Activity() {
    private val worker = Executors.newSingleThreadExecutor()
    private val rows = LinkedHashMap<String?, View>()
    private lateinit var entries: EntryStore
    private lateinit var rooms: RoomStore
    private var widgetId = AppWidgetManager.INVALID_APPWIDGET_ID

    /** Nulo: a última sala aberta. */
    private var chosen: String? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        widgetId = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID)
        // Se a pessoa voltar sem confirmar, a tela inicial desiste de pôr o widget.
        setResult(RESULT_CANCELED, result())
        if (widgetId == AppWidgetManager.INVALID_APPWIDGET_ID) return finish()

        setContentView(R.layout.activity_widget_config)
        findViewById<View>(R.id.close).setOnClickListener { finish() }
        entries = EntryStore(this)
        rooms = RoomStore(this)
        val prefs = WidgetPrefs(this)
        val known = rooms.rooms
        chosen = prefs.fixed(widgetId)
        val slugs = (listOfNotNull(chosen) + known.recent).distinct()

        val options = findViewById<ViewGroup>(R.id.options)
        row(options, null).apply {
            findViewById<TextView>(R.id.title).setText(R.string.widget_config_last)
            findViewById<TextView>(R.id.subtitle).setText(R.string.widget_config_last_hint)
            findViewById<View>(R.id.badge).visibility = View.VISIBLE
        }
        findViewById<View>(R.id.recent_header).visibility = if (slugs.isEmpty()) View.GONE else View.VISIBLE
        for (slug in slugs) describe(row(options, slug), slug, entries[slug])

        findViewById<Button>(R.id.confirm).apply {
            setText(if (prefs.has(widgetId)) R.string.widget_config_save else R.string.widget_config_add)
            setOnClickListener {
                prefs.set(widgetId, chosen)
                WidgetSync.refresh(this@WidgetConfigActivity)
                setResult(RESULT_OK, result())
                finish()
            }
        }
        select(chosen)
        look((slugs + listOfNotNull(known.current)).distinct())
    }

    override fun onDestroy() {
        worker.shutdownNow()
        super.onDestroy()
    }

    private fun result() = Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId)

    private fun row(options: ViewGroup, slug: String?): View {
        val row = layoutInflater.inflate(R.layout.widget_option, options, false)
        // A linha de salas recentes fica entre a primeira opção e as outras.
        options.addView(row, if (slug == null) 0 else options.childCount)
        row.setOnClickListener { select(slug) }
        rows[slug] = row
        return row
    }

    private fun select(slug: String?) {
        chosen = slug
        for ((key, row) in rows) row.isActivated = key == slug
        preview()
    }

    /** O widget de verdade, como vai ficar com a opção marcada. */
    private fun preview() {
        val now = System.currentTimeMillis()
        val slug = chosen ?: rooms.rooms.current
        val frame = findViewById<FrameLayout>(R.id.preview)
        val views = WidgetViews.build(this, widgetState(slug, slug?.let { entries[it] }, now), Shape.DEFAULT, now)
        frame.removeAllViews()
        frame.addView(views.apply(applicationContext, frame))
    }

    private fun describe(row: View, slug: String, entry: Entry?) {
        val state = widgetState(slug, entry, System.currentTimeMillis()) as? WidgetState.Room
        row.findViewById<TextView>(R.id.title).text = state?.name ?: slug
        row.findViewById<TextView>(R.id.subtitle).apply {
            visibility = if (state == null) View.GONE else View.VISIBLE
            if (state != null) {
                setText(
                    when (state.kind) {
                        Kind.FOCUS, Kind.BREAK -> R.string.widget_status_running
                        Kind.PAUSED -> R.string.widget_status_paused
                        Kind.LOBBY -> R.string.widget_status_lobby
                        Kind.ENDED -> R.string.widget_status_ended
                    },
                )
            }
        }
    }

    /** Pergunta ao servidor por cada sala, para mostrar o nome e como ela está agora. */
    private fun look(slugs: List<String>) {
        for (slug in slugs) {
            worker.execute {
                val result = RoomApi.fetch(slug)
                val now = System.currentTimeMillis()
                runOnUiThread {
                    if (isDestroyed) return@runOnUiThread
                    val entry = entries[slug] ?: Entry()
                    when (result) {
                        is RoomApi.Result.Found -> entries[slug] = entry.saw(result.preview, now)
                        RoomApi.Result.Failed -> return@runOnUiThread
                        RoomApi.Result.Gone -> {
                            rooms.forget(slug)
                            rows.remove(slug)?.let { (it.parent as? ViewGroup)?.removeView(it) }
                            if (rows.size == 1) findViewById<View>(R.id.recent_header).visibility = View.GONE
                            return@runOnUiThread if (chosen == slug) select(null) else preview()
                        }
                    }
                    rows[slug]?.let { describe(it, slug, entries[slug]) }
                    preview()
                }
            }
        }
    }
}
