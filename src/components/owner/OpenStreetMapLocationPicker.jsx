import React, { useEffect, useRef, useState, useCallback } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  MapPin,
  Search,
  Crosshair,
  AlertTriangle,
  Loader2,
  RotateCcw,
} from 'lucide-react';
import {
  extractNominatimAddressParts,
  searchNominatim,
  reverseNominatim,
} from '../../utils/nominatim';

const DEFAULT_CENTER = [28.6139, 77.209];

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

function createLuxuryPinIcon() {
  return L.divIcon({
    className: 'luxe-osm-pin-wrapper',
    html: `
      <div style="width:32px;height:42px;display:flex;align-items:center;justify-content:center;filter:drop-shadow(0 4px 6px rgba(15,23,42,0.45));">
        <svg width="32" height="42" viewBox="0 0 32 42" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M16 1C8.268 1 2 7.268 2 15c0 10.5 14 25.5 14 25.5S30 25.5 30 15C30 7.268 23.732 1 16 1z" fill="#EA4335" stroke="#ffffff" stroke-width="2"/>
          <circle cx="16" cy="15" r="5" fill="#991B1B"/>
        </svg>
      </div>
    `,
    iconSize: [32, 42],
    iconAnchor: [16, 42],
  });
}

export const OpenStreetMapLocationPicker = ({
  latitude,
  longitude,
  address,
  location,
  onSelectLocation,
}) => {
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const markerRef = useRef(null);
  const onSelectRef = useRef(onSelectLocation);
  const initialCoordsRef = useRef({ latitude, longitude });
  const geocodeAbortRef = useRef(null);
  const searchAbortRef = useRef(null);
  const skipNextSuggestRef = useRef(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState('');
  const [resolvingAddress, setResolvingAddress] = useState(false);

  useEffect(() => {
    onSelectRef.current = onSelectLocation;
  }, [onSelectLocation]);

  const placeMarkerAt = useCallback((latNum, lngNum, pan = true) => {
    const map = mapInstanceRef.current;
    const marker = markerRef.current;
    if (!map || !marker) return;

    const existing = marker.getLatLng();
    const isVisible = map.hasLayer(marker);
    const alreadyAtPos =
      isVisible &&
      Math.abs(existing.lat - latNum) < 1e-6 &&
      Math.abs(existing.lng - lngNum) < 1e-6;

    if (!alreadyAtPos) {
      marker.setLatLng([latNum, lngNum]);
    }
    if (!isVisible) {
      marker.addTo(map);
    }
    if (pan && !alreadyAtPos) {
      const targetZoom = Math.max(map.getZoom() || 0, 15);
      map.setView([latNum, lngNum], targetZoom, { animate: true });
    }
  }, []);

  const reverseGeocodeAndEmit = useCallback(async (latNum, lngNum) => {
    const roundedLat = Number(latNum.toFixed(6));
    const roundedLng = Number(lngNum.toFixed(6));

    onSelectRef.current({ latitude: roundedLat, longitude: roundedLng });

    if (geocodeAbortRef.current) {
      geocodeAbortRef.current.abort();
    }
    const controller = new AbortController();
    geocodeAbortRef.current = controller;

    setResolvingAddress(true);
    setMapError('');
    try {
      const result = await reverseNominatim(roundedLat, roundedLng, {
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;

      if (result) {
        const { city, streetAddress } = extractNominatimAddressParts(result);
        onSelectRef.current({
          latitude: roundedLat,
          longitude: roundedLng,
          ...(city ? { location: city } : {}),
          ...(streetAddress ? { address: streetAddress } : {}),
        });
      }
    } catch (err) {
      if (err?.name === 'AbortError') return;
      setMapError(
        err?.message ||
          'Could not auto-fill street address from OpenStreetMap. Coordinates were saved; you can edit City and Street Address manually.'
      );
    } finally {
      if (!controller.signal.aborted) {
        setResolvingAddress(false);
      }
    }
  }, []);

  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container) return;

    const { latitude: initLat, longitude: initLng } = initialCoordsRef.current;
    const initialHasCoords = hasValidCoords(initLat, initLng);
    const startCenter = initialHasCoords
      ? [Number(initLat), Number(initLng)]
      : DEFAULT_CENTER;

    const map = L.map(container, {
      center: startCenter,
      zoom: initialHasCoords ? 15 : 5,
      zoomControl: true,
    });

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
      maxZoom: 19,
    }).addTo(map);

    const marker = L.marker(startCenter, {
      draggable: true,
      icon: createLuxuryPinIcon(),
      title: 'Drag to adjust property pin',
    });

    if (initialHasCoords) {
      marker.addTo(map);
    }

    map.on('click', (e) => {
      if (!e?.latlng) return;
      const clickedLat = e.latlng.lat;
      const clickedLng = e.latlng.lng;
      setShowSuggestions(false);
      placeMarkerAt(clickedLat, clickedLng, false);
      reverseGeocodeAndEmit(clickedLat, clickedLng);
    });

    marker.on('dragend', () => {
      const pos = marker.getLatLng();
      setShowSuggestions(false);
      reverseGeocodeAndEmit(pos.lat, pos.lng);
    });

    mapInstanceRef.current = map;
    markerRef.current = marker;
    setMapReady(true);

    // Ensure Leaflet measures container accurately inside animated modals
    const resizeTimer = setTimeout(() => {
      map.invalidateSize();
    }, 150);

    return () => {
      clearTimeout(resizeTimer);
      if (geocodeAbortRef.current) geocodeAbortRef.current.abort();
      if (searchAbortRef.current) searchAbortRef.current.abort();
      map.remove();
      mapInstanceRef.current = null;
      markerRef.current = null;
    };
  }, [placeMarkerAt, reverseGeocodeAndEmit]);

  // Sync marker when editing an existing property or updating coordinates manually
  useEffect(() => {
    if (!mapReady) return;
    if (hasValidCoords(latitude, longitude)) {
      placeMarkerAt(Number(latitude), Number(longitude), true);
    } else if (markerRef.current && mapInstanceRef.current?.hasLayer(markerRef.current)) {
      mapInstanceRef.current.removeLayer(markerRef.current);
    }
  }, [latitude, longitude, mapReady, placeMarkerAt]);

  // Debounced Nominatim autocomplete suggestions (respects 1 req/sec policy)
  useEffect(() => {
    if (skipNextSuggestRef.current) {
      skipNextSuggestRef.current = false;
      return;
    }

    const trimmed = searchQuery.trim();
    if (trimmed.length < 3) {
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const results = await searchNominatim(trimmed, {
          limit: 5,
          signal: controller.signal,
        });
        if (!controller.signal.aborted) {
          setSuggestions(results);
          setShowSuggestions(results.length > 0);
        }
      } catch (err) {
        if (err?.name !== 'AbortError') {
          setSuggestions([]);
        }
      }
    }, 650);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery]);

  const applySearchResult = (item) => {
    const latNum = Number(Number(item.lat).toFixed(6));
    const lngNum = Number(Number(item.lon).toFixed(6));
    if (!Number.isFinite(latNum) || !Number.isFinite(lngNum)) return;

    const { city, streetAddress } = extractNominatimAddressParts(item);
    const resolvedAddress = streetAddress || item.display_name || '';

    skipNextSuggestRef.current = true;
    setSearchQuery(resolvedAddress);
    setShowSuggestions(false);
    setMapError('');
    placeMarkerAt(latNum, lngNum, true);

    onSelectRef.current({
      latitude: latNum,
      longitude: lngNum,
      ...(city ? { location: city } : {}),
      ...(resolvedAddress ? { address: resolvedAddress } : {}),
    });
  };

  const handleGeocodeSearch = async () => {
    const query = searchQuery.trim() || [address, location].filter(Boolean).join(', ');
    if (!query) return;

    if (searchAbortRef.current) {
      searchAbortRef.current.abort();
    }
    const controller = new AbortController();
    searchAbortRef.current = controller;

    setResolvingAddress(true);
    setMapError('');
    try {
      const results = await searchNominatim(query, {
        limit: 5,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;

      if (results.length > 0) {
        applySearchResult(results[0]);
        if (results.length > 1) {
          setSuggestions(results);
          setShowSuggestions(true);
        }
      } else {
        setSuggestions([]);
        setShowSuggestions(false);
        setMapError('Location not found. Try a more specific address or click on the map.');
      }
    } catch (err) {
      if (err?.name === 'AbortError') return;
      setMapError(err?.message || 'Address search failed. You can click the map or enter details manually.');
    } finally {
      if (!controller.signal.aborted) {
        setResolvingAddress(false);
      }
    }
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
    if (markerRef.current && mapInstanceRef.current?.hasLayer(markerRef.current)) {
      mapInstanceRef.current.removeLayer(markerRef.current);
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
              Property Location Map
            </h3>
            <p className="text-[11px] text-slate-400">
              Search an address, click the map, or drag the pin to auto-fill city, street address, and coordinates.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {mapReady && (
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

      <div className="relative flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              const nextValue = e.target.value;
              setSearchQuery(nextValue);
              if (nextValue.trim().length < 3) {
                setSuggestions([]);
                setShowSuggestions(false);
              }
            }}
            onFocus={() => {
              if (suggestions.length > 0) setShowSuggestions(true);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleGeocodeSearch();
              } else if (e.key === 'Escape') {
                setShowSuggestions(false);
              }
            }}
            placeholder="Search property address, landmark, or city..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-400"
          />

          {showSuggestions && suggestions.length > 0 && (
            <ul className="absolute left-0 right-0 top-full mt-1.5 z-30 max-h-52 overflow-y-auto rounded-xl bg-slate-900 border border-slate-700 shadow-2xl divide-y divide-slate-800">
              {suggestions.map((item) => (
                <li key={item.place_id}>
                  <button
                    type="button"
                    onClick={() => applySearchResult(item)}
                    className="w-full text-left px-3.5 py-2.5 text-xs text-slate-200 hover:bg-slate-800 hover:text-amber-300 transition-colors flex items-start gap-2 cursor-pointer"
                  >
                    <MapPin className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                    <span className="line-clamp-2">{item.display_name}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <button
          type="button"
          onClick={handleGeocodeSearch}
          disabled={!mapReady || resolvingAddress}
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

      <div className="luxe-osm-light relative isolate z-0 w-full h-64 rounded-xl overflow-hidden border border-slate-700 bg-slate-100">
        <div ref={mapContainerRef} className="w-full h-full" />
        {!mapReady && (
          <div className="absolute inset-0 bg-slate-100/95 flex flex-col items-center justify-center gap-2 text-xs text-slate-600 z-10">
            <Loader2 className="w-6 h-6 text-emerald-600 animate-spin" />
            <span>Loading Interactive Map...</span>
          </div>
        )}
      </div>

      <p className="text-[10px] text-slate-500 flex flex-wrap items-center justify-between gap-2">
        <span>
          Map tiles &copy;{' '}
          <a
            href="https://www.openstreetmap.org/copyright"
            target="_blank"
            rel="noopener noreferrer"
            className="text-slate-400 hover:text-amber-300 underline"
          >
            OpenStreetMap
          </a>{' '}
          contributors &bull; Address search by{' '}
          <a
            href="https://nominatim.openstreetmap.org/"
            target="_blank"
            rel="noopener noreferrer"
            className="text-slate-400 hover:text-amber-300 underline"
          >
            Nominatim
          </a>
        </span>
        <span>Manual fields below remain editable at any time.</span>
      </p>

      {/* Address & Coordinate Readout / Manual Fallback */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
        <label className="block sm:col-span-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Full Address
          </span>
          <input
            type="text"
            value={address ?? ''}
            onChange={(e) => onSelectRef.current({ address: e.target.value })}
            placeholder="Street, building, area, landmark, postal code..."
            className="w-full mt-1 rounded-xl bg-slate-900 border border-slate-700 px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-400"
          />
        </label>

        <label className="block sm:col-span-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            City / Location
          </span>
          <input
            type="text"
            value={location ?? ''}
            onChange={(e) => onSelectRef.current({ location: e.target.value })}
            placeholder="e.g. New Delhi, Mumbai, Bengaluru"
            className="w-full mt-1 rounded-xl bg-slate-900 border border-slate-700 px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-400"
          />
        </label>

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
