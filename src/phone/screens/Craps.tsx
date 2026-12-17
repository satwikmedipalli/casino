import { useEffect, useRef, useState } from 'react';
import { CRAPS_HELP, CRAPS_POINTS, crapsName, fmt } from '../../../shared/types';
import type { ClientMsg, CrapsKey, CrapsRoll, CrapsView, RoundEvent, SeatView, TableView } from '../../../shared/types';
import { sfx } from '../../sound';
import { FeedBubble, type Talk } from '../../TableTalk';
import { AvatarTile } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { Chip, ChipTag } from '../../ui/Chip';
import { mss, useNow } from '../../ui/Countdown';
import { GameHeader } from '../../ui/GameHeader';
import { Icon, type IconName } from '../../ui/Icon';
import { useReducedMotion } from '../../ui/motion';
import { Inset, Panel } from '../../ui/Panel';
import { ResultsGrid, type ResultRow } from '../../ui/ResultsGrid';
import { BottomSheet } from '../../ui/Sheet';
import { Switch } from '../../ui/Switch';
import { Swirl } from '../../ui/Swirl';
import { ExtendButton } from '../../ui/TurnBanner';
import { chipSizes } from '../../common/chips';
import { HostControls } from './HostControls';
import './craps.css';

export { crapsName };

/** Rattles while the dice tumble, a click when they land. */
export function useCrapsSounds(c: CrapsView | null, you: string) {
  const prev = useRef<CrapsView | null>(null);
  useEffect(() => {
    const before = prev.current;
    prev.current = c;
    if (!c || !before) return;
    if (c.step === 'rolling' && before.step !== 'rolling') { sfx.chip(2); sfx.flip(4); }
    if (c.rollNo !== before.rollNo || (before.step === 'rolling' && c.step !== 'rolling')) {
      const mine = c.lastWins.filter(w => w.id === you).reduce((t, w) => t + w.win, 0);
      if (mine > 0) setTimeout(() => sfx.win(), 200);
    }
    if (c.step === 'bet' && c.shooterId === you && before.step !== 'bet') sfx.turn();
  }, [c]);
}

// ---------- shake to roll ----------

type MotionPermission = 'granted' | 'denied' | 'default';
type DeviceMotionWithPermission = typeof DeviceMotionEvent & { requestPermission?: () => Promise<MotionPermission> };
const motionApi = (): DeviceMotionWithPermission | null =>
  typeof window !== 'undefined' && 'DeviceMotionEvent' in window ? (window.DeviceMotionEvent as DeviceMotionWithPermission) : null;
/** iOS only hands out motion events after the page asks, from a tap. Elsewhere they just work. */
const needsMotionAsk = () => typeof motionApi()?.requestPermission === 'function';
let motionAsked = false;

/** Ask for motion access once, on the first Roll tap (iOS needs a user gesture). */
function askMotion() {
  const api = motionApi();
  if (motionAsked || !api?.requestPermission) return;
  motionAsked = true;
  api.requestPermission().catch(() => { /* the player said no */ });
}

/** Shake the phone to roll, where the browser allows it. */
function useShake(onShake: (() => void) | null) {
  const cb = useRef(onShake);
  cb.current = onShake;
  const on = !!onShake;
  useEffect(() => {
    if (!on || !motionApi()) return;
    let last = 0;
    const h = (e: DeviceMotionEvent) => {
      const a = e.accelerationIncludingGravity;
      if (!a) return;
      const g = Math.sqrt((a.x ?? 0) ** 2 + (a.y ?? 0) ** 2 + (a.z ?? 0) ** 2);
      if (g > 24 && Date.now() - last > 1500) { last = Date.now(); cb.current?.(); }
    };
    window.addEventListener('devicemotion', h);
    return () => window.removeEventListener('devicemotion', h);
  }, [on]);
}

// ---------- dice ----------

const face = (n: number) => `die-${Math.min(6, Math.max(1, n))}` as IconName;
const rnd = () => 1 + Math.floor(Math.random() * 6);

/**
 * Two big pixel dice. While the server says "rolling" (about 1.3s) they tumble through random
 * faces, then land on the real roll. With reduced motion they just show the result when it lands.
 */
