export const FIELD_LIMITS = {
  fullNameMin: 2,
  fullNameMax: 100,
  identifierMin: 3,
  identifierMax: 100,
  emailMax: 100,
  phoneMax: 20,
  prcLicenseMin: 4,
  prcLicenseMax: 30,
  passwordMin: 6,
  passwordMax: 128,
  philHealthMax: 14,
  contactPersonMax: 100,
  bpMax: 7,
  tempMax: 5,
  spo2Max: 5,
  complaintMin: 5,
  complaintMax: 1000,
  diagnosisMin: 3,
  diagnosisMax: 250,
  treatmentMax: 1000,
  responseNoteMax: 500,
  chatMessageMax: 2000,
  backRefTreatmentMax: 1500,
  backRefMedsMax: 1000,
  backRefPlanMax: 1500,
  attendingPhysicianMax: 120,
  contactQuestionsMax: 100,
  facilityNameMin: 3,
  facilityNameMax: 100,
  facilityAddressMin: 5,
  facilityAddressMax: 150,
  facilityContactMax: 25,
  searchMax: 80,
} as const;

export const ALLOWED_POSITIONS = [
  'Physician',
  'Nurse',
  'Midwife',
  'Records clerk',
  'Facility admin',
  'Driver',
] as const;

export const ALLOWED_SEX = ['Male', 'Female'] as const;

export const ALLOWED_TRANSPORT = [
  'Ambulance',
  'Patient transport vehicle',
  'Private vehicle',
] as const;

export const ALLOWED_DISCHARGE_CONDITIONS = [
  'Improved',
  'Recovered',
  'Stable for outpatient follow-up',
] as const;

export const ALLOWED_INTAKE_STATUSES = [
  'Accepting referrals',
  'Limited intake',
  'Not accepting',
] as const;

export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const IDENTIFIER_REGEX = /^([^\s@]+@[^\s@]+\.[^\s@]{2,}|[a-zA-Z0-9._-]{3,60})$/;
export const PRC_REGEX = /^[A-Za-z0-9\-\s]{4,30}$/;

export function sanitizePhoneInput(raw: string): string {
  return raw.replace(/[^0-9+\-\s()]/g, '').slice(0, FIELD_LIMITS.phoneMax);
}

export function isValidPhone(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  const digits = trimmed.replace(/[\s()-]/g, '');
  // Philippine mobile (09XXXXXXXXX, +639XXXXXXXXX, 639XXXXXXXXX) or landline / hotline (7-13 digits)
  return /^(\+?63|0)?9\d{9}$/.test(digits) || /^\+?\d{7,13}$/.test(digits);
}

export function sanitizePhilHealthInput(raw: string): string {
  return raw.replace(/[^0-9-]/g, '').slice(0, FIELD_LIMITS.philHealthMax);
}

export function isValidPhilHealth(raw: string): boolean {
  const digits = raw.replace(/-/g, '').trim();
  if (!digits) return true; // optional field
  return /^\d{12}$/.test(digits);
}

export function validateBp(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null; // optional
  const match = /^(\d{2,3})\/(\d{2,3})$/.exec(trimmed);
  if (!match) {
    return 'BP must be formatted as systolic/diastolic (e.g., 120/80).';
  }
  const sys = Number(match[1]);
  const dia = Number(match[2]);
  if (sys < 40 || sys > 300 || dia < 20 || dia > 200) {
    return 'BP values must be within physiological limits (40–300 / 20–200 mmHg).';
  }
  if (sys <= dia) {
    return 'Systolic BP must be higher than diastolic BP.';
  }
  return null;
}

export function isValidIsoDate(iso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const [yStr, mStr, dStr] = iso.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const date = new Date(y, m - 1, d);
  return (
    date.getFullYear() === y &&
    date.getMonth() === m - 1 &&
    date.getDate() === d
  );
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatNotificationBadge(count: number): string {
  if (count > 99) return '99+';
  return String(Math.max(0, count));
}
