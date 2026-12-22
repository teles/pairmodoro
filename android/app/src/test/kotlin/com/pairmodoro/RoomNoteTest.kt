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
        assertEquals("b-1", roomAfter("a-1", RoomNote.Entered("b-1")))
        assertNull(roomAfter("a-1", RoomNote.Left("a-1")))
        assertEquals("b-1", roomAfter("b-1", RoomNote.Left("a-1")))
        assertNull(roomAfter(null, RoomNote.Left("a-1")))
    }
}
