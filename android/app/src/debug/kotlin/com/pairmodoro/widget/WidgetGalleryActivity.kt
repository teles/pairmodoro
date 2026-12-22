package com.pairmodoro.widget

import android.app.Activity
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.os.Build
import android.os.Bundle
import android.widget.FrameLayout
import android.widget.GridLayout
import android.widget.ScrollView
import com.pairmodoro.widget.RoomPreview.Member
import com.pairmodoro.widget.RoomPreview.Phase

/**
 * Só na versão de teste: os estados do widget lado a lado, para conferir o desenho.
 *
 *     adb shell am start -n com.pairmodoro/.widget.WidgetGalleryActivity --es size 359x222 --ei from 0
 *
 * `size` é a área do widget em dp e `from`, o primeiro estado da lista a mostrar. Com `--ez pin true`,
 * pede à tela inicial para pôr o widget, sem arrastar. Com `--ez sync true`, manda os widgets
 * perguntarem ao servidor, como faz um toque neles.
 */
class WidgetGalleryActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (intent.getBooleanExtra("pin", false)) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                AppWidgetManager.getInstance(this).requestPinAppWidget(ComponentName(this, RoomWidget::class.java), null, null)
            }
            return finish()
        }
        if (intent.getBooleanExtra("sync", false)) {
            WidgetSync.refresh(applicationContext)
            return finish()
        }
        val now = System.currentTimeMillis()
        val density = resources.displayMetrics.density
        fun px(dp: Float) = (dp * density).toInt()
        val (width, height) = (intent.getStringExtra("size") ?: "359x222").split('x').map(String::toFloat)
        val grid = GridLayout(this).apply {
            columnCount = maxOf(1, (resources.displayMetrics.widthPixels / density / (width + 8)).toInt())
            setPadding(px(12f), px(40f), px(12f), px(40f))
        }
        for (state in states(now).drop(intent.getIntExtra("from", 0))) {
            val frame = FrameLayout(this)
            frame.addView(WidgetViews.build(this, state, Shape.of(width, height), now).apply(applicationContext, frame))
            grid.addView(
                frame,
                GridLayout.LayoutParams().apply {
                    this.width = px(width)
                    this.height = px(height)
                    setMargins(0, 0, px(8f), px(8f))
                },
            )
        }
        setContentView(ScrollView(this).apply { addView(grid) })
    }

    private fun states(now: Long): List<WidgetState> {
        val people = listOf(
            Member("Ana", "tomato", admin = true, connected = true),
            Member("Bruno", "blue", admin = false, connected = true),
            Member("Carla", "green", admin = false, connected = true),
            Member("Diego", "purple", admin = false, connected = false),
        )
        fun room(phase: Phase, remainingMs: Long, paused: Boolean = false, cycle: Int = 2, lastHarvest: Int? = null) = widgetState(
            "lontra-calma-k7m2xq",
            Entry().saw(
                RoomPreview("Lontra Calma", phase, "long", cycle, 4, paused, "Ana".takeIf { paused }, remainingMs, people, 12, lastHarvest),
                now,
            ),
            now,
        )
        return listOf(
            room(Phase.FOCUS, 18 * 60_000L + 42_000),
            room(Phase.BREAK, 4 * 60_000L + 10_000, lastHarvest = 3),
            room(Phase.FOCUS, 12 * 60_000L + 5_000, paused = true),
            room(Phase.LOBBY, 25 * 60_000L, cycle = 1),
            room(Phase.ENDED, 0, cycle = 4),
            WidgetState.NoRoom,
            WidgetState.Loading,
            (room(Phase.FOCUS, 1000) as WidgetState.Room).copy(remainingMs = 0),
        )
    }
}
