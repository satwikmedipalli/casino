import { useEffect, useRef, useState } from 'react';
import { GAMES, fmt } from '../shared/types';
import type { TableView } from '../shared/types';
import { BlackjackScreen, useBlackjackSounds } from './screens/Blackjack';
import { BaccaratScreen, useBaccaratSounds } from './screens/Baccarat';
import { CrapsScreen, useCrapsSounds } from './screens/Craps';
import { PokerSidebar, PokerTable, isPokerGame } from './screens/Poker';
import { PartyRoom } from './screens/PartyRoom';
import { Picker } from './screens/Picker';
import { BigWin } from './screens/BigWin';
import { WinToast } from './screens/Toast';
import { EndNight } from './screens/EndNight';
import { SecretBanner } from './components/SecretBanner';
import { isNightOver } from './screens/nightApi';
import { SettingsSheet } from './screens/SettingsSheet';
import { SittingOutNote } from './screens/SittingOutNote';
import { ReactionLayer, TableTalk, useTableTalk } from './TableTalk';
import { LayoutShell, useLayoutMode } from './ui/layout';
import { Swirl } from './ui/Swirl';
import type { Poker } from './net';
import { sfx } from './sound';

const gameName = (id: string | null) => GAMES.find(g => g.id === id)?.name ?? 'Casino';

