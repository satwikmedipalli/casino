import { useState } from 'react';
import type { ClientMsg, TableView } from '../../../shared/types';
import { Button } from '../../ui/Button';
import { BottomSheet } from '../../ui/Sheet';
import { isNightOver } from '../../common/nightApi';
import './host.css';

/** End the night for everyone, after the same confirm the table menu always used. */
export function endNight(send: (m: ClientMsg) => void) {
  if (confirm('End the night for everyone?')) send({ t: 'end_night', tz: new Date().getTimezoneOffset() });
}

/** End night is for a real party only: not in practice, not in the lobby, not twice. */
export const canEndNight = (s: TableView) => s.hostId === s.you && !s.practice && s.phase !== 'lobby' && !isNightOver(s);

/**
 * The host's table controls on full-screen game screens. `inline` shows Settings and End night
 * as two buttons (laptop sidebars); otherwise one "Host" button opens a sheet with both, so it
 * fits a phone header. Renders nothing for everyone but the host.
 */
export function HostControls({ s, send, onSettings, inline }: {
  s: TableView; send: (m: ClientMsg) => void; onSettings?: () => void; inline?: boolean;
}) {
  const [open, setOpen] = useState(false);
  if (s.hostId !== s.you) return null;
  const end = canEndNight(s);
  if (!end && !onSettings) return null;
  if (inline) {
    return (
      <>
        {onSettings && <Button size="sm" color="panel" onClick={onSettings}>Settings</Button>}
        {end && <Button size="sm" color="red" onClick={() => endNight(send)}>End night</Button>}
      </>
    );
  }
  return (
    <>
      <Button size="sm" color="panel" className="host-btn" aria-haspopup="dialog" onClick={() => setOpen(true)}>Host</Button>
      <BottomSheet open={open} onClose={() => setOpen(false)} title="Host">
        <div className="host-sheet">
          {onSettings && <Button block color="blue" onClick={() => { setOpen(false); onSettings(); }}>Table settings</Button>}
          {end && <Button block color="red" onClick={() => { setOpen(false); endNight(send); }}>End the night</Button>}
        </div>
      </BottomSheet>
    </>
  );
}
