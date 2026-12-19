/** Textos do app do Slack, nos três idiomas do site. */
import type { NameLocale } from '../../shared/names.ts'
import type { GoalResult, RhythmId } from '../../shared/protocol.ts'

export interface Parts {
  hours: number
  minutes: number
  seconds: number
}

export interface SlackText {
  modalTitle: string
  modalSubmit: string
  modalClose: string
  rhythmLabel: string
  rhythm: Record<RhythmId, { label: string; detail: string }>
  goalLabel: string
  goalPlaceholder: string
  channelLabel: string
  notInChannel: string
  tooMany: string
  failed: string
  openFailed: string
  /** "30 min", "2h10". */
  length: (parts: Parts) => string
  messageText: (room: string) => string
  session: Record<RhythmId, string>
  goal: string
  createdBy: (user: string) => string
  join: string
  notify: string
  /** Quem está na sala agora: "Na sala: Ana, Bruno e Carla". */
  inRoom: (names: string) => string
  nobody: string
  lobby: string
  /** `bar` é a barra de progresso da fase, como "▰▰▱▱▱". */
  focus: (cycle: number, cycles: number, time: string, bar: string) => string
  paused: (cycle: number, cycles: number) => string
  break: (time: string, bar: string) => string
  finalBreak: (time: string, bar: string) => string
  ended: (cycles: number, focus: string) => string
  result: Record<GoalResult, string>
  expired: string
  notifyOn: (room: string) => string
  notifyOff: (room: string) => string
  notifyGone: string
  dmFocus: (cycle: number, cycles: number, room: string, time: string) => string
  dmBreak: (room: string, time: string) => string
  dmFinalBreak: (room: string, time: string) => string
  dmWarning: (room: string) => string
  dmEnded: (room: string, cycles: number, focus: string) => string
}

function clock(parts: Parts, separator: string, minuteMark: string): string {
  const { hours, minutes, seconds } = parts
  if (hours > 0) return minutes > 0 ? `${hours}h${separator}${String(minutes).padStart(2, '0')}${minuteMark}` : `${hours}h`
  if (minutes > 0) return `${minutes} min`
  return `${seconds} s`
}

const ptBR: SlackText = {
  modalTitle: 'Nova sala de foco',
  modalSubmit: 'Criar sala',
  modalClose: 'Cancelar',
  rhythmLabel: 'Duração',
  rhythm: {
    short: { label: 'Curta', detail: '25 min de foco e 5 min de pausa' },
    long: { label: 'Longa', detail: '4 focos de 25 min, pausas de 5 min e a última de 15 min' },
    demo: { label: 'Demo', detail: 'Só para testar: ciclos de segundos' },
  },
  goalLabel: 'Meta da sessão',
  goalPlaceholder: 'Ex.: revisar os PRs da sprint',
  channelLabel: 'Postar em',
  notInChannel: 'Adicione o Pairmodoro a este canal primeiro: digite /invite @Pairmodoro nele.',
  tooMany: 'Muitas salas criadas agora. Tente de novo em um minuto.',
  failed: 'Não deu para criar a sala agora. Tente de novo em instantes.',
  openFailed: 'Não deu para abrir o formulário agora. Tente de novo em instantes.',
  length: (parts) => clock(parts, '', ''),
  messageText: (room) => `Sala ${room} no Pairmodoro`,
  session: { short: 'Sessão curta', long: 'Sessão longa', demo: 'Sessão demo' },
  goal: 'Meta',
  createdBy: (user) => `Criada por ${user}`,
  join: 'Entrar na sala',
  notify: '🔔 Me avise aqui',
  inRoom: (names) => `👥 Na sala: ${names}`,
  nobody: '👥 Ninguém na sala ainda',
  lobby: '⏳ Esperando começar',
  focus: (cycle, cycles, time, bar) => `🍅 Em foco · ciclo ${cycle} de ${cycles} · ${bar} · até ${time}`,
  paused: (cycle, cycles) => `⏸️ Foco pausado · ciclo ${cycle} de ${cycles}`,
  break: (time, bar) => `☕ Pausa · ${bar} · o foco volta às ${time}`,
  finalBreak: (time, bar) => `☕ Pausa final · ${bar} · termina às ${time}`,
  ended: (cycles, focus) => `✅ Sessão encerrada · ${cycles === 1 ? '1 ciclo' : `${cycles} ciclos`}, ${focus} de foco`,
  result: { reached: 'meta atingida', partial: 'meta em parte', later: 'meta ficou para depois' },
  expired: '⌛ Sala expirada',
  notifyOn: (room) => `🔔 Pronto! Você vai receber os avisos de *${room}* por mensagem direta. Toque de novo no botão para parar.`,
  notifyOff: (room) => `🔕 Avisos de *${room}* desligados.`,
  notifyGone: 'Esta sala já expirou.',
  dmFocus: (cycle, cycles, room, time) => `🍅 O foco ${cycle} de ${cycles} começou em ${room}, até ${time}.`,
  dmBreak: (room, time) => `☕ Pausa em ${room}. O foco volta às ${time}.`,
  dmFinalBreak: (room, time) => `☕ Pausa final em ${room}, até ${time}.`,
  dmWarning: (room) => `⏰ O foco volta em 30 segundos em ${room}.`,
  dmEnded: (room, cycles, focus) =>
    `✅ Sessão encerrada em ${room}: ${cycles === 1 ? '1 ciclo' : `${cycles} ciclos`}, ${focus} de foco.`,
}

