import React, { useState } from "react";
import {
  StyleSheet,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Alert,
} from "react-native";
import { useRouter } from "expo-router";
import { tripRequest } from "@/lib/tripsplit";

export default function JoinScreen() {
  const [pin, setPin] = useState("");
  const [name, setName] = useState("");
  const router = useRouter();

  const handleJoin = async () => {
    try {
      const { trip } = await tripRequest({ action: 'join', pin, name });
      router.push({ pathname: '/suggest', params: { sessionId: trip.id, destination: trip.destination } });
    } catch (error) { Alert.alert('Could not join', error instanceof Error ? error.message : 'Check the code and retry.'); }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Join Trip</Text>
      <TextInput style={styles.input} placeholder="Your name" placeholderTextColor="#94a3b8" value={name} onChangeText={setName} maxLength={60}/>
      <TextInput
        style={styles.input}
        placeholder="Enter 6-Digit PIN"
        keyboardType="number-pad"
        maxLength={6}
        value={pin}
        onChangeText={setPin}
      />
      <TouchableOpacity style={styles.button} onPress={handleJoin}>
        <Text style={styles.buttonText}>Connect</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#020617",
    justifyContent: "center",
    padding: 24,
  },
  title: {
    color: "#fff",
    fontSize: 32,
    fontWeight: "bold",
    marginBottom: 20,
    textAlign: "center",
  },
  input: {
    backgroundColor: "#1e293b",
    padding: 20,
    borderRadius: 12,
    color: "#fff",
    fontSize: 24,
    textAlign: "center",
    marginBottom: 20,
  },
  button: {
    backgroundColor: "#3b82f6",
    padding: 20,
    borderRadius: 12,
    alignItems: "center",
  },
  buttonText: { color: "#fff", fontSize: 18, fontWeight: "bold" },
});
