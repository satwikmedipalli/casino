// Web Craps: the whole layout on one felt inside WebShell. Every bet is on screen at once
// (no "More bets" toggle); chips, Take down and Roll live in the dock.
import { useLayoutEffect, useState } from 'react';
import { CRAPS_HELP, CRAPS_POINTS, crapsName, fmt } from '../../../shared/types';
import type { CrapsKey, CrapsView } from '../../../shared/types';
import {
  HARD_WAYS, LAY_PAY, ODDS_PAY, ONE_ROLL, PLACE_PAY, feedLine, houseLabel, useCrapsTable, useDiceFaces, type Who,
} from '../../common/craps';
import { useShake } from '../../native';
import { FeedBubble, TableTalk } from '../../TableTalk';
import { AvatarTile } from '../../ui/Avatar';
import { Button, IconButton } from '../../ui/Button';
import { Chip, ChipTag } from '../../ui/Chip';
import { TapTip } from '../../ui/TapTip';
import { Icon, type IconName } from '../../ui/Icon';
import { Inset, Panel } from '../../ui/Panel';
import { ResultsGrid } from '../../ui/ResultsGrid';
import { Switch } from '../../ui/Switch';
import { TurnBanner } from '../../ui/TurnBanner';
import { useCompact } from '../../common/formFactor';
import { useBox } from '../../common/baccarat';
import { WebShell, useTalkAs, useTalkDocked } from '../WebShell';
import type { WebScreenProps } from '../types';
import { WebHostMenu } from './Overlays';
import '../craps.css';

const face = (n: number) => `die-${Math.min(6, Math.max(1, n))}` as IconName;

/** Two pixel dice; the felt scales them with CSS (the svg keeps its viewBox). */
function Dice({ c }: { c: CrapsView }) {
  const { faces: [a, b], down, rolling, idle, reduced } = useDiceFaces(c);
  const label = rolling ? (down[0] ? `${a}, one still rolling` : 'Rolling') : idle ? undefined : `${a} and ${b}`;
  // Each die tumbles until it lands, then pops once. Reduced motion: it just stays dim until it lands.
  const cls = (i: 0 | 1) => (idle ? '' : reduced ? (down[i] ? '' : 'wcx-die-wait') : down[i] ? 'px-pop' : 'px-tumble');
  return (
    <div className={`wcx-dice ${idle ? 'idle' : ''}`} role={label ? 'img' : undefined}
      aria-label={label} aria-hidden={label ? undefined : true}>
      <span key={`a${c.rollNo}${down[0]}`} className={cls(0)}><Icon name={face(a)} scale={4} /></span>
      <span key={`b${c.rollNo}${down[1]}`} className={`${cls(1)} wcx-die-2`}><Icon name={face(b)} scale={4} /></span>
    </div>
  );
}

/** Wide spots have room for more than one chip tag; every other spot shows one. */
const TAGS_SHOWN: Partial<Record<CrapsKey, number>> = { pass: 2, come: 4, field: 5 };

type Bet = { k: CrapsKey; y: CrapsView['seats'][number] };
const betsOn = (c: CrapsView, keys: CrapsKey[], you: string): Bet[] =>
  keys.flatMap(k => c.seats.filter(y => y.bets[k]).map(y => ({ k, y }))).sort((a, b) => Number(b.y.id === you) - Number(a.y.id === you));

/** Who has chips here, yours first: `max` tags, then a "+N" that opens the rest on hover or tap
 *  (under a number, where one player can have four bets, it lists them all). */
function Tags({ c, keys, who, you, max = 1 }: { c: CrapsView; keys: CrapsKey[]; who: Who; you: string; max?: number }) {
  const all = betsOn(c, keys, you);
  if (!all.length) return null;
  const rest = all.slice(max);
  const line = ({ k, y }: Bet) => `${who.full(y.id)}${keys.length > 1 ? ` ${crapsName(k)}` : ''} ${fmt(y.bets[k])}`;
  return (
    <span className={`wcx-tags ${max === 1 ? 'one' : ''}`}>
      {all.slice(0, max).map(({ k, y }) => <ChipTag key={`${k}${y.id}`} name={who.full(y.id)} seat={who.seat(y.id)} amount={y.bets[k]} />)}
      {rest.length > 0 && (
        <TapTip className="px-chiptag wcx-more" tip={(keys.length > 1 ? all : rest).map(line).join(', ')}><span className="px-num">+{rest.length}</span></TapTip>
      )}
    </span>
  );
}