function Dice({ c, scale }: { c: CrapsView; scale: number }) {
  const reduced = useReducedMotion();
  const rolling = c.step === 'rolling';
  const [faces, setFaces] = useState<[number, number]>([rnd(), rnd()]);
  useEffect(() => {
    if (!rolling || reduced) return;
    const id = setInterval(() => setFaces([rnd(), rnd()]), 100);
    return () => clearInterval(id);
  }, [rolling, reduced]);
  if (rolling) {
    if (reduced) return <div className="cx-dice cx-dice--wait" role="img" aria-label="Rolling" />;
    return (
      <div className="cx-dice" role="img" aria-label="Rolling">
        <span className="px-tumble"><Icon name={face(faces[0])} scale={scale} /></span>
        <span className="px-tumble cx-die-2"><Icon name={face(faces[1])} scale={scale} /></span>
      </div>
    );
  }
  if (!c.dice) {
    return <div className="cx-dice cx-dice--idle" aria-hidden="true"><Icon name="die-5" scale={scale} /><Icon name="die-2" scale={scale} /></div>;
  }
  const [a, b] = c.dice;
  return (
    <div className="cx-dice" key={c.rollNo} role="img" aria-label={`${a} and ${b}`}>
      <span className={reduced ? '' : 'px-pop'}><Icon name={face(a)} scale={scale} /></span>
      <span className={reduced ? '' : 'px-pop cx-die-2'}><Icon name={face(b)} scale={scale} /></span>
    </div>
  );
}

/** The yellow outcome line for a roll. */
function outcome(r: CrapsRoll): string {
  if (r.point === null) {
    if (r.t === 7 || r.t === 11) return `${r.t}! Pass line wins`;
    if (r.t === 2 || r.t === 3 || r.t === 12) return `Craps ${r.t}. Pass line loses`;
    return `The point is ${r.t}`;
  }
  if (r.t === r.point) return 'Point made! Pass line wins';
  if (r.t === 7) return "Seven out. Don't pass wins";
  return `${r.t}. The point is still ${r.point}`;
}

// ---------- the screen ----------

interface Who { name: (id: string) => string; full: (id: string) => string; seat: (id: string) => number }

const PLACE_PAY: Record<number, string> = { 4: '9:5', 5: '7:5', 6: '7:6', 8: '7:6', 9: '7:5', 10: '9:5' };
const ODDS_PAY: Record<number, string> = { 4: '2:1', 5: '3:2', 6: '6:5', 8: '6:5', 9: '3:2', 10: '2:1' };
const LAY_PAY: Record<number, string> = { 4: '1:2', 5: '2:3', 6: '5:6', 8: '5:6', 9: '2:3', 10: '1:2' };
const PROPS: [CrapsKey, string, string][] = [
  ['hard4', 'Hard 4', '7:1'], ['hard6', 'Hard 6', '9:1'], ['hard8', 'Hard 8', '9:1'], ['hard10', 'Hard 10', '7:1'],
  ['any7', 'Any 7', '4:1'], ['anycraps', 'Any craps', '7:1'], ['yo', 'Yo 11', '15:1'], ['horn', 'Horn', '2 3 11 12'],
];

/** Every seat's chips on one bet, as avatar + amount tags. */
function Tags({ c, k, who }: { c: CrapsView; k: CrapsKey; who: Who }) {
  const on = c.seats.filter(y => y.bets[k]);
  if (!on.length) return null;
  return (
    <span className="cx-tags">
      {on.map(y => <ChipTag key={y.id} name={who.full(y.id)} seat={who.seat(y.id)} amount={y.bets[k]} />)}
    </span>
  );
}

/** One line of the "This roll" feed. */
function feedLine(e: RoundEvent, who: Who): string {
  const n = who.name(e.who);
  if (e.kind === 'roll') return `${n} rolled ${e.note ?? ''}`;
  if (e.kind === 'takedown') return `${n} took down ${e.note ?? ''}${e.amount ? ` ${fmt(e.amount)}` : ''}`;
  if (e.kind === 'bet') return `${n} · ${e.note ?? 'bet'}${e.amount ? ` ${fmt(e.amount)}` : ''}`;
  return `${n} ${e.kind}`;
}

