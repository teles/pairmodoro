import { ORIGINS, type Origin } from '@shared/protocol'

const KEY = 'pairmodoro:origin'

/** Valores de `ref` e `utm_source` que outros sites põem nos links, já com os apelidos. */
const ALIASES: Record<string, Origin> = {
  ...Object.fromEntries(ORIGINS.map((origin) => [origin, origin])),
  hn: 'hackernews',
  twitter: 'x',
}

/** Sites que mandam a visita sem marca no endereço, reconhecidos pelo `document.referrer`. */
const HOSTS: [RegExp, Origin][] = [
  [/(^|\.)producthunt\.com$/, 'producthunt'],
  [/(^|\.)(linkedin\.com|lnkd\.in)$/, 'linkedin'],
  [/(^|\.)tabnews\.com\.br$/, 'tabnews'],
  [/(^|\.)github\.com$/, 'github'],
  [/^news\.ycombinator\.com$/, 'hackernews'],
  [/(^|\.)(x\.com|twitter\.com|t\.co)$/, 'x'],
  [/(^|\.)(google\.[a-z.]+|bing\.com|duckduckgo\.com|search\.brave\.com|ecosia\.org)$/, 'search'],
]

/** Parâmetros de rastreio que saem do endereço depois de lidos. */
const TRACKING = /^(ref|utm_[a-z]+)$/

/**
 * A origem de uma visita: primeiro a marca no endereço (`ref` ou `utm_source`; o botão
 * "Visit website" do Product Hunt põe as duas e vem com `rel=noreferrer`), depois o site de
 * onde a pessoa veio. `null` quando não é nenhum da lista.
 */
export function originOf(search: string, referrer: string, ownHost: string): Origin | null {
  const params = new URLSearchParams(search)
  for (const name of ['ref', 'utm_source']) {
    const value = params.get(name)?.trim().toLowerCase()
    if (value && Object.hasOwn(ALIASES, value)) return ALIASES[value]
  }
  let host: string
  try {
    host = new URL(referrer).hostname.toLowerCase()
  } catch {
    return null
  }
  if (host === ownHost) return null
  return HOSTS.find(([pattern]) => pattern.test(host))?.[1] ?? null
}

/**
 * Lê a origem ao abrir o site e guarda na aba: vale a primeira da visita, até a sala ser
 * criada. Tira do endereço as marcas de rastreio, para não irem junto num link copiado.
 */
export function captureOrigin(win: Window = window): void {
  const { location, history, document } = win
  const origin = originOf(location.search, document.referrer, location.hostname)
  try {
    if (origin && !win.sessionStorage.getItem(KEY)) win.sessionStorage.setItem(KEY, origin)
  } catch {
    // Sem armazenamento: a visita fica sem origem.
  }
  const params = new URLSearchParams(location.search)
  const kept = [...params.keys()].filter((name) => !TRACKING.test(name))
  if (kept.length === [...params.keys()].length) return
  const clean = new URLSearchParams()
  for (const name of kept) for (const value of params.getAll(name)) clean.append(name, value)
  const query = clean.toString()
  history.replaceState(history.state, '', `${location.pathname}${query ? `?${query}` : ''}${location.hash}`)
}

/** A origem guardada nesta aba, se houver. */
export function loadOrigin(storage: Storage | null = safeSession()): Origin | null {
  const value = storage?.getItem(KEY) ?? null
  return value !== null && (ORIGINS as readonly string[]).includes(value) ? (value as Origin) : null
}

function safeSession(): Storage | null {
  try {
    return window.sessionStorage
  } catch {
    return null
  }
}
