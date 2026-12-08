import React from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";

export default function LandingScreen() {
  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        <View style={styles.hero}>
          <Text style={styles.emoji}>🚗</Text>
          <Text style={styles.title}>RoadTrip</Text>
          <Text style={styles.subtitle}>
            Host a trip. Let your passengers suggest stops. You stay in control.
          </Text>
        </View>

        <TouchableOpacity
          style={styles.startButton}
          onPress={() => router.push("/setup")}
          activeOpacity={0.85}
        >
          <Text style={styles.startButtonText}>Start a Road-Trip</Text>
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
  container: {
    flex: 1,
    justifyContent: "space-between",
    paddingHorizontal: 32,
    paddingTop: 80,
    paddingBottom: 48,
  },
  hero: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  emoji: {
    fontSize: 88,
    marginBottom: 24,
  },
  title: {
    color: "#FFFFFF",
    fontSize: 64,
    fontWeight: "900",
    textAlign: "center",
    letterSpacing: 1,
    textShadowColor: "rgba(0, 230, 118, 0.5)",
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 24,
  },
  subtitle: {
    color: "rgba(255,255,255,0.65)",
    fontSize: 22,
    fontWeight: "600",
    textAlign: "center",
    marginTop: 20,
    lineHeight: 30,
  },
  startButton: {
    backgroundColor: "#00E676",
    paddingVertical: 28,
    borderRadius: 20,
    alignItems: "center",
    shadowColor: "#00E676",
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.75,
    shadowRadius: 20,
    elevation: 12,
  },
  startButtonText: {
    color: "#000000",
    fontSize: 32,
    fontWeight: "900",
    letterSpacing: 0.5,
  },
});