const en: SlackText = {
  modalTitle: 'New focus room',
  modalSubmit: 'Create room',
  modalClose: 'Cancel',
  rhythmLabel: 'Length',
  rhythm: {
    short: { label: 'Short', detail: '25 min focus and a 5 min break' },
    long: { label: 'Long', detail: '4 × 25 min focus, 5 min breaks, the last one 15 min' },
    demo: { label: 'Demo', detail: 'Just for testing: cycles of seconds' },
  },
  goalLabel: 'Session goal',
  goalPlaceholder: 'E.g. review the sprint PRs',
  channelLabel: 'Post in',
  notInChannel: 'Add Pairmodoro to this channel first: type /invite @Pairmodoro there.',
  tooMany: 'Too many rooms created right now. Try again in a minute.',
  failed: "Couldn't create the room right now. Try again in a moment.",
  openFailed: "Couldn't open the form right now. Try again in a moment.",
  length: (parts) => clock(parts, ' ', 'm'),
  messageText: (room) => `${room} room on Pairmodoro`,
  session: { short: 'Short session', long: 'Long session', demo: 'Demo session' },
  goal: 'Goal',
  createdBy: (user) => `Created by ${user}`,
  join: 'Join the room',
  notify: '🔔 Notify me here',
  inRoom: (names) => `👥 In the room: ${names}`,
  nobody: '👥 Nobody in the room yet',
  lobby: '⏳ Waiting to start',
  focus: (cycle, cycles, time, bar) => `🍅 Focusing · cycle ${cycle} of ${cycles} · ${bar} · until ${time}`,
  paused: (cycle, cycles) => `⏸️ Focus paused · cycle ${cycle} of ${cycles}`,
  break: (time, bar) => `☕ Break · ${bar} · focus resumes at ${time}`,
  finalBreak: (time, bar) => `☕ Final break · ${bar} · ends at ${time}`,
  ended: (cycles, focus) => `✅ Session over · ${cycles === 1 ? '1 cycle' : `${cycles} cycles`}, ${focus} of focus`,
  result: { reached: 'goal reached', partial: 'goal partly reached', later: 'goal left for later' },
  expired: '⌛ Room expired',
  notifyOn: (room) => `🔔 Done! You'll get *${room}* updates by direct message. Tap the button again to stop.`,
  notifyOff: (room) => `🔕 *${room}* updates turned off.`,
  notifyGone: 'This room has already expired.',
  dmFocus: (cycle, cycles, room, time) => `🍅 Focus ${cycle} of ${cycles} started in ${room}, until ${time}.`,
  dmBreak: (room, time) => `☕ Break in ${room}. Focus resumes at ${time}.`,
  dmFinalBreak: (room, time) => `☕ Final break in ${room}, until ${time}.`,
  dmWarning: (room) => `⏰ Focus resumes in 30 seconds in ${room}.`,
  dmEnded: (room, cycles, focus) =>
    `✅ Session over in ${room}: ${cycles === 1 ? '1 cycle' : `${cycles} cycles`}, ${focus} of focus.`,
}

