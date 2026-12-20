import { lazy, Suspense } from 'react'
import { Route, Switch } from 'wouter'
import { PageNotFound } from './screens/ClosedScreen'
import { Home } from './screens/Home'
import { NewRoom } from './screens/NewRoom'
import { RoomRoute } from './screens/RoomRoute'

// A barra de demonstração só existe com os mocks ligados: fica fora do pacote de produção.
const DemoBar = lazy(() => import('./mocks/DemoBar'))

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
        <Route path="/r/:slug">{(params) => <RoomRoute key={params.slug} slug={params.slug} />}</Route>
        <Route>
          <PageNotFound />
        </Route>
      </Switch>
    </>
  )
}