export function WebCraps({ core, overlay, extras }: WebScreenProps) {
  const { s, send, talk, me } = core;
  const c = s.craps!;
  const t = useCrapsTable(s, c, me, send);
  const { who, y, bets, point, down } = t;
  const docked = useTalkDocked();
  // Moving the phone while something covers the table (rules, host, chat, a sheet) or while typing is not a roll.
  useShake(t.canRoll ? () => {
    const covered = (talk.open && !docked) || document.querySelector('[role="dialog"], [role="alertdialog"], .w-shell--rail-open, .w-overlay:not(:empty)');
    if (!covered && !document.activeElement?.matches('input, textarea')) t.roll();
  } : null);
  const [help, setHelp] = useState(false);
  // App on a very short phone: the felt does not fit at a size a finger can use, so hard ways and one-roll bets
  // take the place of the line bets while their tab is on. Everywhere else the whole felt is on screen.
  const compact = useCompact();
  const [feltRef, felt] = useBox<HTMLDivElement>();
  const [props, setProps] = useState(false);
  const oddsRow = point !== null && CRAPS_POINTS.some(n => bets[`come${n}`] || bets[`dc${n}`]);
  const [tight, setTight] = useState(false);
  const chipsOn = c.seats.reduce((t, z) => t + Object.keys(z.bets).length, 0);
  useLayoutEffect(() => {
    const el = feltRef.current;
    if (!el || !compact) { setTight(false); return; }
    // Try the whole felt, see whether it fits, then put back what was there.
    const was = el.className;
    el.className = 'wcx-felt';
    const main = el.querySelector('.wcx-main')!;
    const over = main.scrollHeight > main.clientHeight + 2 || el.scrollHeight > el.clientHeight + 2
      || [...el.querySelectorAll('.wcx-grid .wcx-spot-btn')].some(x => x.clientWidth < 43);
    el.className = was;
    setTight(over);
  }, [compact, felt.w, felt.h, oddsRow, chipsOn > 0]);

  const spot = (k: CrapsKey, label: string, sub?: string, cls = '') => (
    <div key={k} className={`wcx-spot ${cls} ${bets[k] ? 'mine' : ''}`}>
      <button type="button" className="wcx-spot-btn" disabled={!t.open(k)} onClick={() => t.tap(k)}
        aria-label={`${down ? 'Take down' : 'Bet on'} ${crapsName(k)}${bets[k] ? `, you have ${fmt(bets[k])}` : ''}`}>
        <span className="wcx-spot-label">{label}</span>
        {sub && <span className="wcx-spot-sub px-num">{sub}</span>}
      </button>
      {/* Odds on a number show in the tags row under it. */}
      {!cls.includes('mini') && <Tags c={c} keys={[k]} who={who} you={s.you} max={TAGS_SHOWN[k]} />}
    </div>
  );

  // Rail: players with what they have on the table, the point, the last rolls, this roll, the feed.
  const onTable = (id: string) => Object.values(c.seats.find(z => z.id === id)?.bets ?? {}).reduce((a, b) => a + b, 0);
  const lastBy: Record<string, number> = {};
  s.events.slice(-12).forEach((e, i) => { lastBy[e.who] = i; });
  const rail = (
    <>
      <ul className="wcx-players" aria-label="Players">
        {s.seats.map((x, i) => {
          const house = x.id === c.bankerId;
          const bet = onTable(x.id);
          return (
            <li key={x.id} className={`px-panel ${x.id === c.shooterId ? 'shooter' : ''}`}>
              <AvatarTile name={x.name} seat={i} size={28} house={house} />
              <span className="wcx-pname">
                <span className="px-label">{x.id === s.you ? 'You' : x.name}</span>
                <span className="wcx-ptag px-label">{house ? 'House' : x.id === c.shooterId ? 'Shooter' : bet ? `On table ${fmt(bet)}` : ''}</span>
              </span>
              <b className="px-num">{fmt(x.chips)}</b>
            </li>
          );
        })}
      </ul>
      <Inset className="wcx-status">
        <span className="px-label">{point === null ? 'Come-out roll' : 'The point'}</span>
        <b className="px-num">{point === null ? 'OFF' : point}</b>
      </Inset>
      {c.history.length > 0 && (
        <div className="wcx-strip" aria-label="Last rolls">
          {c.history.slice(-12).map((h, i) => <span key={i} className={`px-num ${h.t === 7 ? 'seven' : ''}`}>{h.t}</span>)}
        </div>
      )}
      {t.rows.length > 0 && (
        <Panel className="wcx-results">
          <h2 className="px-label">{t.done ? 'This round' : 'This roll'}</h2>
          <ResultsGrid rows={t.rows} />
        </Panel>
      )}
      <Inset className="wcx-feed">
        <h2 className="px-label">At the table</h2>
        <ol>
          {s.events.slice(-12).map((e, i) => (
            <li key={i}>
              <span>{feedLine(e, who)}</span>
              {lastBy[e.who] === i && <FeedBubble talk={talk} playerId={e.who} />}
            </li>
          ))}
        </ol>
      </Inset>
    </>
  );

  const stage = (
    <div className={`wcx-felt ${tight ? `wcx-tight ${props ? 'wcx-tight--props' : ''}` : ''}`} ref={feltRef}>
      <div className="wcx-main">
        <div className="wcx-top" aria-live="polite">
          <Dice c={c} />
          <div className="wcx-roll-text">
            <div className="wcx-roller">
              <AvatarTile name={who.full(c.shooterId)} seat={who.seat(c.shooterId)} size={32} />
              <span className="px-label">{t.rolledLine}</span>
            </div>
            {t.outcomeLine && <div className="wcx-outcome px-title">{t.outcomeLine}</div>}
            {t.done && c.ended && <div className="px-label">{c.ended}</div>}
            {!t.outcomeLine && !t.done && <div className="wcx-puckline px-label">{point === null ? 'Come-out roll · puck off' : `The point is ${point}`}</div>}
          </div>
          {tight && <Button size="sm" color="panel" className="wcx-tab" aria-pressed={props} onClick={() => setProps(v => !v)}>{props ? 'Line bets' : 'Hard ways'}</Button>}
        </div>

        <div className="wcx-points">
          {CRAPS_POINTS.map(n => (
            <div key={n} className={`wcx-point ${point === n ? 'on' : ''}`}>
              {point === n && <span className="wcx-puck" aria-label={`Point is ${n}`}>ON</span>}
              {spot(`place${n}`, `${n}`, PLACE_PAY[n], 'num')}
              {/* Odds on your come / don't come bet here: their own fixed row under the number. */}
              {point !== null && (
                <div className="wcx-point-odds">
                  {bets[`come${n}`] ? spot(`comeodds${n}`, 'Odds', ODDS_PAY[n], 'odds mini') : null}
                  {bets[`dc${n}`] ? spot(`dcodds${n}`, 'Lay', LAY_PAY[n], 'odds mini') : null}
                </div>
              )}
              <div className="wcx-point-tags">
                <Tags c={c} keys={[`come${n}`, `dc${n}`, `comeodds${n}`, `dcodds${n}`]} who={who} you={s.you} />
              </div>
            </div>
          ))}
        </div>

        <div className="wcx-row wcx-row--come">
          {spot('dontcome', "Don't come", 'bar 12', 'dont')}
          {spot('come', 'Come', '1:1', 'come')}
        </div>
        <div className="wcx-row wcx-row--field">
          {spot('field', 'Field', '2 3 4 9 10 11 12', 'field')}
        </div>
        <div className="wcx-row wcx-row--line">
          {spot('pass', 'Pass line', '1:1', 'pass')}
          {spot('passodds', 'Pass odds', point !== null ? ODDS_PAY[point] : 'after point', 'odds')}
          {spot('dontpass', "Don't pass", 'bar 12', 'dont')}
          {spot('dontodds', 'Lay odds', point !== null ? LAY_PAY[point] : 'after point', 'odds')}
        </div>
      </div>

      <div className="wcx-side">
        <h2 className="px-label">Hard ways</h2>
        <div className="wcx-grid">{HARD_WAYS.map(([k, l, p]) => spot(k, l, p, 'prop'))}</div>
        <h2 className="px-label">One roll</h2>
        <div className="wcx-grid">{ONE_ROLL.map(([k, l, p]) => spot(k, l, p, 'prop'))}</div>
      </div>

      {help && (
        <div className="wcx-help" role="dialog" aria-label="How the bets work">
          <div className="wcx-help-head">
            <h2 className="px-title">How the bets work</h2>
            <Button size="sm" color="panel" onClick={() => setHelp(false)}>Close</Button>
          </div>
          <div className="wcx-help-body">{CRAPS_HELP.map(h => <p key={h.key}><b>{h.name}:</b> {h.text}</p>)}</div>
        </div>
      )}
    </div>
  );

  // Dock: chip rack + Take down, then Roll (shooter) or the status line.
  const showChips = !t.done && !!y && t.sizes.length > 0;
  const dock = (
    <>
      {showChips && (
        <div className="wcx-rack" role="group" aria-label="Chip size">
          {t.sizes.map(v => (
            <button key={v} type="button" className={`wcx-chipbtn ${t.chip === v && !down ? 'on' : ''}`} aria-pressed={t.chip === v && !down}
              onClick={() => { t.setChip(v); t.setDown(false); }} aria-label={`Chip ${fmt(v)}`}>
              <Chip cents={v} size={40} />
              <span className="px-num">{fmt(v)}</span>
            </button>
          ))}
          <div className="wcx-down"><Switch checked={down} onChange={t.setDown} label="Take down" /></div>
        </div>
      )}
      {!t.done && y && !t.sizes.length && !Object.keys(bets).length && (
        <Button color="blue" className="wcx-dock-btn" onClick={() => send({ t: 'rebuy' })}>Rebuy {fmt(s.startingChips)}</Button>
      )}
      {t.canStop && <Button color="red" className="wcx-dock-btn" onClick={t.stop}>Stop craps</Button>}
      {t.canRoll
        ? <Button color="yellow" className="wcx-dock-btn wcx-roll" onClick={t.roll}>Roll</Button>
        : !t.canStop && <div className="w-dock-status">{t.done ? t.statusLine
          : !y ? (t.amHouse ? 'Everyone bets against your chips' : 'Watching this round')
          : c.step === 'rolling' ? `${t.shooterName} ${t.amShooter ? 'are' : 'is'} rolling…`
          : `Place your bets · ${t.shooterName} rolls`}</div>}
    </>
  );

  const banner = (
    <TurnBanner mine={t.canRoll} title={t.statusLine}
      detail={t.betting ? (t.canRoll ? 'Place your bets, then roll' : 'Bets are open') : t.done ? undefined : t.outcomeLine ?? undefined}
      deadline={t.betting ? core.deadline : undefined} total={s.turnMsTotal}
      onExtend={t.canRoll && s.canExtend ? () => send({ t: 'extend' }) : undefined} extensionsLeft={me?.extensionsLeft ?? 0} />
  );

  return (
    <WebShell game="craps" title="Craps"
      sub={<>{houseLabel(c, s.you, who)} · <span className="px-num">{fmt(c.min)}–{fmt(c.max)}</span></>}
      banner={banner}
      tools={<>
        <Button size="sm" color="panel" aria-expanded={help} aria-label="How the bets work" onClick={() => setHelp(h => !h)}>Rules</Button>
        <WebHostMenu s={s} send={send} onSettings={core.onSettings} />
        {!docked && <IconButton icon="chat" label="Chat" color="purple" badge={talk.unread} onClick={talk.toggle} />}
        <Button size="sm" color="panel" onClick={core.onLeave}>Leave</Button>
      </>}
      rail={rail} stage={stage} dock={dock}
      talk={<TableTalk talk={talk} as={useTalkAs()} />} talkOpen={talk.open} onTalkClose={() => talk.setOpen(false)}
      overlay={overlay}>
      {extras}
    </WebShell>
  );
}
