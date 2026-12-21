/**
 * Avisos com a página fechada (Web Push): a virada de fase da sala e o lembrete diário
 * dos hábitos. Quem manda é o servidor; aqui o navegador só se inscreve e diz o que quer.
 *
 * Tudo depende de três coisas: navegador com push, permissão de avisos dada e servidor
 * com as chaves VAPID (`GET /api/push/key`). Faltando qualquer uma, nada aparece e nada
 * quebra: os avisos com a aba aberta continuam como sempre.
 */
import { useEffect, useState } from 'react'
import {
  createReminder,
  deleteReminder,
  getPushKey,
  markReminderDone,
  subscribeRoomPush,
  unsubscribeRoomPush,
  updateReminder,
  type Locale,
  type PushTarget,
} from '../api/client'
import { browserKey } from './identity'
import { registration } from './notify'

let keyRequest: Promise<string | null> | null = null

export function pushSupported(): boolean {
  return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
}

/** A chave do servidor, perguntada uma vez por visita. `null`: avisos com a página fechada desligados. */
export function pushKey(): Promise<string | null> {
  if (!pushSupported()) return Promise.resolve(null)
  keyRequest ??= getPushKey()
  return keyRequest
}

/** Se dá para oferecer avisos com a página fechada neste navegador. */
export function usePushAvailable(): boolean {
  const [available, setAvailable] = useState(false)
  useEffect(() => {
    let alive = true
    void pushKey().then((key) => {
      if (alive) setAvailable(Boolean(key))
    })
    return () => {
      alive = false
    }
  }, [])
  return available
}

function decode(base64url: string): Uint8Array<ArrayBuffer> {
  const base64 = base64url.replace(/-/g, '+').replace(/_/g, '/')
  const binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4))
  const bytes = new Uint8Array(new ArrayBuffer(binary.length))
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  return bytes
}

function sameBytes(a: ArrayBuffer | null, b: Uint8Array): boolean {
  if (!a || a.byteLength !== b.length) return false
  const view = new Uint8Array(a)
  return view.every((byte, index) => byte === b[index])
}

/** Pede a permissão de avisos (só depois de um clique), sem mexer na escolha de avisos da sala. */
export async function askPermission(): Promise<boolean> {
  if (!pushSupported()) return false
  if (Notification.permission === 'default') await Notification.requestPermission()
  return Notification.permission === 'granted'
}

/** A inscrição deste navegador. Não pede permissão: ela já precisa estar dada. */
export async function pushTarget(): Promise<PushTarget | null> {
  const key = await pushKey()
  if (!key || Notification.permission !== 'granted') return null
  const worker = await registration()
  if (!worker?.pushManager) return null
  const wanted = decode(key)
  let subscription = await worker.pushManager.getSubscription()
  // Chave trocada no servidor: a inscrição antiga não vale mais.
  if (subscription && !sameBytes(subscription.options.applicationServerKey, wanted)) {
    await subscription.unsubscribe()
    subscription = null
  }
  subscription ??= await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: wanted })
  const json = subscription.toJSON()
  if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) return null
  return { endpoint: json.endpoint, keys: { p256dh: json.keys.p256dh, auth: json.keys.auth } }
}

/** Pede aviso das viradas de fase desta sala, mesmo com a aba fechada. */
export async function followRoom(slug: string, memberId: string, locale: Locale): Promise<boolean> {
  try {
    const target = await pushTarget()
    if (!target) return false
    await subscribeRoomPush(slug, { key: browserKey(), memberId, target, locale })
    return true
  } catch {
    return false
  }
}

export async function unfollowRoom(slug: string): Promise<void> {
  try {
    if (await pushKey()) await unsubscribeRoomPush(slug, browserKey())
  } catch {
    // Sem rede: o pedido some sozinho quando a sessão acabar.
  }
}

/** Cria ou troca o lembrete do hábito. Devolve o código para guardar no hábito, ou `null` se não deu. */
export async function saveReminder(input: {
  id: string | null
  habitId: string
  time: string
  /** Dias da semana, de 0 (domingo) a 6 (sábado). */
  days: number[]
  name: string
  locale: Locale
}): Promise<string | null> {
  const target = await pushTarget()
  if (!target) return null
  const body = {
    target,
    time: input.time,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    name: input.name,
    locale: input.locale,
    habit: input.habitId,
    days: input.days,
  }
  try {
    if (input.id && (await updateReminder(input.id, body))) return input.id
    return await createReminder(body)
  } catch {
    return null
  }
}

export async function removeReminder(id: string): Promise<void> {
  try {
    await deleteReminder(id)
  } catch {
    // Sem rede: o lembrete continua no servidor até a inscrição morrer.
  }
}

export async function reminderDone(id: string, day: string): Promise<void> {
  try {
    await markReminderDone(id, day)
  } catch {
    // Sem rede: no pior caso, o lembrete de hoje sai mesmo com a meta cumprida.
  }
}
