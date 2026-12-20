// Gera um par de chaves VAPID para os avisos por push (Web Push).
//
//   node scripts/vapid-keys.mjs
//
// A pública (VAPID_PUBLIC_KEY) não é segredo: vai para o navegador.
// A privada (VAPID_PRIVATE_KEY) só pode ir para o `.dev.vars` (local) ou para
// `pnpm exec wrangler secret put VAPID_PRIVATE_KEY` (produção). Nunca para o repositório.
// Trocar o par invalida as inscrições que já existem: cada navegador precisa se inscrever de novo.

const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
const publicKey = Buffer.from(await crypto.subtle.exportKey('raw', pair.publicKey)).toString('base64url')
const { d } = await crypto.subtle.exportKey('jwk', pair.privateKey)

console.log(`VAPID_PUBLIC_KEY=${publicKey}`)
console.log(`VAPID_PRIVATE_KEY=${d}`)
