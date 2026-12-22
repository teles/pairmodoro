package com.pairmodoro.widget

import java.io.File

/**
 * Os exemplos de prévia que o site grava e confere em `src/test/previewFixtures.test.ts`. São a
 * garantia de que o app entende o que o servidor manda hoje.
 */
object Fixtures {
    const val SLUG = "lontra-calma-k7m2xq"

    /** Uma hora qualquer do celular. De propósito, diferente do `now` dos exemplos. */
    const val T = 1_800_000_000_000L

    fun json(name: String): String = File("../../openapi/fixtures/room-preview/$name.json").readText()

    fun preview(name: String): RoomPreview = checkNotNull(RoomPreview.parse(json(name))) { "o app não entendeu $name.json" }

    /** A sala como o app a guarda logo depois de receber o exemplo, na hora [at]. */
    fun entry(name: String, at: Long = T): Entry = Entry().saw(preview(name), at)

    val ALL = listOf("lobby", "focus", "paused", "break", "ended")
}
