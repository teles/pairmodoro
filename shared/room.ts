/**
 * Regras da sala, sem rede nem relógio: toda função recebe `now`.
 * O Durable Object, o simulador do MSW e os testes usam este mesmo código.
 */
import {
  AVATAR_COLORS,
  DISCONNECT_GRACE_MS,
  EXTEND_MS,
  MAX_CHAT_HISTORY,
  MAX_CHAT_LENGTH,
  MAX_GOAL_LENGTH,
  MAX_MEMBERS,
  MAX_NAME_LENGTH,
  MAX_ROOM_NAME_LENGTH,
  MAX_TASK_LENGTH,
  RATING_REASONS,
  RHYTHMS,
  SCORES,
  breakMsAfter,
  ROOM_TTL_MS,
  type AvatarColor,
  type ErrorCode,
  type Member,
  type Phase,
  type RatingReason,
  type Reaction,
  type RejectReason,
  type RhythmId,
  type RoomEvent,
  type RoomState,
  type Score,
} from './protocol.ts'
import type { NameLocale } from './names.ts'
import { canControl, controllerId, isController, phaseAfter, phaseDurationMs, remainingMs } from './timer.ts'

export { canControl, controllerId, isController, phaseAfter, phaseDurationMs, remainingMs }

/** A avaliação de uma pessoa: a nota e, se respondeu, o que pesou. */
export interface Rating {
  score: Score
  reasons: RatingReason[] | null
}

/** Quantos lugares de quem caiu a sala guarda: os mais antigos dão a vez. */
export const MAX_SEATS = 16

/**
 * Lugar de quem caiu e saiu da lista com a sessão rodando. O servidor não sabe distinguir
 * quem fechou a aba de quem só teve o celular dormindo; por isso a pessoa some da lista, mas
 * se voltar na mesma rodada retoma de onde parou, em vez de entrar como alguém que chegou agora.
 */
export interface Seat {
  member: Member
  /** Fase e ciclo em que a pessoa saiu da lista: dizem o que ela perdeu até voltar. */
  phase: Phase
  cycle: number
  /**
   * O foco em que ela estava acabou pelo relógio sem ela na lista: o tomate fica à espera e ela
   * colhe ao voltar. Deixa de valer quando o foco seguinte começa.
   */
  owed?: boolean
}

/** Estado guardado pela sala. `keys`, `ownerKey`, `ratings` e `seats` nunca saem do servidor. */
export interface RoomRecord {
  state: RoomState
  /** Chave secreta de cada navegador, apontando para o id público da pessoa. */
  keys: Record<string, string>
  ownerKey: string
  seq: number
  /**
   * Avaliações da sessão, por pessoa. Ficam fora do estado para ninguém ver a nota dos
   * outros, nem pelo navegador. Salas guardadas antes delas não têm o campo.
   */
  ratings?: Record<string, Rating>
  /**
   * Lugares guardados, pela chave do navegador. Valem até a rodada seguinte começar.
   * Salas guardadas antes deles não têm o campo.
   */
  seats?: Record<string, Seat>
  /**
   * Idioma em que a sala foi criada, para a prévia do link. Salas guardadas antes não têm o
   * campo: nelas o idioma sai do nome sorteado (`nameLocale`).
   */
  locale?: NameLocale
}

export type Effect =
  | { type: 'reaction'; memberId: string; emoji: Reaction }
  | { type: 'removed'; memberId: string; reason: 'kicked' | 'left' }

export interface Result {
  record: RoomRecord
  ok: boolean
  error?: ErrorCode
  effects: Effect[]
}

export interface JoinResult {
  record: RoomRecord
  memberId: string | null
  rejected?: RejectReason
}

