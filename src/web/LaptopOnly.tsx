import { Swirl } from '../ui/Swirl';
import { Panel } from '../ui/Panel';

/** Shown in place of the game: on a phone or tablet browser ('device'), or in a laptop window too small for the table ('window'). */
export function LaptopOnly({ why }: { why: 'device' | 'window' }) {
  return (
    <Swirl game="lobby">
      <main className="lo-wrap">
        <Panel className="lo-card">
          <h1 className="lo-logo">CASINO</h1>
          {why === 'device' ? (
            <>
              <p className="lo-title">The website is made for laptops</p>
              <p className="lo-text">Open casino.satwikmedipalli.dev on a laptop or desktop to play.</p>
              <p className="lo-text">On iPhone and iPad, play in the Casino app (coming soon).</p>
            </>
          ) : (
            <>
              <p className="lo-title">Make this window bigger</p>
              <p className="lo-text">The table needs a window at least 900 wide and 500 tall.</p>
            </>
          )}
        </Panel>
      </main>
    </Swirl>
  );
}
