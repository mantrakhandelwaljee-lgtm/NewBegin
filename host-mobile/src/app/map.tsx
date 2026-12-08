import React, { useEffect, useState } from "react";
import { StyleSheet, View, Text, TouchableOpacity, Alert } from "react-native";
import * as Linking from "expo-linking";
import MapView, { Marker } from "react-native-maps";
import { supabase } from "@/lib/supabase";
import { useLocalSearchParams } from "expo-router";
import { tripRequest } from "@/lib/tripsplit";
// import { supabase } from "../supabaseClient";

// 1. Define what a Waypoint row looks like from your database
interface Waypoint {
  id: string;
  session_id: string | null;
  place_name: string;
  latitude: number;
  longitude: number;
  status: string;
  created_at: string;
}

export default function MapScreen() {
  const { sessionId } = useLocalSearchParams<{ sessionId: string }>();
  // 2. Tell the state to expect an array of Waypoints, not "never"
  const [approvedStops, setApprovedStops] = useState<Waypoint[]>([]);

  useEffect(() => {
    fetchApprovedStops();

    const channel = supabase
      .channel("map-updates")
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "tripsplit_trips",
          filter: `id=eq.${sessionId}`,
        },
        (payload) => {
          // 👈 Add the 'payload' parameter here
          console.log("Realtime update received:", payload);
          fetchApprovedStops();
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [sessionId]);

  const fetchApprovedStops = async () => {
    if (!sessionId) return;
    try {
      const { trip } = await tripRequest({ action: 'get', tripId: sessionId });
      setApprovedStops(trip.stops.filter(s => s.lat != null && s.lng != null).map(s => ({ id: s.id, session_id: trip.id, place_name: s.name, latitude: s.lat!, longitude: s.lng!, status: 'approved', created_at: '' })));
    } catch (error) { Alert.alert('Could not load map', error instanceof Error ? error.message : 'Please retry.'); }
  };

  const startTurnByTurnNavigation = () => {
    if (approvedStops.length === 0) {
      Alert.alert("No Stops", "Approve some passenger requests first!");
      return;
    }

    const nextStop = approvedStops[0];
    const googleMapsUrl = `google.navigation:q=${nextStop.latitude},${nextStop.longitude}`;

    Linking.canOpenURL(googleMapsUrl).then((supported) => {
      if (supported) {
        Linking.openURL(googleMapsUrl);
      } else {
        Linking.openURL(
          `maps://app?daddr=${nextStop.latitude},${nextStop.longitude}`,
        );
      }
    });
  };

  return (
    <View style={styles.container}>
      <MapView
        style={styles.map}
        initialRegion={{
          latitude: 39.8283,
          longitude: -98.5795,
          latitudeDelta: 20.0,
          longitudeDelta: 20.0,
        }}
      >
        {approvedStops.map((stop) => (
          <Marker
            key={stop.id}
            coordinate={{ latitude: stop.latitude, longitude: stop.longitude }}
            title={stop.place_name}
            pinColor="gold"
          />
        ))}
      </MapView>

      <View style={styles.overlayContainer}>
        <TouchableOpacity
          style={styles.navigateButton}
          onPress={startTurnByTurnNavigation}
        >
          <Text style={styles.navigateText}>Start Voice Navigation</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  map: { width: "100%", height: "100%" },
  overlayContainer: {
    position: "absolute",
    bottom: 40,
    width: "100%",
    alignItems: "center",
  },
  navigateButton: {
    backgroundColor: "#208AEF",
    paddingVertical: 16,
    paddingHorizontal: 32,
    borderRadius: 30,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 5,
    elevation: 8,
  },
  navigateText: {
    color: "#fff",
    fontSize: 18,
    fontWeight: "bold",
  },
});
