package com.pairmodoro.widget

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import androidx.core.content.ContextCompat
import androidx.core.graphics.createBitmap
import androidx.core.graphics.drawable.toBitmap

/** O anel do relógio. Vai como imagem: o desenho de um widget não aceita arco com ponta redonda. */
internal object Ring {
    private const val TRACK_ALPHA = 56

    /** [left] é quanto da fase falta, de 0 a 1: o arco sai do topo e encolhe com o tempo, como no site. */
    fun bitmap(sizePx: Int, left: Float?, color: Int): Bitmap {
        val bitmap = createBitmap(sizePx, sizePx)
        val stroke = sizePx * 0.09f
        val box = RectF(stroke / 2, stroke / 2, sizePx - stroke / 2, sizePx - stroke / 2)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.STROKE
            strokeWidth = stroke
            strokeCap = Paint.Cap.ROUND
            this.color = color
        }
        val canvas = Canvas(bitmap)
        // O trilho é a mesma cor, quase transparente: serve no tema claro e no escuro.
        paint.alpha = TRACK_ALPHA
        canvas.drawOval(box, paint)
        val sweep = 360f * (left ?: 1f).coerceIn(0f, 1f)
        if (sweep > 0f) {
            paint.alpha = 255
            canvas.drawArc(box, -90f, sweep, false, paint)
        }
        return bitmap
    }

    /** O desenho que fica no lugar do anel quando não há relógio, no mesmo tamanho dele. */
    fun picture(context: Context, drawable: Int, sizePx: Int): Bitmap =
        checkNotNull(ContextCompat.getDrawable(context, drawable)).toBitmap(sizePx, sizePx)
}