const es: SlackText = {
  modalTitle: 'Nueva sala de foco',
  modalSubmit: 'Crear sala',
  modalClose: 'Cancelar',
  rhythmLabel: 'Duración',
  rhythm: {
    short: { label: 'Corta', detail: '25 min de foco y 5 min de pausa' },
    long: { label: 'Larga', detail: '4 focos de 25 min, pausas de 5 min y la última de 15 min' },
    demo: { label: 'Demo', detail: 'Solo para probar: ciclos de segundos' },
  },
  goalLabel: 'Meta de la sesión',
  goalPlaceholder: 'Ej.: revisar los PR del sprint',
  channelLabel: 'Publicar en',
  notInChannel: 'Primero agrega Pairmodoro a este canal: escribe /invite @Pairmodoro allí.',
  tooMany: 'Se crearon muchas salas ahora. Inténtalo de nuevo en un minuto.',
  failed: 'No se pudo crear la sala ahora. Inténtalo de nuevo en un momento.',
  openFailed: 'No se pudo abrir el formulario ahora. Inténtalo de nuevo en un momento.',
  length: (parts) => clock(parts, '', ''),
  messageText: (room) => `Sala ${room} en Pairmodoro`,
  session: { short: 'Sesión corta', long: 'Sesión larga', demo: 'Sesión demo' },
  goal: 'Meta',
  createdBy: (user) => `Creada por ${user}`,
  join: 'Entrar a la sala',
  notify: '🔔 Avísame aquí',
  inRoom: (names) => `👥 En la sala: ${names}`,
  nobody: '👥 Nadie en la sala todavía',
  lobby: '⏳ Esperando para empezar',
  focus: (cycle, cycles, time, bar) => `🍅 En foco · ciclo ${cycle} de ${cycles} · ${bar} · hasta las ${time}`,
  paused: (cycle, cycles) => `⏸️ Foco en pausa · ciclo ${cycle} de ${cycles}`,
  break: (time, bar) => `☕ Pausa · ${bar} · el foco vuelve a las ${time}`,
  finalBreak: (time, bar) => `☕ Pausa final · ${bar} · termina a las ${time}`,
  ended: (cycles, focus) => `✅ Sesión terminada · ${cycles === 1 ? '1 ciclo' : `${cycles} ciclos`}, ${focus} de foco`,
  result: { reached: 'meta cumplida', partial: 'meta en parte', later: 'meta quedó para después' },
  expired: '⌛ Sala vencida',
  notifyOn: (room) => `🔔 ¡Listo! Recibirás los avisos de *${room}* por mensaje directo. Toca el botón otra vez para dejar de recibirlos.`,
  notifyOff: (room) => `🔕 Avisos de *${room}* desactivados.`,
  notifyGone: 'Esta sala ya venció.',
  dmFocus: (cycle, cycles, room, time) => `🍅 Empezó el foco ${cycle} de ${cycles} en ${room}, hasta las ${time}.`,
  dmBreak: (room, time) => `☕ Pausa en ${room}. El foco vuelve a las ${time}.`,
  dmFinalBreak: (room, time) => `☕ Pausa final en ${room}, hasta las ${time}.`,
  dmWarning: (room) => `⏰ El foco vuelve en 30 segundos en ${room}.`,
  dmEnded: (room, cycles, focus) =>
    `✅ Sesión terminada en ${room}: ${cycles === 1 ? '1 ciclo' : `${cycles} ciclos`}, ${focus} de foco.`,
}

const TEXTS: Record<NameLocale, SlackText> = { 'pt-BR': ptBR, en, es }

export function slackText(locale: NameLocale): SlackText {
  return TEXTS[locale] ?? ptBR
}
