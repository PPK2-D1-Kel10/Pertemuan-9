import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { InteractiveMapProps, MapLayerMode } from '@/components/InteractiveMap.types';
import { academicTheme } from '@/styles/theme';
import { isValidCoordinate } from '@/utils/locationValidation';

// Default center fallback (Gedung Departemen Informatika, FSM UNDIP Tembalang — OSM way/313703685)
const FALLBACK_CENTER: [number, number] = [-7.048125, 110.440837];

const LEAFLET_CSS_ID = 'praktiku-leaflet-css';

// Penyedia tile gratis (Rp0, tanpa API key) dengan atribusi wajib sesuai ketentuan masing-masing penyedia:
// - Standar: OpenStreetMap (ODbL, OSM Tile Usage Policy)
// - Satelit: Esri World Imagery (mengintegrasikan kontribusi Izayunus13 PR #3; gratis dengan atribusi)
const TILE_LAYERS: Record<MapLayerMode, { url: string; attribution: string; maxZoom: number }> = {
  standard: {
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap contributors',
    maxZoom: 19,
  },
  satellite: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Imagery &copy; Esri, Maxar, Earthstar Geographics',
    maxZoom: 19,
  },
};

function ensureLeafletStylesheet() {
  if (typeof document === 'undefined') return;
  if (document.getElementById(LEAFLET_CSS_ID)) return;

  const style = document.createElement('style');
  style.id = `${LEAFLET_CSS_ID}-inline`;
  style.textContent = `
    .leaflet-container { position: relative; overflow: hidden; outline: 0; background: #e2e8f0; font: 12px/1.5 sans-serif; }
    .leaflet-pane, .leaflet-tile, .leaflet-marker-icon, .leaflet-marker-shadow, .leaflet-tile-container, .leaflet-overlay-pane svg { position: absolute; left: 0; top: 0; }
    .leaflet-tile-pane { z-index: 200; }
    .leaflet-overlay-pane { z-index: 400; }
    .leaflet-marker-pane { z-index: 600; }
    .leaflet-popup-pane { z-index: 700; }
    .leaflet-control { position: relative; z-index: 800; pointer-events: auto; }
  `;
  document.head.appendChild(style);

  const link = document.createElement('link');
  link.id = LEAFLET_CSS_ID;
  link.rel = 'stylesheet';
  link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
  document.head.appendChild(link);
}

