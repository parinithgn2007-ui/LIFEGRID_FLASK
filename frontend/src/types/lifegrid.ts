export type UserRole = 'citizen' | 'volunteer' | 'admin';

export type AppPage =
  | 'landing'
  | 'auth'
  | 'citizen'
  | 'volunteer'
  | 'admin'
  | 'incidents'
  | 'map'
  | 'ai'
  | 'radar'
  | 'coordination'
  | 'notifications'
  | 'profile';

export type DataMode = 'demo' | 'live_flask';

export type ViewStateOverride = 'populated' | 'loading' | 'empty' | 'error';

export type IncidentSeverity = 'critical' | 'high' | 'moderate' | 'low';

export type IncidentStatus =
  | 'reported'
  | 'triaged'
  | 'dispatched'
  | 'in_progress'
  | 'resolved';

export type IncidentCategory =
  | 'flood_waterlogging'
  | 'medical_emergency'
  | 'road_obstruction'
  | 'power_outage'
  | 'structural_damage'
  | 'supply_shortage';

export type MediaCategory =
  | 'profiles'
  | 'incidents'
  | 'volunteers'
  | 'resources'
  | 'admin-uploads'
  | 'other-uploads';

export interface MediaAsset {
  id: string;
  ownerId: string;
  category: MediaCategory;
  folder: string;
  publicId: string;
  secureUrl: string;
  resourceType: string;
  mimeType: string;
  originalFilename: string;
  bytesSize: number;
  width?: number | null;
  height?: number | null;
  entityType?: string | null;
  entityId?: string | null;
  isSensitive: boolean;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface UserProfile {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  role: UserRole;
  district: string;
  state: string;
  preferredLanguage: 'en' | 'kn' | 'bilingual';
  badgeNumber?: string;
  skills?: string[];
  availability?: 'available' | 'on_mission' | 'off_duty';
  avatarUrl?: string;
  avatarAssetId?: string;
  isDemoUser?: boolean;
}

export interface IncidentTimelineEntry {
  id: string;
  timestamp: string;
  status: IncidentStatus;
  actor: string;
  note: string;
}

export interface Incident {
  id: string;
  referenceCode: string;
  title: string;
  description: string;
  kannadaSummary?: string;
  category: IncidentCategory;
  severity: IncidentSeverity;
  status: IncidentStatus;
  verificationStatus?: 'pending' | 'verified' | 'rejected';
  verifiedById?: string;
  verifiedAt?: string;
  verificationNote?: string;
  district: string;
  ward: string;
  address: string;
  latitude: number;
  longitude: number;
  reportedBy: string;
  reporterPhone: string;
  reportedAt: string;
  updatedAt: string;
  affectedPeople: number;
  assignedVolunteerId?: string;
  assignedUnitName?: string;
  imageUrl?: string;
  imageAssetId?: string;
  isSensitiveMedia?: boolean;
  mediaRestricted?: boolean;
  aiConfidence?: number;
  duplicateClusterId?: string;
  timeline: IncidentTimelineEntry[];
  isDemoRecord?: boolean;
}

export interface VolunteerUnit {
  id: string;
  userId?: string;
  fullName: string;
  callSign: string;
  roleTitle: string;
  district: string;
  skills: string[];
  languages: string[];
  availability: 'available' | 'on_mission' | 'off_duty';
  activeIncidentId?: string;
  latitude: number;
  longitude: number;
  phone: string;
  completedMissions: number;
  verifiedCredential: string;
  isDemoRecord?: boolean;
}

export interface ResourceRequest {
  id: string;
  requesterId: string;
  incidentId?: string | null;
  hubId?: string | null;
  sku: string;
  itemName: string;
  quantityRequested: number;
  targetDistrict: string;
  urgency: IncidentSeverity;
  status: 'pending' | 'approved' | 'fulfilled' | 'rejected';
  notes?: string | null;
  reviewedById?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface SupplyItem {
  sku: string;
  name: string;
  unit: string;
  quantityAvailable: number;
  minimumThreshold: number;
}

export interface SupplyHub {
  id: string;
  name: string;
  district: string;
  address: string;
  latitude: number;
  longitude: number;
  coordinatorName: string;
  contactPhone: string;
  readinessStatus: 'nominal' | 'low_stock' | 'critical_deficit';
  items: SupplyItem[];
  isDemoRecord?: boolean;
}

export interface ReliefGapZone {
  id: string;
  district: string;
  talukOrWard: string;
  populationAtRisk: number;
  activeIncidents: number;
  nearestHubDistanceKm: number;
  responseLatencyMinutes: number;
  supplyCoveragePercent: number;
  gapSeverity: 'severe' | 'elevated' | 'monitored';
  primaryShortage: string;
  recommendedAction: string;
  latitude: number;
  longitude: number;
  isDemoRecord?: boolean;
}

export interface PlatformNotification {
  id: string;
  title: string;
  message: string;
  category: 'critical_alert' | 'dispatch' | 'resource' | 'system';
  createdAt: string;
  read: boolean;
  linkedIncidentId?: string;
  targetPage?: AppPage;
  isDemoRecord?: boolean;
}

export interface ApiConfig {
  baseUrl: string;
  mode: DataMode;
  timeoutMs: number;
}

export interface ApiHealthStatus {
  reachable: boolean;
  statusCode?: number;
  latencyMs?: number;
  databaseEngine?: string;
  flaskVersion?: string;
  checkedAt: string;
  errorMessage?: string;
}

// AI Intelligence Contract Payloads (expected from Python Flask AI endpoints)
export interface AiClassificationResult {
  predictedCategory: IncidentCategory;
  predictedSeverity: IncidentSeverity;
  confidence: number;
  recommendedAgency: string;
  extractedEntities: string[];
  suggestedTitle: string;
  isDemoOutput?: boolean;
}

export interface AiDuplicateCandidate {
  incidentId: string;
  referenceCode: string;
  title: string;
  district: string;
  distanceKm: number;
  similarityScore: number;
  reason: string;
}

export interface AiSituationSummary {
  district: string;
  timeWindowHours: number;
  generatedAt: string;
  headline: string;
  operationalBrief: string;
  keyBottlenecks: string[];
  recommendedDirectives: string[];
  isDemoOutput?: boolean;
}

export interface AiDemandPredictionRow {
  district: string;
  horizonHours: 24 | 72;
  drinkingWaterLitres: number;
  medicalKits: number;
  dryRationPacks: number;
  tarpaulins: number;
  rescueBoats: number;
  confidencePercent: number;
}

export interface AiSmartMatchSuggestion {
  id: string;
  incidentId: string;
  incidentTitle: string;
  district: string;
  suggestedVolunteerId: string;
  suggestedVolunteerName: string;
  suggestedHubId: string;
  suggestedHubName: string;
  estimatedEtaMinutes: number;
  matchScorePercent: number;
  rationale: string;
  status: 'pending' | 'approved' | 'dismissed';
}

export interface AiBilingualTranslation {
  sourceLanguage: 'en' | 'kn';
  targetLanguage: 'en' | 'kn';
  sourceText: string;
  translatedText: string;
  transliteration?: string;
  urgencyDetected: IncidentSeverity;
  isDemoOutput?: boolean;
}

export interface AiImageAnalysisResult {
  detectedHazards: string[];
  suggestedCategory: IncidentCategory;
  suggestedSeverity: IncidentSeverity;
  accessibilityImpact: string;
  draftDescription: string;
  confidence: number;
  isDemoOutput?: boolean;
}

export interface AiChatMessage {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  timestamp: string;
  referencedIncidentIds?: string[];
  isDemoOutput?: boolean;
}