export function CrapsScreen({ s, c, me, send, talk, docked, onLeave, onSettings }: {
  s: TableView; c: CrapsView; me?: SeatView; send: (m: ClientMsg) => void;
  talk: Talk; docked: boolean; onLeave: () => void; onSettings?: () => void;
}) {
  const now = useNow(500);
  const you = s.you;
  const who: Who = {
    name: id => (id === you ? 'You' : s.seats.find(x => x.id === id)?.name ?? '?'),
    full: id => s.seats.find(x => x.id === id)?.name ?? '?',
    seat: id => Math.max(0, s.seats.findIndex(x => x.id === id)),
  };
  const fullName = (id: string) => s.seats.find(x => x.id === id)?.name ?? '?';
  const y = c.seats.find(z => z.id === you);
  const amHouse = c.bankerId === you;
  const amShooter = c.shooterId === you;
  const chips = me?.chips ?? 0;
  const sizes = chipSizes(c.min, c.max, chips);
  const [chip, setChip] = useState(c.min);
  const [down, setDown] = useState(false);
  const [more, setMore] = useState(false);
  const [help, setHelp] = useState(false);
  const sizeKey = sizes.join(',');
  useEffect(() => { if (sizes.length && !sizes.includes(chip)) setChip(sizes[0]); }, [sizeKey]);
  const betting = c.step === 'bet';
  const canRoll = amShooter && betting;
  const roll = () => { askMotion(); send({ t: 'craps_roll' }); };
  useShake(canRoll ? () => send({ t: 'craps_roll' }) : null);

  // turnMsLeft is the time left when this state was sent; count down from when it arrived.
  const [arrived, setArrived] = useState(() => Date.now());
  useEffect(() => setArrived(Date.now()), [s]);
  const left = betting && s.turnMsLeft != null ? Math.max(0, s.turnMsLeft - (now - arrived)) : null;

  const bets = y?.bets ?? {};
  const tap = (key: CrapsKey) => {
    if (!y || !betting) return;
    if (down) { if (bets[key]) send({ t: 'craps_remove', key }); return; }
    send({ t: 'craps_bet', key, amount: chip });
  };
  const point = c.point;
  /** Is this spot open for you right now (in Take down mode: do you have chips on it)? */
  const open = (key: CrapsKey) => {
    if (!y || !betting) return false;
    if (down) return !!bets[key];
    if ((key === 'pass' || key === 'dontpass') && point !== null) return false;
    if ((key === 'come' || key === 'dontcome') && point === null) return false;
    if (key === 'passodds') return point !== null && !!bets.pass;
    if (key === 'dontodds') return point !== null && !!bets.dontpass;
    if (key.startsWith('comeodds')) return !!bets[`come${key.slice(8)}`];
    if (key.startsWith('dcodds')) return !!bets[`dc${key.slice(6)}`];
    return true;
  };
  const spot = (k: CrapsKey, label: string, sub?: string, cls = '') => (
    <div key={k} className={`cx-spot ${cls} ${bets[k] ? 'mine' : ''}`}>
      <button type="button" className="cx-spot-btn" disabled={!open(k)} onClick={() => tap(k)}
        aria-label={`${down ? 'Take down' : 'Bet on'} ${crapsName(k)}${bets[k] ? `, you have ${fmt(bets[k])}` : ''}`}>
        <span className="cx-spot-label">{label}</span>
        {sub && <span className="cx-spot-sub px-num">{sub}</span>}
      </button>
      <Tags c={c} k={k} who={who} />
    </div>
  );

  const last = c.history[c.history.length - 1];
  const shooterName = who.name(c.shooterId);
  const rolledLine = c.step === 'rolling'
    ? `${shooterName} ${amShooter ? 'are' : 'is'} rolling…`
    : last && c.rollNo > 0 ? `${shooterName} rolled ${last.t}` : `${shooterName} ${amShooter ? 'have' : 'has'} the dice`;

  // "This roll": what each seat won or lost on the last roll, the house last. After the
  // shooter's turn ends it shows the whole turn instead.
  const done = c.step === 'done';
  const rows: ResultRow[] = [];
  if (done || (c.rollNo > 0 && c.step !== 'rolling')) {
    for (const z of c.seats) {
      const hit = c.lastWins.filter(w => w.id === z.id);
      if (!done && !hit.length) continue;
      rows.push({ id: z.id, name: who.name(z.id), seat: who.seat(z.id), net: done ? z.net : hit.reduce((t, w) => t + w.win, 0) });
    }
    if (rows.length || done) {
      const houseNet = done ? c.bankNet : -rows.reduce((t, r) => t + r.net, 0);
      rows.push({ id: c.bankerId, name: who.name(c.bankerId), seat: who.seat(c.bankerId), net: houseNet, house: true });
    }
  }
  const propsOn = PROPS.filter(([k]) => c.seats.some(z => z.bets[k]));
  const lastBy: Record<string, number> = {};
  s.events.slice(-8).forEach((e, i) => { lastBy[e.who] = i; });

  return (
    <div className={`cx-screen ${docked ? 'cx-screen--docked' : ''}`}>
      <Swirl game="craps" className="cx-swirl">
        <div className="cx-col">
          <GameHeader title="Craps" onBack={onLeave}
            subtitle={<>{amHouse ? "You're the house" : `${fullName(c.bankerId)} is the house`} · <span className="px-num">{fmt(c.min)}–{fmt(c.max)}</span></>}
            onChat={docked ? undefined : talk.toggle} unread={talk.unread} onReact={() => talk.setOpen(true)}>
            <HostControls s={s} send={send} onSettings={onSettings} />
          </GameHeader>

          <div className="cx-scroll">
            {/* Roll panel: dice, who rolled what, the outcome, the last rolls. */}
            <Panel className="cx-roll">
              <Dice c={c} scale={5} />
              <div className="cx-roll-text" aria-live="polite">
                <div className="cx-roller">
                  <AvatarTile name={fullName(c.shooterId)} seat={who.seat(c.shooterId)} size={24} />
                  <span className="px-label">{rolledLine}</span>
                </div>
                {c.step !== 'rolling' && last && c.rollNo > 0 && <div className="cx-outcome px-title">{outcome(last)}</div>}
                {done && c.ended && <div className="cx-ended px-label">{c.ended}</div>}
                {c.history.length > 0 && (
                  <div className="cx-strip" aria-label="Last rolls">
                    {c.history.slice(-10).map((h, i) => <span key={i} className={`px-num ${h.t === 7 ? 'seven' : ''}`}>{h.t}</span>)}
                  </div>
                )}
              </div>
            </Panel>

            {/* The felt. */}
            <div className="cx-felt">
              <div className="cx-points">
                {CRAPS_POINTS.map(n => (
                  <div key={n} className={`cx-point ${point === n ? 'on' : ''}`}>
                    {point === n && <span className="cx-puck" aria-label={`Point is ${n}`}>ON</span>}
                    {spot(`place${n}`, `${n}`, PLACE_PAY[n], 'num')}
                    <Tags c={c} k={`come${n}`} who={who} />
                    <Tags c={c} k={`dc${n}`} who={who} />
                  </div>
                ))}
              </div>
              {point === null && <div className="cx-puck-off px-label">Come-out roll · puck off</div>}
              <div className="cx-row">
                {spot('come', 'Come', '1:1', 'come')}
                {spot('field', 'Field', '2 3 4 9 10 11 12', 'field')}
              </div>
              <div className="cx-row cx-row--line">
                {spot('pass', 'Pass line', '1:1', 'pass')}
                {spot('dontpass', "Don't pass", 'bar 12', 'dont')}
              </div>
              {point !== null && c.seats.some(z => z.bets.pass || z.bets.dontpass) && (
                <div className="cx-row">
                  {spot('passodds', 'Pass odds', ODDS_PAY[point], 'odds')}
                  {spot('dontodds', 'Lay odds', LAY_PAY[point], 'odds')}
                </div>
              )}
              {propsOn.length > 0 && <div className="cx-row cx-row--props">{propsOn.map(([k, l, p]) => spot(k, l, p, 'prop'))}</div>}
              <button type="button" className="cx-link px-label" onClick={() => setMore(true)}>More bets</button>
            </div>

            {rows.length > 0 && (
              <Panel className="cx-results">
                <h2 className="px-label cx-h">{done ? 'This shooter' : 'This roll'}</h2>
                <ResultsGrid rows={rows} />
              </Panel>
            )}

            {s.events.length > 0 && (
              <Inset className="cx-feed">
                <h2 className="px-label cx-h">At the table</h2>
                <ol>
                  {s.events.slice(-8).map((e, i) => (
                    <li key={i}>
                      <span>{feedLine(e, who)}</span>
                      {lastBy[e.who] === i && <FeedBubble talk={talk} playerId={e.who} />}
                    </li>
                  ))}
                </ol>
              </Inset>
            )}
          </div>

          {/* Bottom: chips and Take down, or the big Roll button for the shooter. */}
          <Panel className="cx-bottom">
            <div className="cx-status px-label">
              {done ? `${c.ended ?? 'The dice pass on'} · next game soon`
                : amShooter ? (betting ? 'Your roll' : 'Rolling…')
                : `${shooterName} ${c.step === 'rolling' ? 'is rolling' : 'keeps the dice'}`}
              {betting && left != null && <> · bets open <span className={`px-num cx-clock ${left <= 5000 ? 'warn' : ''}`}>{mss(left)}</span></>}
              {canRoll && s.canExtend && (
                <ExtendButton className="cx-extend" onExtend={() => send({ t: 'extend' })} extensionsLeft={me?.extensionsLeft ?? 0} />
              )}
            </div>
            {!done && y && sizes.length > 0 && (
              <div className="cx-chips" role="group" aria-label="Chip size">
                {sizes.map(v => (
                  <button key={v} type="button" className={`cx-chipbtn ${chip === v && !down ? 'on' : ''}`} aria-pressed={chip === v && !down}
                    onClick={() => { setChip(v); setDown(false); }} aria-label={`Chip ${fmt(v)}`}>
                    <Chip cents={v} size={30} />
                    <span className="px-num">{fmt(v)}</span>
                  </button>
                ))}
                <Switch checked={down} onChange={setDown} label="Take down" />
              </div>
            )}
            {!done && y && !sizes.length && !Object.keys(bets).length && (
              <Button color="blue" block onClick={() => send({ t: 'rebuy' })}>Rebuy {fmt(s.startingChips)}</Button>
            )}
            {!done && !y && <div className="cx-status px-label">{amHouse ? 'Everyone bets against your chips' : 'Watching this round'}</div>}
            {canRoll && (
              <>
                <Button color="yellow" block className="cx-rollbtn" onClick={roll}>Roll</Button>
                {motionApi() && <div className="cx-shake px-label">{needsMotionAsk() && !motionAsked ? 'Tap Roll once to turn on shake' : 'or shake your phone'}</div>}
              </>
            )}
          </Panel>
        </div>
      </Swirl>

      <BottomSheet open={more} onClose={() => { setMore(false); setHelp(false); }} title="More bets">
        <div className="cx-sheet">
          <div className="cx-sheet-grid">
            {PROPS.map(([k, l, p]) => spot(k, l, p, 'prop'))}
            {spot('dontcome', "Don't come", 'bar 12', 'dont')}
          </div>
          {CRAPS_POINTS.some(n => bets[`come${n}`] || bets[`dc${n}`]) && (
            <div className="cx-sheet-grid">
              {CRAPS_POINTS.filter(n => bets[`come${n}`]).map(n => spot(`comeodds${n}`, `Come ${n} odds`, ODDS_PAY[n], 'odds'))}
              {CRAPS_POINTS.filter(n => bets[`dc${n}`]).map(n => spot(`dcodds${n}`, `Don't come ${n} lay`, LAY_PAY[n], 'odds'))}
            </div>
          )}
          <div className="cx-sheet-foot">
            <span className="px-label">Chip {fmt(chip)}{down ? ' · take down on' : ''}</span>
            <button type="button" className="cx-link px-label" aria-expanded={help} onClick={() => setHelp(h => !h)}>{help ? 'Hide rules' : 'How the bets work'}</button>
          </div>
          {help && <div className="cx-help">{CRAPS_HELP.map(h => <p key={h.key}><b>{h.name}:</b> {h.text}</p>)}</div>}
        </div>
      </BottomSheet>
    </div>
  );
}
