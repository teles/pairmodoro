import { lazy, Suspense } from 'react'
import { Route, Switch } from 'wouter'
import { PageNotFound, RoomLoading } from './screens/ClosedScreen'
import { Home } from './screens/Home'
import { NewRoom } from './screens/NewRoom'
import { RoomRoute } from './screens/RoomRoute'

// A barra de demonstração só existe com os mocks ligados: fica fora do pacote de produção.
const DemoBar = lazy(() => import('./mocks/DemoBar'))
// Privacidade e termos: texto longo que quase ninguém abre, então fica num arquivo à parte.
const LegalPage = lazy(() => import('./screens/Legal'))
// A demonstração traz a sala simulada e os colegas: só baixa quem abre /demo.
const DemoRoute = lazy(() => import('./demo/DemoRoute'))

export function App({ mocks = false }: { mocks?: boolean }) {
  return (
    <>
      {mocks && (
        <Suspense fallback={null}>
          <DemoBar />
        </Suspense>
      )}
      <Switch>
        <Route path="/">
          <Home demoRhythm={mocks || import.meta.env.DEV} />
        </Route>
        <Route path="/new">
          <NewRoom />
        </Route>
        <Route path="/demo">
          <Suspense fallback={<RoomLoading />}>
            <DemoRoute />
          </Suspense>
        </Route>
        <Route path="/privacy">
          <Suspense fallback={null}>
            <LegalPage kind="privacy" />
          </Suspense>
        </Route>
        <Route path="/terms">
          <Suspense fallback={null}>
            <LegalPage kind="terms" />
          </Suspense>
        </Route>
        <Route path="/r/:slug">{(params) => <RoomRoute key={params.slug} slug={params.slug} />}</Route>
        <Route>
          <PageNotFound />
        </Route>
      </Switch>
    </>
  )
}
