// Web party room: code + invite (left), the 3x3 table of seats (centre), table settings + Deal (right).
import { useEffect, useRef, useState } from 'react';
import { fmt, GAMES } from '../../../shared/types';
import { MAX_PLAYERS } from '../../common/lobby';
import { shareTable } from '../../util';
import { AvatarTile } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { CLICK } from '../../common/formFactor';
import { WebPage } from '../WebPage';
import type { WebScreenProps } from '../types';
import { WebSettings } from './Overlays';
import { LobbyModal, useViewport } from './lobbyKit';
import { LeagueLobby } from './LeagueLobby';

const JOIN_STEPS = ['Open the invite link, or type the code on the front page', 'Pick a name and Join', 'The host deals once 2 or more are in'];

export function WebParty({ core, poker, overlay, extras }: WebScreenProps) {
  const { s, send, toast } = core;
  const isHost = s.hostId === s.you;
  const host = s.seats.find(x => x.id === s.hostId);
  const ready = s.seats.filter(x => x.chips > 0).length >= 2;
  const [renaming, setRenaming] = useState(false);
  const [draft, setDraft] = useState(s.roomName);
  const [settings, setSettings] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (renaming) input.current?.focus(); }, [renaming]);
  const { h } = useViewport();
  const avatar = Math.round(Math.max(36, Math.min(64, h * 0.06)));

  const commitName = () => {
    const n = draft.trim().slice(0, 24);
    setRenaming(false);
    if (n && n !== s.roomName) send({ t: 'rename', name: n });
  };
  const empty = Math.max(0, MAX_PLAYERS - s.seats.length);
  const rows: [string, string][] = [
    ['Starting chips', fmt(s.settings.startingChips)],
    ['Blinds', `${fmt(s.limits.bb / 2)} / ${fmt(s.limits.bb)}`],
    ['Turn timer', `${s.settings.turnSecs}s`],
    ['Secret bets', s.settings.secretBets.on ? 'On' : 'Off'],
    ['Game', s.tournament ? 'Poker only' : s.settings.oneGame ? GAMES.find(g => g.id === s.settings.oneGame)?.name ?? 'One game' : "Dealer's choice"],
    ...(s.tournament ? [['Tournament', `${s.tournament.levelMins} min`] as [string, string]] : []),
  ];

  const top = (
    <>
      <div className="wp-room">
        {renaming ? (
          <input ref={input} className="px-inset wp-room-input" aria-label="Room name" value={draft} maxLength={24}
            onChange={e => setDraft(e.target.value)} onBlur={commitName}
            onKeyDown={e => { if (e.key === 'Enter') commitName(); if (e.key === 'Escape') { setDraft(s.roomName); setRenaming(false); } }} />
        ) : isHost ? (
          <button className="wp-room-name wp-room-btn" aria-label={`Room name ${s.roomName}. ${CLICK} to rename`} onClick={() => { setDraft(s.roomName); setRenaming(true); }}>
            {s.roomName}<span className="wp-room-edit">Rename</span>
          </button>
        ) : <span className="wp-room-name">{s.roomName}</span>}
      </div>
      <Button size="sm" color="panel" onClick={() => setLeaving(true)}>Leave</Button>
    </>
  );

  return (
    <>
      <WebPage label="Party room" right={top}>
        <div className="wp">
          <section className="wp-invite px-panel" aria-label="Invite">
            <span className="px-label">Friends join with this code</span>
            <div className="wp-codes" aria-label={`Party code ${s.code.split('').join(' ')}`} role="img">
              {s.code.split('').map((ch, i) => <span key={i} className="wp-tile" aria-hidden="true">{ch}</span>)}
            </div>
            <Button color="orange" block icon="chat" onClick={() => shareTable(s.code, toast)}>Send invite link</Button>
            <p className="wp-who">{isHost ? "You're the host" : `Hosted by ${host?.name ?? '…'}`}</p>
            <ol className="wp-steps" aria-label="How friends join">
              {JOIN_STEPS.map((t, i) => <li key={t} className="wh-step"><span className="wh-step-n" aria-hidden="true">{i + 1}</span>{t}</li>)}
            </ol>
          </section>

          <section className="wp-table px-panel" aria-label="At the table">
            <div className="wp-head">
              <span className="px-label">At the table</span>
              <span className="px-label">{s.seats.length} of {MAX_PLAYERS}</span>
            </div>
            <ul className="wp-seats">
              {s.seats.map((x, i) => (
                <li key={x.id} className={`wp-seat ${x.id === s.you ? 'wp-seat--you' : ''}`}>
                  <AvatarTile name={x.name} seat={i} size={avatar} />
                  <div className="wp-seat-text">
                    <span className="wp-seat-name">{x.id === s.you ? `${x.name} (you)` : x.name}</span>
                    <span className="wp-seat-chips">{fmt(x.chips)}</span>
                    <span className="wp-seat-tags">
                      {x.id === s.hostId && <span className="wp-tag wp-tag--host">Host</span>}
                      {!x.connected && <span className="wp-tag">Away</span>}
                      {x.sittingOut && <span className="wp-tag">Joins next round</span>}
                    </span>
                  </div>
                </li>
              ))}
              {Array.from({ length: empty }, (_, i) => <li key={`e${i}`} className="wp-seat wp-seat--empty">Waiting…</li>)}
            </ul>
          </section>

          <section className="wp-settings px-panel" aria-label="Table settings">
            <span className="px-label">Table settings</span>
            <div className="wp-scroll">
              <dl className="wp-rows">
                {rows.map(([k, v]) => <div key={k} className="wp-row"><dt>{k}</dt><dd>{v}</dd></div>)}
              </dl>
              {!s.practice && <LeagueLobby s={s} send={send} poker={poker} />}
            </div>
            <div className="wp-go">
              {isHost && <Button color="panel" block onClick={() => setSettings(true)}>Change settings</Button>}
              {isHost
                ? <Button color="blue" block disabled={!ready} onClick={() => send({ t: 'start' })}>{ready ? 'Deal the first hand' : 'Need 2 players'}</Button>
                : <p className="wp-wait" role="status">Waiting for the host to deal…</p>}
            </div>
          </section>
        </div>
        {leaving && (
          <LobbyModal size="sm" title="Leave the party?" sub="You can rejoin with the code." onClose={() => setLeaving(false)} foot={<>
            <Button color="panel" onClick={() => setLeaving(false)}>Stay</Button>
            <Button color="red" block onClick={() => { setLeaving(false); send({ t: 'leave' }); }}>Leave</Button>
          </>} />
        )}
      </WebPage>
      {isHost && <WebSettings s={s} send={send} open={settings} onClose={() => setSettings(false)} />}
      {overlay}
      {extras}
    </>
  );
}
