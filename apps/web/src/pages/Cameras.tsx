import {Link} from 'wouter';
import {useState} from 'react';
import {ago} from '../lib/format';
import {useStatus} from '../lib/status';
import {useRealtime} from '../lib/client';
import type {CameraView} from '@security/shared';
import {CameraProblem} from '../components/CameraProblem';
import {homeApi, useCurrentHome, useHomeKey} from '../lib/home';
import {CameraThumb, cameraThumbPath} from '../components/CameraThumb';
import {PageHead, Segmented, useResource} from '@ex-operato/design-kit';

const ALL = 'all';

function CameraCard({camera: c}: {camera: CameraView}) {
  const detail = [c.networkName, c.battery && c.battery !== 'ok' ? `Battery ${c.battery}` : null].filter(Boolean).join(' · ');
  return (
    <Link href={`/cameras/${c.id}`} className="camera-card">
      <CameraThumb path={cameraThumbPath(c)} alt={c.name} className="camera-thumb" />
      <div className="camera-meta">
        <div className="camera-name">{c.name}</div>
        <div className="camera-detail">
          {detail && `${detail} · `}
          {c.thumbnailAt ? ago(c.thumbnailAt) : 'No snapshot yet'}
        </div>
      </div>
    </Link>
  );
}

export default function Cameras() {
  const {data: status} = useStatus();
  const cameras = useResource(useHomeKey(), () => homeApi<CameraView[]>('/cameras'));
  const [zone, setZone] = useState(ALL);
  useRealtime('status', e => {
    if (!e.home || e.home === useCurrentHome.getState().home) void cameras.refetch();
  });
  const problem = status && <CameraProblem status={status} />;
  const linked = status?.blink.status !== 'unlinked';
  const list = cameras.data ?? [];
  const zones = [...new Set(list.map(c => c.networkName).filter((z): z is string => !!z))].sort();
  const active = zones.includes(zone) ? zone : ALL;
  const shown = active === ALL ? list : list.filter(c => c.networkName === active);

  return (
    <div>
      <PageHead title="Cameras" />
      {problem && <div className="status-line">{problem}</div>}
      {zones.length > 1 && (
        <div className="camera-filter">
          <Segmented
            label="Zone"
            value={active}
            options={[{value: ALL, label: 'All'}, ...zones.map(z => ({value: z, label: z}))]}
            onChange={setZone}
          />
        </div>
      )}
      {shown.length > 0 ? (
        <div className="camera-grid">
          {shown.map(c => (
            <CameraCard key={c.id} camera={c} />
          ))}
        </div>
      ) : (
        linked && <p className="cameras-empty">{cameras.loading ? 'Loading cameras…' : 'No cameras reported by Blink yet.'}</p>
      )}
    </div>
  );
}
