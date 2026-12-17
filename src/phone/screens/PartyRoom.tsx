import { gameName } from '../../common/lobby';
import { useEffect, useRef, useState } from 'react';
import { fmt } from '../../../shared/types';
import type { ClientMsg, TableView } from '../../../shared/types';
import { shareTable } from '../../util';
import { AvatarTile } from '../../ui/Avatar';
import { Button, IconButton } from '../../ui/Button';
import { Panel } from '../../ui/Panel';
import { BottomSheet } from '../../ui/Sheet';
import { Credits, Page } from './Page';
import { SettingsSheet } from './SettingsSheet';
import './party.css';

const MAX_PLAYERS = 9;

export function PartyRoom({ s, send, toast }: { s: TableView; send: (m: ClientMsg) => void; toast: (m: string) => void }) {
  const isHost = s.hostId === s.you;
  const host = s.seats.find(x => x.id === s.hostId);
  const ready = s.seats.filter(x => x.chips > 0).length >= 2;
  const [renaming, setRenaming] = useState(false);
  const [draft, setDraft] = useState(s.roomName);
  const [settings, setSettings] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (renaming) input.current?.focus(); }, [renaming]);

  const commitName = () => {
    const n = draft.trim().slice(0, 24);
    setRenaming(false);
    if (n && n !== s.roomName) send({ t: 'rename', name: n });
  };
  const timer = `${s.settings.turnSecs}s`;
  const strip = (
    <>
      <span>{fmt(s.settings.startingChips)} chips · blinds {fmt(s.limits.bb / 2)}/{fmt(s.limits.bb)} · {timer}</span>
      {s.settings.secretBets.on && <span className="px-label">Secret bets on</span>}
      {s.settings.oneGame && <span className="px-label">One game: {gameName(s.settings.oneGame)}</span>}
      {isHost && <span className="pr-edit">TAP TO CHANGE</span>}
    </>
  );

  return (
    <Page overlay label="Party room" foot={isHost
      ? <Button color="blue" block disabled={!ready} onClick={() => send({ t: 'start' })}>{ready ? 'Deal the first hand' : 'Need 2 players'}</Button>
      : undefined}>
      <div className="pr-top">
        <IconButton icon="back" label="Leave the party" onClick={() => setLeaving(true)} />
        <div className="pr-name">
          {renaming ? (
            <input ref={input} className="px-inset" aria-label="Room name" value={draft} maxLength={24}
              onChange={e => setDraft(e.target.value)} onBlur={commitName}
              onKeyDown={e => { if (e.key === 'Enter') commitName(); if (e.key === 'Escape') { setDraft(s.roomName); setRenaming(false); } }} />
          ) : isHost ? (
            <button className="pr-rename" aria-label={`Room name ${s.roomName}. Tap to rename`} onClick={() => { setDraft(s.roomName); setRenaming(true); }}>{s.roomName}</button>
          ) : <h1>{s.roomName}</h1>}
          <div className="pr-who">{isHost ? "You're the host" : `Hosted by ${host?.name ?? '…'}`}</div>
        </div>
      </div>

      <Panel>
        <div className="px-label" style={{ textAlign: 'center', marginBottom: 8 }}>Party code</div>
        <div className="pr-codes" aria-label={`Party code ${s.code.split('').join(' ')}`} role="img">
          {s.code.split('').map((ch, i) => <span key={i} className="pr-tile" aria-hidden="true">{ch}</span>)}
        </div>
        <div style={{ marginTop: 12 }}>
          <Button color="orange" block icon="chat" onClick={() => shareTable(s.code, toast)}>Send invite link</Button>
        </div>
      </Panel>

      <Panel>
        <div className="pr-head">
          <span className="px-label">At the table</span>
          <span className="px-label">{s.seats.length} of {MAX_PLAYERS}</span>
        </div>
        <ul className="pr-list">
          {s.seats.map((x, i) => (
            <li key={x.id}>
              <AvatarTile name={x.name} seat={i} size={32} />
              <span className="pr-pname">{x.id === s.you ? `${x.name} (you)` : x.name}</span>
              {x.id === s.hostId && <span className="pr-tag host">host</span>}
              {!x.connected && <span className="pr-tag">away</span>}
              {x.sittingOut && <span className="pr-tag">joins next round</span>}
              <span className="pr-chips">{fmt(x.chips)}</span>
            </li>
          ))}
          {s.seats.length < 2 && <li className="pr-waiting">Waiting for more…</li>}
        </ul>
      </Panel>

      {isHost
        ? <button className="pr-strip" onClick={() => setSettings(true)} aria-label="Open settings">{strip}</button>
        : <div className="pr-strip">{strip}</div>}

      {!isHost && <p className="m2-muted m2-center">Waiting for the host to deal…</p>}

      <Credits />

      {isHost && <SettingsSheet s={s} send={send} open={settings} onClose={() => setSettings(false)} />}
      <BottomSheet open={leaving} onClose={() => setLeaving(false)} title="Leave the party?">
        <p className="m2-muted">You can rejoin with the code.</p>
        <div className="pr-confirm-row">
          <Button color="panel" onClick={() => setLeaving(false)}>Stay</Button>
          <Button color="red" onClick={() => { setLeaving(false); send({ t: 'leave' }); }}>Leave</Button>
        </div>
      </BottomSheet>
    </Page>
  );
}
