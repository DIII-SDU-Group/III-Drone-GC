import type { FlightTimeline } from "../generated/contracts";

// The flights themselves arrive in the flight_data domain; a flight's
// timeline (events and segments) is read on demand.
export type FlightDataClient = {
  timeline(flightId: string): Promise<FlightTimeline>;
};

export function createFlightDataClient(proxyUrl: string, tokenProvider: () => string | null): FlightDataClient {
  const baseUrl = proxyUrl.replace(/\/+$/, "");
  return {
    timeline: async (flightId) => {
      const token = tokenProvider();
      const response = await fetch(`${baseUrl}/proxy/flight-data/flights/${encodeURIComponent(flightId)}/timeline`, {
        headers: {
          Accept: "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });
      if (!response.ok) {
        throw new Error(await errorMessage(response));
      }
      return (await response.json()) as FlightTimeline;
    },
  };
}

async function errorMessage(response: Response): Promise<string> {
  try {
    const payload = (await response.json()) as { detail?: unknown };
    if (typeof payload.detail === "string") return payload.detail;
  } catch {
    // Fall through to the status text.
  }
  return response.statusText || `HTTP ${response.status}`;
}
