import { Stage } from '../film/stage'
import { Film } from './film'
import { Header } from './header'
import { Footer, Terms } from './sections'

export function App() {
  return (
    <>
      <a class="skip" href="#how">
        Skip to how it works
      </a>
      <Header />
      <main id="top">
        <Film />
        <div class="paper on-light" data-solid>
          <Terms />
        </div>
      </main>
      <Footer />
      {/* Last, so every scene it reads exists when it starts. */}
      <Stage />
    </>
  )
}
