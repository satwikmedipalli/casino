// Web setup modal for the house games (Blackjack, Baccarat, Craps): options in columns side by side
// so everything fits a 1280x650 window, Back + Deal pinned in the footer.
import type { ReactNode } from 'react';
import { BAC_SIDE_GROUPS, BAC_VARIANTS, BJ_SIDES, BJ_VARIANTS } from '../../../shared/types';
import type { BacSideGroup, BJSide, ClientMsg, TableView } from '../../../shared/types';
import { useBaccaratSetup, useBlackjackSetup, useCrapsSetup, type House } from '../../common/lobby';
import { Button } from '../../ui/Button';
import { Segmented, Switch } from '../../ui/Switch';
import { Block, LobbyModal, OptionList, WebMoneyField } from './lobbyKit';

export interface WebSetupProps {
  game: House;
  s: TableView;
  send: (m: ClientMsg) => void;
  myChips: number;
  back: () => void;
  error?: string | null;
  botHouse: boolean;
  setBotHouse: (v: boolean) => void;
}

export function WebSetup(p: WebSetupProps) {
  if (p.game === 'blackjack') return <BlackjackSetup {...p} />;
  if (p.game === 'baccarat') return <BaccaratSetup {...p} />;
  return <CrapsSetup {...p} />;
}

/** Limits + (practice only) who is the house: the last column of every setup. */
function LimitsBlock({ p, min, max, setMin, setMax, note }: {
  p: WebSetupProps; min: string; max: string; setMin: (v: string) => void; setMax: (v: string) => void; note?: string;
}) {
  return (
    <Block title="Table limits">
      <div className="wl-pair">
        <WebMoneyField label="Min bet" value={min} onChange={setMin} />
        <WebMoneyField label="Max bet" value={max} onChange={setMax} />
      </div>
      {p.s.practice && <>
        <span className="px-label">{p.game === 'blackjack' ? 'Bank' : 'House'}</span>
        <Segmented label="House" value={p.botHouse ? 'bot' : 'you'} onChange={v => p.setBotHouse(v === 'bot')}
          options={[{ value: 'you', label: 'You' }, { value: 'bot', label: 'A bot' }]} />
      </>}
      {note && <p className="wl-note">{note}</p>}
    </Block>
  );
}

function Frame({ p, title, intro, problem, deal, children, cols }: {
  p: WebSetupProps; title: string; intro: string; problem: string | null; deal: () => void; children: ReactNode; cols: number;
}) {
  return (
    <LobbyModal title={title} sub={intro} onClose={p.back} label={`${title} setup`} foot={<>
      {(problem || p.error) ? <p className="wl-problem" role="alert">{problem ?? p.error}</p> : <span className="wl-foot-fill" />}
      <Button color="panel" onClick={p.back}>Back</Button>
      <Button color="blue" className="wl-deal" disabled={!!problem} onClick={deal}>Deal</Button>
    </>}>
      <div className={`wl-cols wl-cols--${cols}`}>{children}</div>
    </LobbyModal>
  );
}

function BlackjackSetup(p: WebSetupProps) {
  const x = useBlackjackSetup(p.s, p.send, p.myChips, p.botHouse);
  const { rules, set } = x;
  const yesNo = [{ value: 'y', label: 'Yes' }, { value: 'n', label: 'No' }];
  return (
    <Frame p={p} title="Blackjack" intro={x.intro} problem={x.problem} deal={x.deal} cols={4}>
      <Block title="Variation">
        <OptionList label="Variation" value={rules.variant} onChange={x.setVariant} options={BJ_VARIANTS.map(v => ({ value: v.id, label: v.name }))} />
        <p className="wl-note">{BJ_VARIANTS.find(v => v.id === rules.variant)!.blurb}</p>
      </Block>
      <Block title="Table rules">
        <span className="px-label">Decks</span>
        <Segmented label="Decks" value={rules.decks} onChange={d => set({ decks: d })} options={[2, 4, 6, 8].map(d => ({ value: d, label: `${d}` }))} />
        <span className="px-label">Bank on soft 17</span>
        <Segmented label="Bank on soft 17" value={rules.h17 ? 'hit' : 'stand'} onChange={v => set({ h17: v === 'hit' })}
          options={[{ value: 'stand', label: 'Stands' }, { value: 'hit', label: 'Hits' }]} />
        <span className="px-label">Double after split</span>
        <Segmented label="Double after split" value={rules.das ? 'y' : 'n'} onChange={v => set({ das: v === 'y' })} options={yesNo} />
        {!x.freebet && <>
          <span className="px-label">Surrender</span>
          <Segmented label="Surrender" value={rules.surrender ? 'y' : 'n'} onChange={v => set({ surrender: v === 'y' })} options={yesNo} />
        </>}
      </Block>
      <Block title="Side bets">
        {BJ_SIDES.map(sd => (
          <div key={sd.id} className="wl-side">
            <Switch label={sd.name} checked={rules.sides[sd.id]} onChange={v => set({ sides: { ...rules.sides, [sd.id]: v } as Record<BJSide, boolean> })} />
            <small className="wl-hint">{sd.blurb} · {sd.pays}</small>
          </div>
        ))}
      </Block>
      <LimitsBlock p={p} min={x.min} max={x.max} setMin={x.setMin} setMax={x.setMax} note={x.note} />
    </Frame>
  );
}

function BaccaratSetup(p: WebSetupProps) {
  const x = useBaccaratSetup(p.s, p.send, p.myChips, p.botHouse);
  const { rules, setRules } = x;
  return (
    <Frame p={p} title="Baccarat" intro={x.intro} problem={x.problem} deal={x.deal} cols={3}>
      <Block title="Variation">
        <OptionList label="Variation" value={rules.variant} onChange={v => setRules(r => ({ ...r, variant: v }))}
          options={BAC_VARIANTS.map(v => ({ value: v.id, label: v.name }))} />
        <p className="wl-note">{BAC_VARIANTS.find(v => v.id === rules.variant)!.blurb}</p>
      </Block>
      <Block title="Speed and side bets">
        <Segmented label="Speed" value={rules.mini ? 'mini' : 'normal'} onChange={v => setRules(r => ({ ...r, mini: v === 'mini' }))}
          options={[{ value: 'normal', label: 'Normal' }, { value: 'mini', label: 'Mini (fast)' }]} />
        {BAC_SIDE_GROUPS.map(g => (
          <div key={g.id} className="wl-side">
            <Switch label={g.name} checked={rules.sides[g.id]}
              onChange={v => setRules(r => ({ ...r, sides: { ...r.sides, [g.id]: v } as Record<BacSideGroup, boolean> }))} />
            <small className="wl-hint">{g.blurb}</small>
          </div>
        ))}
      </Block>
      <LimitsBlock p={p} min={x.min} max={x.max} setMin={x.setMin} setMax={x.setMax} />
    </Frame>
  );
}

function CrapsSetup(p: WebSetupProps) {
  const x = useCrapsSetup(p.s, p.send, p.myChips, p.botHouse);
  return (
    <Frame p={p} title="Craps" intro={x.intro} problem={x.problem} deal={x.deal} cols={2}>
      <Block title="How the table runs">
        <p className="wl-note wl-note--big">{x.note}</p>
      </Block>
      <LimitsBlock p={p} min={x.min} max={x.max} setMin={x.setMin} setMax={x.setMax} />
    </Frame>
  );
}
