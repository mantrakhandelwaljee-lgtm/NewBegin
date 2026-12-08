import { Linking, Platform } from 'react-native';

export type MapsWaypoint = {
  latitude?: number;
  longitude?: number;
  name?: string;
};

/**
 * Opens the device's maps app with driving directions to `destination`,
 * routing *through* any intermediate `waypoints` (approved passenger stops)
 * in the order given. The host app moves to the background while maps stays
 * in the foreground.
 *
 * We try a list of URL schemes with `Linking.openURL` in a try/catch loop
 * rather than `Linking.canOpenURL`, because on iOS `canOpenURL` rejects for
 * any scheme not declared in `LSApplicationQueriesSchemes` (Info.plist).
 * The universal https URL is always the final fallback and opens the Google
 * Maps app when installed, otherwise the browser.
 */
export async function openMapsNavigation(
  destination: string,
  waypoints: MapsWaypoint[] = [],
  origin?: MapsWaypoint | null,
): Promise<void> {
  const trimmed = destination.trim();
  if (!trimmed) return;

  const dest = encodeURIComponent(trimmed);

  // "lat,lng|lat,lng" — Google Maps honours up to ~9 intermediate stops.
  const coords = waypoints
    .map((w) => Number.isFinite(w.latitude) && Number.isFinite(w.longitude) ? `${w.latitude},${w.longitude}` : w.name?.trim() || '')
    .filter(Boolean);

  if (coords.length > 3) {
    // Use the next journey instead of silently dropping later waypoints on mobile browsers.
    const next = encodeURIComponent(coords[0]);
    await Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${next}&travelmode=driving`);
    return;
  }
  const hasStops = coords.length > 0;
  const waypointsParam = hasStops
    ? `&waypoints=${encodeURIComponent(coords.join('|'))}`
    : '';

  // When an explicit origin is set we pass it; otherwise Google Maps defaults
  // to the driver's live location (the previous behaviour).
  const hasOrigin =
    !!origin &&
    Number.isFinite(origin.latitude) &&
    Number.isFinite(origin.longitude);
  const originParam = hasOrigin
    ? `&origin=${origin!.latitude},${origin!.longitude}`
    : '';

  // Opens the Google Maps app if installed, else the browser. Supports waypoints.
  const universal = `https://www.google.com/maps/dir/?api=1${originParam}&destination=${dest}${waypointsParam}&travelmode=driving`;

  const urls =
    Platform.select({
      ios: [
        // Google Maps app (supports an explicit start + intermediate waypoints).
        `comgooglemaps://?${
          hasOrigin ? `saddr=${origin!.latitude},${origin!.longitude}&` : ''
        }daddr=${dest}${waypointsParam}&directionsmode=driving`,
        universal,
        // Apple Maps has no multi-stop URL support, so only offer it for a
        // single-destination trip. It accepts an optional saddr start point.
        ...(hasStops
          ? []
          : [
              `maps://?${
                hasOrigin ? `saddr=${origin!.latitude},${origin!.longitude}&` : ''
              }daddr=${dest}&dirflg=d`,
              `http://maps.apple.com/?${
                hasOrigin ? `saddr=${origin!.latitude},${origin!.longitude}&` : ''
              }daddr=${dest}&dirflg=d`,
            ]),
      ],
      android: [
        // `google.navigation:` is single-destination only (no waypoints, no
        // custom origin), so whenever we have stops or an origin we must use
        // the universal Maps URL, which supports both.
        universal,
        ...(hasStops || hasOrigin
          ? []
          : [`google.navigation:q=${dest}`, `geo:0,0?q=${dest}`]),
      ],
      default: [universal],
    }) ?? [universal];

  if (!urls.includes(universal)) urls.push(universal);

  for (const url of urls) {
    try {
      await Linking.openURL(url);
      return;
    } catch {
      // Try the next maps URL scheme.
    }
  }
}
