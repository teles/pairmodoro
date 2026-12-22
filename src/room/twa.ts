/**
 * Conversa com o app Android do Pairmodoro: uma TWA (Trusted Web Activity), que abre este mesmo
 * site no Chrome e traz o widget da tela inicial. O widget precisa saber qual sala acompanhar, e
 * o app não enxerga o armazenamento nem a navegação do site. Por isso a página conta a ele.
 *
 * Quem começa é o app (https://developer.chrome.com/docs/android/post-message-twa): ele manda
 * uma primeira mensagem com uma porta, e a página responde por ela. O Chrome só abre esse canal
 * para o app que o `/.well-known/assetlinks.json` do site autoriza (`use_as_origin`), e a origem
 * da mensagem traz o site e o pacote do app. Fora do app, nenhuma porta chega e nada sai daqui.
 *
 * O que vai é só o endereço da sala, o mesmo do link. O conteúdo das mensagens do app é ignorado.
 */

/** O que a página conta ao app. Vai como texto JSON: do lado do Android, as mensagens são texto. */
export type AppNote =
  /** A pessoa está nesta sala: o widget passa a acompanhá-la. */
  | { type: 'room'; slug: string }
  /** A pessoa saiu de vez, foi removida ou a sala acabou: o widget para de acompanhá-la. */
  | { type: 'left'; slug: string }

/** O pacote do app na loja (`android/app/build.gradle.kts`). */
const APP_PACKAGE = 'com.pairmodoro'

type Port = Pick<MessagePort, 'postMessage'>

let port: Port | null = null
/** O último aviso, para repetir num canal novo (o app pede outro depois de cada carregamento). */
let last: AppNote | null = null

function send(note: AppNote): void {
  try {
    port?.postMessage(JSON.stringify(note))
  } catch {
    // O app fechou o canal. Um canal novo chega com a próxima mensagem dele.
  }
}

/**
 * Recebe a porta do app. Mensagem de outra origem, ou sem porta, não é do app. Quem escreve a
 * origem é o Chrome, depois de conferir o `assetlinks.json`: `android-app://pairmodoro.com/com.pairmodoro`.
 */
export function receivePort(event: Pick<MessageEvent, 'origin' | 'ports'>, host: string): boolean {
  if (event.origin !== `android-app://${host}/${APP_PACKAGE}`) return false
  const next = event.ports?.[0]
  if (!next) return false
  port = next
  if (last) send(last)
  return true
}

/** Começa a ouvir o app. Chamar antes de a página terminar de carregar: o app fala logo depois. */
export function listenForApp(win: Window = window): () => void {
  const onMessage = (event: MessageEvent) => {
    receivePort(event, win.location.host)
  }
  win.addEventListener('message', onMessage)
  return () => win.removeEventListener('message', onMessage)
}

/** Conta ao app em que sala a pessoa está, ou que saiu dela. Sem app, só guarda o aviso. */
export function tellApp(note: AppNote): void {
  last = note
  send(note)
}

/** Só para os testes: esquece a porta e o último aviso. */
export function resetApp(): void {
  port = null
  last = null
}
