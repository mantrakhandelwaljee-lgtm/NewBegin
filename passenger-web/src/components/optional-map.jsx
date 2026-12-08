import { useEffect, useState } from 'react';
import {
  GoogleMap,
  useJsApiLoader,
  DirectionsRenderer,
  Marker,
  Autocomplete,
} from '@react-google-maps/api';
const libraries = ['places'];
const key = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || import.meta.env.VITE_GOOGLE_PLACES_API_KEY;
export default function OptionalMap({ trip }) {
  const { isLoaded, loadError } = useJsApiLoader({ googleMapsApiKey: key || '', libraries });
  const [directions, setDirections] = useState(null),
    [error, setError] = useState('');
  const routeKey = JSON.stringify({ stops: trip.stops, legs: trip.legs });
  useEffect(() => {
    if (!isLoaded) return;
    const route = JSON.parse(routeKey);
    let cancelled = false;
    const mode = route.legs[0]?.mode;
    if (
      route.legs.some((l) => l.mode !== mode) ||
      ['flight', 'bike'].includes(mode) ||
      (['bus', 'train'].includes(mode) && route.stops.length > 2) ||
      route.stops.length > 5
    )
      return;
    const travelMode = { car: 'DRIVING', bus: 'TRANSIT', train: 'TRANSIT', walking: 'WALKING' }[
      mode
    ];
    const service = new window.google.maps.DirectionsService();
    service.route(
      {
        origin: route.stops[0].name,
        destination: route.stops.at(-1).name,
        waypoints:
          travelMode === 'TRANSIT'
            ? []
            : route.stops.slice(1, -1).map((s) => ({ location: s.name, stopover: true })),
        travelMode,
      },
      (result, status) => {
        if (cancelled) return;
        if (status === 'OK') setDirections(result);
        else setError('Map routing is unavailable. Your full itinerary is saved below.');
      },
    );
    return () => {
      cancelled = true;
    };
  }, [isLoaded, routeKey]);
  if (loadError)
    return (
      <p className="map-fallback">
        Map unavailable. Your itinerary and all trip features still work.
      </p>
    );
  if (!isLoaded)
    return <p className="map-fallback">Loading optional map… Your itinerary is ready below.</p>;
  const first = trip.stops.find((s) => s.lat != null);
  return (
    <div className="optional-map">
      <GoogleMap
        mapContainerStyle={{ width: '100%', height: '280px' }}
        center={first ? { lat: first.lat, lng: first.lng } : { lat: 26.9, lng: 75.8 }}
        zoom={6}
        options={{ streetViewControl: false, mapTypeControl: false, fullscreenControl: false }}
      >
        {directions ? (
          <DirectionsRenderer directions={directions} />
        ) : (
          trip.stops
            .filter((s) => s.lat != null)
            .map((s) => <Marker key={s.id} position={{ lat: s.lat, lng: s.lng }} title={s.name} />)
        )}
      </GoogleMap>
      {error && <p>{error}</p>}
      <small>
        Map preview is optional. The itinerary is the source of truth for stop order and travel
        modes.
      </small>
    </div>
  );
}
export function PlacesInput({ value, onChange, onPlace }) {
  const { isLoaded, loadError } = useJsApiLoader({ googleMapsApiKey: key || '', libraries });
  const [autocomplete, setAutocomplete] = useState(null);
  const input = (
    <input
      value={value}
      onChange={(e) => onChange(e.target.value)}
      required
      placeholder="Food, a viewpoint, a rest stop…"
      maxLength={200}
    />
  );
  if (!isLoaded || loadError) return input;
  return (
    <Autocomplete
      onLoad={setAutocomplete}
      onPlaceChanged={() => {
        const p = autocomplete?.getPlace();
        if (p?.name)
          onPlace({
            name: p.name,
            lat: p.geometry?.location.lat() ?? null,
            lng: p.geometry?.location.lng() ?? null,
          });
      }}
    >
      {input}
    </Autocomplete>
  );
}
