export interface CameraView {
  id: string;
  name: string;
  networkName: string | null;
  hasThumbnail: boolean;
  thumbnailAt: string | null;
  battery: string | null;
}

export interface Clip {
  id: string;
  createdAt: string;
  hasThumbnail: boolean;
}

export interface ClipPage {
  clips: Clip[];
  next: string | null;
}
