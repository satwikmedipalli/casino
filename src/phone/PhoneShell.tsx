import { useTableCore } from '../common/useTableCore';
import { isNightOver } from '../common/nightApi';
import { BlackjackScreen, useBlackjackSounds } from './screens/Blackjack';
import { BaccaratScreen, useBaccaratSounds } from './screens/Baccarat';
import { CrapsScreen, useCrapsSounds } from './screens/Craps';
import { PokerTable } from './screens/Poker';
import { PartyRoom } from './screens/PartyRoom';
import { Picker } from './screens/Picker';
import { BigWin } from './screens/BigWin';
import { WinToast } from './screens/Toast';
import { EndNight } from './screens/EndNight';
import { SecretBanner } from './components/SecretBanner';
import { SettingsSheet } from './screens/SettingsSheet';
import { SittingOutNote } from './screens/SittingOutNote';
import { ReactionLayer, TableTalk } from '../TableTalk';
import { LayoutShell } from './layout';
import { Swirl } from '../ui/Swirl';
import type { Poker } from '../net';

/** The phone front end (< 900px) once you are at a table. */
export function PhoneShell({ poker }: { poker: Poker }) {
  const core = useTableCore(poker);
  const { s, send, talk, me, pokerView, shownToast, onSettings, onLeave } = core;
  useBlackjackSounds(s.bj, s.you);
  useBaccaratSounds(s.bac, s.you);
  useCrapsSounds(s.craps, s.you);

  // Blackjack: its own party layout (SPEC 4.6).
  if (s.bj) {
    return (
      <Swirl game="bj">
        <LayoutShell className="bjp-shell" talkOpen={talk.open} talk={as => <TableTalk talk={talk} as={as} />}>
          <BlackjackScreen s={s} bj={s.bj} send={send} talk={talk} deadline={core.deadline} docked={false}
            onSettings={onSettings} onLeave={onLeave} />
          {!poker.connected && <div className="reconnecting">Reconnecting…</div>}
          <SecretBanner poker={poker} me={s.you} />
          {core.isHost && <SettingsSheet s={s} send={send} open={core.settingsOpen} onClose={() => core.setSettingsOpen(false)} />}
          <WinToast s={s} />
          {!isNightOver(s) && <BigWin s={s} send={send} />}
          {isNightOver(s) && <EndNight s={s} send={send} toast={core.toast} />}
          <SittingOutNote s={s} />
          {shownToast && <div className="toast">{shownToast}</div>}
        </LayoutShell>
      </Swirl>
    );
  }

  return (
    <LayoutShell
      className={pokerView ? 'pk-shell' : ''}
      talkOpen={talk.open && !s.bac}
      talk={as => <TableTalk talk={talk} as={as} />}
    >
      {pokerView && (
        <PokerTable s={s} send={send} connected={poker.connected} talk={talk} layout="phone"
          onSettings={onSettings}
          picked={core.picked} setPicked={core.setPicked} onTapCard={core.tapCard} />
      )}
      {!pokerView && !poker.connected && <div className="reconnecting" role="status">Reconnecting…</div>}

      {s.phase === 'lobby' && <PartyRoom s={s} send={send} toast={core.toast} />}
      {s.phase === 'choosing' && <Picker s={s} send={send} error={poker.error} />}
      {s.craps && <CrapsScreen s={s} c={s.craps} me={me} send={send} talk={talk} docked={false}
        onSettings={onSettings} onLeave={onLeave} />}
      {s.bac && <BaccaratScreen s={s} send={send} talk={talk} docked={false} onSettings={onSettings} />}
      {core.isHost && s.phase !== 'lobby' && <SettingsSheet s={s} send={send} open={core.settingsOpen} onClose={() => core.setSettingsOpen(false)} />}
      <SecretBanner poker={poker} me={s.you} />
      <WinToast s={s} />
      {!isNightOver(s) && <BigWin s={s} send={send} />}
      {isNightOver(s) && <EndNight s={s} send={send} toast={core.toast} />}
      {!s.bac && !pokerView && <ReactionLayer talk={talk} />}
      <SittingOutNote s={s} />
      {shownToast && <div className="toast">{shownToast}</div>}
    </LayoutShell>
  );
}
