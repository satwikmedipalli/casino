// Web overlays (W6): Big win, End of the night, Settings modal, host menu. WinToast, SittingOutNote and SecretBanner are shared with the phone.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { fmt, GAMES, HOUSE_NAME, isHouseGame } from '../../../shared/types';
import type { ClientMsg, GameId, TableView } from '../../../shared/types';
import type { Poker } from '../../net';
import type { TableCore } from '../../common/useTableCore';
import { isNightOver, lastResultOf } from '../../common/nightApi';
import { HOUSE_NOTE, duration, houseShare, shareNight, endNight, canEndNight } from '../../common/night';
import { okCents, toCents } from '../../common/money';
import { AvatarTile } from '../../ui/Avatar';
import { Button, IconButton } from '../../ui/Button';
import { CardView } from '../../ui/Card';
import { fmtNet } from '../../ui/format';
import { Panel } from '../../ui/Panel';
import { BottomSheet } from '../../ui/Sheet';
import { useCompact } from '../../common/formFactor';
import { Swirl } from '../../ui/Swirl';
import { Segmented, Switch } from '../../ui/Switch';
import { useReducedMotion } from '../../ui/motion';
import { WinToast } from '../../phone/screens/Toast';
import { useViewport } from './lobbyKit';
import { SittingOutNote } from '../../phone/screens/SittingOutNote';
import { SecretBanner } from '../../phone/components/SecretBanner';
import { useBlackjackSounds } from '../../common/blackjack';
import { useBaccaratSounds } from '../../common/baccarat';
import { useCrapsSounds } from '../../common/craps';
import { ReactionLayer } from '../../TableTalk';
import '../../phone/styles/win.css';
import '../overlays.css';
import '../leagues.css';

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** House-game sounds (W3/W4/W5 move these hooks into common/<game>.ts; then this calls those). */
export function useHouseSounds(core: TableCore) {
  useBlackjackSounds(core.s.bj, core.s.you);
  useBaccaratSounds(core.s.bac, core.s.you);
  useCrapsSounds(core.s.craps, core.s.you);
}

/** vmin in px, live (cards take a pixel width). */
function useVmin(): number {
  const [v, setV] = useState(() => Math.min(innerWidth, innerHeight) / 100);
  useEffect(() => {
    const on = () => setV(Math.min(innerWidth, innerHeight) / 100);
    addEventListener('resize', on);
    return () => removeEventListener('resize', on);
  }, []);
  return v;
}

