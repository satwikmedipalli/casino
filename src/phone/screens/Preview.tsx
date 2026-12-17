import { useState, type ReactNode } from 'react';
import type { Card } from '../../../shared/types';
import { AvatarTile } from '../../ui/Avatar';
import { Button, IconButton, type ButtonColor } from '../../ui/Button';
import { CardBack, CardView, FlipCard, MiniCard } from '../../ui/Card';
import { Chip, ChipStack, ChipTag } from '../../ui/Chip';
import { CountdownBar, Timer } from '../../ui/Countdown';
import { fmtNet } from '../../ui/format';
import { GameHeader } from '../../ui/GameHeader';
import { Icon, ICON_NAMES, REACT_KINDS, ReactionTile, type IconName } from '../../ui/Icon';
import { useReducedMotion } from '../../ui/motion';
import { Inset, Panel } from '../../ui/Panel';
import { ResultsGrid } from '../../ui/ResultsGrid';
import { BottomSheet } from '../../ui/Sheet';
import { SpeechBubble } from '../../ui/SpeechBubble';
import { Segmented, Switch } from '../../ui/Switch';
import { Swirl, type SwirlGame } from '../../ui/Swirl';
import { TurnBanner } from '../../ui/TurnBanner';
import './preview.css';

const COLORS: ButtonColor[] = ['blue', 'orange', 'red', 'yellow', 'purple', 'panel'];
const NAMES = ['Satwik', 'Priya', 'Arjun', 'Maya', 'Leo', 'Nina', 'Omar', 'Zoe', 'Kai'];
const FACES: Card[] = ['As', 'Kh', 'Qd', 'Jc', 'Ts', '7h', '2c'];
const SWIRLS: SwirlGame[] = ['lobby', 'bj', 'bac', 'craps', 'win'];
const DENOMS = [10, 40, 100, 200, 500];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="pv-section">
      <h2 className="px-label pv-h">{title}</h2>
      <Panel className="pv-box">{children}</Panel>
    </section>
  );
}

