/**
 * Texto dos avisos que saem do servidor, nos três idiomas. Os da sala repetem os que o
 * navegador mostra com a aba aberta (`src/i18n`, bloco `notify`), para o aviso ser o mesmo
 * com a aba aberta ou fechada.
 */
export type PushLocale = 'pt-BR' | 'en' | 'es'

export const PUSH_LOCALES: readonly PushLocale[] = ['pt-BR', 'en', 'es']

export type PhaseNotice =
  | { kind: 'focus'; cycle: number; cycles: number }
  | { kind: 'break'; restMs: number }
  | { kind: 'finalBreak'; restMs: number }
  | { kind: 'ended' }

function rest(ms: number): string {
  return ms >= 60_000 ? `${Math.round(ms / 60_000)} min` : `${Math.round(ms / 1000)} s`
}

interface Texts {
  phase(room: string, notice: PhaseNotice): { title: string; body: string }
  reminder(habit: string): { title: string; body: string }
}

const TEXTS: Record<PushLocale, Texts> = {
  'pt-BR': {
    phase(room, notice) {
      switch (notice.kind) {
        case 'focus':
          return { title: 'Hora do foco', body: `${room}: começou o foco ${notice.cycle} de ${notice.cycles}.` }
        case 'break':
          return { title: 'Pausa!', body: `${room}: o foco acabou. Pausa de ${rest(notice.restMs)}.` }
        case 'finalBreak':
          return { title: 'Último foco concluído', body: `${room}: pausa final de ${rest(notice.restMs)}, depois o resumo.` }
        case 'ended':
          return { title: 'Sessão encerrada', body: `${room}: o resumo da sessão está pronto.` }
      }
    },
    reminder: (habit) => ({ title: habit, body: 'Hora do seu pomodoro de hoje.' }),
  },
  en: {
    phase(room, notice) {
      switch (notice.kind) {
        case 'focus':
          return { title: 'Focus time', body: `${room}: focus ${notice.cycle} of ${notice.cycles} has started.` }
        case 'break':
          return { title: 'Break time!', body: `${room}: focus is over. Take a ${rest(notice.restMs)} break.` }
        case 'finalBreak':
          return { title: 'Last focus done', body: `${room}: final ${rest(notice.restMs)} break, then the summary.` }
        case 'ended':
          return { title: 'Session over', body: `${room}: the session summary is ready.` }
      }
    },
    reminder: (habit) => ({ title: habit, body: "Time for today's pomodoro." }),
  },
  es: {
    phase(room, notice) {
      switch (notice.kind) {
        case 'focus':
          return { title: 'Hora de enfocarse', body: `${room}: empezó el foco ${notice.cycle} de ${notice.cycles}.` }
        case 'break':
          return { title: '¡Pausa!', body: `${room}: terminó el foco. Pausa de ${rest(notice.restMs)}.` }
        case 'finalBreak':
          return { title: 'Último foco terminado', body: `${room}: pausa final de ${rest(notice.restMs)}, después el resumen.` }
        case 'ended':
          return { title: 'Sesión terminada', body: `${room}: el resumen de la sesión está listo.` }
      }
    },
    reminder: (habit) => ({ title: habit, body: 'Hora de tu pomodoro de hoy.' }),
  },
}

export function phaseText(locale: PushLocale, room: string, notice: PhaseNotice) {
  return TEXTS[locale].phase(room, notice)
}

export function reminderText(locale: PushLocale, habit: string) {
  return TEXTS[locale].reminder(habit)
}

export function isPushLocale(value: unknown): value is PushLocale {
  return PUSH_LOCALES.includes(value as PushLocale)
}
