import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import type { InteractiveMapProps, MapLayerMode } from '@/components/InteractiveMap.types';
import { academicTheme } from '@/styles/theme';
import { isValidCoordinate } from '@/utils/locationValidation';

// Default center fallback (Gedung Departemen Informatika, FSM UNDIP Tembalang — OSM way/313703685)
const FALLBACK_LAT = -7.048125;
const FALLBACK_LON = 110.440837;

function buildLeafletHtml(selectable: boolean, initialLayer: MapLayerMode) {
  return `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no" />
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
<style>
  html, body, #map { margin: 0; padding: 0; width: 100%; height: 100%; background: #1f2a1f; font-family: sans-serif; }
</style>
</head>
<body>
<div id="map"></div>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script>
(function() {
  var map = L.map('map', { zoomControl: true }).setView([${FALLBACK_LAT}, ${FALLBACK_LON}], 16);
  var standardLayer = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap contributors'
  });
  var satelliteLayer = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
    maxZoom: 19,
    attribution: 'Imagery &copy; Esri, Maxar, Earthstar Geographics'
  });

  var currentLayer = ${initialLayer === 'satellite' ? 'satelliteLayer' : 'standardLayer'};
  currentLayer.addTo(map);

  var group = L.layerGroup().addTo(map);
  var state = {};

  function post(obj) {
    if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
      window.ReactNativeWebView.postMessage(JSON.stringify(obj));
    }
  }

  ${
    selectable
      ? `map.on('click', function(e) {
          post({ type: 'select', latitude: Number(e.latlng.lat.toFixed(6)), longitude: Number(e.latlng.lng.toFixed(6)) });
        });`
      : ''
  }

  window.__setMapLayer = function(mode) {
    var next = mode === 'satellite' ? satelliteLayer : standardLayer;
    if (currentLayer === next) return;
    map.removeLayer(currentLayer);
    next.addTo(map);
    currentLayer = next;
  };

  window.__updateMapState = function(next) {
    state = next || {};
    group.clearLayers();
    var hasLab = typeof state.labLat === 'number' && typeof state.labLon === 'number';
    var hasUser = typeof state.userLat === 'number' && typeof state.userLon === 'number';
    var radius = state.radiusMeters > 0 ? state.radiusMeters : 100;
    var color = state.isWithinRadius === true ? '#16A34A' : state.isWithinRadius === false ? '#DC2626' : '#2563EB';
    var labCircle = null;

    if (hasLab) {
      labCircle = L.circle([state.labLat, state.labLon], {
        radius: radius,
        color: color,
        weight: 2.5,
        fillColor: color,
        fillOpacity: 0.18
      }).addTo(group);
      L.circleMarker([state.labLat, state.labLon], {
        radius: 7,
        color: '#ffffff',
        weight: 2.5,
        fillColor: '#2563EB',
        fillOpacity: 1
      }).bindPopup(state.labName || 'Laboratorium').addTo(group);
    }

    if (hasUser) {
      if (state.accuracyMeters > 0) {
        L.circle([state.userLat, state.userLon], {
          radius: Math.min(state.accuracyMeters, 1500),
          color: '#38BDF8',
          weight: 1.5,
          dashArray: '5,5',
          fillOpacity: 0.12
        }).addTo(group);
      }
      L.circleMarker([state.userLat, state.userLon], {
        radius: 7,
        color: '#ffffff',
        weight: 2.5,
        fillColor: color,
        fillOpacity: 1
      }).bindPopup('Lokasi Anda').addTo(group);

      if (hasLab) {
        L.polyline([[state.labLat, state.labLon], [state.userLat, state.userLon]], {
          color: color,
          weight: 2,
          dashArray: '6,6'
        }).addTo(group);
      }
    }

    // Fokus default selalu pada gedung laboratorium + lingkaran radius (tidak otomatis zoom out ke seluruh Pulau Jawa).
    if (hasLab && labCircle) {
      map.fitBounds(labCircle.getBounds().pad(0.35), { maxZoom: 18 });
    } else if (hasLab) {
      map.setView([state.labLat, state.labLon], 17);
    } else if (hasUser) {
      map.setView([state.userLat, state.userLon], 17);
    }
  };

  window.__focusLab = function() {
    if (typeof state.labLat === 'number' && typeof state.labLon === 'number') {
      map.setView([state.labLat, state.labLon], 17);
    }
  };
  window.__focusUser = function() {
    if (typeof state.userLat === 'number' && typeof state.userLon === 'number') {
      map.setView([state.userLat, state.userLon], 17);
    }
  };
  window.__fitAll = function() {
    var hasLab = typeof state.labLat === 'number' && typeof state.labLon === 'number';
    var hasUser = typeof state.userLat === 'number' && typeof state.userLon === 'number';
    if (hasLab && hasUser) {
      var b = L.latLngBounds([[state.labLat, state.labLon], [state.userLat, state.userLon]]);
      map.fitBounds(b.pad(0.22), { maxZoom: 18 });
    } else {
      window.__updateMapState(state);
    }
  };
  post({ type: 'ready' });
})();
</script>
</body>
</html>`;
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
  const webViewRef = useRef<WebView | null>(null);
  const [mapLayer, setMapLayer] = useState<MapLayerMode>(defaultLayer);
  const [webReady, setWebReady] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);

  const hasLab = isValidCoordinate(labLatitude, labLongitude);
  const hasUser = isValidCoordinate(userLatitude, userLongitude);

  // HTML dibangun sekali agar WebView tidak reload saat ganti layer atau koordinat
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const html = useMemo(() => buildLeafletHtml(selectable, defaultLayer), [selectable]);

  const serializedState = useMemo(
    () =>
      JSON.stringify({
        labLat: hasLab ? labLatitude : null,
        labLon: hasLab ? labLongitude : null,
        labName,
        radiusMeters,
        userLat: hasUser ? userLatitude : null,
        userLon: hasUser ? userLongitude : null,
        accuracyMeters: typeof accuracyMeters === 'number' ? accuracyMeters : 0,
        isWithinRadius: isWithinRadius ?? null,
      }),
    [hasLab, hasUser, labLatitude, labLongitude, labName, radiusMeters, userLatitude, userLongitude, accuracyMeters, isWithinRadius]
  );

  useEffect(() => {
    if (!webReady || !webViewRef.current) return;
    webViewRef.current.injectJavaScript(`window.__updateMapState && window.__updateMapState(${serializedState}); true;`);
  }, [webReady, serializedState]);

  useEffect(() => {
    if (!webReady || !webViewRef.current) return;
    webViewRef.current.injectJavaScript(`window.__setMapLayer && window.__setMapLayer(${JSON.stringify(mapLayer)}); true;`);
  }, [webReady, mapLayer]);

  const handleMessage = (event: WebViewMessageEvent) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data || '{}');
      if (msg.type === 'ready') {
        setWebReady(true);
        setLoadFailed(false);
      } else if (msg.type === 'select' && onSelectLocation) {
        onSelectLocation({ latitude: msg.latitude, longitude: msg.longitude });
      }
    } catch {
      // ignore malformed message
    }
  };

  return (
    <View style={styles.wrapper}>
      <View style={styles.toolbar}>
        <Text style={styles.toolbarTitle}>
          {selectable ? 'Peta Interaktif — Ketuk peta untuk titik lab' : 'Peta Lokasi & Radius Presensi'}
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
            <Pressable
              style={styles.chip}
              onPress={() => webViewRef.current?.injectJavaScript('window.__focusLab && window.__focusLab(); true;')}
            >
              <Text style={styles.chipText}>Fokus Lab</Text>
            </Pressable>
          ) : null}
          {hasUser ? (
            <Pressable
              style={styles.chip}
              onPress={() => webViewRef.current?.injectJavaScript('window.__focusUser && window.__focusUser(); true;')}
            >
              <Text style={styles.chipText}>Fokus Saya</Text>
            </Pressable>
          ) : null}
          {hasLab && hasUser ? (
            <Pressable
              style={styles.chip}
              onPress={() => webViewRef.current?.injectJavaScript('window.__fitAll && window.__fitAll(); true;')}
            >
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

      <View style={[styles.mapFrame, { height }]}>
        {loadFailed ? (
          <View style={styles.fallbackBox}>
            <Text style={styles.fallbackText}>
              Peta ({mapLayer === 'satellite' ? 'Esri World Imagery' : 'OpenStreetMap'}) belum dapat dimuat (periksa koneksi internet). Validasi jarak & koordinat tetap berfungsi.
            </Text>
          </View>
        ) : (
          <WebView
            ref={webViewRef}
            source={{ html }}
            originWhitelist={['*']}
            javaScriptEnabled
            domStorageEnabled
            onMessage={handleMessage}
            onError={() => setLoadFailed(true)}
            style={{ flex: 1, backgroundColor: '#1f2a1f' }}
          />
        )}
      </View>

      <View style={styles.legendRow}>
        <Text style={styles.legendText}>
          Titik Lab: {hasLab ? `${(labLatitude as number).toFixed(5)}, ${(labLongitude as number).toFixed(5)} (${radiusMeters} m)` : 'Belum diatur'}
        </Text>
        {hasUser && typeof distanceMeters === 'number' ? (
          <Text style={styles.legendText}>Jarak Anda: {distanceMeters.toFixed(1)} m</Text>
        ) : null}
        <Text style={styles.legendText}>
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
  fallbackBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  fallbackText: {
    fontSize: 12,
    textAlign: 'center',
    color: academicTheme.textSecondary,
  },
  legendRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 8,
  },
  legendText: {
    fontSize: 11,
    color: academicTheme.textSecondary,
  },
});
