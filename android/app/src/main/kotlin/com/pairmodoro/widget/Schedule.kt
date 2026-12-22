package com.pairmodoro.widget

import com.pairmodoro.widget.RoomPreview.Phase
import kotlin.math.ceil

/**
 * Quando o widget acorda sozinho. O widget não fica ligado à sala, então só sabe o que perguntou:
 *
 * - com o relógio rodando, uma pergunta no fim de cada fase e uma a cada 2 minutos no caminho,
 *   para ver logo quando outra pessoa pausa, retoma ou pula;
 * - com a sala parada (antes de começar ou em pausa), uma a cada 2 minutos, por até 2 horas;
 * - sessão encerrada ou sala que sumiu, nenhuma.
 *
 * O despertador usado é inexato e não acorda o celular: com o celular dormindo, nada disso
 * acontece. O Android segura um despertador inexato até o fim da folga dele, então a chegada a
 * cada pergunta é em saltos (ver [nextWake]). Cada salto também redesenha o anel, mais ou menos
 * uma vez por minuto.
 */
object Schedule {
    /** Depois de uma pergunta sem resposta, a seguinte espera um minuto. */
    const val SLOW_RETRY_MS = 60_000L
    const val RETRY_MS = 5_000L

    /** Logo depois do fim da fase, o app insiste a cada 5 s. Passado isto, uma vez por minuto. */
    const val SETTLE_MS = 30_000L

    /** De quanto em quanto tempo o widget pergunta se algo mudou, com o relógio rodando ou parado. */
    const val POLL_MS = 2 * 60_000L

    /** Sem novidade por tanto tempo, o widget para de perguntar. Um toque nele volta a perguntar. */
    const val GIVE_UP_MS = 2 * 60 * 60_000L

    /**
     * O Android atrasa um despertador inexato em até 75% da espera, e do 12 em diante costuma
     * atrasar tudo isso. Só o que falta menos de 10 s toca na hora. Por isso a chegada a cada
     * pergunta é em saltos: o último é curto, e cai na hora.
     */
    const val EXACT_MS = 9_500L
    private const val DELAY = 0.75

    /** Quando perguntar de novo ao servidor. Pode já ter passado. Nulo: só quando alguém pedir. */
    fun nextFetch(entry: Entry?): Long? {
        if (entry?.gone == true) return null
        val tried = entry?.triedAt ?: 0
        val snapshot = entry?.snapshot ?: return tried + SLOW_RETRY_MS
        val end = snapshot.endsAt
        return when {
            snapshot.preview.phase == Phase.ENDED -> null
            // No caminho, de 2 em 2 minutos. Uma pergunta que falha é repetida em um minuto.
            end != null && tried < end -> minOf(end, maxOf(snapshot.fetchedAt + POLL_MS, tried + SLOW_RETRY_MS))
            // O fim da fase passou e o servidor não respondeu, ou respondeu "zero" sem virar a fase.
            end != null -> when {
                tried - end >= GIVE_UP_MS -> null
                tried - end < SETTLE_MS && snapshot.preview.remainingMs > 0 -> tried + RETRY_MS
                else -> tried + SLOW_RETRY_MS
            }
            tried - snapshot.changedAt >= GIVE_UP_MS -> null
            else -> maxOf(snapshot.fetchedAt + POLL_MS, tried + SLOW_RETRY_MS)
        }
    }

    fun due(entry: Entry?, now: Long): Boolean = nextFetch(entry)?.let { it <= now } ?: false

    /**
     * Quando acordar, para perguntar ou só para redesenhar. Nulo: não acordar.
     *
     * Um despertador marcado direto para a hora da pergunta poderia tocar com 75% de atraso: os
     * 2 minutos virariam 3 e meio. O salto é calculado para que, com o maior atraso, ainda sobrem
     * os 9,5 s do último despertador, que é exato.
     */
    fun nextWake(entry: Entry?, now: Long): Long? {
        val left = (nextFetch(entry) ?: return null) - now
        val wait = when {
            left <= EXACT_MS -> left
            left <= 2 * EXACT_MS -> left - EXACT_MS
            else -> ceil((left - EXACT_MS) / (1 + DELAY)).toLong()
        }
        return now + maxOf(wait, MIN_WAIT_MS)
    }

    private const val MIN_WAIT_MS = 1000L
}
