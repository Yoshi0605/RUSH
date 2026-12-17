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

export const ROLE_HIERARCHY_ORDER = [
  'Facility admin',
  'Unit head',
  'Referral coordinator',
  'Physician',
  'Nurse',
  'Midwife',
  'Clinical staff',
  'Dispatch',
  'Non-clinical staff',
] as const;

export function getRoleHierarchyRank(role: string): number {
  const clean = role.trim();
  if (clean === 'Facility admin') return 0;
  if (clean.startsWith('Unit head')) return 1;
  if (clean === 'Referral coordinator') return 2;
  if (clean === 'Physician') return 3;
  if (clean === 'Nurse') return 4;
  if (clean === 'Midwife') return 5;
  if (clean === 'Clinical staff') return 6;
  if (clean === 'Dispatch') return 7;
  if (clean === 'Non-clinical staff') return 8;
  return 99;
}

export function sortRolesByHierarchy(roles: string[]): string[] {
  return [...roles].sort((a, b) => {
    const diff = getRoleHierarchyRank(a) - getRoleHierarchyRank(b);
    return diff !== 0 ? diff : a.localeCompare(b);
  });
}

export function sortStaffByRoleHierarchy<
  T extends { assignedRoles: string[]; status: string; fullName: string }
>(staff: T[]): T[] {
  return [...staff].sort((a, b) => {
    const aRoles = sortRolesByHierarchy(a.assignedRoles);
    const bRoles = sortRolesByHierarchy(b.assignedRoles);
    const maxLen = Math.max(aRoles.length, bRoles.length);

    for (let i = 0; i < maxLen; i += 1) {
      const rankA = aRoles[i] ? getRoleHierarchyRank(aRoles[i]) : 999;
      const rankB = bRoles[i] ? getRoleHierarchyRank(bRoles[i]) : 999;
      if (rankA !== rankB) return rankA - rankB;
    }

    const statusRank = (s: string) => (s === 'Active' ? 0 : s === 'Pending' ? 1 : 2);
    const stDiff = statusRank(a.status) - statusRank(b.status);
    if (stDiff !== 0) return stDiff;

    return a.fullName.localeCompare(b.fullName);
  });
}

export function getUserTopRoleRank(user: { role?: string; assignedRoles: string[] }): number {
  if (user.role === 'Administrator' || user.assignedRoles.includes('Facility admin')) {
    return 0;
  }
  if (!user.assignedRoles || user.assignedRoles.length === 0) return 99;
  return Math.min(...user.assignedRoles.map(getRoleHierarchyRank));
}

export function isFacilityAdminUser(user: { role?: string; assignedRoles: string[] }): boolean {
  return user.role === 'Administrator' || user.assignedRoles.includes('Facility admin');
}

export function canAccessUsersRoles(user: { role?: string; assignedRoles: string[] }): boolean {
  return (
    isFacilityAdminUser(user) ||
    user.assignedRoles.some((r) => r.startsWith('Unit head'))
  );
}

export function getPrimaryDisplayRole(user: {
  assignedRoles: string[];
  position: string;
}): string {
  return sortRolesByHierarchy(user.assignedRoles)[0] || user.position;
}
