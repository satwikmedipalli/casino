import { HOUSE_NAME } from '../../shared/types';
import { AvatarTile } from './Avatar';
import { fmtNet } from './format';

export interface ResultRow { id: string; name: string; seat: number; net: number; house?: boolean }

/** Round results: 5 columns of avatar / name / signed net. The house always goes last. */
export function ResultsGrid({ rows, className = '' }: { rows: ResultRow[]; className?: string }) {
  const ordered = [...rows.filter((r) => !r.house), ...rows.filter((r) => r.house)];
  return (
    <ul className={`px-results ${className}`} aria-label="Results">
      {ordered.map((r) => {
        const n = fmtNet(r.net);
        return (
          <li key={r.id} className={`px-result ${r.house ? 'px-result--house' : ''}`}>
            <AvatarTile name={r.name} seat={r.seat} size={24} house={r.house} />
            <span className="px-result-name">{r.name}</span>
            {r.house && r.name !== HOUSE_NAME && <span className="px-result-tag">HOUSE</span>}
            <span className={`px-result-net px-num ${n.cls}`}>{n.text}</span>
          </li>
        );
      })}
    </ul>
  );
}
