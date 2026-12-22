import { describe, expect, it } from 'vitest'
import { Scenario } from './scenario.ts'

/**
 * Os exemplos de prévia que o app Android lê nos testes dele (`android/app/src/test`).
 *
 * O app não usa um cliente gerado do OpenAPI: lê a resposta à mão, só os campos do widget. O que
 * mantém os dois lados de acordo são estes arquivos. Se a prévia mudar, este teste falha; ao
 * regravar os exemplos (`pnpm test -u`), o CI do Android roda e diz se o app ainda os entende.
 */
const FIXTURES: Record<string, () => Scenario> = {
  // Antes de começar: a sala espera a Ana.
  lobby: () => new Scenario().prepare(),
  // Foco do primeiro ciclo, com o Diego fora da sala.
  focus: () => new Scenario().focus(6 * 60_000 + 18_000).drop('Diego'),
  // Foco parado pela Ana.
  paused: () => new Scenario().focus(12 * 60_000 + 55_000).act('Ana', { type: 'pause' }).wait(90_000),
  // Pausa logo depois do primeiro foco, com a colheita dele.
  break: () => new Scenario().break(50_000),
  // Sessão inteira, até o resumo.
  ended: () => new Scenario().ended(),
}

describe('exemplos de prévia para o app Android', () => {
  for (const [name, scenario] of Object.entries(FIXTURES)) {
    it(`${name} continua igual ao que o app espera`, async () => {
      const preview = scenario().preview()
      await expect(`${JSON.stringify(preview, null, 2)}\n`).toMatchFileSnapshot(
        `../../openapi/fixtures/room-preview/${name}.json`,
      )
    })
  }
})
