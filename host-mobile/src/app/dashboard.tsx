import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  Share,
  Alert,
  ActivityIndicator,
  Linking,
} from "react-native";
import { useLocalSearchParams } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import QRCode from "react-native-qrcode-svg";
import { supabase } from "@/lib/supabase";
import {
  openMapsNavigation,
  type MapsWaypoint,
} from "@/lib/openMapsNavigation";
import { tripRequest, commandId, type NativeTrip } from "@/lib/tripsplit";

const PASSENGER_WEB_URL = process.env.EXPO_PUBLIC_PASSENGER_WEB_URL || '';
type Stop = { id: string; place_name: string; latitude: number | null; longitude: number | null; status: string; revision: number };

function param(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
}

export default function DashboardScreen() {
  const params = useLocalSearchParams<{
    sessionId: string;
    pin: string;
    destination: string;
    startLat?: string;
    startLng?: string;
  }>();

  const sessionId = param(params.sessionId);
  const pin = param(params.pin);
  const destination = param(params.destination);

  // Optional trip origin passed from the setup screen. Absent → Google Maps
  // defaults to the driver's live location.
  const startLat = Number(param(params.startLat));
  const startLng = Number(param(params.startLng));
  const origin: MapsWaypoint | null =
    Number.isFinite(startLat) &&
    Number.isFinite(startLng) &&
    (startLat !== 0 || startLng !== 0)
      ? { latitude: startLat, longitude: startLng }
      : null;

  const [stops, setStops] = useState<Stop[]>([]);
  const [trip, setTrip] = useState<NativeTrip | null>(null);
  const [syncError, setSyncError] = useState('');
  const [loading, setLoading] = useState(true);

  const inviteLink = useMemo(
    () => `${PASSENGER_WEB_URL.replace(/\/+$/, "")}/?room=${pin}`,
    [pin],
  );

  const fetchPendingStops = useCallback(async () => {
    if (!sessionId) return;

    try {
      const { trip: latest } = await tripRequest({ action: 'get', tripId: sessionId });
      setTrip(latest);
      setStops(latest.suggestions.filter(s => s.status === 'pending').map(s => ({ id: s.id, place_name: s.name, latitude: s.lat, longitude: s.lng, status: s.status, revision: s.revision })));
      setSyncError('');
    } catch (error) { setSyncError(error instanceof Error ? error.message : 'Could not sync. Please retry.'); }
  }, [sessionId]);

  useEffect(() => {
    fetchPendingStops().finally(() => setLoading(false));
    const timer = setInterval(fetchPendingStops, 5000);
    const channel = supabase.channel(`tripsplit:${sessionId}`).on('postgres_changes', {
      event: 'UPDATE', schema: 'public', table: 'tripsplit_trips', filter: `id=eq.${sessionId}`,
    }, () => { fetchPendingStops(); }).subscribe();
    return () => { clearInterval(timer); supabase.removeChannel(channel); };
  }, [sessionId, fetchPendingStops]);

  const handleShareLink = async () => {
    if (!PASSENGER_WEB_URL) { Alert.alert('Configure web URL', 'Set EXPO_PUBLIC_PASSENGER_WEB_URL to your stable Vercel URL.'); return; }
    try {
      await Share.share({
        message: `Join our road trip! Scan the QR code or open: ${inviteLink}`,
        url: inviteLink,
      });
    } catch (error) {
      console.error("Share failed:", error);
    }
  };

  const handleUpdateStop = async (
    id: string,
    newStatus: "approved" | "rejected",
  ) => {
    const stop = stops.find(s => s.id === id);
    if (!stop) return;
    try {
      const result = await tripRequest({ action: 'command', tripId: sessionId, command: {
        id: commandId(), type: 'suggestion.resolve', data: { id, status: newStatus, expectedRevision: stop.revision },
      } });
      setTrip(result.trip);
      setStops(prev => prev.filter(s => s.id !== id));
      if (newStatus === 'approved') await launchNavigationWithApprovedStops(result.trip);
    } catch (error) { Alert.alert('Update Failed', error instanceof Error ? error.message : 'Please retry.'); }
  };

  const launchNavigationWithApprovedStops = async (latest = trip) => {
    if (!latest) return;
    const allDriving = latest.legs.every(l => l.mode === 'car');
    if (!allDriving) {
      Alert.alert('Mixed travel modes', 'Use the shared web itinerary to open navigation for each journey. All stops and modes remain saved.');
      return;
    }
    const waypoints = latest.stops.slice(1, -1).map(s => ({ name: s.name, ...(s.lat != null && s.lng != null ? { latitude: s.lat, longitude: s.lng } : {}) }));
    const first = latest.stops[0];
    await openMapsNavigation(latest.destination, waypoints, first.lat != null && first.lng != null ? { latitude: first.lat, longitude: first.lng } : origin);
  };

  const renderStop = ({ item }: { item: Stop }) => (
    <View style={styles.stopCard}>
      <Text style={styles.stopName} numberOfLines={2}>
        {item.place_name}
      </Text>
      <View style={styles.stopActions}>
        <TouchableOpacity
          style={styles.approveButton}
          onPress={() => handleUpdateStop(item.id, "approved")}
          activeOpacity={0.85}
        >
          <Text style={styles.approveButtonText}>Approve</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.rejectButton}
          onPress={() => handleUpdateStop(item.id, "rejected")}
          activeOpacity={0.85}
        >
          <Text style={styles.rejectButtonText}>Reject</Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <Text style={styles.pinLabel}>ROOM PIN</Text>
        <Text style={styles.pinValue}>{trip?.pin || pin || "------"}</Text>

        {(trip?.destination || destination) ? (
          <Text style={styles.destination} numberOfLines={2}>
            → {trip?.destination || destination}
          </Text>
        ) : null}

        <View style={styles.qrRow}>
          <View style={styles.qrWrapper}>
            {pin ? (
              <QRCode
                value={inviteLink}
                size={180}
                backgroundColor="#FFFFFF"
                color="#121212"
              />
            ) : null}
          </View>

          <TouchableOpacity
            style={styles.shareButton}
            onPress={handleShareLink}
            activeOpacity={0.85}
          >
            <Text style={styles.shareButtonIcon}>↗</Text>
            <Text style={styles.shareButtonText}>Share{"\n"}Link</Text>
          </TouchableOpacity>
        </View>
      </View>

      {syncError ? <TouchableOpacity onPress={fetchPendingStops}><Text style={styles.emptyText}>{syncError} Tap to retry.</Text></TouchableOpacity> : null}
      <View style={{ flexDirection: 'row', gap: 12, paddingHorizontal: 24, paddingTop: 12 }}>
        <TouchableOpacity style={[styles.approveButton, { paddingVertical: 14 }]} onPress={() => launchNavigationWithApprovedStops()}><Text style={{ color: '#000', fontWeight: '800' }}>Open Maps</Text></TouchableOpacity>
        <TouchableOpacity style={[styles.shareButton, { minWidth: 0, minHeight: 0, paddingVertical: 14, flex: 1 }]} onPress={() => PASSENGER_WEB_URL ? Linking.openURL(inviteLink) : Alert.alert('Configure web URL', 'Set EXPO_PUBLIC_PASSENGER_WEB_URL.')}><Text style={{ color: '#fff', fontWeight: '800' }}>Trip & expenses</Text></TouchableOpacity>
      </View>
      <Text style={styles.sectionTitle}>Suggested Stops</Text>

      {loading ? (
        <ActivityIndicator color="#00E676" size="large" style={styles.loader} />
      ) : (
        <FlatList
          data={stops}
          keyExtractor={(item) => item.id}
          renderItem={renderStop}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={
            <Text style={styles.emptyText}>
              Waiting for passengers to suggest stops…
            </Text>
          }
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#121212",
  },
  header: {
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 24,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255,255,255,0.08)",
  },
  pinLabel: {
    color: "rgba(255,255,255,0.5)",
    fontSize: 20,
    fontWeight: "700",
    letterSpacing: 4,
    textAlign: "center",
  },
  pinValue: {
    color: "#00E676",
    fontSize: 72,
    fontWeight: "900",
    textAlign: "center",
    letterSpacing: 8,
    marginTop: 4,
    textShadowColor: "rgba(0, 230, 118, 0.6)",
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 16,
  },
  destination: {
    color: "#FFFFFF",
    fontSize: 24,
    fontWeight: "600",
    textAlign: "center",
    marginTop: 12,
    opacity: 0.85,
  },
  qrRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 28,
    gap: 20,
  },
  qrWrapper: {
    padding: 16,
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    borderWidth: 3,
    borderColor: "#00E676",
  },
  shareButton: {
    backgroundColor: "#1E1E1E",
    borderWidth: 2,
    borderColor: "#00E676",
    borderRadius: 16,
    paddingVertical: 24,
    paddingHorizontal: 20,
    alignItems: "center",
    justifyContent: "center",
    minWidth: 120,
    minHeight: 120,
  },
  shareButtonIcon: {
    color: "#00E676",
    fontSize: 36,
    fontWeight: "900",
    marginBottom: 4,
  },
  shareButtonText: {
    color: "#FFFFFF",
    fontSize: 20,
    fontWeight: "800",
    textAlign: "center",
    lineHeight: 26,
  },
  sectionTitle: {
    color: "#FFFFFF",
    fontSize: 28,
    fontWeight: "800",
    paddingHorizontal: 24,
    paddingTop: 20,
    paddingBottom: 12,
  },
  listContent: {
    paddingHorizontal: 24,
    paddingBottom: 32,
    flexGrow: 1,
  },
  stopCard: {
    backgroundColor: "#1E1E1E",
    borderRadius: 20,
    padding: 24,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
  },
  stopName: {
    color: "#FFFFFF",
    fontSize: 32,
    fontWeight: "700",
    marginBottom: 20,
  },
  stopActions: {
    flexDirection: "row",
    gap: 16,
  },
  approveButton: {
    flex: 1,
    backgroundColor: "#00E676",
    paddingVertical: 22,
    borderRadius: 14,
    alignItems: "center",
  },
  approveButtonText: {
    color: "#000000",
    fontSize: 26,
    fontWeight: "900",
  },
  rejectButton: {
    flex: 1,
    backgroundColor: "#FF5252",
    paddingVertical: 22,
    borderRadius: 14,
    alignItems: "center",
  },
  rejectButtonText: {
    color: "#FFFFFF",
    fontSize: 26,
    fontWeight: "900",
  },
  emptyText: {
    color: "rgba(255,255,255,0.45)",
    fontSize: 22,
    fontWeight: "600",
    textAlign: "center",
    marginTop: 40,
    paddingHorizontal: 16,
  },
  loader: {
    marginTop: 40,
  },
});
