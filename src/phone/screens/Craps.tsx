import { useEffect, useRef, useState } from 'react';
import { CRAPS_HELP, CRAPS_POINTS, crapsName, fmt } from '../../../shared/types';
import type { ClientMsg, CrapsKey, CrapsView, SeatView, TableView } from '../../../shared/types';
import { FeedBubble, type Talk } from '../../TableTalk';
import { AvatarTile } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { Chip, ChipTag } from '../../ui/Chip';
import { mss, useNow } from '../../ui/Countdown';
import { GameHeader } from '../../ui/GameHeader';
import { Icon, type IconName } from '../../ui/Icon';
import { Inset, Panel } from '../../ui/Panel';
import { ResultsGrid } from '../../ui/ResultsGrid';
import { BottomSheet } from '../../ui/Sheet';
import { Switch } from '../../ui/Switch';
import { Swirl } from '../../ui/Swirl';
import { ExtendButton } from '../../ui/TurnBanner';
import { LAY_PAY, ODDS_PAY, PLACE_PAY, PROPS, feedLine, useCrapsTable, useDiceFaces, type Who } from '../../common/craps';
import { HostControls } from './HostControls';
import './craps.css';

export { crapsName };
/** Kept here for PhoneShell; the hook lives in common/craps.ts. */
export { useCrapsSounds } from '../../common/craps';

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

/** Two big pixel dice: tumble while rolling, pop when they land; reduced motion just shows the result. */
function Dice({ c, scale }: { c: CrapsView; scale: number }) {
  const { faces: [a, b], rolling, idle, reduced } = useDiceFaces(c);
  if (rolling) {
    if (reduced) return <div className="cx-dice cx-dice--wait" role="img" aria-label="Rolling" />;
    return (
      <div className="cx-dice" role="img" aria-label="Rolling">
        <span className="px-tumble"><Icon name={face(a)} scale={scale} /></span>
        <span className="px-tumble cx-die-2"><Icon name={face(b)} scale={scale} /></span>
      </div>
    );
  }
  if (idle) {
    return <div className="cx-dice cx-dice--idle" aria-hidden="true"><Icon name="die-5" scale={scale} /><Icon name="die-2" scale={scale} /></div>;
  }
  return (
    <div className="cx-dice" key={c.rollNo} role="img" aria-label={`${a} and ${b}`}>
      <span className={reduced ? '' : 'px-pop'}><Icon name={face(a)} scale={scale} /></span>
      <span className={reduced ? '' : 'px-pop cx-die-2'}><Icon name={face(b)} scale={scale} /></span>
    </div>
  );
}

// ---------- the screen ----------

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

export function CrapsScreen({ s, c, me, send, talk, docked, onLeave, onSettings }: {
  s: TableView; c: CrapsView; me?: SeatView; send: (m: ClientMsg) => void;
  talk: Talk; docked: boolean; onLeave: () => void; onSettings?: () => void;
}) {
  const now = useNow(500);
  const t = useCrapsTable(s, c, me, send);
  const { who, y, amHouse, amShooter, sizes, chip, setChip, down, setDown, betting, done, canRoll, bets, point, tap, open, rolledLine, rows } = t;
  const fullName = who.full;
  const [more, setMore] = useState(false);
  const [help, setHelp] = useState(false);
  const roll = () => { askMotion(); t.roll(); };
  useShake(canRoll ? t.roll : null);

  // turnMsLeft is the time left when this state was sent; count down from when it arrived.
  const [arrived, setArrived] = useState(() => Date.now());
  useEffect(() => setArrived(Date.now()), [s]);
  const left = betting && s.turnMsLeft != null ? Math.max(0, s.turnMsLeft - (now - arrived)) : null;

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
              <Dice c={c} scale={4} />
              <div className="cx-roll-text" aria-live="polite">
                <div className="cx-roller">
                  <AvatarTile name={fullName(c.shooterId)} seat={who.seat(c.shooterId)} size={24} />
                  <span className="px-label">{rolledLine}</span>
                </div>
                {t.outcomeLine && <div className="cx-outcome px-title">{t.outcomeLine}</div>}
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
              {t.statusLine}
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
                    <Chip cents={v} size={26} />
                    <span className="px-num">{fmt(v)}</span>
                  </button>
                ))}
              </div>
            )}
            {!done && y && !sizes.length && !Object.keys(bets).length && (
              <Button color="blue" block onClick={() => send({ t: 'rebuy' })}>Rebuy {fmt(s.startingChips)}</Button>
            )}
            {!done && !y && <div className="cx-status px-label">{amHouse ? 'Everyone bets against your chips' : 'Watching this round'}</div>}
            {/* Take down and Roll share one row so the felt keeps its room on small phones. */}
            {t.canStop && <Button color="red" block onClick={t.stop}>Stop craps</Button>}
            {((!done && y && sizes.length > 0) || canRoll) && (
              <div className="cx-act">
                {!done && y && sizes.length > 0 && <div className="cx-down"><Switch checked={down} onChange={setDown} label="Take down" /></div>}
                {canRoll && <Button color="yellow" className="cx-rollbtn" onClick={roll}>Roll</Button>}
              </div>
            )}
            {canRoll && motionApi() && <div className="cx-shake px-label">{needsMotionAsk() && !motionAsked ? 'Tap Roll once to turn on shake' : 'or shake your phone'}</div>}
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
