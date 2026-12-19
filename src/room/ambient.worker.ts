// Calcula o trecho do som ambiente fora da linha principal, para a tela não travar
// enquanto ele é gerado (o café leva algumas centenas de milissegundos).
import type { AmbientKind } from './ambient'
import { renderAmbient } from './ambient-render'

onmessage = (event: MessageEvent<{ id: number; kind: AmbientKind; rate: number }>) => {
  const { id, kind, rate } = event.data
  const data = renderAmbient(kind, rate)
  postMessage({ id, data }, { transfer: [data.buffer] })
}