export function createRoom(input: {
  slug: string
  name: string
  rhythm: RhythmId
  ownerKey: string
  now: number
  /** Meta já definida na criação (pelo Slack, por exemplo). */
  goal?: string
  /** A sala nasceu do "Começar" de um hábito. */
  habit?: boolean
  /** O primeiro foco começa quando a primeira pessoa entra. */
  startOnJoin?: boolean
  /** Idioma de quem criou. */
  locale?: NameLocale
}): RoomRecord {
  return {
    ownerKey: input.ownerKey,
    keys: {},
    seq: 0,
    ratings: {},
    ...(input.locale ? { locale: input.locale } : {}),
    state: {
      slug: input.slug,
      name: cleanText(input.name, MAX_ROOM_NAME_LENGTH),
      createdAt: input.now,
      lastActiveAt: input.now,
      rhythm: input.rhythm,
      control: 'admin',
      goal: cleanText(input.goal ?? '', MAX_GOAL_LENGTH),
      goalResult: null,
      phase: 'lobby',
      cycle: 1,
      phaseEndsAt: null,
      phaseStartedAt: null,
      paused: null,
      adminId: null,
      actingAdminId: null,
      members: [],
      chat: [],
      requests: [],
      focusedMs: 0,
      restedMs: 0,
      harvest: 0,
      roundHarvest: 0,
      lastHarvest: null,
      ...(input.habit ? { habit: true } : {}),
      ...(input.startOnJoin ? { startOnJoin: true } : {}),
    },
  }
}

/**
 * Caracteres que não aparecem na tela mas mudam o que se lê: controles e marcas de
 * direção do texto. Com eles daria para imitar o nome de outra pessoa ou embaralhar
 * uma linha do chat. Ficam de fora da limpeza os juntadores (U+200C e U+200D) e as
 * marcas de bandeira (U+E0020 a U+E007F), usados em emojis e em alguns idiomas.
 */
const INVISIBLE = /(?!\u200c|\u200d|[\u{e0020}-\u{e007f}])[\p{Cc}\p{Cf}]/gu

