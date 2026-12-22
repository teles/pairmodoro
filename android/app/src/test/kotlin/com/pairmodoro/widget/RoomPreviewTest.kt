package com.pairmodoro.widget

import com.pairmodoro.widget.RoomPreview.Member
import com.pairmodoro.widget.RoomPreview.Phase
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test

class RoomPreviewTest {
    @Test
    fun `le o foco como o site manda`() {
        val preview = Fixtures.preview("focus")
        assertEquals("Lontra Calma", preview.name)
        assertEquals(Phase.FOCUS, preview.phase)
        assertEquals("long", preview.rhythm)
        assertEquals(1, preview.cycle)
        assertEquals(4, preview.cycles)
        assertEquals(false, preview.paused)
        assertNull(preview.pausedBy)
        assertEquals(18 * 60_000L + 42_000, preview.remainingMs)
        assertEquals(
            listOf(
                Member("Ana", "tomato", admin = true, connected = true),
                Member("Bruno", "blue", admin = false, connected = true),
                Member("Carla", "orange", admin = false, connected = true),
                Member("Diego", "green", admin = false, connected = false),
            ),
            preview.members,
        )
        assertEquals(0, preview.harvest)
        assertNull(preview.lastHarvest)
    }

    @Test
    fun `le as outras fases`() {
        assertEquals(Phase.LOBBY, Fixtures.preview("lobby").phase)
        assertEquals(25 * 60_000L, Fixtures.preview("lobby").remainingMs)

        val paused = Fixtures.preview("paused")
        assertEquals(Phase.FOCUS, paused.phase)
        assertEquals(true, paused.paused)
        assertEquals("Ana", paused.pausedBy)
        assertEquals(12 * 60_000L + 5_000, paused.remainingMs)

        val rest = Fixtures.preview("break")
        assertEquals(Phase.BREAK, rest.phase)
        assertEquals(4, rest.harvest)
        assertEquals(4, rest.lastHarvest)

        val ended = Fixtures.preview("ended")
        assertEquals(Phase.ENDED, ended.phase)
        assertEquals(4, ended.cycle)
        assertEquals(16, ended.harvest)
        assertNull(ended.lastHarvest)
    }

    @Test
    fun `aceita campo, cor e ritmo que ainda nao conhece`() {
        val preview = RoomPreview.parse(
            """
            {"name":"Garça Tranquila","phase":"focus","rhythm":"maratona","cycle":2,"cycles":6,"paused":false,
             "remainingMs":90000,"harvest":3,"mood":"calma","members":[{"name":"Edu","color":"teal","admin":true,
             "connected":true,"badge":"novo"},{"color":"blue"},"lixo"]}
            """,
        )
        assertNotNull(preview)
        assertEquals("maratona", preview?.rhythm)
        // Quem veio sem nome não tem como aparecer; o resto da sala continua.
        assertEquals(listOf(Member("Edu", "teal", admin = true, connected = true)), preview?.members)
        assertNull(preview?.pausedBy)
        assertNull(preview?.lastHarvest)
    }

    @Test
    fun `recusa o que nao daria para desenhar`() {
        assertNull(RoomPreview.parse(""))
        assertNull(RoomPreview.parse("<html>"))
        assertNull(RoomPreview.parse("[]"))
        assertNull(RoomPreview.parse("""{"error":"not_found"}"""))
        assertNull(RoomPreview.parse("""{"name":"Lontra Calma","phase":"intervalo"}"""))
        assertNull(RoomPreview.parse("""{"name":null,"phase":"focus"}"""))
    }

    @Test
    fun `o que fica guardado no celular volta igual`() {
        for (name in Fixtures.ALL) {
            val preview = Fixtures.preview(name)
            assertEquals(name, preview, RoomPreview.parse(preview.toJson().toString()))
        }
    }

    @Test
    fun `a sala guardada volta com as horas e o estado`() {
        for (name in Fixtures.ALL) {
            val entry = Fixtures.entry(name).failed(Fixtures.T + 5000)
            assertEquals(name, entry, Entry.parse(entry.toJson()))
        }
        assertEquals(Entry.GONE, Entry.parse(Entry.GONE.toJson()))
        assertEquals(Entry(triedAt = 7), Entry.parse(Entry().failed(7).toJson()))
        assertNull(Entry.parse(null))
        assertNull(Entry.parse("lixo"))
    }
}
