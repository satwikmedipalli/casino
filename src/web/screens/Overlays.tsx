// F STUB (W6 replaces): phone components inside the web frame.
import type { ReactNode } from 'react';
import type { ClientMsg, TableView } from '../../../shared/types';
import type { Poker } from '../../net';
import type { TableCore } from '../../common/useTableCore';
import { isNightOver } from '../../common/nightApi';
import { BigWin } from '../../phone/screens/BigWin';
import { EndNight } from '../../phone/screens/EndNight';
import { WinToast } from '../../phone/screens/Toast';
import { SettingsSheet } from '../../phone/screens/SettingsSheet';
import { SittingOutNote } from '../../phone/screens/SittingOutNote';
import { HostControls } from '../../phone/screens/HostControls';
import { SecretBanner } from '../../phone/components/SecretBanner';
import { useBlackjackSounds } from '../../phone/screens/Blackjack';
import { useBaccaratSounds } from '../../phone/screens/Baccarat';
import { useCrapsSounds } from '../../phone/screens/Craps';
import { ReactionLayer } from '../../TableTalk';

/** House-game sounds (W3/W4/W5 move these hooks into common/<game>.ts; then this calls those). */
export function useHouseSounds(core: TableCore) {
  useBlackjackSounds(core.s.bj, core.s.you);
  useBaccaratSounds(core.s.bac, core.s.you);
  useCrapsSounds(core.s.craps, core.s.you);
}

/** BigWin or EndNight for this moment (renders nothing otherwise). Goes in WebShell `overlay`. */
export function WebOverlay({ core }: { core: TableCore }): ReactNode {
  const { s, send } = core;
  return isNightOver(s) ? <EndNight s={s} send={send} toast={core.toast} /> : <BigWin s={s} send={send} />;
}

/** Toasts, Reconnecting, SecretBanner, WinToast, SittingOutNote and the host's settings modal. */
export function WebExtras({ core, poker }: { core: TableCore; poker: Poker }) {
  const { s, send } = core;
  return (
    <>
      {!core.connected && <div className="reconnecting" role="status">Reconnecting…</div>}
      <SecretBanner poker={poker} me={s.you} />
      <WinToast s={s} />
      <SittingOutNote s={s} />
      {!s.bac && !core.pokerView && <ReactionLayer talk={core.talk} />}
      {core.isHost && s.phase !== 'lobby' && <WebSettings s={s} send={send} open={core.settingsOpen} onClose={() => core.setSettingsOpen(false)} />}
      {core.shownToast && <div className="toast">{core.shownToast}</div>}
    </>
  );
}

/** Host table settings as a web modal (agreed interface, W6). */
export function WebSettings({ s, send, open, onClose }: { s: TableView; send: (m: ClientMsg) => void; open: boolean; onClose: () => void }) {
  return <SettingsSheet s={s} send={send} open={open} onClose={onClose} />;
}

/** Host menu for web headers (agreed interface, W6): End the night, Settings, etc. */
export function WebHostMenu({ s, send, onSettings }: { s: TableView; send: (m: ClientMsg) => void; onSettings?: () => void }) {
  return <HostControls s={s} send={send} onSettings={onSettings} inline />;
}
