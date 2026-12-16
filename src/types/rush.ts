export type UrgencyUi = 'Emergency' | 'Urgent' | 'Routine';

export interface PublicFacilityOption {
  facilityId: number;
  name: string;
  type: string;
  level: string;
}

export interface FacilityServiceItem {
  serviceId: number;
  facilityId: number;
  serviceName: string;
  availabilityStatus: 'Available' | 'Limited' | 'Unavailable';
  isAvailable: boolean;
  lastUpdated: string;
}

export interface BedAvailabilityItem {
  bedId: number;
  facilityId: number;
  bedType: string;
  availableBeds: number;
  lastUpdated: string;
}

export interface FacilitySpecialtyItem {
  specialtyId: number;
  facilityId: number;
  specialtyName: string;
  isAvailable: boolean;
}

export interface Facility {
  facilityId: number;
  name: string;
  type: string;
  level: string;
  address: string;
  distanceKm: string;
  contactNo: string | null;
  email: string | null;
  intakeStatus: 'Accepting referrals' | 'Limited intake' | 'Not accepting';
  mapX: number;
  mapY: number;
  lastUpdated: string;
  services: FacilityServiceItem[];
  beds: BedAvailabilityItem[];
  specialties: FacilitySpecialtyItem[];
}

export interface PatientRecord {
  patientId: number;
  lastName: string;
  firstName: string;
  middleName: string | null;
  birthdate: string;
  age: number | null;
  sex: string;
  contactNo: string | null;
  philhealthNo: string | null;
  contactPerson: string | null;
  contactPersonNo: string | null;
}

export interface VitalSignsRecord {
  vitalId: number;
  referralId: number;
  bloodPressure: string | null;
  heartRateBpm: number | null;
  spo2: string | null;
  temperature: string | null;
  gcsScore: number | null;
  respiratoryRate: number | null;
  recordedAt: string;
}

export interface StatusLogRecord {
  logId: number;
  referralId: number;
  status: string;
  title: string;
  actor: string | null;
  note: string | null;
  timestamp: string;
}

export interface TransportRecord {
  transportId: number;
  referralId: number;
  vehiclePlate: string;
  driverName: string | null;
  etaMinutes: number | null;
  distanceLeftKm: string | null;
  pickupTime: string | null;
  arrivalTime: string | null;
}

export interface BackReferralRecord {
  backReferralId: number;
  referralId: number;
  finalDiagnosis: string;
  treatmentGiven: string | null;
  medications: string | null;
  patientOutcome: string | null;
  followUpPlan: string | null;
  followUpDate: string | null;
  attendingPhysician: string | null;
  contactForQuestions: string | null;
  reportStatus: string;
  phcAcknowledged: string;
  attachmentName: string | null;
  admittedDate: string | null;
  dischargedDate: string | null;
  createdAt: string;
}

export interface ReferralMessageRecord {
  messageId: number;
  referralId: number;
  senderFacilityId: number;
  senderUserId: number | null;
  senderName: string;
  messageText: string;
  createdAt: string;
}

export interface ReferralRecord {
  referralId: number;
  referralCode: string;
  patientId: number;
  originFacilityId: number;
  destinationFacilityId: number;
  referringUserId: number;
  urgencyLevel: 'Resuscitation' | 'Emergent' | 'Urgent' | 'Semi-Urgent' | 'Non-Urgent';
  chiefComplaint: string;
  diagnosis: string;
  treatmentGiven: string | null;
  requiredService: string | null;
  assignedUnit: string | null;
  responseNote: string | null;
  transportMode: string | null;
  attachments: string[];
  currentStatus:
    | 'Draft'
    | 'Pending'
    | 'Awaiting response'
    | 'Received'
    | 'Accepted'
    | 'In Progress'
    | 'In transit'
    | 'Arrived'
    | 'Completed'
    | 'Back-referral sent'
    | 'Declined'
    | 'Cancelled';
  createdAt: string;
  updatedAt: string;
  patientName: string;
  patientFullName: string;
  patient: PatientRecord | null;
  originFacilityName: string;
  destinationFacilityName: string;
  vitals: VitalSignsRecord | null;
  statusLogs: StatusLogRecord[];
  transport: TransportRecord | null;
  messages: ReferralMessageRecord[];
  backReferral: BackReferralRecord | null;
}

export interface NotificationItem {
  notificationId: number;
  facilityId: number | null;
  type: string;
  title: string;
  description: string;
  targetTab: string;
  referralId: number | null;
  isRead: boolean;
  createdAt: string;
}

export interface UserProfile {
  userId: number;
  facilityId: number;
  facilityName: string;
  firstName: string;
  lastName: string;
  fullName: string;
  position: string;
  prcLicense: string | null;
  accountType: string;
  role: 'Administrator' | 'Moderator' | 'User';
  assignedRoles: string[];
  status: 'Pending' | 'Active' | 'Suspended' | 'Rejected';
  email: string;
  phone: string | null;
  idDocumentName: string | null;
  twoStepEnabled: boolean;
  notifPrefs: {
    incoming: boolean;
    statusUpdates: boolean;
    messages: boolean;
    backReferrals: boolean;
  };
  createdAt: string;
}

export interface RoleAuditLogItem {
  auditId: number;
  facilityId: number | null;
  actorName: string;
  description: string;
  createdAt: string;
}

export interface BootstrapPayload {
  currentUser: UserProfile;
  facilities: Facility[];
  referrals: ReferralRecord[];
  users: UserProfile[];
  notifications: NotificationItem[];
  roleAuditLogs: RoleAuditLogItem[];
}

export function mapUrgencyToUi(urgency: ReferralRecord['urgencyLevel']): UrgencyUi {
  if (urgency === 'Resuscitation' || urgency === 'Emergent') return 'Emergency';
  if (urgency === 'Urgent' || urgency === 'Semi-Urgent') return 'Urgent';
  return 'Routine';
}

export function formatRelativeTime(isoDate: string): string {
  const ts = Date.parse(isoDate);
  if (Number.isNaN(ts)) return 'Just now';
  const diffMin = Math.max(0, Math.floor((Date.now() - ts) / 60000));
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin} min ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} hr ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays === 1) return 'Yesterday';
  return `${diffDays} days ago`;
}

export function formatClockTime(isoDate: string): string {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return '--:--';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
}
