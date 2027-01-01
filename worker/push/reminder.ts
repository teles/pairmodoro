/**
 * Lembrete diário de um hábito. Cada lembrete é um Durable Object pequeno, com um alarme
 * que acorda no horário da pessoa, manda o push e se reagenda para o próximo dia marcado.
 *
 * Os hábitos moram no navegador; aqui fica só o necessário para lembrar: o nome do
 * hábito, o código dele no navegador (o clique no aviso abre a sala do hábito), o horário,
 * os dias da semana, o fuso, o idioma, a inscrição de push e o último dia com a meta
 * cumprida (o navegador avisa, e o lembrete daquele dia não sai). Inscrição morta
 * (a pessoa limpou o navegador ou desligou os avisos) apaga o lembrete.
 */
import { DurableObject } from 'cloudflare:workers'
import { vapidKeys } from './keys.ts'
import { reminderUrl, type ReminderInput } from './reminder-input.ts'
import { localDay, nextOccurrence, retryAt } from './schedule.ts'
import { reminderText } from './text.ts'
import { sendPush } from './webpush.ts'

const RECORD_KEY = 'reminder'
/** Lembrete atrasado não serve: se o aparelho estiver sem rede por 2 horas, ele é descartado. */
const REMINDER_TTL_SECONDS = 2 * 60 * 60

interface ReminderRecord extends ReminderInput {
  doneDay: string | null
  /** Tentativas de envio de hoje que falharam: zera quando o lembrete sai, é cumprido ou desiste. */
  retries?: number
  updatedAt: number
}

export class Reminder extends DurableObject<Env> {
  private load(): ReminderRecord | null {
    return this.ctx.storage.kv.get<ReminderRecord>(RECORD_KEY) ?? null
  }

  /** Cria (`create`) ou troca (`update`) o lembrete. Trocar um que não existe devolve `false`. */
  async save(input: ReminderInput, mode: 'create' | 'update'): Promise<boolean> {
    const current = this.load()
    if (mode === 'update' && !current) return false
    if (mode === 'create' && current) return false
    const now = Date.now()
    const record: ReminderRecord = { ...input, doneDay: current?.doneDay ?? null, updatedAt: now }
    this.ctx.storage.kv.put(RECORD_KEY, record)
    await this.ctx.storage.setAlarm(nextOccurrence(now, record.time, record.timeZone, record.days))
    return true
  }

  /** A meta do dia foi cumprida no navegador: o lembrete de hoje não sai. */
  done(day: string): boolean {
    const record = this.load()
    if (!record) return false
    this.ctx.storage.kv.put(RECORD_KEY, { ...record, doneDay: day })
    return true
  }

  async remove(): Promise<void> {
    await this.ctx.storage.deleteAlarm()
    await this.ctx.storage.deleteAll()
  }

  async alarm(): Promise<void> {
    const record = this.load()
    if (!record) return
    const now = Date.now()
    const vapid = vapidKeys(this.env)
    if (vapid && record.doneDay !== localDay(now, record.timeZone)) {
      const result = await sendPush(
        record.target,
        { ...reminderText(record.locale, record.name), url: reminderUrl(record.habit), tag: `pairmodoro-habit-${this.ctx.id.toString().slice(0, 12)}` },
        vapid,
        { ttl: REMINDER_TTL_SECONDS, urgency: 'normal' },
      )
      if (result === 'gone') return this.remove()
      if (result === 'failed') {
        // Falha passageira (rede, 5xx, 429): insiste em alguns minutos, sem passar do dia.
        // Recusa do serviço (`rejected`) não entra aqui: repetir o mesmo envio daria na mesma.
        const next = retryAt(now, record.retries ?? 0, record.timeZone)
        if (next !== null) {
          this.ctx.storage.kv.put(RECORD_KEY, { ...record, retries: (record.retries ?? 0) + 1 })
          await this.ctx.storage.setAlarm(next)
          return
        }
      }
    }
    // Enviou, foi recusado, desistiu ou já estava cumprido: esquece as tentativas e vai para o próximo dia marcado.
    if (record.retries) this.ctx.storage.kv.put(RECORD_KEY, { ...record, retries: 0 })
    // Um minuto de folga: o alarme pode acordar um pouco antes da hora marcada.
    await this.ctx.storage.setAlarm(nextOccurrence(now + 60_000, record.time, record.timeZone, record.days))
  }
}
