export type WaypointStatus = 'pending' | 'approved' | 'rejected';

export type Session = {
  id: string;
  pin: string;
  destination: string;
  /** Optional trip origin. Null when the driver starts from their live location. */
  start_lat?: number | null;
  start_lng?: number | null;
  start_name?: string | null;
  created_at?: string;
};

/**
 * Mirrors the `waypoints` table — the canonical source of truth for suggested
 * stops. Passengers insert rows with exact GPS coordinates; the driver approves
 * or rejects them.
 */
export type Waypoint = {
  id: string;
  session_id: string;
  place_name: string;
  suggested_by: string;
  latitude: number;
  longitude: number;
  status: WaypointStatus;
  created_at?: string;
};
