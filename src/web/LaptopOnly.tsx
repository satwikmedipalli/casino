import { useEffect } from 'react';
import { APP_SCHEME, APP_STORE_URL } from '../../shared/app';
import { isAppleMobile } from '../common/device';
import { codeFromLink } from '../common/lobby';
import { Swirl } from '../ui/Swirl';
import { Panel } from '../ui/Panel';

const SENT_KEY = 'casino.store';
/** Straight to the App Store. With an invite, only once per tab: coming back here for the code must not bounce again. */
function goToStore(code: string) {
  try {
    if (code && sessionStorage.getItem(SENT_KEY) === code) return;
    sessionStorage.setItem(SENT_KEY, code);
  } catch { /* private mode */ }
  // Replaces this page, so Back never lands here and bounces to the store again.
  location.replace(APP_STORE_URL);
}

/** Shown in place of the game: on a phone or tablet browser ('device'), or in a laptop window too small for the table ('window'). */
export function LaptopOnly({ why }: { why: 'device' | 'window' }) {
  const store = why === 'device' && !!APP_STORE_URL && isAppleMobile();
  const code = why === 'device' ? codeFromLink() : '';
  useEffect(() => { if (store) goToStore(code); }, [store, code]);
  return (
    <Swirl game="lobby">
      <main className="lo-wrap">
        <Panel className="lo-card">
          <h1 className="lo-logo">CASINO</h1>
          {why === 'window' ? (
            <>
              <p className="lo-title">Make this window bigger</p>
              <p className="lo-text">The table needs a window at least 900 wide and 500 tall.</p>
            </>
          ) : store ? (
            <>
              <p className="lo-title">Play in the Casino app</p>
              <p className="lo-text"><a className="lo-link" href={APP_STORE_URL}>Open the App Store</a></p>
            </>
          ) : (
            <>
              <p className="lo-title">The website is made for laptops</p>
              <p className="lo-text">Open casino.satwikmedipalli.dev on a laptop or desktop to play.</p>
              <p className="lo-text">On iPhone and iPad, play in the Casino app{APP_STORE_URL ? '' : ' (coming soon)'}.</p>
            </>
          )}
          {code.length === 4 && (
            <>
              <p className="lo-text">Your party code</p>
              <p className="lo-code">{code}</p>
              {store && <p className="lo-text"><a className="lo-link" href={`${APP_SCHEME}://join?code=${code}`}>I have the app: join {code}</a></p>}
            </>
          )}
        </Panel>
      </main>
    </Swirl>
  );
}
