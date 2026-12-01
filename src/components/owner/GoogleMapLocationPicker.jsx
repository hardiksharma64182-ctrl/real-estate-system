import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  MapPin,
  Search,
  Crosshair,
  AlertTriangle,
  Loader2,
  RotateCcw,
} from 'lucide-react';

const DEFAULT_CENTER = { lat: 28.6139, lng: 77.209 };

const DARK_LUXE_MAP_STYLES = [
  { elementType: 'geometry', stylers: [{ color: '#0f172a' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#0f172a' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#94a3b8' }] },
  {
    featureType: 'administrative.locality',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#f59e0b' }],
  },
  {
    featureType: 'poi',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#cbd5e1' }],
  },
  {
    featureType: 'poi.park',
    elementType: 'geometry',
    stylers: [{ color: '#064e3b' }],
  },
  {
    featureType: 'road',
    elementType: 'geometry',
    stylers: [{ color: '#1e293b' }],
  },
  {
    featureType: 'road',
    elementType: 'geometry.stroke',
    stylers: [{ color: '#334155' }],
  },
  {
    featureType: 'road.highway',
    elementType: 'geometry',
    stylers: [{ color: '#334155' }],
  },
  {
    featureType: 'road.highway',
    elementType: 'geometry.stroke',
    stylers: [{ color: '#d97706' }],
  },
  {
    featureType: 'water',
    elementType: 'geometry',
    stylers: [{ color: '#020617' }],
  },
  {
    featureType: 'water',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#38bdf8' }],
  },
];

let mapsScriptPromise = null;

function loadGoogleMapsApi(apiKey) {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Window object is unavailable.'));
  }

  if (window.google?.maps?.places) {
    return Promise.resolve(window.google.maps);
  }

  if (mapsScriptPromise) {
    return mapsScriptPromise;
  }

  mapsScriptPromise = new Promise((resolve, reject) => {
    const prevAuthFailure = window.gm_authFailure;
    window.gm_authFailure = () => {
      if (typeof prevAuthFailure === 'function') prevAuthFailure();
      mapsScriptPromise = null;
      reject(
        new Error(
          'Google Maps authentication failed. Check VITE_GOOGLE_MAPS_API_KEY restrictions and billing.'
        )
      );
    };

    const existing = document.querySelector('script[data-luxe-google-maps="true"]');
    if (existing) {
      existing.addEventListener('load', () => {
        if (window.google?.maps) resolve(window.google.maps);
        else reject(new Error('Google Maps script loaded without maps object.'));
      });
      existing.addEventListener('error', () => {
        mapsScriptPromise = null;
        reject(new Error('Failed to load Google Maps script.'));
      });
      return;
    }

    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(
      apiKey
    )}&libraries=places`;
    script.async = true;
    script.defer = true;
    script.dataset.luxeGoogleMaps = 'true';
    script.onload = () => {
      if (window.google?.maps) {
        resolve(window.google.maps);
      } else {
        mapsScriptPromise = null;
        reject(new Error('Google Maps failed to initialize.'));
      }
    };
    script.onerror = () => {
      mapsScriptPromise = null;
      reject(new Error('Failed to fetch Google Maps JavaScript API.'));
    };
    document.head.appendChild(script);
  });

  return mapsScriptPromise;
}

function extractAddressParts(result) {
  const components = result?.address_components || [];
  const findComponent = (types) =>
    components.find((c) => types.some((t) => c.types.includes(t)))?.long_name || '';

  const city =
    findComponent(['locality']) ||
    findComponent(['postal_town']) ||
    findComponent(['administrative_area_level_2']) ||
    findComponent(['administrative_area_level_1']);

  const streetAddress = result?.formatted_address || '';
  return { city, streetAddress };
}

function hasValidCoords(lat, lng) {
  if (lat === '' || lat === null || lat === undefined) return false;
  if (lng === '' || lng === null || lng === undefined) return false;
  const latNum = Number(lat);
  const lngNum = Number(lng);
  return (
    Number.isFinite(latNum) &&
    Number.isFinite(lngNum) &&
    latNum >= -90 &&
    latNum <= 90 &&
    lngNum >= -180 &&
    lngNum <= 180
  );
}

export const GoogleMapLocationPicker = ({
  latitude,
  longitude,
  address,
  location,
  onSelectLocation,
}) => {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim() || '';
  const mapContainerRef = useRef(null);
  const searchInputRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const markerRef = useRef(null);
  const geocoderRef = useRef(null);
  const onSelectRef = useRef(onSelectLocation);
  const initialCoordsRef = useRef({ latitude, longitude });

  const [searchQuery, setSearchQuery] = useState('');
  const [mapStatus, setMapStatus] = useState(apiKey ? 'loading' : 'missing_key');
  const [mapError, setMapError] = useState('');
  const [resolvingAddress, setResolvingAddress] = useState(false);

  useEffect(() => {
    onSelectRef.current = onSelectLocation;
  }, [onSelectLocation]);

  const reverseGeocodeAndEmit = useCallback((latNum, lngNum) => {
    const roundedLat = Number(latNum.toFixed(6));
    const roundedLng = Number(lngNum.toFixed(6));

    if (!geocoderRef.current) {
      onSelectRef.current({ latitude: roundedLat, longitude: roundedLng });
      return;
    }

    setResolvingAddress(true);
    geocoderRef.current.geocode(
      { location: { lat: roundedLat, lng: roundedLng } },
      (results, status) => {
        setResolvingAddress(false);
        if (status === 'OK' && results?.[0]) {
          const { city, streetAddress } = extractAddressParts(results[0]);
          onSelectRef.current({
            latitude: roundedLat,
            longitude: roundedLng,
            ...(city ? { location: city } : {}),
            ...(streetAddress ? { address: streetAddress } : {}),
          });
        } else {
          onSelectRef.current({ latitude: roundedLat, longitude: roundedLng });
        }
      }
    );
  }, []);

  const placeMarkerAt = useCallback((latNum, lngNum, pan = true) => {
    const map = mapInstanceRef.current;
    const marker = markerRef.current;
    if (!map || !marker || !window.google?.maps) return;

    const pos = new window.google.maps.LatLng(latNum, lngNum);
    marker.setPosition(pos);
    marker.setVisible(true);
    if (pan) {
      map.panTo(pos);
      if ((map.getZoom() || 0) < 15) {
        map.setZoom(15);
      }
    }
  }, []);

  useEffect(() => {
    if (!apiKey) {
      return;
    }

    let cancelled = false;

    loadGoogleMapsApi(apiKey)
      .then((maps) => {
        if (cancelled || !mapContainerRef.current) return;

        const { latitude: initLat, longitude: initLng } = initialCoordsRef.current;
        const initialHasCoords = hasValidCoords(initLat, initLng);
        const startCenter = initialHasCoords
          ? { lat: Number(initLat), lng: Number(initLng) }
          : DEFAULT_CENTER;

        const map = new maps.Map(mapContainerRef.current, {
          center: startCenter,
          zoom: initialHasCoords ? 15 : 5,
          styles: DARK_LUXE_MAP_STYLES,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: true,
        });

        const marker = new maps.Marker({
          map,
          position: startCenter,
          draggable: true,
          visible: initialHasCoords,
          animation: maps.Animation.DROP,
          title: 'Drag to adjust property pin',
        });

        const geocoder = new maps.Geocoder();
        mapInstanceRef.current = map;
        markerRef.current = marker;
        geocoderRef.current = geocoder;

        map.addListener('click', (e) => {
          if (!e?.latLng) return;
          const clickedLat = e.latLng.lat();
          const clickedLng = e.latLng.lng();
          placeMarkerAt(clickedLat, clickedLng, false);
          reverseGeocodeAndEmit(clickedLat, clickedLng);
        });

        marker.addListener('dragend', (e) => {
          if (!e?.latLng) return;
          const draggedLat = e.latLng.lat();
          const draggedLng = e.latLng.lng();
          reverseGeocodeAndEmit(draggedLat, draggedLng);
        });

        if (maps.places?.Autocomplete && searchInputRef.current) {
          const autocomplete = new maps.places.Autocomplete(searchInputRef.current, {
            fields: ['address_components', 'formatted_address', 'geometry', 'name'],
          });
          autocomplete.bindTo('bounds', map);
          autocomplete.addListener('place_changed', () => {
            const place = autocomplete.getPlace();
            const loc = place?.geometry?.location;
            if (!loc) return;

            const latNum = Number(loc.lat().toFixed(6));
            const lngNum = Number(loc.lng().toFixed(6));
            placeMarkerAt(latNum, lngNum, true);

            const { city, streetAddress } = extractAddressParts(place);
            const resolvedAddress = streetAddress || place.name || '';
            setSearchQuery(resolvedAddress);
            onSelectRef.current({
              latitude: latNum,
              longitude: lngNum,
              ...(city ? { location: city } : {}),
              ...(resolvedAddress ? { address: resolvedAddress } : {}),
            });
          });
        }

        setMapStatus('ready');
      })
      .catch((err) => {
        if (cancelled) return;
        setMapError(err.message || 'Could not initialize Google Maps.');
        setMapStatus('error');
      });

    return () => {
      cancelled = true;
    };
  }, [apiKey, placeMarkerAt, reverseGeocodeAndEmit]);

  // Sync marker when editing an existing property or updating coordinates manually
  useEffect(() => {
    if (mapStatus !== 'ready') return;
    if (hasValidCoords(latitude, longitude)) {
      placeMarkerAt(Number(latitude), Number(longitude), true);
    } else if (markerRef.current) {
      markerRef.current.setVisible(false);
    }
  }, [latitude, longitude, mapStatus, placeMarkerAt]);

  const handleGeocodeSearch = () => {
    const query = searchQuery.trim() || [address, location].filter(Boolean).join(', ');
    if (!query || !geocoderRef.current) return;

    setResolvingAddress(true);
    setMapError('');
    geocoderRef.current.geocode({ address: query }, (results, status) => {
      setResolvingAddress(false);
      if (status === 'OK' && results?.[0]?.geometry?.location) {
        const loc = results[0].geometry.location;
        const latNum = Number(loc.lat().toFixed(6));
        const lngNum = Number(loc.lng().toFixed(6));
        placeMarkerAt(latNum, lngNum, true);
        const { city, streetAddress } = extractAddressParts(results[0]);
        onSelectRef.current({
          latitude: latNum,
          longitude: lngNum,
          ...(city ? { location: city } : {}),
          ...(streetAddress ? { address: streetAddress } : {}),
        });
      } else {
        setMapError('Location not found. Try a more specific address or click on the map.');
      }
    });
  };

  const handleUseCurrentLocation = () => {
    if (!navigator.geolocation) {
      setMapError('Browser geolocation is unavailable.');
      return;
    }
    setResolvingAddress(true);
    setMapError('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const latNum = pos.coords.latitude;
        const lngNum = pos.coords.longitude;
        placeMarkerAt(latNum, lngNum, true);
        reverseGeocodeAndEmit(latNum, lngNum);
      },
      (err) => {
        setResolvingAddress(false);
        setMapError(err.message || 'Could not access your current location.');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleClearPin = () => {
    onSelectRef.current({ latitude: '', longitude: '' });
    if (markerRef.current) {
      markerRef.current.setVisible(false);
    }
  };

  const coordsPresent = hasValidCoords(latitude, longitude);

  return (
    <div className="md:col-span-2 rounded-2xl bg-slate-950/90 border border-slate-700/80 p-4 sm:p-5 space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center">
            <MapPin className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400">
              Property Location on Google Maps
            </h3>
            <p className="text-[11px] text-slate-400">
              Search an address, click the map, or drag the pin to auto-fill city, street address, and coordinates.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {mapStatus === 'ready' && (
            <button
              type="button"
              onClick={handleUseCurrentLocation}
              disabled={resolvingAddress}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-semibold text-emerald-400 cursor-pointer disabled:opacity-60"
            >
              <Crosshair className="w-3.5 h-3.5" />
              <span>My Location</span>
            </button>
          )}
          {coordsPresent && (
            <button
              type="button"
              onClick={handleClearPin}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-semibold text-slate-300 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Clear Pin</span>
            </button>
          )}
        </div>
      </div>

      {mapStatus === 'missing_key' ? (
        <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-3.5 text-xs text-amber-200 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-bold text-amber-300">
              Google Maps API key is not configured
            </p>
            <p className="text-slate-300 leading-relaxed">
              Add <code className="font-mono text-amber-300">VITE_GOOGLE_MAPS_API_KEY</code> to your{' '}
              <code className="font-mono text-amber-300">.env</code> and Vercel Environment Variables
              with <strong>Maps JavaScript API</strong>, <strong>Places API</strong>, and{' '}
              <strong>Geocoding API</strong> enabled. You can continue using the manual City, Street Address, and coordinate fields below.
            </p>
          </div>
        </div>
      ) : (
        <>
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleGeocodeSearch();
                  }
                }}
                placeholder="Search property address, landmark, or city on Google Maps..."
                className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-400"
              />
            </div>
            <button
              type="button"
              onClick={handleGeocodeSearch}
              disabled={mapStatus !== 'ready' || resolvingAddress}
              className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs cursor-pointer disabled:opacity-60 shrink-0"
            >
              {resolvingAddress ? 'Locating...' : 'Find on Map'}
            </button>
          </div>

          {mapError && (
            <div className="rounded-xl bg-rose-950/60 border border-rose-500/30 p-3 text-xs text-rose-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{mapError}</span>
            </div>
          )}

          <div className="relative w-full h-64 rounded-xl overflow-hidden border border-slate-700 bg-slate-900">
            <div ref={mapContainerRef} className="w-full h-full" />
            {mapStatus === 'loading' && (
              <div className="absolute inset-0 bg-slate-900/90 flex flex-col items-center justify-center gap-2 text-xs text-slate-300">
                <Loader2 className="w-6 h-6 text-amber-400 animate-spin" />
                <span>Loading Interactive Google Map...</span>
              </div>
            )}
          </div>
        </>
      )}

      {/* Coordinate Readout / Manual Coordinate Fallback */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
        <label className="block">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Latitude
          </span>
          <input
            type="number"
            step="any"
            min="-90"
            max="90"
            value={latitude ?? ''}
            onChange={(e) => onSelectRef.current({ latitude: e.target.value })}
            placeholder="e.g. 28.613939"
            className="w-full mt-1 rounded-xl bg-slate-900 border border-slate-700 px-3 py-2 text-xs text-emerald-300 font-mono focus:outline-none focus:border-emerald-400"
          />
        </label>

        <label className="block">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Longitude
          </span>
          <input
            type="number"
            step="any"
            min="-180"
            max="180"
            value={longitude ?? ''}
            onChange={(e) => onSelectRef.current({ longitude: e.target.value })}
            placeholder="e.g. 77.209021"
            className="w-full mt-1 rounded-xl bg-slate-900 border border-slate-700 px-3 py-2 text-xs text-amber-300 font-mono focus:outline-none focus:border-amber-400"
          />
        </label>
      </div>
    </div>
  );
};
