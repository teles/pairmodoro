package com.pairmodoro.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.text.format.DateUtils
import android.util.SizeF
import android.util.TypedValue
import android.view.View
import android.widget.RemoteViews
import androidx.core.net.toUri
import com.pairmodoro.LauncherActivity
import com.pairmodoro.R
import com.pairmodoro.widget.WidgetState.Kind

/** As três formas do widget. */
enum class WidgetSize {
    /** 4x1: uma faixa com a fase, o relógio e uma barra. */
    STRIP,

    /** 2x2: o anel com o relógio. */
    SMALL,

    /** 4x2: o anel e, ao lado, a sala. */
    WIDE,
}

/**
 * O que cabe na área que a tela inicial deu ao widget, em dp. A forma sai da área, e não do
 * número de células: uma célula muda de tamanho de um celular para outro.
 */
data class Shape(
    val size: WidgetSize,
    /** Diâmetro do anel. Zero na faixa, que não tem anel. */
    val ringDp: Int,
    /** Sobra espaço: o texto pode crescer. */
    val roomy: Boolean,
) {
    companion object {
        /**
         * Uma linha da tela inicial fica perto de 100 dp num celular em pé e duas passam de 180 dp,
         * então o corte no meio separa bem o 4x1 do 4x2.
         */
        private const val TWO_ROWS_DP = 140f
        private const val WIDE_DP = 230f

        /** A forma de quando a tela inicial ainda não disse o tamanho. */
        val DEFAULT = Shape(WidgetSize.WIDE, ringDp = 68, roomy = false)

        fun of(widthDp: Float, heightDp: Float): Shape = when {
            heightDp < TWO_ROWS_DP -> Shape(WidgetSize.STRIP, ringDp = 0, roomy = heightDp >= 84f && widthDp >= 250f)
            widthDp < WIDE_DP -> {
                // Em cima e embaixo do anel vão a fase e o nome da sala.
                val ring = minOf(widthDp - 24f, heightDp - 76f).coerceIn(56f, 116f).toInt()
                Shape(WidgetSize.SMALL, ring, roomy = ring >= 100)
            }
            else -> {
                // O anel ocupa até 30% da largura: o resto é da sala.
                val ring = minOf(heightDp - 44f, widthDp * 0.3f).coerceIn(60f, 104f).toInt()
                Shape(WidgetSize.WIDE, ring, roomy = heightDp >= 180f && widthDp >= 300f)
            }
        }

        /**
         * As áreas que o widget pode ocupar, com a do celular em pé primeiro. O Android 12 em diante
         * dá a lista; antes dele, ela sai das medidas mínima e máxima.
         */
        fun areas(options: Bundle): List<SizeF> {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                @Suppress("DEPRECATION") // A versão nova do método só existe do Android 13 em diante.
                val sizes = options.getParcelableArrayList<SizeF>(AppWidgetManager.OPTION_APPWIDGET_SIZES)
                if (!sizes.isNullOrEmpty()) return sizes.distinct()
            }
            val minWidth = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH)
            val maxHeight = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT)
            if (minWidth <= 0 || maxHeight <= 0) return emptyList()
            val maxWidth = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, minWidth)
            val minHeight = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, maxHeight)
            return listOf(SizeF(minWidth.toFloat(), maxHeight.toFloat()), SizeF(maxWidth.toFloat(), minHeight.toFloat())).distinct()
        }
    }
}

/** Desenha o widget. O desenho segue as telas "Widget Android" do projeto no Stitch. */
internal object WidgetViews {
    private const val SITE = "https://pairmodoro.com"
    private const val MAX_AVATARS = 3
    private const val BAR_MAX = 1000

    /** O relógio de dentro do anel, em proporção ao diâmetro: "18:42" cabe com folga. */
    private const val CLOCK_PER_RING = 0.24f

    /** Acima disto, uma imagem mais densa não se nota e só pesa no envio à tela inicial. */
    private const val MAX_DENSITY = 3f

