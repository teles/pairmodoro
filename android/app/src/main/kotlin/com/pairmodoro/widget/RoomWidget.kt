package com.pairmodoro.widget

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.os.SystemClock
import com.pairmodoro.RoomStore
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

/** O widget da tela inicial: acompanha uma sala sem abrir o app. */
class RoomWidget : AppWidgetProvider() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == ACTION_TICK) WidgetSync.run(context, ask = false, goAsync()) else super.onReceive(context, intent)
    }

    /** Depois de ligar o celular ou de atualizar o app. Ao pôr o widget, quem chama é a tela de escolha. */
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        WidgetSync.run(context, ask = true, goAsync())
    }

    override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) {
        WidgetSync.run(context, ask = false, goAsync())
    }

    override fun onDeleted(context: Context, ids: IntArray) {
        WidgetPrefs(context).forget(ids)
        WidgetSync.run(context, ask = false, goAsync())
    }

    companion object {
        const val ACTION_TICK = "com.pairmodoro.widget.TICK"
    }
}

/** Busca o que mudou, redesenha os widgets e marca a próxima vez. Uma coisa de cada vez. */
object WidgetSync {
    private val worker = Executors.newSingleThreadExecutor()
    private val timer = Executors.newSingleThreadScheduledExecutor()

    /** O Android dá 10 s a quem recebe um aviso. Passado isto, a consulta segue sem segurar o aviso. */
    private const val HOLD_MS = 8000L

    /** O app sabe que algo pode ter mudado: a pessoa trocou de sala, saiu do app ou tocou no widget. */
    fun refresh(context: Context) = run(context, ask = true, pending = null)

    /** Com [ask], pergunta ao servidor por todas as salas; sem, só pelas que estão na hora. */
    internal fun run(context: Context, ask: Boolean, pending: BroadcastReceiver.PendingResult?) {
        val app = context.applicationContext
        val held = AtomicBoolean(pending != null)
        val release = Runnable { if (held.getAndSet(false)) pending?.finish() }
        if (pending != null) timer.schedule(release, HOLD_MS, TimeUnit.MILLISECONDS)
        worker.execute {
            try {
                sync(app, ask)
            } finally {
                release.run()
            }
        }
    }

    private fun sync(context: Context, ask: Boolean) {
        val manager = AppWidgetManager.getInstance(context)
        // Em lista: o IntArray não tem mapNotNull.
        val ids = manager.getAppWidgetIds(ComponentName(context, RoomWidget::class.java)).toList()
        val entries = EntryStore(context)
        val rooms = RoomStore(context)
        val prefs = WidgetPrefs(context)
        val follows: (Int) -> String? = { id -> prefs.fixed(id) ?: rooms.rooms.current }

        val slugs = ids.mapNotNull(follows).toSet()
        entries.keepOnly(slugs)
        if (ids.isEmpty()) return Ticker.set(context, null)

        // Primeiro o que já se sabe, para o toque responder na hora. Depois, o que o servidor disser.
        draw(context, manager, ids, entries, follows)
        var asked = false
        for (slug in slugs) {
            val entry = entries[slug]
            if (entry?.gone == true || !(ask || Schedule.due(entry, System.currentTimeMillis()))) continue
            asked = true
            val result = RoomApi.fetch(slug)
            val now = System.currentTimeMillis()
            entries[slug] = when (result) {
                is RoomApi.Result.Found -> (entry ?: Entry()).saw(result.preview, now)
                RoomApi.Result.Failed -> (entry ?: Entry()).failed(now)
                RoomApi.Result.Gone -> Entry.GONE.also { rooms.forget(slug) }
            }
        }
        if (asked) draw(context, manager, ids, entries, follows)

        val now = System.currentTimeMillis()
        Ticker.set(context, ids.mapNotNull(follows).toSet().mapNotNull { Schedule.nextWake(entries[it], now) }.minOrNull())
    }

    private fun draw(context: Context, manager: AppWidgetManager, ids: List<Int>, entries: EntryStore, follows: (Int) -> String?) {
        val now = System.currentTimeMillis()
        for (id in ids) {
            val slug = follows(id)
            val state = widgetState(slug, slug?.let { entries[it] }, now)
            manager.updateAppWidget(id, WidgetViews.forAreas(context, state, now, Shape.areas(manager.getAppWidgetOptions(id))))
        }
    }
}

/**
 * O despertador do widget. Não acorda o celular: com a tela apagada ele espera, e toca quando o
 * celular acorda por outro motivo. Também não é exato, o que dispensa pedir permissão.
 */
private object Ticker {
    fun set(context: Context, at: Long?) {
        val alarms = context.getSystemService(AlarmManager::class.java)
        val tick = PendingIntent.getBroadcast(
            context,
            0,
            Intent(context, RoomWidget::class.java).setAction(RoomWidget.ACTION_TICK),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        if (at == null) {
            alarms.cancel(tick)
        } else {
            alarms.set(AlarmManager.ELAPSED_REALTIME, SystemClock.elapsedRealtime() + (at - System.currentTimeMillis()), tick)
        }
    }
}