export function cleanText(value: unknown, max: number): string {
  if (typeof value !== 'string') return ''
  return value
    // Quebra de linha e tabulação viram espaço antes da limpeza, para não colar duas palavras.
    .replace(/[\t\n\v\f\r\u2028\u2029]+/g, ' ')
    .replace(INVISIBLE, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
}

function isColor(value: unknown): value is AvatarColor {
  return AVATAR_COLORS.includes(value as AvatarColor)
}

function clone(record: RoomRecord): RoomRecord {
  return structuredClone(record)
}

function nextId(record: RoomRecord, prefix: string): string {
  record.seq += 1
  return `${prefix}${record.seq}`
}

function findMember(state: RoomState, id: string | null): Member | undefined {
  return id ? state.members.find((member) => member.id === id) : undefined
}

function oldestConnected(state: RoomState, except?: string): Member | undefined {
  return state.members
    .filter((member) => member.connected && member.id !== except)
    .sort((a, b) => a.joinedAt - b.joinedAt)[0]
}

/** Mantém a regra: sempre existe alguém com o controle enquanto há gente na sala. */
function ensureAdmin(state: RoomState): void {
  if (!findMember(state, state.adminId)) state.adminId = null
  if (state.adminId === null) {
    const heir = oldestConnected(state) ?? state.members[0]
    state.adminId = heir ? heir.id : null
  }
  const admin = findMember(state, state.adminId)
  if (!admin || admin.connected) {
    state.actingAdminId = null
    return
  }
  const acting = findMember(state, state.actingAdminId)
  if (!acting || !acting.connected) {
    state.actingAdminId = oldestConnected(state, admin.id)?.id ?? null
  }
}


/** Quem chega com mais da metade do foco passada não colhe este foco. */
function arrivesLate(state: RoomState, now: number): boolean {
  return state.phase === 'focus' && remainingMs(state, now) < RHYTHMS[state.rhythm].focusMs / 2
}

/** Guarda o lugar de quem vai sair da lista por ter caído. Na antessala não há o que guardar. */
function keepSeat(record: RoomRecord, member: Member): void {
  const state = record.state
  if (state.phase === 'lobby') return
  const key = Object.keys(record.keys).find((candidate) => record.keys[candidate] === member.id)
  if (key === undefined) return
  const seats = { ...record.seats }
  delete seats[key]
  seats[key] = { member: structuredClone(member), phase: state.phase, cycle: state.cycle }
  const keys = Object.keys(seats)
  for (const old of keys.slice(0, Math.max(0, keys.length - MAX_SEATS))) delete seats[old]
  record.seats = seats
}

function takeSeat(record: RoomRecord, key: string): Seat | undefined {
  // `hasOwn`: a chave vem do navegador e não pode cair no que todo objeto herda.
  if (!record.seats || !Object.hasOwn(record.seats, key)) return undefined
  const seat = record.seats[key]
  delete record.seats[key]
  return seat
}

/**
 * Devolve a pessoa ao lugar que ela tinha. Voltando na mesma fase, nada mudou para ela: quem
 * já estava no foco continua nele, e quem tinha chegado atrasado continua atrasado. Se a fase
 * virou enquanto ela esteve fora, ela recebe o que a virada fez com quem ficou e, num foco
 * novo, vale a regra de quem chega. O tomate pendente é colhido à parte (`collect`).
 */
function reseat(seat: Seat, state: RoomState, now: number): Member {
  const member = seat.member
  if (seat.phase === state.phase && seat.cycle === state.cycle) return member
  // O foco em que ela estava acabou: a tarefa entra no registro, como a de quem ficou.
  if (seat.phase === 'focus' && member.task) {
    member.log = member.log.filter((entry) => entry.cycle !== seat.cycle)
    member.log.push({ cycle: seat.cycle, task: member.task, done: member.taskDone })
  }
  if (state.phase === 'lobby') {
    // A rodada dela acabou: fica como quem estava na sala quando ela voltou para a antessala.
    member.taskDone = false
    member.feedback = null
    member.log = []
  } else if (state.cycle !== seat.cycle) {
    member.taskDone = false
  }
  member.checkin = null
  member.lateForFocus = arrivesLate(state, now)
  return member
}

/** Marca o tomate de quem estava no foco que acabou de terminar pelo relógio e tinha caído. */
function owe(record: RoomRecord): void {
  // `endFocus` não muda o ciclo: é o do foco que acabou.
  const { cycle } = record.state
  for (const seat of Object.values(record.seats ?? {})) {
    if (seat.phase === 'focus' && seat.cycle === cycle && !seat.member.away && !seat.member.lateForFocus) {
      seat.owed = true
    }
  }
}

/** Um foco novo começou: quem não voltou a tempo perde o tomate do foco anterior. */
function forfeit(record: RoomRecord): void {
  for (const seat of Object.values(record.seats ?? {})) delete seat.owed
}

/** A pessoa voltou a tempo: colhe o tomate do foco que acabou enquanto ela estava fora da lista. */
function collect(state: RoomState, member: Member): void {
  member.focusCount = (member.focusCount ?? 0) + 1
  state.harvest = (state.harvest ?? 0) + 1
  // Na antessala a rodada já foi zerada: o tomate vai só para a cesta da sala.
  if (state.phase !== 'lobby') state.roundHarvest = (state.roundHarvest ?? 0) + 1
  // Na pausa logo depois do foco, ela aparece entre quem colheu.
  const last = state.lastHarvest
  if (last) {
    last.pickers.push({ id: member.id, name: member.name, color: member.color })
    last.everyone = last.pickers.length >= 2 && last.pickers.length === state.members.length
  }
}

/** Alguém ainda pode voltar para o foco que está rodando: caiu há pouco ou tem lugar guardado nele. */
function awaited(record: RoomRecord): boolean {
  const state = record.state
  if (state.members.length > 0) return true
  return Object.values(record.seats ?? {}).some((seat) => seat.phase === 'focus' && seat.cycle === state.cycle)
}

/** Começa a rodada. Os lugares guardados são da rodada anterior e deixam de valer. */
function beginRound(record: RoomRecord, at: number): void {
  delete record.seats
  beginSession(record.state, at)
}

export function join(
  input: RoomRecord,
  hello: { key: string; name: string; color: AvatarColor },
  now: number,
): JoinResult {
  const record = clone(input)
  const state = record.state
  const name = cleanText(hello.name, MAX_NAME_LENGTH)
  // "__proto__" não pode ser gravado como chave de um objeto comum: a pessoa entraria
  // na lista sem que a sala soubesse de quem é o lugar.
  if (!hello.key || hello.key === '__proto__' || !name || !isColor(hello.color)) {
    return { record: input, memberId: null, rejected: 'invalid' }
  }

  // `hasOwn`: uma chave chamada "constructor" não pode cair no que todo objeto herda.
  const knownId = Object.hasOwn(record.keys, hello.key) ? record.keys[hello.key] : null
  const known = findMember(state, knownId)
  if (known) {
    known.connected = true
    known.disconnectedAt = null
    known.name = name
    known.color = hello.color
  } else {
    if (state.members.length >= MAX_MEMBERS) {
      return { record: input, memberId: null, rejected: 'full' }
    }
    const seat = takeSeat(record, hello.key)
    const member: Member = seat
      ? { ...reseat(seat, state, now), name, color: hello.color, connected: true, disconnectedAt: null }
      : {
          id: nextId(record, 'm'),
          name,
          color: hello.color,
          connected: true,
          disconnectedAt: null,
          away: false,
          task: '',
          taskDone: false,
          checkin: null,
          feedback: null,
          focusCount: 0,
          joinedAt: now,
          log: [],
        }
    if (!seat && arrivesLate(state, now)) member.lateForFocus = true
    state.members.push(member)
    record.keys[hello.key] = member.id
    if (seat?.owed) collect(state, member)
  }

  const memberId = record.keys[hello.key]
  // Quem criou a sala é admin, mesmo que outra pessoa tenha entrado antes.
  if (hello.key === record.ownerKey && !known) state.adminId = memberId
  state.lastActiveAt = now
  ensureAdmin(state)
  if (state.startOnJoin) {
    delete state.startOnJoin
    if (state.phase === 'lobby') beginRound(record, now)
  }
  return { record, memberId }
}

export function disconnect(input: RoomRecord, memberId: string, now: number): RoomRecord {
  const record = clone(input)
  const member = findMember(record.state, memberId)
  if (!member) return input
  member.connected = false
  member.disconnectedAt = now
  ensureAdmin(record.state)
  return record
}

function removeMember(record: RoomRecord, memberId: string): void {
  const state = record.state
  state.members = state.members.filter((member) => member.id !== memberId)
  state.requests = state.requests.filter((request) => request.memberId !== memberId)
  for (const [key, id] of Object.entries(record.keys)) {
    if (id === memberId) delete record.keys[key]
  }
  if (record.ratings) delete record.ratings[memberId]
  ensureAdmin(state)
}

function closeFocusClock(state: RoomState, at: number): void {
  if (state.phase === 'focus' && state.phaseStartedAt !== null) {
    state.focusedMs += Math.max(0, at - state.phaseStartedAt)
  }
  if (state.phase === 'break' && state.phaseStartedAt !== null) {
    state.restedMs += Math.max(0, at - state.phaseStartedAt)
  }
  state.phaseStartedAt = null
}

function writeLogs(state: RoomState): void {
  for (const member of state.members) {
    if (!member.task) continue
    member.log = member.log.filter((entry) => entry.cycle !== state.cycle)
    member.log.push({ cycle: state.cycle, task: member.task, done: member.taskDone })
  }
}

function startFocus(state: RoomState, cycle: number, at: number): void {
  closeFocusClock(state, at)
  const rhythm = RHYTHMS[state.rhythm]
  state.phase = 'focus'
  state.cycle = cycle
  state.phaseStartedAt = at
  state.phaseEndsAt = at + rhythm.focusMs
  state.paused = null
  state.requests = []
  state.lastHarvest = null
  for (const member of state.members) {
    // Quem marcou "continuo no próximo" mantém a tarefa; o resto recomeça em aberto.
    member.taskDone = false
    member.checkin = null
    member.lateForFocus = false
  }
}

/** O "Começar" da antessala: zera o que a rodada anterior deixou e abre o primeiro foco. */
function beginSession(state: RoomState, at: number): void {
  state.focusedMs = 0
  state.restedMs = 0
  state.goalResult = null
  state.roundHarvest = 0
  for (const member of state.members) member.log = []
  startFocus(state, 1, at)
}

function endSession(state: RoomState, at: number): void {
  closeFocusClock(state, at)
  state.phase = 'ended'
  state.phaseEndsAt = null
  state.paused = null
  state.requests = []
  state.chat = []
  state.lastHarvest = null
  for (const member of state.members) member.lateForFocus = false
}

/**
 * Colhe quem fez o foco junto: estava na sala no fim, sem "Volto já", e entrou até a metade
 * do foco. Quem caiu há pouco ainda guarda o lugar na sala e colhe também: a conexão pode ter
 * falhado justo no fim.
 */
function picksTomato(member: Member, at: number): boolean {
  if (member.away || member.lateForFocus) return false
  if (member.connected) return true
  return member.disconnectedAt !== null && member.disconnectedAt + DISCONNECT_GRACE_MS > at
}

/**
 * Todo foco termina numa pausa; depois do último, ela é a pausa final (a longa, na sessão longa).
 * `byClock`: o foco chegou ao fim do tempo. Só esse é colhido: cada pessoa que fez o foco junto
 * põe um tomate na cesta e soma um foco completo. Pular para a pausa não colhe nada.
 */
function endFocus(state: RoomState, at: number, byClock: boolean): void {
  if (byClock) {
    const pickers = state.members.filter((member) => picksTomato(member, at))
    for (const member of pickers) member.focusCount = (member.focusCount ?? 0) + 1
    state.harvest = (state.harvest ?? 0) + pickers.length
    state.roundHarvest = (state.roundHarvest ?? 0) + pickers.length
    state.lastHarvest = {
      cycle: state.cycle,
      pickers: pickers.map(({ id, name, color }) => ({ id, name, color })),
      everyone: pickers.length >= 2 && pickers.length === state.members.length,
    }
  } else {
    state.lastHarvest = null
  }
  for (const member of state.members) member.lateForFocus = false
  writeLogs(state)
  closeFocusClock(state, at)
  state.phase = 'break'
  state.phaseStartedAt = at
  state.phaseEndsAt = at + breakMsAfter(RHYTHMS[state.rhythm], state.cycle)
  state.paused = null
  state.requests = []
  for (const member of state.members) member.checkin = null
}

/**
 * A pausa acabou: começa o próximo foco ou, depois da pausa final, a sessão termina.
 * Devolve se um foco novo começou.
 */
function endBreak(state: RoomState, at: number): boolean {
  if (state.cycle >= RHYTHMS[state.rhythm].cycles) {
    endSession(state, at)
    return false
  }
  startFocus(state, state.cycle + 1, at)
  return true
}

function resetToLobby(state: RoomState): void {
  state.phase = 'lobby'
  state.cycle = 1
  state.phaseEndsAt = null
  state.phaseStartedAt = null
  state.paused = null
  state.chat = []
  state.requests = []
  state.goalResult = null
  state.focusedMs = 0
  state.restedMs = 0
  state.roundHarvest = 0
  state.lastHarvest = null
  for (const member of state.members) {
    member.taskDone = false
    member.checkin = null
    member.feedback = null
    member.lateForFocus = false
    member.log = []
  }
}

function pauseFocus(state: RoomState, by: string, now: number): void {
  if (state.phase !== 'focus' || state.paused || state.phaseEndsAt === null) return
  const remainingMs = Math.max(0, state.phaseEndsAt - now)
  closeFocusClock(state, now)
  state.paused = { remainingMs, by }
  state.phaseEndsAt = null
  state.requests = state.requests.filter((request) => request.kind !== 'pause')
}

function extendBreak(state: RoomState): void {
  if (state.phase !== 'break' || state.phaseEndsAt === null) return
  state.phaseEndsAt += EXTEND_MS
  state.requests = state.requests.filter((request) => request.kind !== 'extend')
}

function fail(record: RoomRecord, error: ErrorCode): Result {
  return { record, ok: false, error, effects: [] }
}

export function apply(input: RoomRecord, memberId: string, event: RoomEvent, now: number): Result {
  const record = clone(input)
  const state = record.state
  const me = findMember(state, memberId)
  if (!me) return fail(input, 'not_joined')

  const effects: Effect[] = []
  const done = (): Result => {
    state.lastActiveAt = now
    return { record, ok: true, effects }
  }
  const controls = canControl(state, memberId)
  const admin = isController(state, memberId)

  switch (event.type) {
    case 'set_task': {
      if (state.phase === 'ended') return fail(input, 'wrong_phase')
      me.task = cleanText(event.text, MAX_TASK_LENGTH)
      me.taskDone = false
      return done()
    }
    case 'toggle_done': {
      if (state.phase !== 'focus' || !me.task) return fail(input, 'wrong_phase')
      me.taskDone = !me.taskDone
      return done()
    }
    case 'set_goal': {
      if (!admin) return fail(input, 'not_allowed')
      if (state.phase === 'ended') return fail(input, 'wrong_phase')
      state.goal = cleanText(event.text, MAX_GOAL_LENGTH)
      return done()
    }
    case 'set_name': {
      // O nome pode mudar em qualquer fase: o endereço da sala continua o mesmo.
      if (!admin) return fail(input, 'not_allowed')
      const name = cleanText(event.name, MAX_ROOM_NAME_LENGTH)
      if (!name) return fail(input, 'invalid')
      state.name = name
      return done()
    }
    case 'set_rhythm': {
      if (!admin) return fail(input, 'not_allowed')
      if (state.phase !== 'lobby') return fail(input, 'wrong_phase')
      if (!Object.hasOwn(RHYTHMS, event.rhythm)) return fail(input, 'invalid')
      state.rhythm = event.rhythm
      return done()
    }
    case 'set_control': {
      if (!admin) return fail(input, 'not_allowed')
      if (event.control !== 'admin' && event.control !== 'everyone') return fail(input, 'invalid')
      state.control = event.control
      return done()
    }
    case 'start': {
      if (!controls) return fail(input, 'not_allowed')
      if (state.phase !== 'lobby') return fail(input, 'wrong_phase')
      beginRound(record, now)
      return done()
    }
    case 'pause': {
      if (!controls) return fail(input, 'not_allowed')
      if (state.phase !== 'focus' || state.paused) return fail(input, 'wrong_phase')
      pauseFocus(state, memberId, now)
      return done()
    }
    case 'resume': {
      if (!controls) return fail(input, 'not_allowed')
      if (state.phase !== 'focus' || !state.paused) return fail(input, 'wrong_phase')
      state.phaseEndsAt = now + state.paused.remainingMs
      state.phaseStartedAt = now
      state.paused = null
      return done()
    }
    case 'skip': {
      if (!controls) return fail(input, 'not_allowed')
      if (state.phase === 'focus') {
        endFocus(state, now, false)
      } else if (state.phase === 'break') {
        if (endBreak(state, now)) forfeit(record)
      } else {
        return fail(input, 'wrong_phase')
      }
      return done()
    }
    case 'extend': {
      if (!controls) return fail(input, 'not_allowed')
      if (state.phase !== 'break') return fail(input, 'wrong_phase')
      extendBreak(state)
      return done()
    }
    case 'end': {
      if (!controls) return fail(input, 'not_allowed')
      if (state.phase !== 'focus' && state.phase !== 'break') return fail(input, 'wrong_phase')
      if (state.phase === 'focus') writeLogs(state)
      endSession(state, now)
      return done()
    }
    case 'again': {
      if (!controls) return fail(input, 'not_allowed')
      if (state.phase !== 'ended') return fail(input, 'wrong_phase')
      resetToLobby(state)
      // Cada rodada tem a sua avaliação.
      record.ratings = {}
      return done()
    }
    case 'set_goal_result': {
      if (!admin) return fail(input, 'not_allowed')
      if (state.phase !== 'ended') return fail(input, 'wrong_phase')
      if (!['reached', 'partial', 'later'].includes(event.result)) return fail(input, 'invalid')
      state.goalResult = event.result
      return done()
    }
    case 'away': {
      me.away = Boolean(event.on)
      return done()
    }
    case 'checkin': {
      if (state.phase !== 'break') return fail(input, 'wrong_phase')
      if (!['done', 'continue', 'distracted'].includes(event.result)) return fail(input, 'invalid')
      me.checkin = event.result
      const last = me.log.find((entry) => entry.cycle === state.cycle)
      if (last) {
        last.done = event.result === 'done'
        // Quem terminou escolhe outra tarefa para o próximo ciclo; quem não terminou segue na mesma.
        if (event.result === 'done' && me.task === last.task) me.task = ''
        if (event.result !== 'done' && !me.task) me.task = last.task
      }
      return done()
    }
    case 'rate': {
      if (state.phase !== 'ended') return fail(input, 'wrong_phase')
      if (!SCORES.includes(event.score)) return fail(input, 'invalid')
      // Uma nota por pessoa e por rodada.
      if ((me.feedback ?? null) !== null) return fail(input, 'not_allowed')
      me.feedback = 'rated'
      record.ratings = { ...record.ratings, [memberId]: { score: event.score, reasons: null } }
      return done()
    }
    case 'rate_reasons': {
      if (state.phase !== 'ended') return fail(input, 'wrong_phase')
      const rating = record.ratings?.[memberId]
      if (me.feedback !== 'rated' || !rating) return fail(input, 'not_allowed')
      if (!Array.isArray(event.reasons) || !event.reasons.every((reason) => RATING_REASONS.includes(reason))) {
        return fail(input, 'invalid')
      }
      me.feedback = 'done'
      // Lista vazia é "pular": a pessoa termina sem dizer o que pesou.
      rating.reasons = RATING_REASONS.filter((reason) => event.reasons.includes(reason))
      return done()
    }
    case 'chat': {
      if (state.phase !== 'break') return fail(input, 'wrong_phase')
      const text = cleanText(event.text, MAX_CHAT_LENGTH)
      if (!text) return fail(input, 'invalid')
      state.chat.push({
        id: nextId(record, 'c'),
        memberId,
        name: me.name,
        color: me.color,
        text,
        at: now,
      })
      state.chat = state.chat.slice(-MAX_CHAT_HISTORY)
      return done()
    }
    case 'request': {
      if (controls) return fail(input, 'not_allowed')
      const wanted = event.kind === 'pause' ? 'focus' : event.kind === 'extend' ? 'break' : null
      if (!wanted) return fail(input, 'invalid')
      if (state.phase !== wanted || state.paused) return fail(input, 'wrong_phase')
      const exists = state.requests.some(
        (request) => request.memberId === memberId && request.kind === event.kind,
      )
      if (!exists) {
        state.requests.push({ id: nextId(record, 'r'), memberId, kind: event.kind, at: now })
      }
      return done()
    }
    case 'resolve_request': {
      if (!controls) return fail(input, 'not_allowed')
      const request = state.requests.find((item) => item.id === event.id)
      if (!request) return fail(input, 'invalid')
      if (!event.accept) {
        state.requests = state.requests.filter((item) => item.id !== event.id)
      } else if (request.kind === 'pause') {
        pauseFocus(state, memberId, now)
      } else {
        extendBreak(state)
      }
      return done()
    }
    case 'react': {
      if (event.emoji !== 'thumbs_up' && event.emoji !== 'coffee') return fail(input, 'invalid')
      effects.push({ type: 'reaction', memberId, emoji: event.emoji })
      return done()
    }
    case 'kick': {
      if (!admin) return fail(input, 'not_allowed')
      if (event.memberId === memberId || event.memberId === state.adminId) {
        return fail(input, 'not_allowed')
      }
      if (!findMember(state, event.memberId)) return fail(input, 'invalid')
      removeMember(record, event.memberId)
      effects.push({ type: 'removed', memberId: event.memberId, reason: 'kicked' })
      return done()
    }
    case 'transfer_admin': {
      if (state.adminId !== memberId) return fail(input, 'not_allowed')
      if (!findMember(state, event.memberId)) return fail(input, 'invalid')
      state.adminId = event.memberId
      ensureAdmin(state)
      return done()
    }
    case 'leave': {
      const wasAdmin = state.adminId === memberId
      removeMember(record, memberId)
      if (wasAdmin && event.successorId && findMember(state, event.successorId)) {
        state.adminId = event.successorId
        ensureAdmin(state)
      }
      effects.push({ type: 'removed', memberId, reason: 'left' })
      return done()
    }
    default:
      return fail(input, 'invalid')
  }
}

/** Tira da lista quem caiu há mais tempo que a tolerância, contada até `until`, guardando o lugar. */
function dropGone(record: RoomRecord, until: number): boolean {
  const gone = record.state.members.filter(
    (member) =>
      !member.connected &&
      member.disconnectedAt !== null &&
      member.disconnectedAt + DISCONNECT_GRACE_MS <= until,
  )
  for (const member of gone) {
    keepSeat(record, member)
    removeMember(record, member.id)
  }
  return gone.length > 0
}

/** Avança o que depende do relógio: fim de fase e saída de quem caiu há muito tempo. */
export function tick(input: RoomRecord, now: number): { record: RoomRecord; changed: boolean } {
  const record = clone(input)
  const state = record.state
  let changed = false

  // Um alarme atrasado pode ter passado por mais de uma fase: alcança todas.
  for (let guard = 0; guard < 32; guard += 1) {
    if (state.phaseEndsAt === null || state.phaseEndsAt > now) break
    const at = state.phaseEndsAt
    // Quem já devia ter saído da lista antes desta virada sai antes dela: é a ordem dos fatos
    // que diz em qual foco cada pessoa estava.
    dropGone(record, at)
    const someoneHere = state.members.some((member) => member.connected)
    if (state.phase === 'focus' && (someoneHere || awaited(record))) {
      // Com todo mundo fora (celular dormindo, por exemplo), o foco termina do mesmo jeito: a
      // pausa começa, o aviso sai, e quem estava nele colhe ao voltar.
      endFocus(state, at, true)
      owe(record)
    } else if (!someoneHere) {
      // Sala vazia não fica rodando ciclos sozinha.
      closeFocusClock(state, at)
      resetToLobby(state)
    } else if (state.phase === 'break') {
      if (endBreak(state, at)) forfeit(record)
    } else {
      state.phaseEndsAt = null
    }
    changed = true
  }

  if (dropGone(record, now)) changed = true

  return changed ? { record, changed } : { record: input, changed }
}

export function isExpired(record: RoomRecord, now: number): boolean {
  const state = record.state
  if (state.members.some((member) => member.connected)) return false
  return state.lastActiveAt + ROOM_TTL_MS <= now
}

/** Próximo instante em que `tick` ou `isExpired` precisam rodar de novo. */
export function nextDeadline(record: RoomRecord): number {
  const state = record.state
  const times: number[] = [state.lastActiveAt + ROOM_TTL_MS]
  if (state.phaseEndsAt !== null) times.push(state.phaseEndsAt)
  for (const member of state.members) {
    if (!member.connected && member.disconnectedAt !== null) {
      times.push(member.disconnectedAt + DISCONNECT_GRACE_MS)
    }
  }
  return Math.min(...times)
}