    private val AVATARS = intArrayOf(R.id.avatar1, R.id.avatar2, R.id.avatar3)

    /** Um desenho para cada área que a tela inicial informou: em pé, deitado, e cada tamanho após redimensionar. */
    fun forAreas(context: Context, state: WidgetState, now: Long, areas: List<SizeF>): RemoteViews {
        val views = areas.map { it to build(context, state, Shape.of(it.width, it.height), now) }
        return when {
            views.isEmpty() -> build(context, state, Shape.DEFAULT, now)
            views.size == 1 -> views[0].second
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.S -> RemoteViews(views.toMap())
            // Antes do Android 12 só há duas: em pé e deitado.
            else -> RemoteViews(views[1].second, views[0].second)
        }
    }

    fun build(context: Context, state: WidgetState, shape: Shape, now: Long): RemoteViews = when (state) {
        is WidgetState.Room -> room(context, state, shape, now)
        else -> empty(context, state, shape)
    }

    private fun empty(context: Context, state: WidgetState, shape: Shape): RemoteViews {
        val layout = if (shape.size == WidgetSize.SMALL) R.layout.widget_empty_small else R.layout.widget_empty
        return RemoteViews(context.packageName, layout).apply {
            val loading = state is WidgetState.Loading
            setTextViewText(R.id.message, context.getString(if (loading) R.string.widget_loading else R.string.widget_no_room))
            // O texto do botão também vai daqui, para sair no mesmo idioma do resto do widget.
            setTextViewText(R.id.new_room, context.getString(R.string.shortcut_new_room))
            setViewVisibility(R.id.new_room, if (loading) View.GONE else View.VISIBLE)
            setOnClickPendingIntent(android.R.id.background, open(context, null))
            setOnClickPendingIntent(R.id.new_room, open(context, "$SITE/new"))
            if (shape.roomy) {
                sp(R.id.message, 16f)
                sp(R.id.new_room, 15f)
            }
        }
    }

    private fun room(context: Context, room: WidgetState.Room, shape: Shape, now: Long): RemoteViews {
        val layout = when (shape.size) {
            WidgetSize.WIDE -> R.layout.widget_wide
            WidgetSize.SMALL -> R.layout.widget_small
            WidgetSize.STRIP -> R.layout.widget_strip
        }
        return RemoteViews(context.packageName, layout).apply {
            setOnClickPendingIntent(android.R.id.background, open(context, "$SITE/r/${room.slug}"))
            setTextViewText(R.id.name, room.name)
            clock(room, now)
            when (shape.size) {
                WidgetSize.WIDE -> {
                    dial(context, room, shape.ringDp)
                    details(context, room, shape.roomy)
                }
                WidgetSize.SMALL -> {
                    dial(context, room, shape.ringDp)
                    setTextViewText(R.id.label, label(context, room.kind))
                    if (shape.roomy) {
                        sp(R.id.label, 14f)
                        sp(R.id.name, 15f)
                    }
                }
                WidgetSize.STRIP -> strip(context, room, shape.roomy)
            }
        }
    }

    /** Com o relógio rodando, quem conta é o Android, sem acordar o app a cada segundo. */
    private fun RemoteViews.clock(room: WidgetState.Room, now: Long) {
        // Nulo com o relógio parado ou com o tempo esgotado.
        val endsAt = room.endsAt?.takeUnless { room.over }
        val still = room.kind == Kind.PAUSED || room.over
        setViewVisibility(R.id.clock, if (endsAt != null) View.VISIBLE else View.GONE)
        setViewVisibility(R.id.clock_static, if (still) View.VISIBLE else View.GONE)
        if (endsAt != null) {
            // Os 999 ms a mais fazem o Chronometer arredondar para cima, como o relógio do site.
            setChronometer(R.id.clock, SystemClock.elapsedRealtime() + (endsAt - now) + 999, null, true)
            setChronometerCountDown(R.id.clock, true)
        } else {
            setChronometer(R.id.clock, SystemClock.elapsedRealtime(), null, false)
            // O mesmo formato que o Chronometer usa.
            setTextViewText(R.id.clock_static, DateUtils.formatElapsedTime(clockSeconds(room.remainingMs)))
        }
    }

