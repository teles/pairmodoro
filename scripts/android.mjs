// O app Android (android/), assinado para a Play Store.
//
//   pnpm android key                        cria a chave de envio (pede uma senha)
//   pnpm android                            monta o app assinado (pede a senha)
//   pnpm android fingerprint <SHA-256>      faz o site aceitar mais uma chave, como a do Google
//
// Usa o Java e o SDK de JAVA_HOME e ANDROID_HOME. Sem eles, os que o Bubblewrap guardou em
// ~/.bubblewrap. A chave nunca entra no repositório; o caminho a passo está em docs/android.md.

import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const KEYSTORE = process.env.ANDROID_KEYSTORE ?? join(homedir(), 'pairmodoro-android/upload.keystore')
const ASSET_LINKS = join(root, 'public/.well-known/assetlinks.json')
const PACKAGE = 'com.pairmodoro'

function fail(message) {
  console.error(message)
  process.exit(1)
}

function tools() {
  let { JAVA_HOME, ANDROID_HOME } = process.env
  const config = join(homedir(), '.bubblewrap/config.json')
  if ((!JAVA_HOME || !ANDROID_HOME) && existsSync(config)) {
    const { jdkPath, androidSdkPath } = JSON.parse(readFileSync(config, 'utf8'))
    const mac = join(jdkPath, 'Contents/Home')
    JAVA_HOME ??= existsSync(mac) ? mac : jdkPath
    ANDROID_HOME ??= androidSdkPath
  }
  if (!JAVA_HOME || !ANDROID_HOME) fail('Defina JAVA_HOME (Java 17) e ANDROID_HOME. Veja docs/android.md.')
  return { JAVA_HOME, ANDROID_HOME }
}

/** Pergunta a senha sem mostrá-la. */
function askPassword(question) {
  if (!process.stdin.isTTY) fail('Rode este comando num terminal: ele pede a senha da chave.')
  process.stderr.write(question)
  const script = 'trap "stty echo" EXIT; stty -echo; IFS= read -r p; printf %s "$p"'
  const { stdout } = spawnSync('sh', ['-c', script], { stdio: ['inherit', 'pipe', 'inherit'], encoding: 'utf8' })
  process.stderr.write('\n')
  return stdout ?? ''
}

/** Acrescenta a chave às que o site aceita em /.well-known/assetlinks.json. */
function trust(value) {
  const fingerprint = value.toUpperCase()
  if (!/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(fingerprint)) fail(`Não é uma impressão digital SHA-256: ${value}`)
  const known = existsSync(ASSET_LINKS)
    ? JSON.parse(readFileSync(ASSET_LINKS, 'utf8'))[0].target.sha256_cert_fingerprints
    : []
  if (known.includes(fingerprint)) return console.log('O site já aceita essa chave.')
  const links = [
    {
      // A primeira abre o site sem a barra do Chrome. A segunda libera o canal de mensagens.
      relation: ['delegate_permission/common.handle_all_urls', 'delegate_permission/common.use_as_origin'],
      target: { namespace: 'android_app', package_name: PACKAGE, sha256_cert_fingerprints: [...known, fingerprint] },
    },
  ]
  mkdirSync(dirname(ASSET_LINKS), { recursive: true })
  writeFileSync(ASSET_LINKS, `${JSON.stringify(links, null, 2)}\n`)
  console.log('Chave posta em public/.well-known/assetlinks.json. Publique o site para valer: pnpm run deploy')
}

function createKey() {
  if (existsSync(KEYSTORE)) fail(`Já existe uma chave em ${KEYSTORE}. Guarde-a: o Google conhece o app por ela.`)
  const { JAVA_HOME } = tools()
  const password = askPassword('Senha para a chave (6 letras ou mais): ')
  if (password.length < 6) fail('A senha precisa de 6 letras ou mais.')
  if (askPassword('A mesma senha de novo: ') !== password) fail('As senhas não são iguais.')
  mkdirSync(dirname(KEYSTORE), { recursive: true, mode: 0o700 })
  const keytool = (...args) =>
    execFileSync(join(JAVA_HOME, 'bin/keytool'), [...args, '-keystore', KEYSTORE, '-alias', 'upload', '-storepass:env', 'KEY_PASSWORD'], {
      env: { ...process.env, KEY_PASSWORD: password },
      encoding: 'utf8',
    })
  keytool('-genkeypair', '-keyalg', 'RSA', '-keysize', '4096', '-validity', '10000', '-dname', 'CN=Pairmodoro')
  console.log(`Chave criada em ${KEYSTORE}. Guarde uma cópia dela e a senha num lugar seguro.`)
  trust(keytool('-list', '-v').match(/SHA256:\s*([0-9A-F:]+)/)[1])
}

function build() {
  if (!existsSync(KEYSTORE)) fail(`Não há chave em ${KEYSTORE}. Crie com: pnpm android key`)
  const env = {
    ...process.env,
    ...tools(),
    ANDROID_KEYSTORE: KEYSTORE,
    ANDROID_KEYSTORE_PASSWORD: process.env.ANDROID_KEYSTORE_PASSWORD ?? askPassword('Senha da chave: '),
  }
  const tasks = ['testDebugUnitTest', 'lintRelease', 'bundleRelease', 'assembleRelease']
  const { status } = spawnSync('./gradlew', tasks, { cwd: join(root, 'android'), env, stdio: 'inherit' })
  if (status !== 0) process.exit(status ?? 1)
  console.log(`
Para a Play Console: android/app/build/outputs/bundle/release/app-release.aab
Para instalar num celular: android/app/build/outputs/apk/release/app-release.apk`)
}

const [command, value] = process.argv.slice(2)
if (command === 'key') createKey()
else if (command === 'fingerprint') trust(value ?? '')
else if (!command) build()
else fail(`Comando desconhecido: ${command}. Use key, fingerprint ou nada, para montar o app.`)