function createLabDivIcon(L: typeof import('leaflet'), label: string) {
  const safeLabel = label.replace(/[<>&"']/g, '').slice(0, 28);
  return L.divIcon({
    className: 'praktiku-lab-marker',
    html: `<div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);">
      <div style="background:#1D4ED8;color:#fff;font-size:11px;font-weight:700;padding:3px 8px;border-radius:999px;border:2px solid #fff;box-shadow:0 2px 6px rgba(15,23,42,.35);white-space:nowrap;">${safeLabel || 'Titik Lab'}</div>
      <div style="width:14px;height:14px;border-radius:999px;background:#2563EB;border:3px solid #fff;box-shadow:0 1px 4px rgba(15,23,42,.4);margin-top:2px;"></div>
    </div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
}

function createUserDivIcon(L: typeof import('leaflet'), inside: boolean | null | undefined) {
  const fill = inside === true ? '#16A34A' : inside === false ? '#DC2626' : '#0284C7';
  const ring = inside === true ? 'rgba(22,163,74,.28)' : inside === false ? 'rgba(220,38,38,.28)' : 'rgba(2,132,199,.28)';
  return L.divIcon({
    className: 'praktiku-user-marker',
    html: `<div style="position:relative;width:22px;height:22px;transform:translate(-11px,-11px);display:flex;align-items:center;justify-content:center;">
      <div style="position:absolute;inset:0;border-radius:999px;background:${ring};"></div>
      <div style="width:12px;height:12px;border-radius:999px;background:${fill};border:2.5px solid #fff;box-shadow:0 1px 4px rgba(15,23,42,.45);"></div>
    </div>`,
    iconSize: [22, 22],
    iconAnchor: [11, 11],
  });
}

export function InteractiveMap({
  labLatitude,
  labLongitude,
  labName = 'Laboratorium',
  radiusMeters = 100,
  userLatitude,
  userLongitude,
  accuracyMeters,
  distanceMeters,
  isWithinRadius,
  selectable = false,
  defaultLayer = 'standard',
  onSelectLocation,
  onRefreshLocation,
  refreshingLocation = false,
  height = 300,
  isDemo = false,
}: InteractiveMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const leafletRef = useRef<typeof import('leaflet') | null>(null);
  const mapRef = useRef<import('leaflet').Map | null>(null);
  const tileLayerRef = useRef<import('leaflet').TileLayer | null>(null);
  const layerGroupRef = useRef<import('leaflet').LayerGroup | null>(null);
  const onSelectRef = useRef(onSelectLocation);

  useEffect(() => {
    onSelectRef.current = onSelectLocation;
  }, [onSelectLocation]);

  const [mapLayer, setMapLayer] = useState<MapLayerMode>(defaultLayer);
  const [mapReady, setMapReady] = useState(false);
  const [tileError, setTileError] = useState(false);

  const hasLab = isValidCoordinate(labLatitude, labLongitude);
  const hasUser = isValidCoordinate(userLatitude, userLongitude);

  // Inisialisasi peta Leaflet secara dinamis khusus di browser (SSR-safe untuk Expo Static Export)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    let cancelled = false;
    let ro: ResizeObserver | null = null;
    let initTimer: ReturnType<typeof setTimeout> | null = null;
    let cleanupClick: (() => void) | null = null;

    void (async () => {
      ensureLeafletStylesheet();
      const mod = await import('leaflet');
      const L = (mod.default || mod) as typeof import('leaflet');
      if (cancelled || !containerRef.current || mapRef.current) return;

      leafletRef.current = L;

      const initialCenter: [number, number] = hasLab
        ? [labLatitude as number, labLongitude as number]
        : hasUser
          ? [userLatitude as number, userLongitude as number]
          : FALLBACK_CENTER;

      const map = L.map(containerRef.current, {
        center: initialCenter,
        zoom: 17,
        zoomControl: true,
        attributionControl: true,
      });

      const group = L.layerGroup().addTo(map);
      mapRef.current = map;
      layerGroupRef.current = group;

      const handleClick = (evt: import('leaflet').LeafletMouseEvent) => {
        if (!selectable || !onSelectRef.current) return;
        onSelectRef.current({
          latitude: Number(evt.latlng.lat.toFixed(6)),
          longitude: Number(evt.latlng.lng.toFixed(6)),
        });
      };
      map.on('click', handleClick);
      cleanupClick = () => map.off('click', handleClick);

      if (typeof ResizeObserver !== 'undefined') {
        ro = new ResizeObserver(() => {
          map.invalidateSize({ animate: false });
        });
        ro.observe(containerRef.current);
      }
      initTimer = setTimeout(() => map.invalidateSize({ animate: false }), 150);
      setMapReady(true);
    })();

    return () => {
      cancelled = true;
      if (initTimer) clearTimeout(initTimer);
      ro?.disconnect();
      cleanupClick?.();
      tileLayerRef.current?.remove();
      tileLayerRef.current = null;
      mapRef.current?.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectable]);

  // Ganti basemap antara Peta Standar (OpenStreetMap) dan Satelit (Esri World Imagery)
  useEffect(() => {
    const L = leafletRef.current;
    const map = mapRef.current;
    if (!mapReady || !L || !map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
      tileLayerRef.current = null;
    }

    const cfg = TILE_LAYERS[mapLayer];
    const nextTiles = L.tileLayer(cfg.url, {
      maxZoom: cfg.maxZoom,
      attribution: cfg.attribution,
    });

    nextTiles.on('tileerror', () => setTileError(true));
    nextTiles.on('load', () => setTileError(false));
    nextTiles.addTo(map);
    tileLayerRef.current = nextTiles;
  }, [mapReady, mapLayer]);

  // Sinkronisasi marker, radius circle, accuracy circle, dan garis jarak
  useEffect(() => {
    const L = leafletRef.current;
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!mapReady || !L || !map || !group) return;

    group.clearLayers();

    const safeRadius = Number.isFinite(radiusMeters) && radiusMeters > 0 ? radiusMeters : 100;
    const circleColor =
      isWithinRadius === true ? '#16A34A' : isWithinRadius === false ? '#DC2626' : '#2563EB';
    const circleFill =
      isWithinRadius === true
        ? 'rgba(22, 163, 74, 0.18)'
        : isWithinRadius === false
          ? 'rgba(220, 38, 38, 0.16)'
          : 'rgba(37, 99, 235, 0.16)';

    let labCircle: import('leaflet').Circle | null = null;

    if (hasLab) {
      const lat = labLatitude as number;
      const lon = labLongitude as number;

      labCircle = L.circle([lat, lon], {
        radius: safeRadius,
        color: circleColor,
        weight: 2.5,
        fillColor: circleFill,
        fillOpacity: 1,
      }).addTo(group);

      const labMarker = L.marker([lat, lon], {
        icon: createLabDivIcon(L, labName),
      }).addTo(group);

      labMarker.bindPopup(
        `<strong>${labName.replace(/[<>&]/g, '')}</strong><br/>Koordinat: ${lat.toFixed(6)}, ${lon.toFixed(6)}<br/>Radius: ${safeRadius} m`
      );
    }

    if (hasUser) {
      const uLat = userLatitude as number;
      const uLon = userLongitude as number;

      if (typeof accuracyMeters === 'number' && Number.isFinite(accuracyMeters) && accuracyMeters > 0) {
        L.circle([uLat, uLon], {
          radius: Math.min(accuracyMeters, 1500),
          color: '#38BDF8',
          weight: 1.5,
          dashArray: '5, 5',
          fillColor: '#0284C7',
          fillOpacity: 0.12,
        }).addTo(group);
      }

      const userMarker = L.marker([uLat, uLon], {
        icon: createUserDivIcon(L, isWithinRadius),
      }).addTo(group);

      userMarker.bindPopup(
        `<strong>Lokasi Anda</strong><br/>Koordinat: ${uLat.toFixed(6)}, ${uLon.toFixed(6)}${
          typeof accuracyMeters === 'number' ? `<br/>Akurasi: &plusmn;${Math.round(accuracyMeters)} m` : ''
        }${typeof distanceMeters === 'number' ? `<br/>Jarak ke lab: ${distanceMeters.toFixed(1)} m` : ''}`
      );

      if (hasLab) {
        L.polyline(
          [
            [labLatitude as number, labLongitude as number],
            [uLat, uLon],
          ],
          {
            color: circleColor,
            weight: 2,
            dashArray: '6, 6',
            opacity: 0.9,
          }
        ).addTo(group);
      }
    }

    // Fokus default selalu pada gedung laboratorium + lingkaran radius (tidak otomatis zoom out ke seluruh Pulau Jawa).
    // Fit bounds kedua marker (lab + pengguna) hanya dilakukan saat pengguna menekan tombol "Lihat Semua".
    if (hasLab && labCircle) {
      map.fitBounds(labCircle.getBounds().pad(0.35), { maxZoom: 18, animate: false });
    } else if (hasLab) {
      map.setView([labLatitude as number, labLongitude as number], 17, { animate: false });
    } else if (hasUser) {
      map.setView([userLatitude as number, userLongitude as number], 17, { animate: false });
    }
  }, [
    mapReady,
    hasLab,
    hasUser,
    labLatitude,
    labLongitude,
    labName,
    radiusMeters,
    userLatitude,
    userLongitude,
    accuracyMeters,
    distanceMeters,
    isWithinRadius,
  ]);

  const handleFocusLab = () => {
    const map = mapRef.current;
    if (!map || !hasLab) return;
    map.setView([labLatitude as number, labLongitude as number], 17, { animate: true });
  };

  const handleFocusUser = () => {
    const map = mapRef.current;
    if (!map || !hasUser) return;
    map.setView([userLatitude as number, userLongitude as number], 17, { animate: true });
  };

  const handleFitAll = () => {
    const L = leafletRef.current;
    const map = mapRef.current;
    if (!map || !L) return;
    if (hasLab && hasUser) {
      const bounds = L.latLngBounds([
        [labLatitude as number, labLongitude as number],
        [userLatitude as number, userLongitude as number],
      ]);
      map.fitBounds(bounds.pad(0.25), { maxZoom: 18, animate: true });
    } else if (hasLab) {
      handleFocusLab();
    } else if (hasUser) {
      handleFocusUser();
    }
  };

  return (
    <View style={styles.wrapper}>
      <View style={styles.toolbar}>
        <Text style={styles.toolbarTitle}>
          {selectable
            ? 'Peta Interaktif — Klik peta untuk pilih titik lab'
            : 'Peta Lokasi & Radius Presensi'}
        </Text>
        <View style={styles.controls}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: mapLayer === 'standard' }}
            style={[styles.chip, mapLayer === 'standard' && styles.chipLayerActive]}
            onPress={() => setMapLayer('standard')}
          >
            <Text style={[styles.chipText, mapLayer === 'standard' && styles.chipLayerActiveText]}>
              Peta Standar
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: mapLayer === 'satellite' }}
            style={[styles.chip, mapLayer === 'satellite' && styles.chipLayerActive]}
            onPress={() => setMapLayer('satellite')}
          >
            <Text style={[styles.chipText, mapLayer === 'satellite' && styles.chipLayerActiveText]}>
              Satelit
            </Text>
          </Pressable>
          {hasLab ? (
            <Pressable style={styles.chip} onPress={handleFocusLab}>
              <Text style={styles.chipText}>Fokus Lab</Text>
            </Pressable>
          ) : null}
          {hasUser ? (
            <Pressable style={styles.chip} onPress={handleFocusUser}>
              <Text style={styles.chipText}>Fokus Saya</Text>
            </Pressable>
          ) : null}
          {hasLab && hasUser ? (
            <Pressable style={styles.chip} onPress={handleFitAll}>
              <Text style={styles.chipText}>Lihat Semua</Text>
            </Pressable>
          ) : null}
          {onRefreshLocation ? (
            <Pressable
              style={[styles.chip, styles.chipPrimary]}
              onPress={onRefreshLocation}
              disabled={refreshingLocation}
            >
              <Text style={[styles.chipText, styles.chipPrimaryText]}>
                {refreshingLocation ? 'Mencari GPS...' : 'Perbarui Lokasi'}
              </Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      {isDemo ? (
        <View
          style={{
            backgroundColor: '#FEF3C7',
            borderBottomWidth: 1,
            borderBottomColor: '#F59E0B',
            paddingHorizontal: 12,
            paddingVertical: 8,
          }}
        >
          <Text style={{ color: '#92400E', fontSize: 12, fontWeight: '700' }}>
            MODE DEMO — Presensi Simulasi, Bebas Lokasi (koordinat &amp; radius tidak menjadi syarat presensi).
          </Text>
        </View>
      ) : null}

      <View style={[styles.mapFrame, { height }]}>
        <div
          ref={containerRef}
          style={{
            width: '100%',
            height: '100%',
            minHeight: height,
            cursor: selectable ? 'crosshair' : 'grab',
            zIndex: 1,
          }}
        />
      </View>

      {tileError ? (
        <Text style={styles.warningText}>
          Sebagian ubin peta ({mapLayer === 'satellite' ? 'Esri World Imagery' : 'OpenStreetMap'}) belum termuat. Marker, radius, dan perhitungan jarak tetap aktif.
        </Text>
      ) : null}

      <View style={styles.legendRow}>
        <View style={styles.legendItem}>
          <View style={[styles.dot, { backgroundColor: '#2563EB' }]} />
          <Text style={styles.legendText}>Titik Lab ({radiusMeters} m)</Text>
        </View>
        {hasUser ? (
          <View style={styles.legendItem}>
            <View
              style={[
                styles.dot,
                {
                  backgroundColor:
                    isWithinRadius === true ? '#16A34A' : isWithinRadius === false ? '#DC2626' : '#0284C7',
                },
              ]}
            />
            <Text style={styles.legendText}>
              Posisi Anda{typeof distanceMeters === 'number' ? ` (${distanceMeters.toFixed(1)} m)` : ''}
            </Text>
          </View>
        ) : null}
        <Text style={styles.attributionText}>
          {mapLayer === 'satellite' ? 'Imagery © Esri, Maxar, Earthstar Geographics' : '© OpenStreetMap contributors'}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: academicTheme.border,
    backgroundColor: academicTheme.surface,
    overflow: 'hidden',
    gap: 8,
    padding: 10,
  },
  toolbar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  toolbarTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: academicTheme.text,
  },
  controls: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: academicTheme.borderStrong,
    backgroundColor: academicTheme.surfaceMuted,
  },
  chipLayerActive: {
    borderColor: academicTheme.primary,
    backgroundColor: academicTheme.primarySoft,
  },
  chipLayerActiveText: {
    color: academicTheme.primary,
    fontWeight: '700',
  },
  chipPrimary: {
    borderColor: academicTheme.primary,
    backgroundColor: academicTheme.primary,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '600',
    color: academicTheme.text,
  },
  chipPrimaryText: {
    color: '#FFFFFF',
  },
  mapFrame: {
    width: '100%',
    borderRadius: 10,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: academicTheme.border,
    backgroundColor: '#1f2a1f',
  },
  warningText: {
    fontSize: 12,
    color: academicTheme.warning,
  },
  legendRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 999,
  },
  legendText: {
    fontSize: 12,
    color: academicTheme.textSecondary,
  },
  attributionText: {
    fontSize: 11,
    color: academicTheme.textSecondary,
  },
});
