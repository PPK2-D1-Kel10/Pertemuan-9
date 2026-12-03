export type MapLayerMode = 'standard' | 'satellite';

export type InteractiveMapProps = {
  labLatitude?: number | null;
  labLongitude?: number | null;
  labName?: string;
  radiusMeters?: number;
  userLatitude?: number | null;
  userLongitude?: number | null;
  accuracyMeters?: number | null;
  distanceMeters?: number | null;
  isWithinRadius?: boolean | null;
  selectable?: boolean;
  defaultLayer?: MapLayerMode;
  onSelectLocation?: (coords: { latitude: number; longitude: number }) => void;
  onRefreshLocation?: () => void;
  refreshingLocation?: boolean;
  height?: number;
  isDemo?: boolean;
};
