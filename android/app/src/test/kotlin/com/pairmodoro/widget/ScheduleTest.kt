package com.pairmodoro.widget

import com.pairmodoro.widget.Fixtures.T
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ScheduleTest {
    private val focus = Fixtures.entry("focus")
    private val end = T + 18 * 60_000 + 42_000

    @Test
    fun `sala que o app nunca viu e consultada na hora`() {
        assertTrue(Schedule.due(null, T))
        // Sem resposta, tenta de novo em um minuto.
        val failed = Entry().failed(T)
        assertFalse(Schedule.due(failed, T + 59_000))
        assertTrue(Schedule.due(failed, T + 60_000))
        assertEquals(T + 60_000, Schedule.nextWake(failed, T))
    }

    @Test
    fun `com o relogio rodando, a consulta e so no fim da fase`() {
        assertEquals(end, Schedule.nextFetch(focus))
        assertFalse(Schedule.due(focus, end - 1))
        assertTrue(Schedule.due(focus, end))
        // No meio do caminho o widget só se redesenha, de minuto em minuto.
        assertEquals(T + 60_000, Schedule.nextWake(focus, T))
        assertEquals(T + 10 * 60_000 + 60_000, Schedule.nextWake(focus, T + 10 * 60_000))
    }

    @Test
    fun `chega ao fim da fase em saltos, e o ultimo cai na hora`() {
        // Perto do fim, o salto é curto o bastante para o maior atraso do Android não passar da hora.
        assertEquals(end - 30_000 + 11_714, Schedule.nextWake(focus, end - 30_000))
        assertEquals(end - 9_500, Schedule.nextWake(focus, end - 15_000))
        assertEquals(end, Schedule.nextWake(focus, end - 9_500))
        assertEquals(end, Schedule.nextWake(focus, end - 3_000))

        // Com o pior atraso em todo despertador, a consulta ainda sai no fim da fase.
        var now = T
        var wakes = 0
        while (now < end) {
            val wait = Schedule.nextWake(focus, now)!! - now
            assertTrue("espera de $wait ms", wait >= 1000)
            // Só os despertadores de 10 s ou mais atrasam, em até 75% da espera.
            now += if (wait >= 10_000) wait * 7 / 4 else wait
            wakes += 1
        }
        assertTrue("acordou em $now, ${now - end} ms depois do fim", now - end < 1000)
        assertTrue("$wakes despertares", wakes < 20)
    }

    @Test
    fun `se a resposta do fim da fase nao vem, insiste e depois espaca`() {
        var entry = focus.failed(end)
        assertEquals(end + 5_000, Schedule.nextWake(entry, end))
        entry = entry.failed(end + 5_000)
        assertEquals(end + 10_000, Schedule.nextFetch(entry))
        entry = entry.failed(end + 30_000)
        assertEquals(end + 90_000, Schedule.nextFetch(entry))
        // Depois de duas horas sem resposta, só um toque no widget volta a perguntar.
        assertNull(Schedule.nextFetch(entry.failed(end + Schedule.GIVE_UP_MS)))
        assertNull(Schedule.nextWake(entry.failed(end + Schedule.GIVE_UP_MS), end + Schedule.GIVE_UP_MS))
    }

    @Test
    fun `resposta com a fase seguinte recomeca a contagem`() {
        val rest = focus.saw(Fixtures.preview("break"), end + 300)
        assertEquals(end + 300 + 250_000, Schedule.nextFetch(rest))
        assertEquals(end + 300, rest.snapshot?.changedAt)
    }

    @Test
    fun `fase que o servidor diz ter zerado sem virar nao vira uma rajada de consultas`() {
        val stuck = focus.saw(Fixtures.preview("focus").copy(remainingMs = 0), end)
        assertEquals(end + 60_000, Schedule.nextFetch(stuck))
    }

    @Test
    fun `sala parada e consultada a cada dois minutos, por duas horas`() {
        for (name in listOf("lobby", "paused")) {
            var entry = Fixtures.entry(name)
            assertEquals(name, T + 120_000, Schedule.nextFetch(entry))
            assertEquals(name, T + 120_000, Schedule.nextWake(entry, T))

            // Enquanto nada muda, a espera conta desde a primeira vez que o app viu a sala assim.
            entry = entry.saw(Fixtures.preview(name), T + 120_000)
            assertEquals(name, T, entry.snapshot?.changedAt)
            assertEquals(name, T + 240_000, Schedule.nextFetch(entry))

            // Uma consulta que falha é repetida em um minuto.
            assertEquals(name, T + 300_000, Schedule.nextFetch(entry.failed(T + 240_000)))

            val old = entry.saw(Fixtures.preview(name), T + Schedule.GIVE_UP_MS)
            assertNull(name, Schedule.nextFetch(old))
            assertNull(name, Schedule.nextWake(old, T + Schedule.GIVE_UP_MS))
        }
    }

    @Test
    fun `retomar o foco volta a contar`() {
        val paused = Fixtures.entry("paused")
        val resumed = paused.saw(Fixtures.preview("paused").copy(paused = false, pausedBy = null), T + 600_000)
        assertEquals(T + 600_000, resumed.snapshot?.changedAt)
        assertEquals(T + 600_000 + 725_000, Schedule.nextFetch(resumed))
    }

    @Test
    fun `sessao encerrada e sala que sumiu nao acordam o widget`() {
        assertNull(Schedule.nextWake(Fixtures.entry("ended"), T))
        assertNull(Schedule.nextWake(Entry.GONE, T))
        assertFalse(Schedule.due(Entry.GONE, T + 3_600_000))
    }
}