    /** O anel, ou o desenho que fica no lugar dele quando não há relógio. A moldura toma o tamanho da imagem. */
    private fun RemoteViews.dial(context: Context, room: WidgetState.Room, ringDp: Int) {
        val density = context.resources.displayMetrics.density.coerceAtMost(MAX_DENSITY)
        val sizePx = (ringDp * density).toInt()
        val bitmap = when (room.kind) {
            Kind.LOBBY -> Ring.picture(context, R.drawable.dial_clock, sizePx)
            Kind.ENDED -> Ring.picture(context, R.drawable.dial_done, sizePx)
            else -> {
                val color = context.getColor(
                    when (room.kind) {
                        Kind.BREAK -> R.color.widget_break
                        Kind.PAUSED -> R.color.widget_paused
                        else -> R.color.tomato
                    },
                )
                Ring.bitmap(sizePx, if (room.over) 0f else room.left, color)
            }
        }
        // Com a densidade certa, a imagem ocupa `ringDp` na tela mesmo quando tem menos pontos.
        bitmap.density = (density * 160).toInt()
        setImageViewBitmap(R.id.ring, bitmap)
        // Em dp: o relógio fica dentro do anel e tem de caber nele com qualquer tamanho de letra.
        setTextViewTextSize(R.id.clock, TypedValue.COMPLEX_UNIT_DIP, ringDp * CLOCK_PER_RING)
        setTextViewTextSize(R.id.clock_static, TypedValue.COMPLEX_UNIT_DIP, ringDp * CLOCK_PER_RING)
    }

    private fun RemoteViews.details(context: Context, room: WidgetState.Room, roomy: Boolean) {
        val chips = intArrayOf(R.id.chip_focus, R.id.chip_break, R.id.chip_muted, R.id.caption)
        val chip = when (room.kind) {
            Kind.FOCUS -> R.id.chip_focus
            Kind.BREAK -> R.id.chip_break
            Kind.PAUSED, Kind.ENDED -> R.id.chip_muted
            Kind.LOBBY -> R.id.caption
        }
        for (id in chips) setViewVisibility(id, if (id == chip) View.VISIBLE else View.GONE)
        setTextViewText(
            chip,
            when (room.kind) {
                Kind.FOCUS ->
                    if (room.cycles > 1) context.getString(R.string.widget_chip_focus, room.cycle, room.cycles) else label(context, room.kind)
                Kind.BREAK ->
                    if (room.cycles > 1) context.getString(R.string.widget_chip_break, room.cycle) else label(context, room.kind)
                Kind.PAUSED ->
                    room.pausedBy?.let { context.getString(R.string.widget_paused_by, it) } ?: context.getString(R.string.widget_paused)
                Kind.LOBBY ->
                    room.admin?.let { context.getString(R.string.widget_waiting_admin, it) } ?: context.getString(R.string.widget_waiting_anyone)
                Kind.ENDED -> label(context, room.kind)
            },
        )

        AVATARS.forEachIndexed { index, id ->
            val person = room.people.getOrNull(index)
            setViewVisibility(id, if (person == null) View.GONE else View.VISIBLE)
            if (person != null) {
                setTextViewText(id, person.initial)
                setInt(id, "setBackgroundResource", avatar(person.color))
            }
        }
        val hidden = room.people.size - MAX_AVATARS
        val people = when {
            room.kind == Kind.FOCUS -> context.resources.getQuantityString(R.plurals.widget_focusing, room.present, room.present)
            hidden > 0 -> "+$hidden"
            else -> null
        }
        setViewVisibility(R.id.people_row, if (room.people.isEmpty()) View.GONE else View.VISIBLE)
        setViewVisibility(R.id.people, if (people == null) View.GONE else View.VISIBLE)
        setTextViewText(R.id.people, people)

        val picked = room.lastHarvest ?: 0
        val basket = when {
            room.kind == Kind.BREAK && picked > 0 -> context.resources.getQuantityString(R.plurals.widget_harvest, picked, picked)
            room.kind == Kind.PAUSED || room.kind == Kind.LOBBY || room.harvest == 0 -> null
            else -> context.resources.getQuantityString(R.plurals.widget_basket, room.harvest, room.harvest)
        }
        setViewVisibility(R.id.basket, if (basket == null) View.GONE else View.VISIBLE)
        setTextViewText(R.id.basket, basket)

        if (roomy) {
            for (id in chips) sp(id, if (id == R.id.caption) 14f else 13f)
            sp(R.id.name, 19f)
            sp(R.id.people, 14f)
            sp(R.id.basket, 14f)
        }
    }

