import { LoaderCircle } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'wouter'
import type { RoomPreview } from '@shared/preview'
import { Avatar, Button, Card } from '../design'
import { useT } from '../i18n'
import { CenteredPage } from './shell'

function Message({ title, body, children }: { title: string; body: string; children?: ReactNode }) {
  return (
    <Card padding="lg" className="text-center">
      <h1 className="title text-3xl sm:text-4xl">{title}</h1>
      <p className="mt-3 text-ink-soft">{body}</p>
      {children && <div className="mt-6 grid gap-2">{children}</div>}
    </Card>
  )
}

function HomeButton({ label, primary }: { label: string; primary?: boolean }) {
  return (
    <Link href="/" asChild>
      <a
        className={
          primary
            ? 'inline-flex min-h-12 items-center justify-center rounded-md bg-tomato-strong px-6 font-bold text-white shadow-cta transition hover:brightness-105'
            : 'inline-flex min-h-11 items-center justify-center rounded-md border border-line bg-surface px-6 text-sm font-bold transition hover:bg-mist'
        }
      >
        {label}
      </a>
    </Link>
  )
}

/** A sala não existe (nunca existiu ou ficou 7 dias sem uso). */
export function RoomMissing() {
  const t = useT()
  return (
    <CenteredPage>
      <Message title={t.closed.expiredTitle} body={t.closed.expiredBody}>
        <HomeButton label={t.closed.createNew} primary />
      </Message>
    </CenteredPage>
  )
}

/** A sala está com as 8 vagas ocupadas. A tela fica olhando até abrir uma. */
export function RoomFull({ preview }: { preview: RoomPreview }) {
  const t = useT()
  return (
    <CenteredPage footer={t.closed.fullNote}>
      <Message title={t.closed.fullTitle(preview.name)} body={t.closed.fullBody(preview.capacity)}>
        <div className="mb-2 flex flex-wrap justify-center gap-2">
          {preview.members.map((member, index) => (
            <Avatar key={index} name={member.name} color={member.color} size="sm" />
          ))}
        </div>
        <p
          role="status"
          className="flex items-center justify-center gap-2 rounded-md bg-tomato-tint px-4 py-3 text-sm font-bold text-tomato-ink"
        >
          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          {t.closed.fullWaiting}
        </p>
        <HomeButton label={t.closed.createOther} />
      </Message>
    </CenteredPage>
  )
}

export function RoomKicked({ onRejoin }: { onRejoin: () => void }) {
  const t = useT()
  return (
    <CenteredPage>
      <Message title={t.closed.kickedTitle} body={t.closed.kickedBody}>
        <Button variant="primary" size="lg" onClick={onRejoin}>
          {t.closed.rejoin}
        </Button>
        <HomeButton label={t.closed.createOther} />
      </Message>
    </CenteredPage>
  )
}

export function RoomError({ onRetry }: { onRetry: () => void }) {
  const t = useT()
  return (
    <CenteredPage>
      <Message title={t.closed.errorTitle} body={t.closed.errorBody}>
        <Button variant="primary" size="lg" onClick={onRetry}>
          {t.closed.retry}
        </Button>
      </Message>
    </CenteredPage>
  )
}

export function PageNotFound() {
  const t = useT()
  return (
    <CenteredPage>
      <Message title={t.closed.notFoundTitle} body={t.closed.notFoundBody}>
        <HomeButton label={t.common.home} primary />
      </Message>
    </CenteredPage>
  )
}

export function RoomLoading({ label }: { label?: string }) {
  const t = useT()
  return (
    <CenteredPage>
      <p role="status" className="flex items-center justify-center gap-3 py-16 font-bold text-ink-soft">
        <LoaderCircle className="size-5 animate-spin text-tomato" aria-hidden="true" />
        {label ?? t.join.loading}
      </p>
    </CenteredPage>
  )
}

/** O /new não conseguiu criar a sala (rede, limite de pedidos). */
export function RoomCreateError({ onRetry }: { onRetry: () => void }) {
  const t = useT()
  return (
    <CenteredPage>
      <Message title={t.newRoom.errorTitle} body={t.closed.errorBody}>
        <Button variant="primary" size="lg" onClick={onRetry}>
          {t.closed.retry}
        </Button>
        <HomeButton label={t.common.home} />
      </Message>
    </CenteredPage>
  )
}
