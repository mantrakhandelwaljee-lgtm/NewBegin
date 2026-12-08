import React, { createContext, useContext, useMemo, useState } from "react";

/**
 * The trip's chosen starting point. `null` means "use the driver's live
 * location" (the app's default — Google Maps figures out the origin itself).
 */
export type StartPosition = {
  latitude: number;
  longitude: number;
  name: string;
};

type TripSetupValue = {
  startPosition: StartPosition | null;
  setStartPosition: (next: StartPosition | null) => void;
};

const TripSetupContext = createContext<TripSetupValue | null>(null);

/**
 * Holds the in-progress trip setup (currently just the starting position) so
 * the map-picker screen can hand its result back to the setup screen without
 * relying on expo-router param serialisation across back-navigation.
 */
export function TripSetupProvider({ children }: { children: React.ReactNode }) {
  const [startPosition, setStartPosition] = useState<StartPosition | null>(null);

  const value = useMemo(
    () => ({ startPosition, setStartPosition }),
    [startPosition],
  );

  return (
    <TripSetupContext.Provider value={value}>
      {children}
    </TripSetupContext.Provider>
  );
}

export function useTripSetup(): TripSetupValue {
  const ctx = useContext(TripSetupContext);
  if (!ctx) {
    throw new Error("useTripSetup must be used within a TripSetupProvider");
  }
  return ctx;
}