/** Design-system preview at /preview. Not linked from the app. `?sheet=1` opens the sheet on load. */
export function Preview() {
  const [sheet, setSheet] = useState(() => new URLSearchParams(location.search).has('sheet'));
  const [mute, setMute] = useState(false);
  const [secret, setSecret] = useState(true);
  const [timer, setTimer] = useState<number>(30);
  const [flipped, setFlipped] = useState(true);
  const [roll, setRoll] = useState(0);
  const [pop, setPop] = useState(0);
  const [deadline] = useState(() => Date.now() + 24_000);
  const [later] = useState(() => Date.now() + 4_000);
  const reduced = useReducedMotion();
  const die = (`die-${(roll % 6) + 1}`) as IconName;

  return (
    <Swirl game="lobby">
      <main className="pv">
        <GameHeader title="Arcade kit" subtitle={`Design system · reduced motion ${reduced ? 'on' : 'off'}`}
          onBack={() => history.back()} onChat={() => setSheet(true)} unread={3} onReact={() => setPop((n) => n + 1)} />

        <Section title="Panel / Inset">
          <div className="pv-row">
            <Panel className="pv-grow"><span className="px-label">Panel label</span><div>Body text in VT323</div></Panel>
            <Inset className="pv-grow"><span className="px-label">Inset label</span><div className="px-num">12.40</div></Inset>
          </div>
          <label className="pv-field">
            <span className="px-label">Your name</span>
            <input className="px-inset" placeholder="Type a name" maxLength={24} />
          </label>
        </Section>

        <Section title="Buttons">
          <div className="pv-grid3">
            {COLORS.map((c) => <Button key={c} color={c}>{c}</Button>)}
          </div>
          <div className="pv-grid3">
            {COLORS.map((c) => <Button key={c} color={c} className="is-pressed">Pressed</Button>)}
          </div>
          <div className="pv-row">
            <Button disabled className="pv-grow">Disabled</Button>
            <Button size="sm" color="orange" icon="fire">Small</Button>
            <IconButton icon="chat" label="Chat" color="purple" badge={4} />
            <IconButton icon="smiley" label="React" color="orange" />
            <IconButton icon="close" label="Close" />
          </div>
          <Button block color="blue" icon="spade">Deal the first hand</Button>
        </Section>

        <Section title="Cards">
          <div className="pv-row pv-cards">
            {FACES.map((c, i) => <CardView key={c} card={c} width={52} ring={i < 2} />)}
          </div>
          <div className="pv-row pv-cards">
            <CardView card="Ah" width={78} ring />
            <CardView card="Qs" width={78} wild />
            <CardBack width={78} />
            <CardBack width={52} tilt seed="b2" />
            <button type="button" className="pv-plain" onClick={() => setFlipped((f) => !f)} aria-label="Flip card">
              <FlipCard card="Kd" up={flipped} width={52} />
            </button>
          </div>
          <div className="pv-row">
            <span className="px-label">Mini</span>
            {FACES.slice(0, 5).map((c) => <MiniCard key={c} card={c} />)}
            <MiniCard card={null} />
          </div>
        </Section>

        <Section title="Chips">
          <div className="pv-row">
            {DENOMS.map((d) => (
              <span key={d} className="pv-chip">
                <Chip cents={d} size={32} label={`${(d / 100).toFixed(2)} chip`} />
                <span className="px-num">{(d / 100).toFixed(2)}</span>
              </span>
            ))}
          </div>
          <div className="pv-row pv-stacks">
            <ChipStack amount={60} className="static" />
            <ChipStack amount={480} className="static" />
            <ChipStack amount={1290} label="Pot" className="static" />
          </div>
          <div className="pv-row">
            <ChipTag name="Priya" seat={1} amount={40} />
            <ChipTag name="Maya" seat={3} amount={200} />
            <ChipTag name="Kai" seat={8} amount={500} />
          </div>
        </Section>

        <Section title="Avatars 16 / 24 / 40">
          {[16, 24, 40].map((size) => (
            <div key={size} className="pv-row">
              {NAMES.map((n, seat) => <AvatarTile key={n} name={n} seat={seat} size={size} />)}
            </div>
          ))}
          <div className="pv-row"><AvatarTile name="Bank" seat={0} size={40} house /><span className="px-label">House marker</span></div>
        </Section>

        <Section title="Speech bubbles">
          <div className="pv-row pv-bubbles">
            <SpeechBubble>Nice hand</SpeechBubble>
            <SpeechBubble tail="left">All in?</SpeechBubble>
            <SpeechBubble tail="right">Hurry up</SpeechBubble>
            <SpeechBubble tail="none">GG</SpeechBubble>
          </div>
        </Section>

        <Section title="Turn banner">
          <TurnBanner mine title="Your turn" detail="Call 0.20 or fold" deadline={deadline} total={30_000}
            onExtend={() => undefined} extensionsLeft={5} />
          <TurnBanner mine={false} title="Priya is thinking" detail="Pot 1.20" deadline={later} total={30_000} />
          <TurnBanner mine title="Out of extensions" deadline={deadline} total={30_000} onExtend={() => undefined} extensionsLeft={0} />
        </Section>

        <Section title="Countdown">
          <CountdownBar deadline={deadline} total={30_000} />
          <div className="pv-row"><Timer deadline={deadline} /><span className="px-label">m:ss</span></div>
        </Section>

        <Section title="Switch / Segmented">
          <Switch label="Mute" checked={mute} onChange={setMute} />
          <Switch label="Secret bets" checked={secret} onChange={setSecret} />
          <Segmented label="Turn timer" value={timer} onChange={setTimer}
            options={[20, 30, 45, 60].map((v) => ({ value: v, label: `${v}s` }))} />
        </Section>

        <Section title="Results">
          <ResultsGrid rows={[
            { id: 'h', name: 'Omar', seat: 6, net: -340, house: true },
            { id: 'a', name: 'Satwik', seat: 0, net: 120 },
            { id: 'b', name: 'Priya', seat: 1, net: -60 },
            { id: 'c', name: 'Arjun', seat: 2, net: 0 },
            { id: 'd', name: 'Maya', seat: 3, net: 280 },
          ]} />
        </Section>

        <Section title="Icons 1x / 2x / 3x">
          {[1, 2, 3].map((s) => (
            <div key={s} className="pv-row pv-icons">
              {ICON_NAMES.filter((n) => !n.startsWith('react-')).map((n) => <Icon key={n} name={n} scale={s} label={n} />)}
            </div>
          ))}
        </Section>

        <Section title="Reactions">
          <div className="pv-react">
            {REACT_KINDS.map((k) => <ReactionTile key={k} kind={k} onClick={() => setPop((n) => n + 1)} />)}
          </div>
          <div className="pv-row">
            <span className="px-label">Pop</span>
            <ReactionTile key={`pop-${pop}`} kind={REACT_KINDS[pop % 8]} pop scale={3} />
            <span className="px-label">Dice</span>
            <span key={`roll-${roll}`} className="px-tumble pv-die"><Icon name={die} scale={4} label={`Die ${(roll % 6) + 1}`} /></span>
            <Button size="sm" color="orange" onClick={() => setRoll((r) => r + 1 + Math.floor(Math.random() * 5))}>Roll</Button>
          </div>
        </Section>

        <Section title="Swirls">
          <div className="pv-swirls">
            {SWIRLS.map((g) => (
              <Swirl key={g} game={g} fixed={false} className="pv-swirl">
                <span className="px-label pv-swirl-label">{g}</span>
              </Swirl>
            ))}
          </div>
        </Section>

        <Section title="Net format">
          <div className="pv-row">
            {[120, -60, 0].map((n) => { const f = fmtNet(n); return <span key={n} className={`px-num pv-net ${f.cls}`}>{f.text}</span>; })}
          </div>
        </Section>

        <Button block color="purple" icon="chat" onClick={() => setSheet(true)}>Open sheet</Button>
      </main>

      <BottomSheet open={sheet} onClose={() => setSheet(false)} title="Table talk">
        <Switch label="Mute" checked={mute} onChange={setMute} />
        <div className="pv-react pv-gap">
          {REACT_KINDS.map((k) => <ReactionTile key={k} kind={k} onClick={() => setSheet(false)} />)}
        </div>
        <div className="pv-row pv-gap"><SpeechBubble tail="left">Hand 13 · Priya won 3.20 with two pair</SpeechBubble></div>
        <div className="pv-row pv-gap">
          <input className="px-inset pv-grow" placeholder="Say something" maxLength={120} aria-label="Message" />
          <Button size="sm">Send</Button>
        </div>
      </BottomSheet>
    </Swirl>
  );
}
