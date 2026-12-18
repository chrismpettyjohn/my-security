import {Link, useParams} from 'wouter';
import {useStatus} from '../lib/status';
import {ago, clock} from '../lib/format';
import {useMediaUrl} from '../lib/media';
import {useRealtime} from '../lib/client';
import {CameraProblem} from '../components/CameraProblem';
import {homeApi, useCurrentHome, useHomeKey} from '../lib/home';
import type {CameraView, Clip, ClipPage} from '@security/shared';
import {useEffect, useEffectEvent, useRef, useState} from 'react';
import {CameraThumb, cameraThumbPath} from '../components/CameraThumb';
import {Button, Cell, ListSection, PageHead, Sheet, useAction, useResource} from '@ex-operato/design-kit';

const when = (iso: string) => `${new Date(iso).toLocaleDateString(undefined, {month: 'short', day: 'numeric'})} · ${clock(iso)}`;

function ClipPlayer(p: {clip: Clip | null; onClose: () => void}) {
  const media = useMediaUrl(p.clip ? `/cameras/clips/${p.clip.id}/video` : null);
  return (
    <Sheet open={!!p.clip} onClose={p.onClose} title={p.clip ? when(p.clip.createdAt) : ''} width={720}>
      {media.url ? (
        <video className="clip-video" src={media.url} controls autoPlay playsInline />
      ) : (
        <div className="clip-video thumb-empty">{media.error ?? 'Loading clip…'}</div>
      )}
    </Sheet>
  );
}

function Clips(p: {cameraId: string}) {
  const home = useCurrentHome(s => s.home);
  const [clips, setClips] = useState<Clip[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [playing, setPlaying] = useState<Clip | null>(null);
  const {busy, error, run} = useAction();
  const latest = useRef(0);

  const load = (cursor: string | null) =>
    run(async () => {
      const mine = ++latest.current;
      const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
      const result = await homeApi<ClipPage>(`/cameras/${p.cameraId}/clips${query}`);
      if (mine !== latest.current) return;
      setClips(prev => (cursor ? [...prev, ...result.clips] : result.clips));
      setNext(result.next);
    });

  const reload = useEffectEvent(() => void load(null));
  useEffect(() => reload(), [home, p.cameraId]);

  return (
    <>
      <h2 className="cameras-heading">Recent clips</h2>
      {error && <p className="dk-error">{error}</p>}
      {clips.length > 0 ? (
        <ListSection>
          {clips.map(c => (
            <Cell
              key={c.id}
              lead={<CameraThumb path={c.hasThumbnail ? `/cameras/clips/${c.id}/thumbnail` : null} alt="" className="clip-thumb" />}
              title={when(c.createdAt)}
              detail={ago(c.createdAt)}
              chevron
              onClick={() => setPlaying(c)}
            />
          ))}
        </ListSection>
      ) : (
        <p className="cameras-empty">{busy ? 'Loading clips…' : error ? '' : next ? 'No clips found yet.' : 'No clips in the last 30 days.'}</p>
      )}
      {next && (
        <Button variant="gray" className="more-btn" disabled={busy} onClick={() => void load(next)}>
          {busy ? 'Loading…' : clips.length ? 'Load more' : 'Search older clips'}
        </Button>
      )}
      <ClipPlayer clip={playing} onClose={() => setPlaying(null)} />
    </>
  );
}

export default function CameraDetail() {
  const {id} = useParams<{id: string}>();
  const {data: status} = useStatus();
  const key = useHomeKey();
  const camera = useResource(key && id ? `${key}:${id}` : null, () => homeApi<CameraView>(`/cameras/${id}`));
  useRealtime('status', e => {
    if (!e.home || e.home === useCurrentHome.getState().home) void camera.refetch();
  });
  const c = camera.data;
  const problem = status && <CameraProblem status={status} />;
  const ready = status?.blink.status !== 'unlinked' && status?.bridge?.online;

  return (
    <div>
      <Link href="/cameras" className="back-link">
        ← Cameras
      </Link>
      <PageHead
        title={c?.name ?? (camera.error ? 'Camera' : '')}
        sub={c ? [c.networkName, c.thumbnailAt && `Snapshot ${ago(c.thumbnailAt)}`].filter(Boolean).join(' · ') : undefined}
      />
      {problem && <div className="status-line">{problem}</div>}
      {camera.error !== undefined && camera.error !== null && (
        <p className="dk-error">{camera.error instanceof Error ? camera.error.message : 'Could not load this camera'}</p>
      )}
      {c && <CameraThumb path={cameraThumbPath(c)} alt={c.name} className="camera-hero" />}
      {c && ready && <Clips cameraId={c.id} />}
    </div>
  );
}
