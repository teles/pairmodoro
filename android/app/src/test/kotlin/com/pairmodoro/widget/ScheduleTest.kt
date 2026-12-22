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

    /** A mesma sala, vista de novo em [at]: o foco segue, e o fim é o mesmo. */
    private fun seen(at: Long, from: Entry = focus) = from.saw(Fixtures.preview("focus").copy(remainingMs = end - at), at)

    @Test
    fun `sala que o app nunca viu e consultada na hora`() {
        assertTrue(Schedule.due(null, T))
        // Sem resposta, tenta de novo em um minuto.
        val failed = Entry().failed(T)
        assertFalse(Schedule.due(failed, T + 59_000))
        assertTrue(Schedule.due(failed, T + 60_000))
        // O despertador sai antes: com o atraso do Android, ainda chega a tempo do último salto.
        assertEquals(T + 28_858, Schedule.nextWake(failed, T))
        assertEquals(T + 60_000, Schedule.nextWake(failed, T + 50_500))
    }

    @Test
    fun `com o relogio rodando, consulta a cada dois minutos e no fim da fase`() {
        assertEquals(T + 120_000, Schedule.nextFetch(focus))
        assertFalse(Schedule.due(focus, T + 119_999))
        assertTrue(Schedule.due(focus, T + 120_000))
        // Até lá o widget acorda uma ou duas vezes, e aproveita para redesenhar o anel. O primeiro
        // despertador, atrasado ao máximo pelo Android (75%), toca a 9,5 s da consulta.
        assertEquals(T + 63_143, Schedule.nextWake(focus, T))
        assertEquals(T + 120_000, Schedule.nextWake(focus, T + 110_500))
        // Se ele tocar na hora, o salto seguinte é menor.
        assertEquals(T + 63_143 + 27_062, Schedule.nextWake(focus, T + 63_143))

        // A resposta diz que nada mudou: a fase termina na mesma hora, e a conta dos 2 minutos recomeça.
        val again = seen(T + 120_000)
        assertEquals(end, again.snapshot?.endsAt)
        assertEquals(T, again.snapshot?.changedAt)
        assertEquals(T + 240_000, Schedule.nextFetch(again))

        // Uma consulta do caminho que falha é repetida em um minuto, e o relógio segue contando.
        val failed = focus.failed(T + 120_000)
        assertEquals(end, failed.snapshot?.endsAt)
        assertEquals(T + 180_000, Schedule.nextFetch(failed))

        // Perto do fim, a consulta seguinte é a do fim da fase.
        val late = seen(end - 90_000)
        assertEquals(end, Schedule.nextFetch(late))
        assertFalse(Schedule.due(late, end - 1))
        assertTrue(Schedule.due(late, end))
        assertEquals(end, Schedule.nextFetch(late.failed(end - 30_000)))
    }

    @Test
    fun `pausa feita por outra pessoa aparece na consulta seguinte`() {
        val paused = focus.saw(Fixtures.preview("paused"), T + 120_000)
        assertFalse(paused.snapshot!!.running)
        assertNull(paused.snapshot?.endsAt)
        assertEquals(T + 120_000, paused.snapshot?.changedAt)
        // Parada, a sala segue sendo consultada de 2 em 2 minutos, para ver a retomada.
        assertEquals(T + 240_000, Schedule.nextFetch(paused))
        assertEquals(T + 120_000 + 63_143, Schedule.nextWake(paused, T + 120_000))
        assertEquals(T + 240_000, Schedule.nextWake(paused, T + 230_500))
    }

    @Test
    fun `chega ao fim da fase em saltos, e o ultimo cai na hora`() {
        // Perto do fim, o salto é curto o bastante para o maior atraso do Android não passar da hora.
        val late = seen(end - 60_000)
        assertEquals(end - 30_000 + 11_715, Schedule.nextWake(late, end - 30_000))
        assertEquals(end - 9_500, Schedule.nextWake(late, end - 15_000))
        assertEquals(end, Schedule.nextWake(late, end - 9_500))
        assertEquals(end, Schedule.nextWake(late, end - 3_000))

        // Com o pior atraso em todo despertador, a consulta ainda sai no fim da fase.
        var entry = focus
        var now = T
        var wakes = 0
        val asked = mutableListOf(T)
        while (now < end) {
            val wait = Schedule.nextWake(entry, now)!! - now
            assertTrue("espera de $wait ms", wait >= 1000)
            // Só os despertadores de 10 s ou mais atrasam, em até 75% da espera.
            now += if (wait >= 10_000) wait * 7 / 4 else wait
            wakes += 1
            if (Schedule.due(entry, now)) {
                asked += now
                if (now < end) entry = seen(now, entry)
            }
        }
        assertTrue("acordou em $now, ${now - end} ms depois do fim", now - end < 1000)
        assertEquals("a última consulta é a do fim da fase", now, asked.last())
        // No caminho, uma consulta a cada 2 minutos em ponto, com dois despertares para cada uma.
        val gaps = asked.zipWithNext { before, after -> after - before }
        assertTrue("intervalos de $gaps", gaps.dropLast(1).all { it == 120_000L })
        assertEquals("consultas em $asked", 11, asked.size)
        assertEquals("despertares", 20, wakes)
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
        assertEquals(end + 300 + 250_000, rest.snapshot?.endsAt)
        assertEquals(end + 300 + 120_000, Schedule.nextFetch(rest))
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
            // Em saltos também, para o atraso do Android não esticar os 2 minutos.
            assertEquals(name, T + 63_143, Schedule.nextWake(entry, T))
            assertEquals(name, T + 120_000, Schedule.nextWake(entry, T + 110_500))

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
        assertEquals(T + 600_000 + 725_000, resumed.snapshot?.endsAt)
        assertEquals(T + 600_000 + 120_000, Schedule.nextFetch(resumed))
    }

    @Test
    fun `sessao encerrada e sala que sumiu nao acordam o widget`() {
        assertNull(Schedule.nextWake(Fixtures.entry("ended"), T))
        assertNull(Schedule.nextWake(Entry.GONE, T))
        assertFalse(Schedule.due(Entry.GONE, T + 3_600_000))
    }
}
