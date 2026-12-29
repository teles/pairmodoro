/**
 * Prévia do link de uma sala (WhatsApp, Slack, Discord e afins). Quem monta a prévia não roda
 * o JavaScript da página: lê só as tags do index.html. Para os endereços /r/, o Worker troca
 * as tags do cartão genérico do site pelas da sala, no idioma em que ela foi criada.
 *
 * Só entra o que qualquer pessoa com o link já vê na prévia da sala: o nome e a meta. Nada que
 * muda a todo minuto (fase, quem está na sala), porque o WhatsApp guarda a prévia por dias.
 */
import { nameLocale, type NameLocale } from '../shared/names.ts'

export interface RoomCard {
  locale: NameLocale
  /** O `<title>`, no mesmo formato que a página usa depois de carregar. */
  title: string
  ogTitle: string
  description: string
  image: string
  imageAlt: string
}

const TEXTS: Record<
  NameLocale,
  { ogLocale: string; room: (name: string) => string; goal: (goal: string) => string; join: string; noSignup: string; imageAlt: string }
> = {
  'pt-BR': {
    ogLocale: 'pt_BR',
    room: (name) => `Sala ${name}`,
    goal: (goal) => `Meta: ${goal}.`,
    join: 'Entre pelo link, escolha um apelido e foquem juntos no mesmo relógio.',
    noSignup: 'Sem cadastro.',
    imageAlt: 'Convite do Pairmodoro: bora focar junto? Um relógio em 25:00 com três pessoas e uma vaga para você.',
  },
  en: {
    ogLocale: 'en_US',
    room: (name) => `${name} room`,
    goal: (goal) => `Goal: ${goal}.`,
    join: 'Open the link, pick a nickname and focus together on the same clock.',
    noSignup: 'No sign-up.',
    imageAlt: 'Pairmodoro invite: want to focus together? A clock at 25:00 with three people and a seat for you.',
  },
  es: {
    ogLocale: 'es_ES',
    room: (name) => `Sala ${name}`,
    goal: (goal) => `Meta: ${goal}.`,
    join: 'Entra con el enlace, elige un apodo y concéntrense juntos con el mismo reloj.',
    noSignup: 'Sin registro.',
    imageAlt: 'Invitación de Pairmodoro: ¿nos concentramos juntos? Un reloj en 25:00 con tres personas y un lugar para ti.',
  },
}

/** Uma meta que termina em ponto não ganha outro. */
function sentence(text: string): string {
  return text.replace(/[.!?…]+$/, '')
}

/** Endereço fixo, como o da imagem do site no index.html: a prévia pede imagem em https. */
const SITE = 'https://pairmodoro.com'

/**
 * O idioma é o de quem criou a sala. Nas salas de antes de ele ser guardado, sai do nome
 * sorteado ("Calm Otter" é inglês); um nome que ninguém sorteou cai no português.
 */
export function roomCard(preview: { name: string; goal: string; locale?: NameLocale | null }): RoomCard {
  const locale = preview.locale ?? nameLocale(preview.name) ?? 'pt-BR'
  const text = TEXTS[locale]
  const goal = preview.goal.trim()
  return {
    locale,
    title: `${preview.name} | Pairmodoro`,
    ogTitle: `${text.room(preview.name)} · Pairmodoro`,
    description: goal ? `${text.goal(sentence(goal))} ${text.join}` : `${text.join} ${text.noSignup}`,
    image: `${SITE}/og-room-${locale}.png`,
    imageAlt: text.imageAlt,
  }
}

function escapeAttribute(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function escapeText(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/** Troca o `content` de uma meta tag do index.html, achada pelo `property` ou pelo `name`. */
function setMeta(html: string, attribute: 'property' | 'name', key: string, value: string): string {
  const tag = new RegExp(`(<meta\\s+${attribute}="${key.replace(/:/g, '\\:')}"\\s+content=")[^"]*(")`)
  return html.replace(tag, (_, start: string, end: string) => `${start}${escapeAttribute(value)}${end}`)
}

/** O index.html com as tags da sala no lugar das do site. Tag que não existir fica de fora. */
export function withRoomCard(html: string, card: RoomCard): string {
  let out = html
  out = out.replace(/<title>[^<]*<\/title>/, `<title>${escapeText(card.title)}</title>`)
  out = setMeta(out, 'name', 'description', card.description)
  out = setMeta(out, 'property', 'og:locale', TEXTS[card.locale].ogLocale)
  out = setMeta(out, 'property', 'og:title', card.ogTitle)
  out = setMeta(out, 'property', 'og:description', card.description)
  out = setMeta(out, 'property', 'og:image', card.image)
  out = setMeta(out, 'property', 'og:image:alt', card.imageAlt)
  return out
}
