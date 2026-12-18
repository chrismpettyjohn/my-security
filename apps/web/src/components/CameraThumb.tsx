import {useMediaUrl} from '../lib/media';

export function CameraThumb(p: {path: string | null; alt: string; className: string}) {
  const media = useMediaUrl(p.path);
  if (media.url) return <img className={p.className} src={media.url} alt={p.alt} />;
  return (
    <div className={`${p.className} thumb-empty`} title={media.error ?? undefined}>
      {media.loading ? 'Loading…' : media.error ? 'Unavailable' : 'No preview'}
    </div>
  );
}

export const cameraThumbPath = (c: {id: string; hasThumbnail: boolean; thumbnailAt: string | null}) =>
  c.hasThumbnail ? `/cameras/${c.id}/thumbnail?t=${encodeURIComponent(c.thumbnailAt ?? '')}` : null;
