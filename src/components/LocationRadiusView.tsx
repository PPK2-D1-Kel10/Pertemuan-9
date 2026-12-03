import { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { academicTheme } from '@/styles/theme';

type LocationRadiusViewProps = {
  labName: string;
  radiusMeters: number;
  labLatitude?: number;
  labLongitude?: number;
  userLatitude?: number;
  userLongitude?: number;
  distanceMeters?: number;
  isWithinRadius?: boolean;
};

const TILE = 256;
const MAP_HEIGHT = 220;
// Esri World Imagery: free satellite tiles, no API key (attribution required).
const tileUrl = (z: number, x: number, y: number) =>
  `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;

/** Web Mercator: lat/lon -> global pixel coordinates at zoom z. */
export function project(lat: number, lon: number, z: number) {
  const scale = TILE * 2 ** z;
  const sin = Math.sin((lat * Math.PI) / 180);
  return {
    x: ((lon + 180) / 360) * scale,
    y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale,
  };
}

const metersPerPixel = (lat: number, z: number) =>
  (156543.03392 * Math.cos((lat * Math.PI) / 180)) / 2 ** z;

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/**
 * Peta satelit radius laboratorium (Esri World Imagery, gratis) dengan lingkaran radius
 * dan titik posisi perangkat yang diproyeksikan dari koordinat GPS aktual.
 */
export function LocationRadiusView({
  labName,
  radiusMeters,
  labLatitude,
  labLongitude,
  userLatitude,
  userLongitude,
  distanceMeters,
  isWithinRadius,
}: LocationRadiusViewProps) {
  const [width, setWidth] = useState(0);
  const safeRadius = radiusMeters > 0 ? radiusMeters : 100;
  const hasDistance = isNum(distanceMeters);
  const hasLab = isNum(labLatitude) && isNum(labLongitude);
  const hasUser = isNum(userLatitude) && isNum(userLongitude);

  const ringColor = !hasDistance
    ? academicTheme.primary
    : isWithinRadius
      ? academicTheme.success
      : academicTheme.error;

  let mapContent = null;
  if (hasLab && width > 0) {
    // Zoom so the radius ring fills ~60% of half the map height (room for a user slightly outside).
    const z = Math.max(
      3,
      Math.min(19, Math.floor(Math.log2((156543.03392 * Math.cos((labLatitude * Math.PI) / 180) * MAP_HEIGHT * 0.3) / safeRadius))),
    );
    const center = project(labLatitude, labLongitude, z);
    const originX = center.x - width / 2;
    const originY = center.y - MAP_HEIGHT / 2;
    const maxTile = 2 ** z;

    const tiles = [];
    for (let tx = Math.floor(originX / TILE); tx <= Math.floor((originX + width) / TILE); tx++) {
      for (let ty = Math.floor(originY / TILE); ty <= Math.floor((originY + MAP_HEIGHT) / TILE); ty++) {
        if (ty < 0 || ty >= maxTile) continue;
        const wrappedX = ((tx % maxTile) + maxTile) % maxTile;
        tiles.push(
          <Image
            key={`${z}-${tx}-${ty}`}
            source={{ uri: tileUrl(z, wrappedX, ty) }}
            style={[styles.tile, { left: tx * TILE - originX, top: ty * TILE - originY }]}
          />,
        );
      }
    }

    const ringPx = safeRadius / metersPerPixel(labLatitude, z);
    let userPos = null;
    if (hasUser) {
      const p = project(userLatitude, userLongitude, z);
      // Clamp to the map edge so a far-away user still shows which direction they are.
      userPos = {
        left: Math.min(width - 8, Math.max(8, p.x - originX)),
        top: Math.min(MAP_HEIGHT - 8, Math.max(8, p.y - originY)),
      };
    }

    mapContent = (
      <>
        {tiles}
        <View
          style={[
            styles.ring,
            {
              width: ringPx * 2,
              height: ringPx * 2,
              borderRadius: ringPx,
              left: width / 2 - ringPx,
              top: MAP_HEIGHT / 2 - ringPx,
              borderColor: ringColor,
            },
          ]}
        />
        <View style={[styles.marker, { left: width / 2, top: MAP_HEIGHT / 2 }]}>
          <View style={[styles.dot, { backgroundColor: academicTheme.primary }]} />
          <Text style={styles.label} numberOfLines={1}>
            {labName || 'Titik Lab'}
          </Text>
        </View>
        {userPos ? (
          <View style={[styles.marker, userPos]}>
            <View
              style={[styles.dot, { backgroundColor: isWithinRadius ? academicTheme.success : academicTheme.error }]}
            />
            {hasDistance ? <Text style={styles.label}>Anda · {Math.round(distanceMeters)} m</Text> : null}
          </View>
        ) : null}
        <Text style={styles.attribution}>Imagery © Esri, Maxar, Earthstar Geographics</Text>
      </>
    );
  } else if (!hasLab) {
    mapContent = <Text style={styles.empty}>Koordinat laboratorium belum diatur.</Text>;
  }

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>Peta Satelit Radius Laboratorium</Text>
        <Text style={styles.caption}>Batas: {safeRadius} m</Text>
      </View>

      <View style={styles.canvas} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        {mapContent}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderWidth: 1,
    borderColor: academicTheme.border,
    borderRadius: 12,
    backgroundColor: academicTheme.background,
    padding: 14,
    gap: 10,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: {
    fontSize: 13,
    fontWeight: '700',
    color: academicTheme.text,
  },
  caption: {
    fontSize: 12,
    fontWeight: '600',
    color: academicTheme.primary,
  },
  canvas: {
    height: MAP_HEIGHT,
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#1f2a1f',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: academicTheme.border,
  },
  tile: {
    position: 'absolute',
    width: TILE,
    height: TILE,
  },
  ring: {
    position: 'absolute',
    borderWidth: 2,
    borderStyle: 'dashed',
    backgroundColor: 'rgba(255,255,255,0.15)',
  },
  // Marker anchored at its dot centre: offset by half the dot size.
  marker: {
    position: 'absolute',
    alignItems: 'center',
    gap: 3,
    marginLeft: -60,
    marginTop: -7,
    width: 120,
  },
  dot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  label: {
    fontSize: 11,
    fontWeight: '700',
    color: academicTheme.text,
    backgroundColor: 'rgba(255,255,255,0.92)',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 6,
    maxWidth: 120,
  },
  attribution: {
    position: 'absolute',
    right: 4,
    bottom: 2,
    fontSize: 9,
    color: '#FFFFFF',
    backgroundColor: 'rgba(0,0,0,0.45)',
    paddingHorizontal: 4,
    borderRadius: 3,
  },
  empty: {
    fontSize: 12,
    color: '#FFFFFF',
  },
});
