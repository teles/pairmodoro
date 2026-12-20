import type { VapidKeys } from './webpush.ts'

/**
 * As chaves VAPID do site. A pública vai para o navegador assinar os avisos; a privada é
 * segredo do Worker (`wrangler secret put VAPID_PRIVATE_KEY`). Sem as duas (forks,
 * desenvolvimento sem `.dev.vars`), os avisos com a página fechada ficam desligados.
 */
export function vapidKeys(env: Env): VapidKeys | null {
  const vars = env as { VAPID_PUBLIC_KEY?: string; VAPID_PRIVATE_KEY?: string }
  if (!vars.VAPID_PUBLIC_KEY || !vars.VAPID_PRIVATE_KEY) return null
  return { publicKey: vars.VAPID_PUBLIC_KEY, privateKey: vars.VAPID_PRIVATE_KEY }
}
