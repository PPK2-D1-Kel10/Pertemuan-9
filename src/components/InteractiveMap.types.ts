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
  onSelectLocation?: (coords: { latitude: number; longitude: number }) => void;
  onRefreshLocation?: () => void;
  refreshingLocation?: boolean;
  height?: number;
};
