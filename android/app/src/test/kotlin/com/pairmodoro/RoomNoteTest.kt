package com.pairmodoro

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class RoomNoteTest {
    @Test
    fun `entende os dois avisos da pagina`() {
        // O mesmo texto que src/room/twa.test.ts confere do outro lado.
        assertEquals(
            RoomNote.Entered("lontra-calma-k7m2xq"),
            RoomNote.parse("""{"type":"room","slug":"lontra-calma-k7m2xq"}"""),
        )
        assertEquals(
            RoomNote.Left("lontra-calma-k7m2xq"),
            RoomNote.parse("""{"type":"left","slug":"lontra-calma-k7m2xq"}"""),
        )
    }

    @Test
    fun `ignora o que nao e aviso`() {
        assertNull(RoomNote.parse(""))
        assertNull(RoomNote.parse("oi"))
        assertNull(RoomNote.parse("[]"))
        assertNull(RoomNote.parse("""{"type":"room"}"""))
        assertNull(RoomNote.parse("""{"type":"room","slug":null}"""))
        assertNull(RoomNote.parse("""{"type":"outro","slug":"lontra-calma-k7m2xq"}"""))
    }

    @Test
    fun `ignora endereco que sairia da sala`() {
        for (slug in listOf("../new", "a/b", "a?b", "A-B", "-a", "a-", "a b", "a".repeat(65))) {
            assertNull(slug, RoomNote.parse("""{"type":"room","slug":"$slug"}"""))
        }
    }

    @Test
    fun `sair so apaga a sala atual`() {
        assertEquals("b-1", Rooms("a-1").after(RoomNote.Entered("b-1")).current)
        assertNull(Rooms("a-1").after(RoomNote.Left("a-1")).current)
        assertEquals("b-1", Rooms("b-1").after(RoomNote.Left("a-1")).current)
        assertNull(Rooms().after(RoomNote.Left("a-1")).current)
    }

    @Test
    fun `guarda as cinco ultimas salas, da mais nova a mais velha`() {
        val rooms = (1..7).fold(Rooms()) { rooms, n -> rooms.after(RoomNote.Entered("sala-$n")) }
        assertEquals("sala-7", rooms.current)
        assertEquals(listOf("sala-7", "sala-6", "sala-5", "sala-4", "sala-3"), rooms.recent)

        // Voltar a uma sala antiga a leva para a frente, sem repetir.
        val back = rooms.after(RoomNote.Entered("sala-4"))
        assertEquals(listOf("sala-4", "sala-7", "sala-6", "sala-5", "sala-3"), back.recent)
    }

    @Test
    fun `sala de onde a pessoa saiu some das recentes`() {
        val rooms = Rooms("b-1", listOf("b-1", "a-1")).after(RoomNote.Left("a-1"))
        assertEquals(Rooms("b-1", listOf("b-1")), rooms)
        assertEquals(Rooms(null, emptyList()), rooms.without("b-1"))
    }
}
