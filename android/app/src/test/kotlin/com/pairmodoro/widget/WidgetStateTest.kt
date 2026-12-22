package com.pairmodoro.widget

import com.pairmodoro.widget.Fixtures.SLUG
import com.pairmodoro.widget.Fixtures.T
import com.pairmodoro.widget.WidgetState.Kind
import com.pairmodoro.widget.WidgetState.Person
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class WidgetStateTest {
    private fun room(name: String, now: Long = T) = widgetState(SLUG, Fixtures.entry(name), now) as WidgetState.Room

    @Test
    fun `sem sala, sala que sumiu e sala sem resposta`() {
        assertEquals(WidgetState.NoRoom, widgetState(null, null, T))
        assertEquals(WidgetState.NoRoom, widgetState(SLUG, Entry.GONE, T))
        assertEquals(WidgetState.Loading, widgetState(SLUG, null, T))
        assertEquals(WidgetState.Loading, widgetState(SLUG, Entry().failed(T), T))
    }

    @Test
    fun `o foco termina pela hora do celular, nao pela do servidor`() {
        val room = room("focus")
        assertEquals(Kind.FOCUS, room.kind)
        // O exemplo traz o `now` do servidor de 2026; o celular recebeu em T e conta a partir daí.
        assertEquals(T + 18 * 60_000 + 42_000, room.endsAt)
        assertEquals(18 * 60_000L + 42_000, room.remainingMs)
        assertEquals(1122f / 1500f, room.left!!, 0.0001f)
        assertFalse(room.over)

        val later = room("focus", now = T + 10 * 60_000)
        assertEquals(8 * 60_000L + 42_000, later.remainingMs)
        assertEquals(522f / 1500f, later.left!!, 0.0001f)
    }

    @Test
    fun `passado o fim da fase, o relogio para em zero ate o servidor responder`() {
        val room = room("focus", now = T + 30 * 60_000)
        assertEquals(0, room.remainingMs)
        assertEquals(0f, room.left)
        assertTrue(room.over)
    }

    @Test
    fun `mostra quem esta na sala, com os conectados primeiro`() {
        val room = room("focus")
        assertEquals("Ana", room.admin)
        assertEquals(3, room.present)
        assertEquals(listOf(Person("A", "tomato"), Person("B", "blue"), Person("C", "orange"), Person("D", "green")), room.people)

        val preview = Fixtures.preview("focus")
        val away = preview.copy(members = preview.members.map { it.copy(connected = it.name == "Diego", name = " ${it.name.lowercase()}") })
        val state = widgetState(SLUG, Entry().saw(away, T), T) as WidgetState.Room
        assertEquals(listOf("D", "A", "B", "C"), state.people.map { it.initial })
        assertEquals(1, state.present)
    }

    @Test
    fun `foco pausado fica parado e diz quem pausou`() {
        val room = room("paused", now = T + 10 * 60_000)
        assertEquals(Kind.PAUSED, room.kind)
        assertNull(room.endsAt)
        assertEquals(12 * 60_000L + 5_000, room.remainingMs)
        assertEquals(725f / 1500f, room.left!!, 0.0001f)
        assertEquals("Ana", room.pausedBy)
        assertFalse(room.over)
    }

    @Test
    fun `a pausa mede o anel pela duracao dela`() {
        val rest = room("break")
        assertEquals(Kind.BREAK, rest.kind)
        assertEquals(250f / 300f, rest.left!!, 0.0001f)
        assertEquals(4, rest.lastHarvest)

        // A última pausa do ritmo longo dura 15 minutos.
        val last = Fixtures.preview("break").copy(cycle = 4, remainingMs = 9 * 60_000)
        assertEquals(0.6f, (widgetState(SLUG, Entry().saw(last, T), T) as WidgetState.Room).left!!, 0.0001f)
        // A do ritmo curto, 5.
        val short = last.copy(rhythm = "short", cycle = 1, cycles = 1, remainingMs = 3 * 60_000)
        assertEquals(0.6f, (widgetState(SLUG, Entry().saw(short, T), T) as WidgetState.Room).left!!, 0.0001f)
    }

    @Test
    fun `antes de comecar e depois de acabar nao ha relogio`() {
        val lobby = room("lobby", now = T + 60_000)
        assertEquals(Kind.LOBBY, lobby.kind)
        assertNull(lobby.endsAt)
        assertNull(lobby.left)
        assertEquals("Ana", lobby.admin)

        val ended = room("ended")
        assertEquals(Kind.ENDED, ended.kind)
        assertNull(ended.endsAt)
        assertEquals(16, ended.harvest)
    }

    @Test
    fun `ritmo que o app nao conhece deixa o anel inteiro`() {
        val preview = Fixtures.preview("focus").copy(rhythm = "maratona")
        val room = widgetState(SLUG, Entry().saw(preview, T), T) as WidgetState.Room
        assertNull(room.left)
        assertEquals(T + preview.remainingMs, room.endsAt)
    }

    @Test
    fun `o relogio arredonda para cima, como o do site`() {
        assertEquals(1122, clockSeconds(1_122_000))
        assertEquals(1122, clockSeconds(1_121_001))
        assertEquals(1, clockSeconds(1))
        assertEquals(0, clockSeconds(0))
        assertEquals(0, clockSeconds(-500))
    }

    @Test
    fun `a forma do widget sai da area que ele ocupa`() {
        // As medidas, em dp, de um Pixel de 411 dp de largura: 4x2, 2x2 e 4x1.
        assertEquals(Shape(WidgetSize.WIDE, ringDp = 104, roomy = true), Shape.of(359f, 222f))
        assertEquals(Shape(WidgetSize.SMALL, ringDp = 116, roomy = true), Shape.of(170f, 222f))
        assertEquals(Shape(WidgetSize.STRIP, ringDp = 0, roomy = true), Shape.of(359f, 100f))

        // Num celular estreito o anel encolhe para a sala caber ao lado.
        assertEquals(Shape(WidgetSize.WIDE, ringDp = 82, roomy = false), Shape.of(276f, 220f))
        assertEquals(Shape(WidgetSize.SMALL, ringDp = 106, roomy = true), Shape.of(130f, 220f))
        // 3x2 não tem largura para a sala ao lado do anel.
        assertEquals(WidgetSize.SMALL, Shape.of(203f, 220f).size)
        // Uma linha só é sempre a faixa, por mais estreita que seja.
        assertEquals(Shape(WidgetSize.STRIP, ringDp = 0, roomy = false), Shape.of(170f, 100f))
        assertEquals(Shape(WidgetSize.STRIP, ringDp = 0, roomy = false), Shape.of(359f, 56f))
        // Deitado, duas linhas ficam baixas: o anel nunca some.
        assertEquals(Shape(WidgetSize.WIDE, ringDp = 96, roomy = false), Shape.of(623f, 140f))
        assertEquals(Shape(WidgetSize.SMALL, ringDp = 64, roomy = false), Shape.of(110f, 140f))
    }
}