/** Counts 0 -> target over 0.8s. Instant with reduced motion. */
function useCountUp(target: number, reduced: boolean): number {
  const [v, setV] = useState(reduced ? target : 0);
  useEffect(() => {
    if (reduced) { setV(target); return; }
    let raf = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / 800);
      setV(Math.round(target * (1 - (1 - p) * (1 - p))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, reduced]);
  return v;
}

const CONFETTI = ['--yellow', '--orange', '--green-win', '--blue', '--purple', '--card'];
function Confetti() {
  const bits = useMemo(() => Array.from({ length: 40 }, (_, i) => ({
    left: (i * 37) % 100, y: (i * 53) % 90, d: 3 + ((i * 7) % 5) * 0.6, delay: -((i * 11) % 30) / 10, c: CONFETTI[i % CONFETTI.length],
  })), []);
  return (
    <div className="win-confetti" aria-hidden="true">
      {bits.map((b, i) => <i key={i} style={{ left: `${b.left}%`, '--y': `${b.y}%`, '--d': `${b.d}s`, '--delay': `${b.delay}s`, '--c': `var(${b.c})` } as React.CSSProperties} />)}
    </div>
  );
}

/** Big win for the winner: fills rail + stage; Next hand and End the night sit in the right panel. */
function WebBigWin({ s, send }: { s: TableView; send: (m: ClientMsg) => void }) {
  const lr = lastResultOf(s);
  const reduced = useReducedMotion();
  const vmin = useVmin();
  const [dismissed, setDismissed] = useState<number>(-1);
  const active = !!lr && lr.big.includes(s.you) && dismissed < lr.handNo
    && !(s.phase === 'playing' && s.handNo > lr.handNo)
    && !(s.phase === 'choosing' && s.chooserId === s.you);
  const w = lr?.winners.find(x => x.id === s.you);
  const house = !!lr && isHouseGame(lr.game);
  const total = lr ? (house ? lr.nets[s.you] ?? 0 : w?.amount ?? lr.nets[s.you] ?? 0) : 0;
  const shown = useCountUp(active ? total : 0, reduced);
  if (!lr || !active) return null;

  const me = s.seats.find(x => x.id === s.you);
  const myHole = me?.cards.filter((c): c is string => !!c) ?? [];
  const full = w?.handName ?? '';
  const cut = full.indexOf(', ');
  const hand = cut < 0 ? full : full.slice(0, cut);
  const detail = cut < 0 ? undefined : full.slice(cut + 2);
  const name = me?.name ?? 'You';
  const showCards = !house && !lr.foldWin && !!w?.cards?.length;
  const gameName = GAMES.find(g => g.id === lr.game)?.name ?? 'Casino';
  const pots = lr.pots?.[s.you]?.length ? lr.pots[s.you] : [{ label: 'Pot', amount: total }];
  const best = lr.bestTonight?.includes(s.you);
  const canEnd = s.hostId === s.you && !s.practice;
  const cardW = Math.round(Math.max(56, Math.min(130, vmin * 9)));

  return (
    <Swirl game="win" fixed={false} crt={false} className="wo-fill wbw">
      <Confetti />
      <div className="wbw-grid" role="dialog" aria-modal="true" aria-label="Big win">
        <section className="wbw-main px-panel">
          <h2 className="win-title wbw-title">{house ? `${name} beats the house` : `${name} takes the pot`}</h2>
          {hand && !house && !lr.foldWin && <div className="win-title win-title--hand wbw-hand">{hand.toUpperCase()}</div>}
          <div className="wbw-sub">{house ? gameName : detail ?? (lr.foldWin ? 'Everyone folded' : '')}</div>
          {showCards && (
            <div className="wbw-cards">
              {w!.cards!.map(c => <CardView key={c} card={c} width={cardW} ring={myHole.includes(c)} />)}
            </div>
          )}
          {!house && (
            <div className="wbw-eq">
              {pots.map((p, i) => (
                <div key={p.label} style={{ display: 'contents' }}>
                  {i > 0 && <span className="win-eq-op">+</span>}
                  <Panel><span className="px-label">{p.label}</span><span className="px-num">{fmt(p.amount)}</span></Panel>
                </div>
              ))}
            </div>
          )}
        </section>
        <Panel className="wbw-side">
          <span className="px-label">You won</span>
          <div className="wbw-total px-num" aria-label={`Total won ${fmt(total)}`}>+{fmt(shown)}</div>
          <div className="wbw-now">You now have <b>{fmt(me?.chips ?? 0)}</b>{best ? ' · best hand tonight' : ''}</div>
          <div className="wbw-actions">
            <Button block color="blue" onClick={() => setDismissed(lr.handNo)}>Next hand</Button>
            {s.canShow && <Button block color="panel" onClick={() => send({ t: 'show_cards' })}>Show cards</Button>}
            {canEnd && <Button block color="panel" onClick={() => endNight(send)}>End the night</Button>}
          </div>
        </Panel>
      </div>
    </Swirl>
  );
}

/** End of the night: final chip standings | awards, with Share and Play again always pinned in view. */
function WebEndNight({ s, send, toast }: { s: TableView; send: (m: ClientMsg) => void; toast: (m: string) => void }) {
  const sm = s.summary;
  const [busy, setBusy] = useState(false);
  const vp = useViewport();
  if (!sm) return null;
  // Rows fill the ranking panel, so the avatar grows with the window (32 at 1280x720, 64 from ~1440 tall).
  const av = Math.round(Math.max(32, Math.min(64, Math.min(vp.w, vp.h) * 0.05)));
  const seatOf = (id: string) => Math.max(0, s.seats.findIndex(x => x.id === id));
  const isHost = s.hostId === s.you;
  const aw = sm.awards;
  const award = (label: string, a: { name: string } | null, detail: string) => (
    <Panel className="night-award" key={label}>
      <span className="px-label">{label}</span>
      <b>{a ? a.name : 'None'}</b>
      <span>{a ? detail : '-'}</span>
    </Panel>
  );
  return (
    <Swirl game="win" fixed={false} crt={false} className="wo-fill wen">
      <div className="wen-grid" role="dialog" aria-modal="true" aria-label="End of the night">
        <header className="wen-head">
          <div className="px-label">{sm.roomName} · {sm.hands} {sm.hands === 1 ? 'hand' : 'hands'} · {duration(sm.ms)}</div>
          <h2 className="night-title wen-title">{sm.tournament?.winner ? `${sm.tournament.winner.id === s.you ? 'You win' : `${sm.tournament.winner.name} wins`} the tournament` : "That's the night"}</h2>
          {s.league && <p className="lg-end" role="status">{leagueLine(s.league)}</p>}
        </header>
        <ol className="night-list wen-rank px-panel" aria-label="Final chip standings">
          {sm.tournament && sm.tournament.places.map(p => (
            <li key={p.id} className={`night-row ${p.place === 1 && sm.tournament!.winner ? 'night-row--first' : ''}`}>
              <span className="night-rank">{p.place}</span>
              <AvatarTile name={p.name} seat={seatOf(p.id)} size={av} />
              <span className="night-name">{p.id === s.you ? 'You' : p.name}</span>
              <span className="px-num">{p.place === 1 && sm.tournament!.winner ? <span className="lg-winner"><span className="lg-cup" aria-hidden="true" />Winner</span> : p.place === 1 ? 'Most chips' : 'Out'}</span>
            </li>
          ))}
          {!sm.tournament && sm.ranking.map((r, i) => {
            const n = fmtNet(r.net);
            return (
              <li key={r.id} className={`night-row ${i === 0 ? 'night-row--first' : ''}`}>
                <span className="night-rank">{i + 1}</span>
                <AvatarTile name={r.name} seat={seatOf(r.id)} size={av} />
                <span className="night-name">{r.id === s.you ? 'You' : r.name}{r.vsHouse !== 0 && <small>{houseShare(r)}</small>}</span>
                <span className={`px-num ${n.cls}`}>{n.text}</span>
              </li>
            );
          })}
          {sm.house && (
            <li className="night-row night-row--house">
              <span className="night-rank" />
              <AvatarTile name={HOUSE_NAME} seat={0} size={av} />
              <span className="night-name">{HOUSE_NAME}<small>{HOUSE_NOTE}</small></span>
              <span className={`px-num ${fmtNet(sm.house.net).cls}`}>{fmtNet(sm.house.net).text}</span>
            </li>
          )}
        </ol>
        <div className="wen-side">
          <div className="night-awards">
            {award('Best hand', aw.best, aw.best?.handName ?? '')}
            {award('Hot dice', aw.hotDice, `${aw.hotDice?.rolls ?? 0} ${aw.hotDice?.rolls === 1 ? 'roll' : 'rolls'}`)}
            {award('Most hands', aw.mostHands, `${aw.mostHands?.hands ?? 0} ${aw.mostHands?.hands === 1 ? 'hand' : 'hands'}`)}
          </div>
        </div>
        <footer className="wen-actions">
          <Button color="orange" onClick={() => shareNight(sm, toast)}>Share results</Button>
          {isHost
            ? <Button color="blue" disabled={busy} onClick={() => { setBusy(true); send({ t: 'play_again' }); }}>Play again</Button>
            : <div className="night-wait wen-wait">Waiting for the host to start again</div>}
        </footer>
      </div>
    </Swirl>
  );
}

/** BigWin or EndNight for this moment (renders nothing otherwise). Goes in WebShell `overlay`. */
export function WebOverlay({ core }: { core: TableCore }): ReactNode {
  const { s, send } = core;
  return isNightOver(s) ? <WebEndNight s={s} send={send} toast={core.toast} /> : <WebBigWin s={s} send={send} />;
}

/** Toasts, Reconnecting, SecretBanner, WinToast, SittingOutNote and the host's settings modal. */
export function WebExtras({ core, poker }: { core: TableCore; poker: Poker }) {
  const { s, send } = core;
  return (
    <>
      {!core.connected && <div className="reconnecting" role="status">Reconnecting…</div>}
      <TournamentBadge s={s} />
      <SecretBanner poker={poker} me={s.you} />
      <WinToast s={s} />
      <SittingOutNote s={s} />
      {!s.bac && !core.pokerView && <ReactionLayer talk={core.talk} />}
      {core.isHost && s.phase !== 'lobby' && <WebSettings s={s} send={send} open={core.settingsOpen} onClose={() => core.setSettingsOpen(false)} />}
      {core.shownToast && <div className="toast">{core.shownToast}</div>}
    </>
  );
}

/** A labelled money field in an inset well. */
function MoneyField({ label, value, onChange, hint }: { label: string; value: string; onChange: (v: string) => void; hint?: string }) {
  return (
    <label className="wset-field">
      <span className="px-label">{label}</span>
      <input className="px-inset" inputMode="decimal" value={value} onChange={e => onChange(e.target.value.replace(/[^0-9.]/g, ''))} />
      {hint && <small className="wset-hint">{hint}</small>}
    </label>
  );
}

const TIMERS = [20, 30, 45, 60] as const;
const cur = (c: number) => (c / 100).toString();

/** Host table settings as a centred web modal (agreed interface, W6). Two columns so Save is always in view. */
export function WebSettings({ s, send, open, onClose }: { s: TableView; send: (m: ClientMsg) => void; open: boolean; onClose: () => void }) {
  const lobby = s.phase === 'lobby';
  const [chips, setChips] = useState(cur(s.settings.startingChips));
  const [secs, setSecs] = useState<20 | 30 | 45 | 60>(s.settings.turnSecs);
  const [bb, setBb] = useState(cur(s.limits.bb));
  const [name, setName] = useState(s.roomName);
  const [secret, setSecret] = useState(s.settings.secretBets.on);
  const [secretAmt, setSecretAmt] = useState(cur(s.settings.secretBets.amount));
  const [oneGame, setOneGame] = useState<GameId | null>(s.settings.oneGame ?? null);
  const boxRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    setChips(cur(s.settings.startingChips)); setSecs(s.settings.turnSecs); setBb(cur(s.limits.bb));
    setName(s.roomName); setSecret(s.settings.secretBets.on); setSecretAmt(cur(s.settings.secretBets.amount));
    setOneGame(s.settings.oneGame ?? null);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    const box = boxRef.current;
    (box?.querySelector<HTMLElement>(FOCUSABLE) ?? box)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); closeRef.current(); return; }
      if (e.key !== 'Tab' || !box) return;
      const items = [...box.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(el => el.offsetParent !== null);
      if (!items.length) { e.preventDefault(); return; }
      const a = items[0], z = items[items.length - 1];
      if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
      else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); before?.focus?.(); };
  }, [open]);

  if (!open) return null;
  const problem = !okCents(chips) ? 'Starting chips must be more than 0'
    : lobby && !okCents(bb) ? 'Big blind must be more than 0'
    : secret && !okCents(secretAmt) ? 'Secret bet amount must be more than 0'
    : !name.trim() ? 'Give the room a name'
    : null;
  const save = () => {
    if (problem) return;
    send({
      t: 'settings', startingChips: toCents(chips), turnSecs: secs,
      secretBets: { on: secret, amount: secret ? toCents(secretAmt) : s.settings.secretBets.amount },
      oneGame,
      ...(lobby ? { bb: toCents(bb) } : {}),
    });
    if (name.trim() !== s.roomName) send({ t: 'rename', name: name.trim().slice(0, 24) });
    onClose();
  };

  return createPortal(
    <div className="w-root wset-wrap">
      <div className="wset-backdrop" onClick={onClose} aria-hidden="true" />
      <div ref={boxRef} className="wset px-panel" role="dialog" aria-modal="true" aria-label="Settings" tabIndex={-1}>
        <div className="wset-head">
          <h2 className="px-title">Settings</h2>
          <IconButton icon="close" label="Close" onClick={onClose} />
        </div>
        <div className="wset-grid">
          <label className="wset-field">
            <span className="px-label">Room name</span>
            <input className="px-inset" value={name} maxLength={24} onChange={e => setName(e.target.value)} />
          </label>
          <MoneyField label="Starting chips" value={chips} onChange={setChips} />
          <div className="wset-field">
            <span className="px-label">Turn timer</span>
            <Segmented label="Turn timer" value={secs} onChange={setSecs} options={TIMERS.map(t => ({ value: t, label: `${t}s` }))} />
          </div>
          {lobby
            ? <MoneyField label="Big blind" value={bb} onChange={setBb} hint={okCents(bb) ? `Small blind ${fmt(Math.round(toCents(bb) / 2))}` : undefined} />
            : <p className="wset-muted">Blinds are set by the dealer each round.</p>}
          <div className="wset-field"><Switch label="Secret bets" checked={secret} onChange={setSecret} /></div>
          {secret ? <MoneyField label="Secret bet amount" value={secretAmt} onChange={setSecretAmt} /> : <p className="wset-muted">Turn on secret bets to set an amount.</p>}
          <div className="wset-field">
            <span className="px-label">Game</span>
            <Segmented label="Game" value={oneGame ? 'one' : 'choice'} onChange={v => setOneGame(v === 'one' ? (oneGame ?? 'holdem') : null)}
              options={[{ value: 'choice', label: "Dealer's choice" }, { value: 'one', label: 'One game' }]} />
          </div>
          {oneGame
            ? <label className="wset-field">
              <span className="px-label">Every dealer deals</span>
              <select className="px-inset" value={oneGame} onChange={e => setOneGame(e.target.value as GameId)}>
                {GAMES.filter(g => g.ready).map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
              </select>
            </label>
            : <p className="wset-muted">Each dealer picks the game on their deal.</p>}
        </div>
        <div className="wset-foot">
          {problem ? <p className="wset-problem" role="alert">{problem}</p> : <span />}
          <Button color="blue" disabled={!!problem} onClick={save}>Save settings</Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** Host menu for web headers (agreed interface, W6): Settings and End night. Nothing for guests. */
export function WebHostMenu({ s, send, onSettings }: { s: TableView; send: (m: ClientMsg) => void; onSettings?: () => void }) {
  const compact = useCompact();
  const [open, setOpen] = useState(false);
  if (s.hostId !== s.you) return null;
  const end = canEndNight(s);
  if (!end && !onSettings) return null;
  // App on a phone: both behind one Host button, so the header keeps room for the game's name.
  if (compact && end && onSettings) {
    return (
      <>
        <Button size="sm" color="panel" className="w-host-btn" aria-haspopup="dialog" onClick={() => setOpen(true)}>Host</Button>
        <BottomSheet open={open} onClose={() => setOpen(false)} title="Host">
          <div className="w-host-sheet">
            <Button block color="panel" onClick={() => { setOpen(false); onSettings(); }}>Settings</Button>
            <Button block color="red" onClick={() => { setOpen(false); endNight(send); }}>End night</Button>
          </div>
        </BottomSheet>
      </>
    );
  }
  return (
    <>
      {onSettings && <Button size="sm" color="panel" onClick={onSettings}>Settings</Button>}
      {end && <Button size="sm" color="red" onClick={() => endNight(send)}>End night</Button>}
    </>
  );
}

/** What happened to tonight's results in the league. */
function leagueLine(l: NonNullable<TableView['league']>): string {
  if (l.saved === 'saving') return `Saving to ${l.name}…`;
  if (l.saved === 'saved') return `Saved to ${l.name}'s standings. Open Leagues on the front page to see the season`;
  if (l.saved === 'failed') return `Couldn't save to ${l.name}. Tonight is not on the standings`;
  if (l.saved === 'too_few') return `Not saved to ${l.name}: a league night needs at least 2 members playing`;
  return `A ${l.name} league night`;
}

/** Tournament level, blinds and the countdown to the next level, while a tournament is being played. */
function TournamentBadge({ s }: { s: TableView }) {
  const t = s.tournament;
  const [now, setNow] = useState(() => Date.now());
  const at = useMemo(() => (t?.nextInMs != null ? Date.now() + t.nextInMs : null), [t?.nextInMs, t?.level]);
  useEffect(() => {
    if (!t?.running) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [t?.running]);
  if (!t?.running || isNightOver(s) || s.phase === 'lobby' || at === null) return null;
  const left = Math.max(0, Math.round((at - now) / 1000));
  const clock = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  return (
    <div className="lg-badge" role="status" aria-label={`Tournament level ${t.level}, blinds ${fmt(Math.floor(t.bb / 2))} and ${fmt(t.bb)}`}>
      <b>Level {t.level}</b>Blinds {fmt(Math.floor(t.bb / 2))}/{fmt(t.bb)} · next {fmt(Math.floor(t.nextBb / 2))}/{fmt(t.nextBb)} in {clock}
    </div>
  );
}
