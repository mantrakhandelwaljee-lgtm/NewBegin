import React, { useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import MapView, { Region } from "react-native-maps";
import * as Location from "expo-location";
import { useTripSetup } from "@/lib/trip-setup";

// Geographic centre of the contiguous US — the fallback when we have no fix.
const DEFAULT_REGION: Region = {
  latitude: 39.8283,
  longitude: -98.5795,
  latitudeDelta: 20,
  longitudeDelta: 20,
};

export default function PickLocationScreen() {
  const { setStartPosition } = useTripSetup();
  const [region, setRegion] = useState<Region>(DEFAULT_REGION);
  const [ready, setReady] = useState(false);
  const [confirming, setConfirming] = useState(false);
  // Latest map centre — the point under the fixed pin.
  const centerRef = useRef<{ latitude: number; longitude: number }>({
    latitude: DEFAULT_REGION.latitude,
    longitude: DEFAULT_REGION.longitude,
  });

  // Centre the map on the driver's current location if they allow it.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status === "granted") {
          const loc = await Location.getCurrentPositionAsync({
            accuracy: Location.Accuracy.Balanced,
          });
          if (!cancelled) {
            const next: Region = {
              latitude: loc.coords.latitude,
              longitude: loc.coords.longitude,
              latitudeDelta: 0.05,
              longitudeDelta: 0.05,
            };
            setRegion(next);
            centerRef.current = {
              latitude: next.latitude,
              longitude: next.longitude,
            };
          }
        }
      } catch {
        // Keep the default region.
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleConfirm = async () => {
    setConfirming(true);
    const { latitude, longitude } = centerRef.current;

    let name = "Selected point";
    try {
      const [place] = await Location.reverseGeocodeAsync({ latitude, longitude });
      if (place) {
        const label = [place.name, place.city].filter(Boolean).join(", ");
        if (label) name = label;
      }
    } catch {
      // Best-effort naming only.
    }

    setStartPosition({ latitude, longitude, name });
    router.back();
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <Text style={styles.headerText}>Set Starting Point</Text>
        <Text style={styles.headerSub}>
          Drag the map so the pin marks where your trip begins.
        </Text>
      </View>

      <View style={styles.mapWrapper}>
        {ready ? (
          <MapView
            style={StyleSheet.absoluteFill}
            initialRegion={region}
            onRegionChangeComplete={(r) => {
              centerRef.current = {
                latitude: r.latitude,
                longitude: r.longitude,
              };
            }}
          />
        ) : (
          <View style={styles.mapLoader}>
            <ActivityIndicator color="#00E676" size="large" />
          </View>
        )}

        {/* Fixed pin at the visual centre of the map. */}
        <View pointerEvents="none" style={styles.pinContainer}>
          <Text style={styles.pin}>📍</Text>
        </View>
      </View>

      <View style={styles.footer}>
        <TouchableOpacity
          style={styles.cancelButton}
          onPress={() => router.back()}
          activeOpacity={0.85}
        >
          <Text style={styles.cancelButtonText}>Cancel</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.confirmButton, confirming && styles.confirmDisabled]}
          onPress={handleConfirm}
          disabled={confirming}
          activeOpacity={0.85}
        >
          {confirming ? (
            <ActivityIndicator color="#000" />
          ) : (
            <Text style={styles.confirmButtonText}>Confirm this location</Text>
          )}
        </TouchableOpacity>
      </View>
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
    paddingTop: 12,
    paddingBottom: 16,
  },
  headerText: {
    color: "#FFFFFF",
    fontSize: 30,
    fontWeight: "900",
  },
  headerSub: {
    color: "rgba(255,255,255,0.6)",
    fontSize: 16,
    fontWeight: "500",
    marginTop: 6,
  },
  mapWrapper: {
    flex: 1,
    overflow: "hidden",
  },
  mapLoader: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#1E1E1E",
  },
  pinContainer: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
  },
  pin: {
    fontSize: 44,
    // Nudge up so the pin's tip sits on the exact centre.
    marginBottom: 44,
  },
  footer: {
    flexDirection: "row",
    gap: 12,
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 8,
  },
  cancelButton: {
    paddingVertical: 22,
    paddingHorizontal: 24,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.2)",
    alignItems: "center",
    justifyContent: "center",
  },
  cancelButtonText: {
    color: "#FFFFFF",
    fontSize: 18,
    fontWeight: "700",
  },
  confirmButton: {
    flex: 1,
    backgroundColor: "#00E676",
    paddingVertical: 22,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  confirmDisabled: {
    opacity: 0.7,
  },
  confirmButtonText: {
    color: "#000000",
    fontSize: 20,
    fontWeight: "900",
  },
});
