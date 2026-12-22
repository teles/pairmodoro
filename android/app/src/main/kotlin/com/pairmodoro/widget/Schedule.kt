package com.pairmodoro.widget

import com.pairmodoro.widget.RoomPreview.Phase

/**
 * Quando o widget acorda sozinho. A regra é perguntar pouco ao servidor:
 *
 * - com o relógio rodando, uma pergunta no fim de cada fase;
 * - com a sala parada (antes de começar ou em pausa), uma a cada 2 minutos, por até 2 horas;
 * - sessão encerrada ou sala que sumiu, nenhuma.
 *
 * Entre uma pergunta e outra, o widget só se redesenha, uma vez por minuto, para o anel andar.
 * O despertador usado não acorda o celular: com a tela apagada, nada disso acontece.
 */
object Schedule {
    const val TICK_MS = 60_000L
    const val RETRY_MS = 5_000L

    /** Logo depois do fim da fase, o app insiste a cada 5 s. Passado isto, uma vez por minuto. */
    const val SETTLE_MS = 30_000L
    const val IDLE_POLL_MS = 2 * 60_000L

    /** Sem novidade por tanto tempo, o widget para de perguntar. Um toque nele volta a perguntar. */
    const val GIVE_UP_MS = 2 * 60 * 60_000L

    /**
     * O Android pode atrasar um despertador inexato em até 75% da espera, a não ser que falte
     * menos de 10 s. Por isso a chegada ao fim da fase é em saltos: o último é curto, e cai na hora.
     */
    const val EXACT_MS = 9_500L
    private const val DELAY = 0.75

    /** Quando perguntar de novo ao servidor. Pode já ter passado. Nulo: só quando alguém pedir. */
    fun nextFetch(entry: Entry?): Long? {
        if (entry?.gone == true) return null
        val tried = entry?.triedAt ?: 0
        val snapshot = entry?.snapshot ?: return tried + TICK_MS
        val end = snapshot.endsAt
        return when {
            snapshot.preview.phase == Phase.ENDED -> null
            end != null && tried < end -> end
            // O fim da fase passou e o servidor não respondeu, ou respondeu "zero" sem virar a fase.
            end != null -> when {
                tried - end >= GIVE_UP_MS -> null
                tried - end < SETTLE_MS && snapshot.preview.remainingMs > 0 -> tried + RETRY_MS
                else -> tried + TICK_MS
            }
            tried - snapshot.changedAt >= GIVE_UP_MS -> null
            else -> maxOf(snapshot.fetchedAt + IDLE_POLL_MS, tried + TICK_MS)
        }
    }

    fun due(entry: Entry?, now: Long): Boolean = nextFetch(entry)?.let { it <= now } ?: false

    /** Quando acordar, para perguntar ou só para redesenhar. Nulo: não acordar. */
    fun nextWake(entry: Entry?, now: Long): Long? {
        val end = entry?.snapshot?.endsAt
        if (end == null || now >= end) return nextFetch(entry)?.let { maxOf(it, now + MIN_WAIT_MS) }
        val left = end - now
        val wait = when {
            left <= EXACT_MS -> left
            left <= 2 * EXACT_MS -> left - EXACT_MS
            // Mesmo com o maior atraso, o despertador toca a tempo do último salto.
            else -> minOf(TICK_MS, ((left - EXACT_MS) / (1 + DELAY)).toLong())
        }
        return now + maxOf(wait, MIN_WAIT_MS)
    }

    private const val MIN_WAIT_MS = 1000L
}