    private fun RemoteViews.strip(context: Context, room: WidgetState.Room, roomy: Boolean) {
        setTextViewText(R.id.label, label(context, room.kind))
        setImageViewResource(
            R.id.dot,
            when (room.kind) {
                Kind.FOCUS -> R.drawable.dot_focus
                Kind.BREAK -> R.drawable.dot_break
                else -> R.drawable.dot_muted
            },
        )
        val bar = when (room.kind) {
            Kind.FOCUS -> R.id.bar_focus
            Kind.BREAK -> R.id.bar_break
            else -> R.id.bar_muted
        }
        for (id in intArrayOf(R.id.bar_focus, R.id.bar_break, R.id.bar_muted)) {
            setViewVisibility(id, if (id == bar) View.VISIBLE else View.GONE)
        }
        // Sem relógio (antes de começar, sessão encerrada) ou com o tempo esgotado, fica só o trilho.
        val left = if (room.over || room.kind == Kind.LOBBY || room.kind == Kind.ENDED) 0f else room.left ?: 1f
        setProgressBar(bar, BAR_MAX, (left * BAR_MAX).toInt(), false)
        if (roomy) {
            for (id in intArrayOf(R.id.label, R.id.clock, R.id.clock_static)) sp(id, 20f)
            sp(R.id.name, 15f)
        }
    }

    private fun RemoteViews.sp(id: Int, size: Float) = setTextViewTextSize(id, TypedValue.COMPLEX_UNIT_SP, size)

    private fun label(context: Context, kind: Kind): String = context.getString(
        when (kind) {
            Kind.FOCUS -> R.string.widget_focus
            Kind.BREAK -> R.string.widget_break
            Kind.PAUSED -> R.string.widget_label_paused
            Kind.LOBBY -> R.string.widget_label_lobby
            Kind.ENDED -> R.string.widget_ended
        },
    )

    /** As cores de avatar do site (`AVATAR_COLORS`). Cor nova que o app não conhece vira tomate. */
    private fun avatar(color: String): Int = when (color) {
        "blue" -> R.drawable.avatar_blue
        "orange" -> R.drawable.avatar_orange
        "green" -> R.drawable.avatar_green
        "purple" -> R.drawable.avatar_purple
        "pink" -> R.drawable.avatar_pink
        "cyan" -> R.drawable.avatar_cyan
        "brown" -> R.drawable.avatar_brown
        else -> R.drawable.avatar_tomato
    }

    /** Abre o app no endereço dado, ou na página inicial. */
    private fun open(context: Context, url: String?): PendingIntent {
        val intent = Intent(context, LauncherActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        if (url == null) {
            intent.setAction(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        } else {
            intent.setAction(Intent.ACTION_VIEW).setData(url.toUri())
        }
        return PendingIntent.getActivity(context, 0, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }
}
