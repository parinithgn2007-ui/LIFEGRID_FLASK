import indiaAdmin from './india_administrative.json';

export interface DistrictCentroid {
  name: string;
  lat: number;
  lng: number;
}

export const INDIA_STATES_WITH_DISTRICTS: Record<string, string[]> =
  indiaAdmin.statesAndUts;

export const INDIA_STATES_AND_UTS: string[] = Object.keys(INDIA_STATES_WITH_DISTRICTS);

export const ALL_INDIA_DISTRICTS: string[] = Array.from(
  new Set(Object.values(INDIA_STATES_WITH_DISTRICTS).flat())
).sort((a, b) => a.localeCompare(b));

export function getDistrictsForState(stateName?: string | null): string[] {
  if (!stateName) return ALL_INDIA_DISTRICTS;
  const trimmed = stateName.trim().toLowerCase();
  const matchedKey = INDIA_STATES_AND_UTS.find((s) => s.toLowerCase() === trimmed);
  return matchedKey ? INDIA_STATES_WITH_DISTRICTS[matchedKey] : ALL_INDIA_DISTRICTS;
}

// Reference coordinates used ONLY for initial map panning when no GPS/map pin exists yet.
export const DISTRICT_COORDS: Record<string, { lat: number; lng: number }> = {
  'Bengaluru Urban': { lat: 12.9716, lng: 77.5946 },
  Kodagu: { lat: 12.4244, lng: 75.7382 },
  'Dakshina Kannada': { lat: 12.9141, lng: 74.856 },
  Mysuru: { lat: 12.2958, lng: 76.6394 },
  Hassan: { lat: 13.0033, lng: 76.1004 },
  Udupi: { lat: 13.3409, lng: 74.7421 },
  Belagavi: { lat: 15.8497, lng: 74.4977 },
  'Mumbai Suburban': { lat: 19.1136, lng: 72.8697 },
  Chennai: { lat: 13.0827, lng: 80.2707 },
  Hyderabad: { lat: 17.385, lng: 78.4867 },
  Pune: { lat: 18.5204, lng: 73.8567 },
  Kochi: { lat: 9.9312, lng: 76.2673 },
  Ernakulam: { lat: 9.9816, lng: 76.2999 },
  Wayanad: { lat: 11.6854, lng: 76.132 },
  Guwahati: { lat: 26.1445, lng: 91.7362 },
  'Kamrup Metropolitan': { lat: 26.1445, lng: 91.7362 },
  Patna: { lat: 25.5941, lng: 85.1376 },
  Khordha: { lat: 20.2961, lng: 85.8245 },
  Dehradun: { lat: 30.3165, lng: 78.0322 },
  Jaipur: { lat: 26.9124, lng: 75.7873 },
  Ahmedabad: { lat: 23.0225, lng: 72.5714 },
  Kolkata: { lat: 22.5726, lng: 88.3639 },
  'New Delhi': { lat: 28.6139, lng: 77.209 },
  Leh: { lat: 34.1526, lng: 77.5771 },
  Srinagar: { lat: 34.0837, lng: 74.7973 },
  Thiruvananthapuram: { lat: 8.5241, lng: 76.9366 },
};

export const DISTRICT_NAMES: string[] = ALL_INDIA_DISTRICTS;
