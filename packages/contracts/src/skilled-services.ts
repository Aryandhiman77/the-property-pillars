export const skilledServiceStatuses = [
  "PENDING",
  "ACCEPTED",
  "EN_ROUTE",
  "ARRIVED",
  "COMPLETED",
  "REJECTED",
  "CANCELLED",
] as const;
export type SkilledServiceStatus = (typeof skilledServiceStatuses)[number];
export type WorkerContactSource="HIRE"|"CALL"|"SHOW_NUMBER";
export type WorkerRequestState={contactOnly?:boolean;workerId:string;id:string;status:SkilledServiceStatus;mode:"INSTANT"|"NORMAL";createdAt:string;acceptedAt:string|null;trackingAvailable:boolean;reviewSubmitted:boolean;version:number;eta?:{arrivalAt:number;distanceMeters:number;freshUntil:number;serverTimestamp:number}};
export const skilledServiceCustomerRoles = [
  "BUYER",
  "OWNER",
  "DEALER",
  "BUILDER",
  "PROFESSIONAL",
  "VENDOR",
  "WHITE_COLLAR_SEEKER",
] as const;
export const activeSkilledServiceStatuses = [
  "ACCEPTED",
  "EN_ROUTE",
  "ARRIVED",
] as const;
export const serviceSocketPath = "/api/v1/services/socket.io";
export const serviceSocketEvents = [
  "service:request:created",
  "service:request:accepted",
  "service:request:rejected",
  "service:status:updated",
  "service:location:updated",
  "service:eta:updated",
  "service:tracking:paused",
  "service:tracking:resumed",
  "service:tracking:offline",
  "service:request:cancelled",
  "service:request:completed",
  "notification:new",
  "service:review:available",
  "service:completion-code:ready",
] as const;
export type ServicePoint = {
  source?: "GPS" | "TEST";
  latitude: number;
  longitude: number;
  accuracy: number;
  speed: number | null;
  heading: number | null;
  deviceAt: number;
  sequence: number;
  receivedAt: number;
};
export type ServiceRoute = {
  distanceMeters: number;
  etaSeconds: number;
  estimatedArrivalAt: number;
  calculatedAt: number;
  geometry: { type: "LineString"; coordinates: [number, number][] };
  routingStatus: "AVAILABLE";
  lastSuccessfulAt: number;
  routingMode: "DRIVE";
  currentSpeed: number | null;
};
export type ServiceTrackingSnapshot = {
  serviceId: string;
  reference: string;
  version: number;
  serverTimestamp: number;
  trackingStatus: string;
  point?: ServicePoint;
  selectedOrigin?: { source: "ADDRESS" | "PIN"; latitude: number; longitude: number; address: string; selectedAt: string };
  startingOrigin?: { source: "ADDRESS" | "PIN"; latitude: number; longitude: number; address: string; selectedAt: string };
  route?: ServiceRoute;
  routingStatus?: "AVAILABLE" | "UNAVAILABLE" | "STALE";
  routingStarted?: boolean;
  routingReason?: "NO_ROUTE" | "UNAVAILABLE";
  lastSuccessfulRouteAt?: number;
  arrivalRadiusMeters?: number;
  arrivalDetectedAt?: string | null;
};
export type SkilledService = {
  id: string;
  reference: string;
  status: SkilledServiceStatus;
  mode: "INSTANT" | "NORMAL";
  version: number;
  workType: string;
  category: string;
  description: string;
  contactSource?:WorkerContactSource;
  contactOnly?:boolean;
  contact?:{name:string;phone:string};
  interactions?:{source:WorkerContactSource;at:string}[];
  destinationSource?:"GPS"|"MANUAL";
  createdAt: string;
  acceptedAt: string | null;
  enRouteAt: string | null;
  arrivedAt: string | null;
  completedAt: string | null;
  rejectedAt: string | null;
  worker: { id: string; name: string; photo: string | null;hasPhone?:boolean;about?:string|null;rate?:number|null;currency?:string|null;rateType?:string|null;verified?:boolean;yearsExperience?:number|null;rating?:number|null;reviewCount?:number };
  requester: { id: string; name: string; photo?: string | null };
  city: string;
  locality: string;
  travelAvailable: boolean;
  destination?: {
    address: string;
    latitude: number | null;
    longitude: number | null;
    landmark: string | null;
    instructions: string | null;
    contactName: string;
    contactPhone: string;
  };
  cancellation: { at: string; by: string; reason: string } | null;
  rejectionReason: string | null;
  tracking: {
    status: string;
    source?: "ADDRESS" | "GPS" | "PIN";
    id?: string;
    version?: number;
    ownedBySession?: boolean;
    startedAt?: string;
    canReconnect?: boolean;
  } | null;
  arrival?: {radiusMeters:number;detectedAt:string|null};
  permissions: {
    accept: boolean;
    reject: boolean;
    cancel: boolean;
    progress: boolean;
    otp: boolean;
    complete: boolean;
    track: boolean;
    share: boolean;
    changeMode: boolean;
  };
  review: { eligible: boolean; submitted: boolean };
  history: { status: string; at: string; reason?: string }[];
};