export function GameShell({ poker }: { poker: Poker }) {
  const s = poker.state!;
  const send = poker.send;
  const [toast, setToast] = useState<string | null>(null);
  const shownToast = poker.error ?? toast;
  const [settingsOpen, setSettingsOpen] = useState(false);
  const talk = useTableTalk(s, send, poker.onReaction);
  // Poker hands (and the dealer's pick after one) use the Arcade poker table screen.
  const pokerView = !s.bj && !s.bac && !s.craps && s.phase !== 'lobby' && (s.phase !== 'choosing' || isPokerGame(s.game));
  const layout = useLayoutMode();
  useEffect(() => {
    if (!shownToast) return;
    const t = setTimeout(() => { poker.clearError(); setToast(null); }, 2500);
    return () => clearTimeout(t);
  }, [shownToast]);

  // ---- poker sounds driven by state changes (the house games play their own) ----
  const prevRef = useRef<TableView | null>(null);
  useEffect(() => {
    const prev = prevRef.current;
    prevRef.current = s;
    if (!prev || s.bj || s.bac || s.craps) return;
    const sameHand = prev.handNo === s.handNo;
    let chips = !sameHand && s.phase === 'playing';
    if (!sameHand && s.phase === 'playing') sfx.deal(s.seats.filter(x => x.inHand).length * 2);
    if (sameHand && s.board.length > prev.board.length) sfx.flip(s.board.length - prev.board.length);
    for (const p of prev.seats) {
      const now = s.seats.find(x => x.id === p.id);
      if (now && sameHand && now.bet > p.bet) chips = true;
    }
    if (chips) sfx.chip();
    if (s.winners.length && !(sameHand && prev.winners.length)) setTimeout(() => sfx.win(), 500);
    if (s.toAct === s.you && prev.toAct !== s.you) sfx.turn();
  }, [s]);

  useBlackjackSounds(s.bj, s.you);
  useBaccaratSounds(s.bac, s.you);
  useCrapsSounds(s.craps, s.you);
  const me = s.seats.find(x => x.id === s.you);

  // Card picking for drop / arrange steps. Indexes into your hole cards.
  const [picked, setPicked] = useState<number[]>([]);
  const choosing = !!s.pending && !s.myReady && !!me && !me.folded;
  useEffect(() => setPicked([]), [s.pending?.kind, s.street, s.handNo, s.myReady]);
  const tapCard = (i: number) => {
    const p = s.pending;
    if (!choosing || !p) return;
    if (p.kind === 'drop') {
      setPicked(cur => cur.includes(i) ? cur.filter(x => x !== i) : cur.length < p.count ? [...cur, i] : [...cur.slice(1), i]);
    } else if (p.kind === 'drop_pair') {
      const a = i - (i % 2);
      setPicked(cur => cur[0] === a ? [] : [a, a + 1]);
    } else {
      // Arrange: first two taps make pair 1, next two pair 2, the rest is pair 3.
      setPicked(cur => {
        if (cur.includes(i)) return cur.slice(0, cur.indexOf(i));
        return cur.length < 4 ? [...cur, i] : cur;
      });
    }
  };
  const toastFn = (m: string) => setToast(m);

  // Blackjack: its own party layout (SPEC 4.6).
  if (s.bj) {
    // receivedAt is performance.now(); the shared Timer counts in Date.now().
    const deadline = s.turnMsLeft != null ? Date.now() - (performance.now() - poker.receivedAt) + Math.min(s.turnMsLeft, s.turnMsTotal) - 1 : undefined;
    return (
      <Swirl game="bj">
        <LayoutShell
          mode={layout} className="bjp-shell"
          talkOpen={talk.open} onTalkClose={() => talk.setOpen(false)}
          sidebar={<TableSidebar s={s} />}
          talk={as => <TableTalk talk={talk} as={as} />}
        >
          <BlackjackScreen s={s} bj={s.bj} send={send} talk={talk} deadline={deadline} docked={layout === 'three'}
            onSettings={s.hostId === s.you ? () => setSettingsOpen(true) : undefined}
            onLeave={() => { if (confirm('Leave the table?')) send({ t: 'leave' }); }} />
          {!poker.connected && <div className="reconnecting">Reconnecting…</div>}
          <SecretBanner poker={poker} me={s.you} />
          {s.hostId === s.you && <SettingsSheet s={s} send={send} open={settingsOpen} onClose={() => setSettingsOpen(false)} />}
          <WinToast s={s} />
          {!isNightOver(s) && <BigWin s={s} send={send} />}
          {isNightOver(s) && <EndNight s={s} send={send} toast={toastFn} />}
          <SittingOutNote s={s} />
          {shownToast && <div className="toast">{shownToast}</div>}
        </LayoutShell>
      </Swirl>
    );
  }

  return (
    <LayoutShell
      mode={layout}
      className={pokerView ? 'pk-shell' : ''}
      talkOpen={talk.open && !s.bac} onTalkClose={() => talk.setOpen(false)}
      sidebar={pokerView ? <PokerSidebar s={s} send={send} talk={talk} onSettings={s.hostId === s.you ? () => setSettingsOpen(true) : undefined} /> : <TableSidebar s={s} />}
      talk={as => <TableTalk talk={talk} as={as} />}
    >
      {pokerView && (
        <PokerTable s={s} send={send} connected={poker.connected} talk={talk} layout={layout}
          onSettings={s.hostId === s.you ? () => setSettingsOpen(true) : undefined}
          picked={picked} setPicked={setPicked} onTapCard={tapCard} />
      )}
      {!pokerView && !poker.connected && <div className="reconnecting" role="status">Reconnecting…</div>}

      {s.phase === 'lobby' && <PartyRoom s={s} send={send} toast={toastFn} />}
      {s.phase === 'choosing' && <Picker s={s} send={send} error={poker.error} />}
      {s.craps && <CrapsScreen s={s} c={s.craps} me={me} send={send} talk={talk} docked={layout === 'three'}
        onSettings={s.hostId === s.you ? () => setSettingsOpen(true) : undefined}
        onLeave={() => { if (confirm('Leave the table?')) send({ t: 'leave' }); }} />}
      {s.bac && <BaccaratScreen s={s} send={send} talk={talk} docked={layout === 'three'} onSettings={s.hostId === s.you ? () => setSettingsOpen(true) : undefined} />}
      {s.hostId === s.you && s.phase !== 'lobby' && <SettingsSheet s={s} send={send} open={settingsOpen} onClose={() => setSettingsOpen(false)} />}
      <SecretBanner poker={poker} me={s.you} />
      <WinToast s={s} />
      {!isNightOver(s) && <BigWin s={s} send={send} />}
      {isNightOver(s) && <EndNight s={s} send={send} toast={toastFn} />}
      {!s.bac && !pokerView && <ReactionLayer talk={talk} />}
      <SittingOutNote s={s} />
      {shownToast && <div className="toast">{shownToast}</div>}
    </LayoutShell>
  );
}

/** Placeholder sidebar slot content (laptop only): game, code and players. Game screens replace it with their own. */
function TableSidebar({ s }: { s: TableView }) {
  return (
    <>
      <div className="sidebar-block">
        <div className="sidebar-title">{gameName(s.game)}</div>
        {!s.practice && <small>Table {s.code}</small>}
      </div>
      <ul className="sidebar-players">
        {s.seats.map(x => (
          <li key={x.id} className={x.id === s.toAct ? 'acting' : ''}>
            <span>{x.id === s.you ? 'You' : x.name}</span><b>{fmt(x.chips)}</b>
          </li>
        ))}
      </ul>
    </>
  );
}
