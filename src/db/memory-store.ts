import { hashPassword, signSessionToken, verifyPassword } from '../lib/session.ts';
import {
  canAccessUsersRoles,
  getRoleHierarchyRank,
  getUserTopRoleRank,
  sortRolesByHierarchy,
} from '../types/rush.ts';
import type {
  backReferral,
  bedAvailability,
  facility,
  facilityService,
  facilitySpecialty,
  notification,
  patientInfo,
  referral,
  referralMessage,
  roleAuditLog,
  statusLog,
  transport,
  userInfo,
  vitalSigns,
} from './schema.ts';

type FacilityRow = typeof facility.$inferSelect;
type ServiceRow = typeof facilityService.$inferSelect;
type BedRow = typeof bedAvailability.$inferSelect;
type SpecialtyRow = typeof facilitySpecialty.$inferSelect;
type PatientRow = typeof patientInfo.$inferSelect;
type UserRow = typeof userInfo.$inferSelect;
type ReferralRow = typeof referral.$inferSelect;
type VitalRow = typeof vitalSigns.$inferSelect;
type StatusLogRow = typeof statusLog.$inferSelect;
type TransportRow = typeof transport.$inferSelect;
type BackReferralRow = typeof backReferral.$inferSelect;
type MessageRow = typeof referralMessage.$inferSelect;
type NotificationRow = typeof notification.$inferSelect;
type AuditRow = typeof roleAuditLog.$inferSelect;

export class MemoryHttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

interface MemDbState {
  facilities: FacilityRow[];
  services: ServiceRow[];
  beds: BedRow[];
  specialties: SpecialtyRow[];
  patients: PatientRow[];
  users: UserRow[];
  referrals: ReferralRow[];
  vitals: VitalRow[];
  statusLogs: StatusLogRow[];
  transports: TransportRow[];
  backReferrals: BackReferralRow[];
  messages: MessageRow[];
  notifications: NotificationRow[];
  roleAuditLogs: AuditRow[];
  seq: {
    facility: number;
    service: number;
    bed: number;
    specialty: number;
    patient: number;
    user: number;
    referral: number;
    vital: number;
    statusLog: number;
    transport: number;
    backReferral: number;
    message: number;
    notification: number;
    audit: number;
  };
}

let state: MemDbState | null = null;

function getStore(): MemDbState {
  if (state) return state;

  const now = Date.now();
  const minAgo = (m: number) => new Date(now - m * 60 * 1000);
  const seededAt = new Date(now - 60 * 60 * 1000);

  const facilities: FacilityRow[] = [
    {
      facilityId: 1,
      name: 'Provincial Hospital',
      type: 'Specialized Hospital',
      level: 'Level 3',
      address: 'Capitol Rd, San Fernando',
      distanceKm: '8.0',
      contactNo: '(072) 607-1102',
      email: 'er@provincialhospital.gov.ph',
      intakeStatus: 'Accepting referrals',
      mapX: 74,
      mapY: 28,
      lastUpdated: seededAt,
    },
    {
      facilityId: 2,
      name: 'Medical Center',
      type: 'Specialized Hospital',
      level: 'Level 3',
      address: 'National Hwy, San Jose',
      distanceKm: '14.0',
      contactNo: '(072) 619-4420',
      email: 'triage@medicalcenter.gov.ph',
      intakeStatus: 'Limited intake',
      mapX: 28,
      mapY: 54,
      lastUpdated: seededAt,
    },
    {
      facilityId: 3,
      name: 'District Hospital',
      type: 'Specialized Hospital',
      level: 'Level 1',
      address: 'Poblacion East, Sta. Maria',
      distanceKm: '6.0',
      contactNo: '(072) 602-8811',
      email: 'intake@districthospital.gov.ph',
      intakeStatus: 'Not accepting',
      mapX: 52,
      mapY: 76,
      lastUpdated: seededAt,
    },
    {
      facilityId: 4,
      name: 'City General Hospital',
      type: 'Specialized Hospital',
      level: 'Level 2',
      address: 'Rizal Ave, City Proper',
      distanceKm: '18.0',
      contactNo: '(072) 700-3210',
      email: 'dispatch@citygeneral.gov.ph',
      intakeStatus: 'Accepting referrals',
      mapX: 82,
      mapY: 68,
      lastUpdated: seededAt,
    },
    {
      facilityId: 5,
      name: 'RHU Poblacion',
      type: 'PHC',
      level: 'Primary Care',
      address: 'Municipal Plaza, Poblacion',
      distanceKm: '1.2',
      contactNo: '(072) 601-1940',
      email: 'rhu.poblacion@health.gov.ph',
      intakeStatus: 'Accepting referrals',
      mapX: 38,
      mapY: 36,
      lastUpdated: seededAt,
    },
    {
      facilityId: 6,
      name: 'Barangay Health Center 3',
      type: 'PHC',
      level: 'Primary Care',
      address: 'Brgy. 3 Mabini St.',
      distanceKm: '2.4',
      contactNo: '0917-555-0103',
      email: 'bhc3@health.gov.ph',
      intakeStatus: 'Accepting referrals',
      mapX: 22,
      mapY: 28,
      lastUpdated: seededAt,
    },
    {
      facilityId: 7,
      name: 'Barangay Health Center 7',
      type: 'PHC',
      level: 'Primary Care',
      address: 'Brgy. 7 Quezon Blvd.',
      distanceKm: '3.5',
      contactNo: '0917-555-0107',
      email: 'bhc7@health.gov.ph',
      intakeStatus: 'Accepting referrals',
      mapX: 46,
      mapY: 22,
      lastUpdated: seededAt,
    },
    {
      facilityId: 8,
      name: 'RHU San Isidro',
      type: 'PHC',
      level: 'Primary Care',
      address: 'San Isidro Centro',
      distanceKm: '5.1',
      contactNo: '0917-555-0122',
      email: 'rhu.sanisidro@health.gov.ph',
      intakeStatus: 'Accepting referrals',
      mapX: 62,
      mapY: 46,
      lastUpdated: seededAt,
    },
    {
      facilityId: 9,
      name: 'Barangay Health Center 1',
      type: 'PHC',
      level: 'Primary Care',
      address: 'Brgy. 1 Bonifacio',
      distanceKm: '1.8',
      contactNo: '0917-555-0101',
      email: 'bhc1@health.gov.ph',
      intakeStatus: 'Accepting referrals',
      mapX: 18,
      mapY: 70,
      lastUpdated: seededAt,
    },
  ];

  const services: ServiceRow[] = [
    { serviceId: 1, facilityId: 1, serviceName: 'ER', availabilityStatus: 'Available', isAvailable: true, lastUpdated: seededAt },
    { serviceId: 2, facilityId: 1, serviceName: 'ICU', availabilityStatus: 'Limited', isAvailable: true, lastUpdated: seededAt },
    { serviceId: 3, facilityId: 1, serviceName: 'Cardiology', availabilityStatus: 'Available', isAvailable: true, lastUpdated: seededAt },
    { serviceId: 4, facilityId: 1, serviceName: 'OB-GYN', availabilityStatus: 'Available', isAvailable: true, lastUpdated: seededAt },
    { serviceId: 5, facilityId: 1, serviceName: 'Pediatrics', availabilityStatus: 'Available', isAvailable: true, lastUpdated: seededAt },
    { serviceId: 6, facilityId: 1, serviceName: 'Laboratory', availabilityStatus: 'Available', isAvailable: true, lastUpdated: seededAt },
    { serviceId: 7, facilityId: 2, serviceName: 'ER', availabilityStatus: 'Available', isAvailable: true, lastUpdated: seededAt },
    { serviceId: 8, facilityId: 2, serviceName: 'OB-GYN', availabilityStatus: 'Available', isAvailable: true, lastUpdated: seededAt },
    { serviceId: 9, facilityId: 2, serviceName: 'Surgery', availabilityStatus: 'Limited', isAvailable: true, lastUpdated: seededAt },
    { serviceId: 10, facilityId: 3, serviceName: 'ER', availabilityStatus: 'Limited', isAvailable: true, lastUpdated: seededAt },
    { serviceId: 11, facilityId: 3, serviceName: 'Pediatrics', availabilityStatus: 'Unavailable', isAvailable: false, lastUpdated: seededAt },
    { serviceId: 12, facilityId: 4, serviceName: 'ER', availabilityStatus: 'Available', isAvailable: true, lastUpdated: seededAt },
    { serviceId: 13, facilityId: 4, serviceName: 'ICU', availabilityStatus: 'Available', isAvailable: true, lastUpdated: seededAt },
    { serviceId: 14, facilityId: 4, serviceName: 'Dialysis', availabilityStatus: 'Limited', isAvailable: true, lastUpdated: seededAt },
    { serviceId: 15, facilityId: 5, serviceName: 'Emergency room', availabilityStatus: 'Available', isAvailable: true, lastUpdated: seededAt },
    { serviceId: 16, facilityId: 5, serviceName: 'ICU', availabilityStatus: 'Limited', isAvailable: true, lastUpdated: seededAt },
    { serviceId: 17, facilityId: 5, serviceName: 'OB-GYN', availabilityStatus: 'Available', isAvailable: true, lastUpdated: seededAt },
    { serviceId: 18, facilityId: 5, serviceName: 'Pediatrics', availabilityStatus: 'Unavailable', isAvailable: false, lastUpdated: seededAt },
    { serviceId: 19, facilityId: 5, serviceName: 'Laboratory', availabilityStatus: 'Available', isAvailable: true, lastUpdated: seededAt },
  ];

  const beds: BedRow[] = [
    { bedId: 1, facilityId: 1, bedType: 'ER Trauma Bay', availableBeds: 6, lastUpdated: seededAt },
    { bedId: 2, facilityId: 1, bedType: 'ICU', availableBeds: 2, lastUpdated: seededAt },
    { bedId: 3, facilityId: 1, bedType: 'Cardiac Telemetry', availableBeds: 4, lastUpdated: seededAt },
    { bedId: 4, facilityId: 2, bedType: 'ER Bay', availableBeds: 5, lastUpdated: seededAt },
    { bedId: 5, facilityId: 2, bedType: 'OB Delivery Suite', availableBeds: 3, lastUpdated: seededAt },
    { bedId: 6, facilityId: 3, bedType: 'ER Bay', availableBeds: 1, lastUpdated: seededAt },
    { bedId: 7, facilityId: 4, bedType: 'ICU', availableBeds: 4, lastUpdated: seededAt },
  ];

  const specialties: SpecialtyRow[] = [
    { specialtyId: 1, facilityId: 1, specialtyName: 'Interventional Cardiology', isAvailable: true },
    { specialtyId: 2, facilityId: 1, specialtyName: 'Neurology & Stroke Unit', isAvailable: true },
    { specialtyId: 3, facilityId: 2, specialtyName: 'High-Risk Obstetrics', isAvailable: true },
    { specialtyId: 4, facilityId: 2, specialtyName: 'General & Trauma Surgery', isAvailable: true },
    { specialtyId: 5, facilityId: 4, specialtyName: 'Nephrology & Hemodialysis', isAvailable: true },
  ];

  const defaultNotifPrefs = {
    incoming: true,
    statusUpdates: true,
    messages: true,
    backReferrals: true,
  };

  const users: UserRow[] = [
    {
      userId: 1,
      firebaseUid: null,
      facilityId: 5,
      lastName: 'Gomez',
      firstName: 'Rosa',
      middleName: null,
      fullName: 'R. Gomez',
      position: 'Head nurse',
      prcLicense: 'PRC 0411890',
      accountType: 'phc',
      role: 'Moderator',
      assignedRoles: ['Nurse', 'Referral coordinator', 'Unit head: ER'],
      status: 'Active',
      email: 'r.gomez@rhu-poblacion.gov.ph',
      phone: '0917-220-1104',
      passwordHash: null,
      idDocumentName: null,
      twoStepEnabled: true,
      notifPrefs: { ...defaultNotifPrefs },
      createdAt: seededAt,
    },
    {
      userId: 2,
      firebaseUid: null,
      facilityId: 5,
      lastName: 'Santos',
      firstName: 'Danilo',
      middleName: null,
      fullName: 'D. Santos',
      position: 'Physician',
      prcLicense: 'PRC 0089412',
      accountType: 'phc',
      role: 'User',
      assignedRoles: ['Physician', 'Referral coordinator'],
      status: 'Active',
      email: 'd.santos@rhu-poblacion.gov.ph',
      phone: '0917-220-1105',
      passwordHash: null,
      idDocumentName: null,
      twoStepEnabled: true,
      notifPrefs: { ...defaultNotifPrefs },
      createdAt: seededAt,
    },
    {
      userId: 3,
      firebaseUid: null,
      facilityId: 5,
      lastName: 'Perez',
      firstName: 'Karen',
      middleName: null,
      fullName: 'K. Perez',
      position: 'Midwife',
      prcLicense: 'PRC 0529100',
      accountType: 'phc',
      role: 'User',
      assignedRoles: ['Midwife'],
      status: 'Active',
      email: 'k.perez@rhu-poblacion.gov.ph',
      phone: '0917-220-1106',
      passwordHash: null,
      idDocumentName: null,
      twoStepEnabled: true,
      notifPrefs: { ...defaultNotifPrefs },
      createdAt: seededAt,
    },
    {
      userId: 4,
      firebaseUid: null,
      facilityId: 5,
      lastName: 'Flores',
      firstName: 'Tomas',
      middleName: null,
      fullName: 'T. Flores',
      position: 'IT officer',
      prcLicense: null,
      accountType: 'phc',
      role: 'Administrator',
      assignedRoles: ['Facility admin'],
      status: 'Active',
      email: 't.flores@rhu-poblacion.gov.ph',
      phone: '0917-220-1107',
      passwordHash: null,
      idDocumentName: null,
      twoStepEnabled: true,
      notifPrefs: { ...defaultNotifPrefs },
      createdAt: seededAt,
    },
    {
      userId: 5,
      firebaseUid: null,
      facilityId: 5,
      lastName: 'Valdez',
      firstName: 'Nestor',
      middleName: null,
      fullName: 'N. Valdez',
      position: 'Driver',
      prcLicense: null,
      accountType: 'phc',
      role: 'User',
      assignedRoles: ['Dispatch'],
      status: 'Suspended',
      email: 'n.valdez@rhu-poblacion.gov.ph',
      phone: '0917-220-1108',
      passwordHash: null,
      idDocumentName: null,
      twoStepEnabled: true,
      notifPrefs: { ...defaultNotifPrefs },
      createdAt: seededAt,
    },
    {
      userId: 6,
      firebaseUid: null,
      facilityId: 5,
      lastName: 'Bautista',
      firstName: 'Andrea',
      middleName: null,
      fullName: 'A. Bautista',
      position: 'Nurse',
      prcLicense: 'PRC 0123456',
      accountType: 'phc',
      role: 'User',
      assignedRoles: ['Clinical staff'],
      status: 'Pending',
      email: 'a.bautista@rhu-poblacion.gov.ph',
      phone: '0918-410-2201',
      passwordHash: null,
      idDocumentName: 'PRC_ID_ABautista.pdf',
      twoStepEnabled: true,
      notifPrefs: { ...defaultNotifPrefs },
      createdAt: seededAt,
    },
    {
      userId: 7,
      firebaseUid: null,
      facilityId: 5,
      lastName: 'Cruz',
      firstName: 'Marco',
      middleName: null,
      fullName: 'M. Cruz',
      position: 'Records clerk',
      prcLicense: 'Employee ID',
      accountType: 'phc',
      role: 'User',
      assignedRoles: ['Non-clinical staff'],
      status: 'Pending',
      email: 'm.cruz@rhu-poblacion.gov.ph',
      phone: '0918-410-2202',
      passwordHash: null,
      idDocumentName: 'EmployeeID_MCruz.jpg',
      twoStepEnabled: true,
      notifPrefs: { ...defaultNotifPrefs },
      createdAt: seededAt,
    },
    {
      userId: 8,
      firebaseUid: null,
      facilityId: 5,
      lastName: 'Lim',
      firstName: 'Joanna',
      middleName: null,
      fullName: 'J. Lim',
      position: 'Physician',
      prcLicense: 'PRC 0654321',
      accountType: 'phc',
      role: 'User',
      assignedRoles: ['Clinical staff'],
      status: 'Pending',
      email: 'j.lim@rhu-poblacion.gov.ph',
      phone: '0918-410-2203',
      passwordHash: null,
      idDocumentName: 'PRC_ID_JLim.pdf',
      twoStepEnabled: true,
      notifPrefs: { ...defaultNotifPrefs },
      createdAt: seededAt,
    },
  ];

  const patients: PatientRow[] = [
    { patientId: 1, lastName: 'Dela Cruz', firstName: 'Juan', middleName: null, birthdate: '1968-04-12', age: 58, sex: 'Male', contactNo: '0917-301-1001', philhealthNo: '12-094128412-3', contactPerson: 'Elena Dela Cruz', contactPersonNo: '0917-301-1002', createdAt: seededAt },
    { patientId: 2, lastName: 'Aquino', firstName: 'Paula', middleName: null, birthdate: '1992-08-21', age: 34, sex: 'Female', contactNo: '0917-302-2001', philhealthNo: null, contactPerson: 'Ramon Aquino', contactPersonNo: '0917-302-2002', createdAt: seededAt },
    { patientId: 3, lastName: 'Ramos', firstName: 'Carlo', middleName: null, birthdate: '2019-02-14', age: 7, sex: 'Male', contactNo: null, philhealthNo: null, contactPerson: 'Maricel Ramos', contactPersonNo: '0918-441-5521', createdAt: seededAt },
    { patientId: 4, lastName: 'Villanueva', firstName: 'Elena', middleName: null, birthdate: '1981-09-03', age: 45, sex: 'Female', contactNo: null, philhealthNo: null, contactPerson: 'Pedro Villanueva', contactPersonNo: '0919-881-3342', createdAt: seededAt },
    { patientId: 5, lastName: 'Torres', firstName: 'Gregorio', middleName: null, birthdate: '1962-01-19', age: 64, sex: 'Male', contactNo: null, philhealthNo: null, contactPerson: 'Lucia Torres', contactPersonNo: '0920-112-4412', createdAt: seededAt },
    { patientId: 6, lastName: 'Santos', firstName: 'Maria', middleName: null, birthdate: '1975-11-30', age: 50, sex: 'Female', contactNo: null, philhealthNo: null, contactPerson: 'Jose Santos', contactPersonNo: '0917-774-8890', createdAt: seededAt },
    { patientId: 7, lastName: 'Reyes', firstName: 'Arturo', middleName: null, birthdate: '1985-05-08', age: 41, sex: 'Male', contactNo: null, philhealthNo: null, contactPerson: 'Ana Reyes', contactPersonNo: '0917-662-1190', createdAt: seededAt },
    { patientId: 8, lastName: 'Garcia', firstName: 'Roberto', middleName: null, birthdate: '1970-06-15', age: 56, sex: 'Male', contactNo: null, philhealthNo: null, contactPerson: 'Grace Garcia', contactPersonNo: '0918-551-9920', createdAt: seededAt },
    { patientId: 9, lastName: 'Mendoza', firstName: 'Lorna', middleName: null, birthdate: '1989-12-01', age: 37, sex: 'Female', contactNo: null, philhealthNo: null, contactPerson: 'Mark Mendoza', contactPersonNo: '0919-330-4410', createdAt: seededAt },
  ];

  const referrals: ReferralRow[] = [
    { referralId: 1, referralCode: 'RF-0012', patientId: 1, originFacilityId: 6, destinationFacilityId: 2, referringUserId: 2, urgencyLevel: 'Emergent', chiefComplaint: 'Chest pain radiating to left arm for 2 hours, with sweating.', diagnosis: 'Suspected acute coronary syndrome.', treatmentGiven: 'Aspirin 300 mg chewed, O2 via nasal cannula, IV line started.', requiredService: 'Cardiology', assignedUnit: 'Emergency Room', responseNote: null, transportMode: 'Ambulance', attachments: ['ECG_0912.pdf', 'CBC_result.jpg'], currentStatus: 'In transit', createdAt: minAgo(28), updatedAt: minAgo(3) },
    { referralId: 2, referralCode: 'RF-0013', patientId: 2, originFacilityId: 5, destinationFacilityId: 2, referringUserId: 2, urgencyLevel: 'Urgent', chiefComplaint: 'Severe headache and blurred vision at 36 weeks gestation.', diagnosis: 'Severe preeclampsia, rule out eclampsia.', treatmentGiven: 'MgSO4 loading dose administered IM, left lateral positioning.', requiredService: 'OB-GYN', assignedUnit: null, responseNote: null, transportMode: 'Ambulance', attachments: ['Urinalysis_0913.pdf'], currentStatus: 'Awaiting response', createdAt: minAgo(9), updatedAt: minAgo(9) },
    { referralId: 3, referralCode: 'RF-0014', patientId: 3, originFacilityId: 7, destinationFacilityId: 3, referringUserId: 2, urgencyLevel: 'Urgent', chiefComplaint: 'Persistent high fever for 3 days with fast breathing and retractions.', diagnosis: 'Pediatric community-acquired pneumonia, moderate-high risk.', treatmentGiven: 'Paracetamol 250mg syrup, nebulization with salbutamol.', requiredService: 'Pediatrics', assignedUnit: null, responseNote: null, transportMode: 'Patient transport vehicle', attachments: ['CBC_Ramos.pdf'], currentStatus: 'Awaiting response', createdAt: minAgo(15), updatedAt: minAgo(15) },
    { referralId: 4, referralCode: 'RF-0015', patientId: 4, originFacilityId: 8, destinationFacilityId: 1, referringUserId: 2, urgencyLevel: 'Non-Urgent', chiefComplaint: 'Right upper quadrant abdominal pain post-meals for 2 weeks.', diagnosis: 'Symptomatic cholelithiasis for surgical evaluation.', treatmentGiven: 'Hyoscine-N-butylbromide 10mg PO given.', requiredService: 'Surgery', assignedUnit: 'Surgery OPD', responseNote: null, transportMode: 'Private vehicle', attachments: ['UTZ_Abdomen.pdf'], currentStatus: 'Accepted', createdAt: minAgo(32), updatedAt: minAgo(20) },
    { referralId: 5, referralCode: 'RF-0016', patientId: 5, originFacilityId: 9, destinationFacilityId: 4, referringUserId: 2, urgencyLevel: 'Non-Urgent', chiefComplaint: 'Uncontrolled blood sugar and non-healing foot ulcer.', diagnosis: 'Type 2 Diabetes Mellitus with Wagner Grade 2 foot ulcer.', treatmentGiven: 'Wound dressing done, Metformin continued.', requiredService: 'Dialysis', assignedUnit: 'Internal Medicine', responseNote: null, transportMode: 'Patient transport vehicle', attachments: ['FBS_HbA1c.pdf'], currentStatus: 'Accepted', createdAt: minAgo(48), updatedAt: minAgo(35) },
    { referralId: 6, referralCode: 'RF-0011', patientId: 6, originFacilityId: 5, destinationFacilityId: 2, referringUserId: 2, urgencyLevel: 'Urgent', chiefComplaint: 'Acute dyspnea and bilateral ankle edema.', diagnosis: 'Decompensated heart failure, NYHA Class III.', treatmentGiven: 'Furosemide 40mg IV bolus given.', requiredService: 'Cardiology', assignedUnit: null, responseNote: null, transportMode: 'Ambulance', attachments: ['CXR_Santos.jpg'], currentStatus: 'Awaiting response', createdAt: minAgo(12), updatedAt: minAgo(12) },
    { referralId: 7, referralCode: 'RF-0010', patientId: 7, originFacilityId: 5, destinationFacilityId: 3, referringUserId: 2, urgencyLevel: 'Non-Urgent', chiefComplaint: 'Lacerated wound on right forearm requiring tendon exploration.', diagnosis: 'Deep forearm laceration, r/o flexor tendon injury.', treatmentGiven: 'Pressure dressing, ATS/TT prophylaxis given.', requiredService: 'ER', assignedUnit: 'Minor OR', responseNote: null, transportMode: 'Patient transport vehicle', attachments: [], currentStatus: 'Accepted', createdAt: minAgo(40), updatedAt: minAgo(30) },
    { referralId: 8, referralCode: 'RF-0009', patientId: 8, originFacilityId: 5, destinationFacilityId: 2, referringUserId: 2, urgencyLevel: 'Urgent', chiefComplaint: 'Sudden right-sided weakness and slurred speech.', diagnosis: 'Acute ischemic stroke, left MCA territory.', treatmentGiven: 'Airway secured, BP monitored, NPO.', requiredService: 'ER', assignedUnit: 'Neurology Ward', responseNote: null, transportMode: 'Ambulance', attachments: ['Neuro_Exam_0009.pdf'], currentStatus: 'Arrived', createdAt: minAgo(90), updatedAt: minAgo(60) },
    { referralId: 9, referralCode: 'RF-0008', patientId: 9, originFacilityId: 5, destinationFacilityId: 1, referringUserId: 2, urgencyLevel: 'Non-Urgent', chiefComplaint: 'Post-partum hemorrhage, stabilized after uterotonics.', diagnosis: 'Uterine atony post-NSD, resolved.', treatmentGiven: 'Oxytocin drip started, uterine massage.', requiredService: 'OB-GYN', assignedUnit: 'OB Ward', responseNote: null, transportMode: 'Ambulance', attachments: ['OB_Summary.pdf'], currentStatus: 'Back-referral sent', createdAt: minAgo(200), updatedAt: minAgo(180) },
  ];

  const vitals: VitalRow[] = [
    { vitalId: 1, referralId: 1, bloodPressure: '150/95', heartRateBpm: 112, respiratoryRate: 24, temperature: '37.8', spo2: '93.0', gcsScore: 15, recordedAt: minAgo(28) },
    { vitalId: 2, referralId: 2, bloodPressure: '165/105', heartRateBpm: 98, respiratoryRate: 20, temperature: '36.9', spo2: '97.0', gcsScore: 15, recordedAt: minAgo(9) },
    { vitalId: 3, referralId: 3, bloodPressure: '95/60', heartRateBpm: 134, respiratoryRate: 32, temperature: '39.2', spo2: '92.0', gcsScore: 15, recordedAt: minAgo(15) },
    { vitalId: 4, referralId: 4, bloodPressure: '128/82', heartRateBpm: 78, respiratoryRate: 18, temperature: '36.6', spo2: '99.0', gcsScore: 15, recordedAt: minAgo(32) },
    { vitalId: 5, referralId: 5, bloodPressure: '136/84', heartRateBpm: 82, respiratoryRate: 18, temperature: '36.7', spo2: '98.0', gcsScore: 15, recordedAt: minAgo(48) },
    { vitalId: 6, referralId: 6, bloodPressure: '148/92', heartRateBpm: 104, respiratoryRate: 26, temperature: '37.1', spo2: '91.0', gcsScore: 15, recordedAt: minAgo(12) },
    { vitalId: 7, referralId: 7, bloodPressure: '120/78', heartRateBpm: 86, respiratoryRate: 18, temperature: '36.8', spo2: '99.0', gcsScore: 15, recordedAt: minAgo(40) },
    { vitalId: 8, referralId: 8, bloodPressure: '170/100', heartRateBpm: 88, respiratoryRate: 20, temperature: '37.0', spo2: '96.0', gcsScore: 13, recordedAt: minAgo(90) },
    { vitalId: 9, referralId: 9, bloodPressure: '110/70', heartRateBpm: 92, respiratoryRate: 19, temperature: '36.7', spo2: '98.0', gcsScore: 15, recordedAt: minAgo(200) },
  ];

  const statusLogs: StatusLogRow[] = [
    { logId: 1, referralId: 1, status: 'Pending', title: 'Referral submitted', actor: 'PHC staff', note: null, timestamp: minAgo(28) },
    { logId: 2, referralId: 1, status: 'Accepted', title: 'Accepted by receiving facility', actor: 'Medical Center', note: null, timestamp: minAgo(22) },
    { logId: 3, referralId: 1, status: 'In Progress', title: 'Ambulance dispatched', actor: 'Dispatch', note: null, timestamp: minAgo(19) },
    { logId: 4, referralId: 1, status: 'In Progress', title: 'Patient picked up', actor: 'Ambulance Team 2', note: null, timestamp: minAgo(8) },
    { logId: 5, referralId: 1, status: 'In transit', title: 'In transit', actor: 'Now · ETA 12 min', note: null, timestamp: minAgo(3) },
  ];

  const transports: TransportRow[] = [
    { transportId: 1, referralId: 1, vehiclePlate: 'SKT-412', driverName: 'M. Navarro', etaMinutes: 12, distanceLeftKm: '5.2', pickupTime: minAgo(8), arrivalTime: null },
    { transportId: 2, referralId: 8, vehiclePlate: 'SKT-108', driverName: 'R. Castillo', etaMinutes: 0, distanceLeftKm: '0.0', pickupTime: minAgo(75), arrivalTime: minAgo(60) },
  ];

  const messages: MessageRow[] = [
    { messageId: 1, referralId: 1, senderFacilityId: 2, senderUserId: null, senderName: 'Medical Center', messageText: 'ER team is ready to receive the patient. Please send the latest BP on arrival.', createdAt: minAgo(7) },
    { messageId: 2, referralId: 1, senderFacilityId: 6, senderUserId: null, senderName: 'You', messageText: 'Noted. BP 150/95 taken at 09:30.', createdAt: minAgo(5) },
    { messageId: 3, referralId: 1, senderFacilityId: 2, senderUserId: null, senderName: 'Medical Center', messageText: 'Thanks, ER team is ready.', createdAt: minAgo(4) },
  ];

  const backReferrals: BackReferralRow[] = [
    {
      backReferralId: 1,
      referralId: 8,
      finalDiagnosis: '',
      treatmentGiven: '',
      medications: '',
      patientOutcome: '',
      followUpPlan: '',
      followUpDate: '',
      attendingPhysician: '',
      contactForQuestions: '',
      reportStatus: 'Draft',
      phcAcknowledged: 'Pending',
      attachmentName: null,
      admittedDate: '12/15/2026',
      dischargedDate: '12/16/2026',
      createdAt: seededAt,
    },
    {
      backReferralId: 2,
      referralId: 9,
      finalDiagnosis: 'Post-partum uterine atony, resolved',
      treatmentGiven: 'IV Oxytocin 20U infusion, 1u PRBC transfused, close hemodynamic monitoring.',
      medications: 'Ferrous sulfate + Folic acid 1 tab OD for 30 days, Cefalexin 500mg TID x 7d.',
      patientOutcome: 'Recovered',
      followUpPlan: 'Monitor lochia, hemoglobin re-check in 1 week at RHU Poblacion.',
      followUpDate: '12/23/2026',
      attendingPhysician: 'Dr. C. Villanueva, PRC 0074321',
      contactForQuestions: '(072) 607-1102',
      reportStatus: 'Done',
      phcAcknowledged: 'Pending',
      attachmentName: 'Discharge_Summary_RF0008.pdf',
      admittedDate: '12/13/2026',
      dischargedDate: '12/15/2026',
      createdAt: seededAt,
    },
  ];

  const notifications: NotificationRow[] = [
    { notificationId: 1, facilityId: 5, type: 'incoming', title: 'New incoming referral', description: 'RF-0016 from Barangay Health Center 1 · Routine', targetTab: 'referrals', referralId: 5, isRead: false, createdAt: minAgo(2) },
    { notificationId: 2, facilityId: 5, type: 'message', title: 'New message from Medical Center', description: '"ER team is ready to receive the patient."', targetTab: 'tracking', referralId: 1, isRead: false, createdAt: minAgo(5) },
    { notificationId: 3, facilityId: 5, type: 'ambulance', title: 'Patient picked up', description: 'RF-0012 is now in transit · ETA 12 min', targetTab: 'tracking', referralId: 1, isRead: false, createdAt: minAgo(9) },
    { notificationId: 4, facilityId: 5, type: 'accepted', title: 'Referral accepted', description: 'District Hospital accepted RF-0010', targetTab: 'referrals', referralId: 7, isRead: true, createdAt: minAgo(40) },
    { notificationId: 5, facilityId: 5, type: 'info', title: 'More information requested', description: 'Medical Center asked for vitals on RF-0011', targetTab: 'referrals', referralId: 6, isRead: true, createdAt: minAgo(60) },
    { notificationId: 6, facilityId: 5, type: 'backref', title: 'Back-referral received', description: 'Treatment summary for RF-0008', targetTab: 'back-referrals', referralId: 9, isRead: true, createdAt: minAgo(180) },
  ];

  const roleAuditLogs: AuditRow[] = [
    { auditId: 1, facilityId: 5, actorName: 'T. Flores', description: 'T. Flores gave R. Gomez "Unit head: ER"', createdAt: minAgo(45) },
    { auditId: 2, facilityId: 5, actorName: 'T. Flores', description: 'T. Flores approved D. Santos', createdAt: minAgo(1440) },
    { auditId: 3, facilityId: 5, actorName: 'T. Flores', description: 'T. Flores suspended N. Valdez', createdAt: minAgo(2880) },
  ];

  state = {
    facilities,
    services,
    beds,
    specialties,
    patients,
    users,
    referrals,
    vitals,
    statusLogs,
    transports,
    backReferrals,
    messages,
    notifications,
    roleAuditLogs,
    seq: {
      facility: facilities.length,
      service: services.length,
      bed: beds.length,
      specialty: specialties.length,
      patient: patients.length,
      user: users.length,
      referral: referrals.length,
      vital: vitals.length,
      statusLog: statusLogs.length,
      transport: transports.length,
      backReferral: backReferrals.length,
      message: messages.length,
      notification: notifications.length,
      audit: roleAuditLogs.length,
    },
  };

  return state;
}

function formatEncoderName(identifier: string): { firstName: string; lastName: string; fullName: string } {
  const local = (identifier.split('@')[0] || 'encoder').replace(/[^a-zA-Z0-9._-]+/g, ' ');
  const tokens = local
    .split(/[._\s-]+/)
    .map((t) => t.trim())
    .filter(Boolean);
  if (tokens.length === 0) {
    return { firstName: 'RUSH', lastName: 'Encoder', fullName: 'RUSH Encoder' };
  }
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
  const firstName = cap(tokens[0]).slice(0, 50);
  const lastName = (tokens.length > 1 ? tokens.slice(1).map(cap).join(' ') : 'Staff').slice(0, 50);
  const fullName = `${firstName} ${lastName}`.slice(0, 150);
  return { firstName, lastName, fullName };
}

export function resetMemoryStoreForTests(): void {
  state = null;
}

export const memDb = {
  getPublicFacilities() {
    const s = getStore();
    return [...s.facilities]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((f) => ({
        facilityId: f.facilityId,
        name: f.name,
        type: f.type,
        level: f.level,
      }));
  },

  syncOrFetchUser(
    firebaseUid: string,
    email: string,
    displayName?: string,
    requestedFacilityId?: number,
    userIdHint?: number
  ) {
    const s = getStore();
    if (userIdHint) {
      const found = s.users.find((u) => u.userId === userIdHint);
      if (found) return found;
      throw new MemoryHttpError(401, 'Session user not found.');
    }

    const byUid = s.users.find((u) => u.firebaseUid === firebaseUid);
    if (byUid) return byUid;

    if (email) {
      const byEmail = s.users.find((u) => u.email.toLowerCase() === email.toLowerCase());
      if (byEmail) {
        byEmail.firebaseUid = firebaseUid;
        return byEmail;
      }
    }

    const defaultFacility =
      s.facilities.find((f) => f.facilityId === requestedFacilityId) ||
      s.facilities.find((f) => f.name === 'RHU Poblacion') ||
      s.facilities[0];

    const nameParts = (displayName || email.split('@')[0] || 'Clinician').trim().split(/\s+/);
    const firstName = nameParts[0] || 'Clinician';
    const lastName = nameParts.length > 1 ? nameParts.slice(1).join(' ') : 'User';
    const fullName = displayName || `${firstName} ${lastName}`;

    const isFirstFirebaseUser = !s.users.some((u) => u.firebaseUid !== null);
    const created: UserRow = {
      userId: ++s.seq.user,
      firebaseUid,
      facilityId: defaultFacility.facilityId,
      firstName: firstName.slice(0, 50),
      lastName: lastName.slice(0, 50),
      middleName: null,
      fullName: fullName.slice(0, 150),
      position: 'Referral Coordinator',
      prcLicense: isFirstFirebaseUser ? 'PRC 0892410' : 'Google Verified',
      accountType: defaultFacility.type === 'PHC' ? 'phc' : 'specialized',
      role: isFirstFirebaseUser ? 'Administrator' : 'User',
      assignedRoles: isFirstFirebaseUser
        ? ['Facility admin', 'Referral coordinator', 'Clinical staff']
        : ['Clinical staff'],
      status: isFirstFirebaseUser ? 'Active' : 'Pending',
      email: email || `${firebaseUid}@rush.local`,
      phone: '0917-000-0000',
      passwordHash: null,
      idDocumentName: isFirstFirebaseUser ? null : 'Google_SSO_Account',
      twoStepEnabled: true,
      notifPrefs: { incoming: true, statusUpdates: true, messages: true, backReferrals: true },
      createdAt: new Date(),
    };
    s.users.push(created);

    if (!isFirstFirebaseUser) {
      s.notifications.push({
        notificationId: ++s.seq.notification,
        facilityId: created.facilityId,
        type: 'user_request',
        title: 'New staff sign-up request',
        description: `${created.fullName} (${created.email}) signed in via Google and is awaiting admin approval`,
        targetTab: 'users',
        referralId: null,
        isRead: false,
        createdAt: new Date(),
      });
    }
    return created;
  },

  authenticateWithCredentials(payload: {
    facilityId: number;
    identifier: string;
    password: string;
  }) {
    const s = getStore();
    const selectedFacility = s.facilities.find((f) => f.facilityId === payload.facilityId);
    if (!selectedFacility) {
      throw new MemoryHttpError(400, 'Selected facility does not exist.');
    }

    const rawId = payload.identifier.trim().toLowerCase();
    const isEmailInput = rawId.includes('@');
    const normalizedEmail = isEmailInput ? rawId : `${rawId}@encoder.rush.local`;

    let activeUser = s.users.find((u) => u.email.toLowerCase() === rawId);
    if (!activeUser && !isEmailInput) {
      activeUser = s.users.find((u) => {
        const em = u.email.toLowerCase();
        const local = em.split('@')[0];
        return em === normalizedEmail || local === rawId;
      });
    }

    if (activeUser) {
      if (activeUser.status === 'Pending') {
        throw new MemoryHttpError(403, 'Your account is pending approval by your facility administrator.');
      }
      if (activeUser.status === 'Suspended') {
        throw new MemoryHttpError(403, 'Your account has been suspended. Contact your facility administrator.');
      }
      if (activeUser.status === 'Rejected') {
        throw new MemoryHttpError(403, 'Your registration request was declined by the facility administrator.');
      }

      if (activeUser.passwordHash) {
        const valid = verifyPassword(payload.password, activeUser.passwordHash);
        if (!valid) {
          throw new MemoryHttpError(401, 'Incorrect password for this account.');
        }
        if (activeUser.facilityId !== payload.facilityId) {
          if (activeUser.role === 'Administrator') {
            activeUser.facilityId = payload.facilityId;
          } else {
            throw new MemoryHttpError(403, 'Selected facility does not match your registered facility.');
          }
        }
      } else {
        activeUser.passwordHash = hashPassword(payload.password);
        if (activeUser.role === 'Administrator') {
          activeUser.facilityId = payload.facilityId;
        }
      }
    } else {
      const { firstName, lastName, fullName } = formatEncoderName(rawId);
      activeUser = {
        userId: ++s.seq.user,
        firebaseUid: null,
        facilityId: selectedFacility.facilityId,
        firstName,
        lastName,
        middleName: null,
        fullName,
        position: 'Encoder / Coordinator',
        prcLicense: 'Encoding Session',
        accountType: selectedFacility.type === 'PHC' ? 'phc' : 'specialized',
        role: 'User',
        assignedRoles: ['Clinical staff', 'Referral coordinator'],
        status: 'Active',
        email: normalizedEmail.slice(0, 100),
        phone: '0917-000-0000',
        passwordHash: hashPassword(payload.password),
        idDocumentName: null,
        twoStepEnabled: true,
        notifPrefs: { incoming: true, statusUpdates: true, messages: true, backReferrals: true },
        createdAt: new Date(),
      };
      s.users.push(activeUser);
      s.notifications.push({
        notificationId: ++s.seq.notification,
        facilityId: selectedFacility.facilityId,
        type: 'user_request',
        title: 'New staff account created',
        description: `${activeUser.fullName} started an active clinician session at ${selectedFacility.name}`,
        targetTab: 'users',
        referralId: null,
        isRead: false,
        createdAt: new Date(),
      });
    }

    const token = signSessionToken({
      userId: activeUser.userId,
      uid: `rush-user-${activeUser.userId}`,
      email: activeUser.email,
      facilityId: activeUser.facilityId,
      role: activeUser.role,
    });

    const { passwordHash: _omit, ...safeUser } = activeUser;
    return { token, user: safeUser };
  },

  registerCredentialsAccount(payload: {
    accountType: 'phc' | 'specialized';
    fullName: string;
    position: string;
    facilityId: number;
    email: string;
    phone: string;
    password: string;
    idDocumentName: string;
    prcLicense?: string;
  }) {
    const s = getStore();
    const fac = s.facilities.find((f) => f.facilityId === payload.facilityId);
    if (!fac) {
      throw new MemoryHttpError(400, 'Please select a valid facility.');
    }

    const normalizedEmail = payload.email.trim().toLowerCase();
    if (s.users.some((u) => u.email.toLowerCase() === normalizedEmail)) {
      throw new MemoryHttpError(409, 'An account with this work email already exists. Please log in instead.');
    }

    const parts = payload.fullName.trim().split(/\s+/);
    const firstName = (parts[0] || 'Staff').slice(0, 50);
    const lastName = (parts.slice(1).join(' ') || 'Member').slice(0, 50);
    const assignedRoles =
      payload.position === 'Records clerk'
        ? ['Non-clinical staff']
        : ['Clinical staff', 'Referral coordinator'];

    const created: UserRow = {
      userId: ++s.seq.user,
      firebaseUid: null,
      facilityId: payload.facilityId,
      firstName,
      lastName,
      middleName: null,
      fullName: payload.fullName.trim().slice(0, 150),
      position: payload.position,
      prcLicense: payload.prcLicense?.trim() || 'Submitted ID',
      accountType: payload.accountType,
      role: 'User',
      assignedRoles,
      status: 'Pending',
      email: normalizedEmail.slice(0, 100),
      phone: payload.phone.trim().slice(0, 25),
      passwordHash: hashPassword(payload.password),
      idDocumentName: payload.idDocumentName.slice(0, 150),
      twoStepEnabled: true,
      notifPrefs: { incoming: true, statusUpdates: true, messages: true, backReferrals: true },
      createdAt: new Date(),
    };
    s.users.push(created);

    s.notifications.push({
      notificationId: ++s.seq.notification,
      facilityId: payload.facilityId,
      type: 'user_request',
      title: 'New staff sign-up request',
      description: `${created.fullName} (${created.position}) requested access to ${fac.name}`,
      targetTab: 'users',
      referralId: null,
      isRead: false,
      createdAt: new Date(),
    });

    const { passwordHash: _omit, ...safeUser } = created;
    return { pendingApproval: true, user: safeUser };
  },

  requestPasswordReset(payload: { facilityId?: number; identifier: string }) {
    const s = getStore();
    const rawId = payload.identifier.trim().toLowerCase();
    const matched = s.users.find((u) => {
      const em = u.email.toLowerCase();
      return em === rawId || em.split('@')[0] === rawId;
    });

    if (matched) {
      s.notifications.push({
        notificationId: ++s.seq.notification,
        facilityId: matched.facilityId,
        type: 'info',
        title: 'Password reset requested',
        description: `${matched.fullName} (${matched.email}) requested a credential reset`,
        targetTab: 'users',
        referralId: null,
        isRead: false,
        createdAt: new Date(),
      });
      s.roleAuditLogs.push({
        auditId: ++s.seq.audit,
        facilityId: matched.facilityId,
        actorName: matched.fullName,
        description: `Password reset requested for ${matched.email}`,
        createdAt: new Date(),
      });
    }

    return {
      ok: true,
      message:
        'If an account matches those details, a password reset notice has been routed to your Facility Administrator.',
    };
  },

  registerUserProfile(
    firebaseUid: string,
    payload: {
      email: string;
      fullName: string;
      position: string;
      facilityId: number;
      accountType: string;
      phone: string;
      idDocumentName?: string;
      prcLicense?: string;
    }
  ) {
    const s = getStore();
    const parts = payload.fullName.trim().split(/\s+/);
    const firstName = (parts[0] || 'Staff').slice(0, 50);
    const lastName = (parts.slice(1).join(' ') || 'Member').slice(0, 50);

    const existing = s.users.find((u) => u.email.toLowerCase() === payload.email.toLowerCase());
    if (existing) {
      existing.firebaseUid = firebaseUid;
      existing.facilityId = payload.facilityId;
      existing.fullName = payload.fullName.slice(0, 150);
      existing.position = payload.position || 'Clinician';
      existing.phone = payload.phone || null;
      existing.idDocumentName = payload.idDocumentName || null;
      return existing;
    }

    const isFirstUser = !s.users.some((u) => u.firebaseUid !== null);
    const assignedRoles = ['Clinical staff', 'Referral coordinator'];
    const created: UserRow = {
      userId: ++s.seq.user,
      firebaseUid,
      facilityId: payload.facilityId,
      firstName,
      lastName,
      middleName: null,
      fullName: payload.fullName.slice(0, 150),
      position: payload.position || 'Clinician',
      prcLicense: payload.prcLicense || 'Submitted ID',
      accountType: payload.accountType === 'specialized' ? 'specialized' : 'phc',
      role: isFirstUser ? 'Administrator' : 'User',
      assignedRoles: isFirstUser ? ['Facility admin', ...assignedRoles] : assignedRoles,
      status: isFirstUser ? 'Active' : 'Pending',
      email: payload.email,
      phone: payload.phone || null,
      passwordHash: null,
      idDocumentName: payload.idDocumentName || null,
      twoStepEnabled: true,
      notifPrefs: { incoming: true, statusUpdates: true, messages: true, backReferrals: true },
      createdAt: new Date(),
    };
    s.users.push(created);

    if (!isFirstUser) {
      const fac = s.facilities.find((f) => f.facilityId === payload.facilityId);
      s.notifications.push({
        notificationId: ++s.seq.notification,
        facilityId: payload.facilityId,
        type: 'user_request',
        title: 'New staff sign-up request',
        description: `${created.fullName} (${created.position}) requested access to ${fac?.name || 'facility'} via Google`,
        targetTab: 'users',
        referralId: null,
        isRead: false,
        createdAt: new Date(),
      });
    }
    return created;
  },

  switchUserFacility(userId: number, facilityId: number) {
    const s = getStore();
    const u = s.users.find((usr) => usr.userId === userId);
    if (u) u.facilityId = facilityId;
  },

  assertReferralAccess(referralId: number, user: { role: string; facilityId: number }) {
    const s = getStore();
    const refRow = s.referrals.find((r) => r.referralId === referralId);
    if (!refRow) {
      throw new MemoryHttpError(404, 'Referral not found');
    }
    if (
      user.role !== 'Administrator' &&
      user.facilityId !== refRow.originFacilityId &&
      user.facilityId !== refRow.destinationFacilityId
    ) {
      throw new MemoryHttpError(403, 'Not authorized for this referral');
    }
    return true;
  },

  getReferralFacilityIds(referralId: number): number[] {
    const s = getStore();
    const refRow = s.referrals.find((r) => r.referralId === referralId);
    if (!refRow) return [];
    return [refRow.originFacilityId, refRow.destinationFacilityId];
  },

  getFullBootstrapState(currentUserId: number) {
    const s = getStore();
    const allFacilities = [...s.facilities].sort((a, b) => a.facilityId - b.facilityId);
    const allUsers = [...s.users].sort((a, b) => a.userId - b.userId);
    const allReferrals = [...s.referrals].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    const allVitals = [...s.vitals].sort((a, b) => b.recordedAt.getTime() - a.recordedAt.getTime());
    const allLogs = [...s.statusLogs].sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());
    const allTransports = [...s.transports].sort((a, b) => b.transportId - a.transportId);
    const allBackReferrals = [...s.backReferrals].sort((a, b) => b.backReferralId - a.backReferralId);
    const allMessages = [...s.messages].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    const allNotifications = [...s.notifications].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    const allAudits = [...s.roleAuditLogs].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

    const currentUser = allUsers.find((u) => u.userId === currentUserId) || allUsers[0];
    const facMap = new Map(allFacilities.map((f) => [f.facilityId, f]));
    const patMap = new Map(s.patients.map((p) => [p.patientId, p]));

    const enrichedFacilities = allFacilities.map((f) => ({
      ...f,
      services: s.services.filter((sv) => sv.facilityId === f.facilityId).sort((a, b) => a.serviceId - b.serviceId),
      beds: s.beds.filter((b) => b.facilityId === f.facilityId).sort((a, b) => a.bedId - b.bedId),
      specialties: s.specialties.filter((sp) => sp.facilityId === f.facilityId).sort((a, b) => a.specialtyId - b.specialtyId),
    }));

    const enrichedReferrals = allReferrals.map((r) => {
      const pat = patMap.get(r.patientId);
      const orig = facMap.get(r.originFacilityId);
      const dest = facMap.get(r.destinationFacilityId);
      return {
        ...r,
        patientName: pat ? `${pat.firstName[0]}. ${pat.lastName}` : 'Unknown Patient',
        patientFullName: pat ? `${pat.lastName}, ${pat.firstName}` : 'Unknown Patient',
        patient: pat || null,
        originFacilityName: orig?.name || 'Origin Facility',
        destinationFacilityName: dest?.name || 'Receiving Facility',
        vitals: allVitals.find((v) => v.referralId === r.referralId) || null,
        statusLogs: allLogs.filter((l) => l.referralId === r.referralId),
        transport: allTransports.find((t) => t.referralId === r.referralId) || null,
        messages: allMessages.filter((m) => m.referralId === r.referralId),
        backReferral: allBackReferrals.find((b) => b.referralId === r.referralId) || null,
      };
    });

    const sanitizedUsers = allUsers.map((u) => ({
      userId: u.userId,
      facilityId: u.facilityId,
      facilityName: facMap.get(u.facilityId)?.name || 'Facility',
      firstName: u.firstName,
      lastName: u.lastName,
      fullName: u.fullName,
      position: u.position,
      prcLicense: u.prcLicense,
      accountType: u.accountType,
      role: u.role,
      assignedRoles: sortRolesByHierarchy(u.assignedRoles),
      status: u.status,
      email: u.email,
      phone: u.phone,
      idDocumentName: u.idDocumentName,
      twoStepEnabled: u.twoStepEnabled,
      notifPrefs: u.notifPrefs,
      createdAt: u.createdAt,
    }));

    const resolvedCurrentUser =
      sanitizedUsers.find((u) => u.userId === currentUser.userId) || sanitizedUsers[0];
    const isSystemAdmin = resolvedCurrentUser.role === 'Administrator';
    const canManageUsers = canAccessUsersRoles(resolvedCurrentUser);
    const visibleNotifications = allNotifications.filter((n) => {
      const isUserRequest = n.type === 'user_request' || n.targetTab === 'users';
      if (isUserRequest) {
        return (
          isSystemAdmin ||
          (canManageUsers && n.facilityId === resolvedCurrentUser.facilityId)
        );
      }
      return n.facilityId === null || n.facilityId === resolvedCurrentUser.facilityId;
    });

    return {
      currentUser: resolvedCurrentUser,
      facilities: enrichedFacilities,
      referrals: enrichedReferrals,
      users: sanitizedUsers,
      notifications: visibleNotifications,
      roleAuditLogs: allAudits,
    };
  },

  createReferralRecord(
    userId: number,
    originFacilityId: number,
    data: {
      patientFullName: string;
      dob: string;
      sex: string;
      philHealth?: string;
      contactPerson?: string;
      contactNumber?: string;
      bp?: string;
      hr?: number;
      rr?: number;
      temp?: string;
      spo2?: string;
      gcs?: number;
      complaint: string;
      diagnosis: string;
      treatmentGiven?: string;
      urgency: 'Emergency' | 'Emergent' | 'Urgent' | 'Routine' | 'Resuscitation' | 'Semi-Urgent' | 'Non-Urgent';
      requiredService?: string;
      destinationFacilityId: number;
      transportMode?: string;
      attachments?: string[];
      isDraft?: boolean;
    }
  ) {
    const s = getStore();
    const nameParts = data.patientFullName.split(',');
    let lastName = 'Patient';
    let firstName = 'Unnamed';
    if (nameParts.length >= 2) {
      lastName = nameParts[0].trim().slice(0, 50) || 'Patient';
      firstName = nameParts[1].trim().slice(0, 50) || 'Unnamed';
    } else {
      const spaceParts = data.patientFullName.trim().split(/\s+/);
      firstName = (spaceParts[0] || 'Unnamed').slice(0, 50);
      lastName = (spaceParts.slice(1).join(' ') || 'Patient').slice(0, 50);
    }

    let age: number | null = null;
    const parsedDate = Date.parse(data.dob);
    if (!Number.isNaN(parsedDate)) {
      const diff = Date.now() - parsedDate;
      const yr = Math.floor(diff / (365.25 * 24 * 60 * 60 * 1000));
      if (yr >= 0 && yr <= 125) age = yr;
    }

    const pat: PatientRow = {
      patientId: ++s.seq.patient,
      lastName,
      firstName,
      middleName: null,
      birthdate: data.dob || '1990-01-01',
      age,
      sex: data.sex || 'Male',
      contactNo: null,
      philhealthNo: data.philHealth || null,
      contactPerson: data.contactPerson || null,
      contactPersonNo: data.contactNumber || null,
      createdAt: new Date(),
    };
    s.patients.push(pat);

    const nextNum = s.referrals.length + 17;
    const referralCode = `RF-${String(nextNum).padStart(4, '0')}`;

    const dbUrgency: ReferralRow['urgencyLevel'] =
      data.urgency === 'Routine'
        ? 'Non-Urgent'
        : data.urgency === 'Emergency'
        ? 'Emergent'
        : data.urgency;

    const origFac = s.facilities.find((f) => f.facilityId === originFacilityId);
    const destFac = s.facilities.find((f) => f.facilityId === data.destinationFacilityId);
    const now = new Date();

    const createdRef: ReferralRow = {
      referralId: ++s.seq.referral,
      referralCode,
      patientId: pat.patientId,
      originFacilityId,
      destinationFacilityId: data.destinationFacilityId,
      referringUserId: userId,
      urgencyLevel: dbUrgency,
      chiefComplaint: data.complaint || 'Acute medical referral',
      diagnosis: data.diagnosis || 'For specialist evaluation',
      treatmentGiven: data.treatmentGiven || null,
      requiredService: data.requiredService || null,
      assignedUnit: null,
      responseNote: null,
      transportMode: data.transportMode || 'Ambulance',
      attachments: data.attachments || [],
      currentStatus: data.isDraft ? 'Draft' : 'Awaiting response',
      createdAt: now,
      updatedAt: now,
    };
    s.referrals.push(createdRef);

    s.vitals.push({
      vitalId: ++s.seq.vital,
      referralId: createdRef.referralId,
      bloodPressure: data.bp || '120/80',
      heartRateBpm: data.hr || null,
      respiratoryRate: data.rr || null,
      temperature: data.temp || null,
      spo2: data.spo2 || null,
      gcsScore: data.gcs || 15,
      recordedAt: now,
    });

    const actorUser = s.users.find((u) => u.userId === userId);
    s.statusLogs.push({
      logId: ++s.seq.statusLog,
      referralId: createdRef.referralId,
      status: data.isDraft ? 'Draft' : 'Pending',
      title: data.isDraft ? 'Referral saved as draft' : 'Referral submitted',
      actor: actorUser?.fullName || 'PHC staff',
      note: null,
      timestamp: now,
    });

    if (!data.isDraft) {
      const displayUrgency = data.urgency === 'Emergent' ? 'Emergency' : data.urgency;
      s.notifications.push({
        notificationId: ++s.seq.notification,
        facilityId: data.destinationFacilityId,
        type: 'incoming',
        title: 'New incoming referral',
        description: `${referralCode} from ${origFac?.name || 'PHC'} · ${displayUrgency}`,
        targetTab: 'referrals',
        referralId: createdRef.referralId,
        isRead: false,
        createdAt: now,
      });
    }

    return { createdRef, destName: destFac?.name || 'Receiving Facility' };
  },

  respondToReferral(
    referralId: number,
    actorUser: { fullName: string; facilityId: number },
    payload: {
      action: 'accept' | 'request_info' | 'decline' | 'cancel';
      assignedUnit?: string;
      responseNote?: string;
      alternativeFacilityId?: number;
    }
  ) {
    const s = getStore();
    const existing = s.referrals.find((r) => r.referralId === referralId);
    if (!existing) {
      throw new MemoryHttpError(404, 'Referral not found');
    }
    if (['Completed', 'Cancelled'].includes(existing.currentStatus)) {
      throw new MemoryHttpError(
        400,
        `Cannot modify referral ${existing.referralCode} because it is already ${existing.currentStatus}.`
      );
    }

    const destFac = s.facilities.find((f) => f.facilityId === existing.destinationFacilityId);
    let nextStatus = existing.currentStatus;
    let logTitle = 'Status updated';
    let notifType = 'info';
    let notifTitle = 'Referral updated';
    let notifDesc = `${existing.referralCode} updated`;

    if (payload.action === 'accept') {
      nextStatus = 'Accepted';
      logTitle = 'Accepted by receiving facility';
      notifType = 'accepted';
      notifTitle = 'Referral accepted';
      notifDesc = `${destFac?.name || 'Receiving facility'} accepted ${existing.referralCode}`;
    } else if (payload.action === 'request_info') {
      nextStatus = 'Awaiting response';
      logTitle = 'More information requested';
      notifType = 'info';
      notifTitle = 'More information requested';
      notifDesc = `${destFac?.name || 'Receiving facility'} asked for additional clinical info on ${existing.referralCode}`;
    } else if (payload.action === 'decline') {
      if (payload.alternativeFacilityId && payload.alternativeFacilityId !== existing.originFacilityId) {
        const altFac = s.facilities.find((f) => f.facilityId === payload.alternativeFacilityId);
        nextStatus = 'Awaiting response';
        logTitle = `Re-routed to ${altFac?.name || 'alternative facility'}`;
        notifType = 'info';
        notifTitle = 'Referral re-routed';
        notifDesc = `${existing.referralCode} redirected to ${altFac?.name || 'alternative facility'}`;
        existing.destinationFacilityId = payload.alternativeFacilityId;
        existing.responseNote = payload.responseNote || existing.responseNote;
        existing.currentStatus = nextStatus;
        existing.updatedAt = new Date();
      } else {
        nextStatus = 'Declined';
        logTitle = 'Referral declined';
        notifType = 'info';
        notifTitle = 'Referral declined';
        notifDesc = `${destFac?.name || 'Receiving facility'} declined ${existing.referralCode}`;
      }
    } else if (payload.action === 'cancel') {
      nextStatus = 'Cancelled';
      logTitle = 'Referral cancelled';
      notifType = 'info';
      notifTitle = 'Referral cancelled';
      notifDesc = `${existing.referralCode} was cancelled by ${actorUser.fullName}`;
    }

    if (payload.action !== 'decline' || !payload.alternativeFacilityId) {
      existing.currentStatus = nextStatus;
      existing.assignedUnit = payload.assignedUnit ?? existing.assignedUnit;
      existing.responseNote = payload.responseNote ?? existing.responseNote;
      existing.updatedAt = new Date();
    }

    s.statusLogs.push({
      logId: ++s.seq.statusLog,
      referralId,
      status: nextStatus,
      title: logTitle,
      actor: destFac?.name || actorUser.fullName,
      note: payload.responseNote || null,
      timestamp: new Date(),
    });

    s.notifications.push({
      notificationId: ++s.seq.notification,
      facilityId: existing.originFacilityId,
      type: notifType,
      title: notifTitle,
      description: notifDesc,
      targetTab: 'referrals',
      referralId,
      isRead: false,
      createdAt: new Date(),
    });

    return { referralId, currentStatus: nextStatus };
  },

  advanceReferralTransport(
    referralId: number,
    actorName: string,
    payload: {
      stage: 'dispatched' | 'picked_up' | 'in_transit' | 'arrived';
      vehiclePlate?: string;
      driverName?: string;
      etaMinutes?: number;
      distanceLeftKm?: string;
    }
  ) {
    const s = getStore();
    const existing = s.referrals.find((r) => r.referralId === referralId);
    if (!existing) throw new MemoryHttpError(404, 'Referral not found');

    let nextStatus = existing.currentStatus;
    let logTitle = '';
    const notifType = 'ambulance';
    let notifTitle = '';
    let notifDesc = '';

    if (payload.stage === 'dispatched') {
      nextStatus = 'In Progress';
      logTitle = 'Ambulance dispatched';
      notifTitle = 'Ambulance dispatched';
      notifDesc = `${existing.referralCode} ambulance en route for pickup`;
    } else if (payload.stage === 'picked_up') {
      nextStatus = 'In transit';
      logTitle = 'Patient picked up';
      notifTitle = 'Patient picked up';
      notifDesc = `${existing.referralCode} is now in transit · ETA ${payload.etaMinutes ?? 12} min`;
    } else if (payload.stage === 'in_transit') {
      nextStatus = 'In transit';
      logTitle = 'In transit';
      notifTitle = 'Transit update';
      notifDesc = `${existing.referralCode} · ETA ${payload.etaMinutes ?? 10} min`;
    } else if (payload.stage === 'arrived') {
      nextStatus = 'Arrived';
      logTitle = 'Arrived at facility';
      notifTitle = 'Patient arrived';
      notifDesc = `${existing.referralCode} arrived at destination facility`;
    }

    existing.currentStatus = nextStatus;
    existing.updatedAt = new Date();

    const tr = s.transports.find((t) => t.referralId === referralId);
    if (tr) {
      tr.vehiclePlate = payload.vehiclePlate || tr.vehiclePlate;
      tr.driverName = payload.driverName || tr.driverName;
      tr.etaMinutes = payload.stage === 'arrived' ? 0 : payload.etaMinutes ?? tr.etaMinutes;
      tr.distanceLeftKm = payload.stage === 'arrived' ? '0.0' : payload.distanceLeftKm ?? tr.distanceLeftKm;
      if (payload.stage === 'picked_up') tr.pickupTime = new Date();
      if (payload.stage === 'arrived') tr.arrivalTime = new Date();
    } else {
      s.transports.push({
        transportId: ++s.seq.transport,
        referralId,
        vehiclePlate: payload.vehiclePlate || 'SKT-412',
        driverName: payload.driverName || actorName,
        etaMinutes: payload.stage === 'arrived' ? 0 : payload.etaMinutes ?? 12,
        distanceLeftKm: payload.stage === 'arrived' ? '0.0' : payload.distanceLeftKm ?? '5.2',
        pickupTime: payload.stage === 'picked_up' || payload.stage === 'in_transit' ? new Date() : null,
        arrivalTime: payload.stage === 'arrived' ? new Date() : null,
      });
    }

    s.statusLogs.push({
      logId: ++s.seq.statusLog,
      referralId,
      status: nextStatus,
      title: logTitle,
      actor: payload.stage === 'in_transit' ? `ETA ${payload.etaMinutes ?? 10} min` : actorName,
      note: null,
      timestamp: new Date(),
    });

    s.notifications.push({
      notificationId: ++s.seq.notification,
      facilityId: existing.destinationFacilityId,
      type: notifType,
      title: notifTitle,
      description: notifDesc,
      targetTab: 'tracking',
      referralId,
      isRead: false,
      createdAt: new Date(),
    });

    return { referralId, currentStatus: nextStatus };
  },

  postReferralMessage(
    referralId: number,
    senderFacilityId: number,
    senderUserId: number,
    senderName: string,
    messageText: string
  ) {
    const s = getStore();
    const msg: MessageRow = {
      messageId: ++s.seq.message,
      referralId,
      senderFacilityId,
      senderUserId,
      senderName,
      messageText,
      createdAt: new Date(),
    };
    s.messages.push(msg);

    const ref = s.referrals.find((r) => r.referralId === referralId);
    if (ref) {
      s.notifications.push({
        notificationId: ++s.seq.notification,
        facilityId:
          senderFacilityId === ref.originFacilityId
            ? ref.destinationFacilityId
            : ref.originFacilityId,
        type: 'message',
        title: `New message from ${senderName}`,
        description: `"${messageText.slice(0, 90)}"`,
        targetTab: 'tracking',
        referralId,
        isRead: false,
        createdAt: new Date(),
      });
    }

    return msg;
  },

  saveOrSendBackReferral(
    referralId: number,
    payload: {
      finalDiagnosis: string;
      treatmentGiven: string;
      medications: string;
      patientOutcome: string;
      followUpPlan: string;
      followUpDate: string;
      attendingPhysician: string;
      contactForQuestions: string;
      attachmentName?: string;
      submit: boolean;
    }
  ) {
    const s = getStore();
    const ref = s.referrals.find((r) => r.referralId === referralId);
    if (!ref) throw new MemoryHttpError(404, 'Referral not found');

    const reportStatus = payload.submit ? 'Done' : 'Draft';
    const existing = s.backReferrals.find((b) => b.referralId === referralId);
    if (existing) {
      existing.finalDiagnosis = payload.finalDiagnosis || 'Pending final diagnosis';
      existing.treatmentGiven = payload.treatmentGiven;
      existing.medications = payload.medications;
      existing.patientOutcome = payload.patientOutcome;
      existing.followUpPlan = payload.followUpPlan;
      existing.followUpDate = payload.followUpDate;
      existing.attendingPhysician = payload.attendingPhysician;
      existing.contactForQuestions = payload.contactForQuestions;
      existing.attachmentName = payload.attachmentName || existing.attachmentName;
      existing.reportStatus = reportStatus;
    } else {
      s.backReferrals.push({
        backReferralId: ++s.seq.backReferral,
        referralId,
        finalDiagnosis: payload.finalDiagnosis || 'Pending final diagnosis',
        treatmentGiven: payload.treatmentGiven,
        medications: payload.medications,
        patientOutcome: payload.patientOutcome,
        followUpPlan: payload.followUpPlan,
        followUpDate: payload.followUpDate,
        attendingPhysician: payload.attendingPhysician,
        contactForQuestions: payload.contactForQuestions,
        attachmentName: payload.attachmentName || null,
        reportStatus,
        phcAcknowledged: 'Pending',
        admittedDate: new Date().toLocaleDateString('en-US'),
        dischargedDate: new Date().toLocaleDateString('en-US'),
        createdAt: new Date(),
      });
    }

    if (payload.submit) {
      ref.currentStatus = 'Back-referral sent';
      ref.updatedAt = new Date();
      s.statusLogs.push({
        logId: ++s.seq.statusLog,
        referralId,
        status: 'Back-referral sent',
        title: 'Back-referral sent',
        actor: payload.attendingPhysician || 'Receiving physician',
        note: null,
        timestamp: new Date(),
      });
      s.notifications.push({
        notificationId: ++s.seq.notification,
        facilityId: ref.originFacilityId,
        type: 'backref',
        title: 'Back-referral received',
        description: `Treatment summary for ${ref.referralCode}`,
        targetTab: 'back-referrals',
        referralId,
        isRead: false,
        createdAt: new Date(),
      });
    }

    return { referralId, reportStatus };
  },

  acknowledgeBackReferral(referralId: number, actorName: string) {
    const s = getStore();
    for (const br of s.backReferrals) {
      if (br.referralId === referralId) {
        br.phcAcknowledged = 'Done';
      }
    }
    const ref = s.referrals.find((r) => r.referralId === referralId);
    if (ref) {
      ref.currentStatus = 'Completed';
      ref.updatedAt = new Date();
    }
    s.statusLogs.push({
      logId: ++s.seq.statusLog,
      referralId,
      status: 'Completed',
      title: 'Back-referral acknowledged by PHC',
      actor: actorName,
      note: null,
      timestamp: new Date(),
    });
    return { referralId, phcAcknowledged: 'Done' };
  },

  updateFacilityServices(
    facilityId: number,
    servicesList: Array<{ serviceName: string; availabilityStatus: 'Available' | 'Limited' | 'Unavailable' }>,
    intakeStatus?: 'Accepting referrals' | 'Limited intake' | 'Not accepting'
  ) {
    const s = getStore();
    const now = new Date();
    for (const sv of servicesList) {
      const existing = s.services.find(
        (x) => x.facilityId === facilityId && x.serviceName === sv.serviceName
      );
      if (existing) {
        existing.availabilityStatus = sv.availabilityStatus;
        existing.isAvailable = sv.availabilityStatus !== 'Unavailable';
        existing.lastUpdated = now;
      } else {
        s.services.push({
          serviceId: ++s.seq.service,
          facilityId,
          serviceName: sv.serviceName,
          availabilityStatus: sv.availabilityStatus,
          isAvailable: sv.availabilityStatus !== 'Unavailable',
          lastUpdated: now,
        });
      }
    }

    const computedIntake =
      intakeStatus ||
      (servicesList.every((x) => x.availabilityStatus === 'Unavailable')
        ? 'Not accepting'
        : servicesList.some((x) => x.availabilityStatus === 'Limited' || x.availabilityStatus === 'Unavailable')
        ? 'Limited intake'
        : 'Accepting referrals');

    const fac = s.facilities.find((f) => f.facilityId === facilityId);
    if (fac) {
      fac.intakeStatus = computedIntake;
      fac.lastUpdated = now;
    }

    return { facilityId, intakeStatus: computedIntake };
  },

  updateFacilityDetails(
    facilityId: number,
    data: { name: string; address: string; contactNo: string; email: string; intakeStatus: 'Accepting referrals' | 'Limited intake' | 'Not accepting' }
  ) {
    const s = getStore();
    const fac = s.facilities.find((f) => f.facilityId === facilityId);
    if (!fac) throw new MemoryHttpError(404, 'Facility not found');
    fac.name = data.name;
    fac.address = data.address;
    fac.contactNo = data.contactNo;
    fac.email = data.email;
    fac.intakeStatus = data.intakeStatus;
    fac.lastUpdated = new Date();
    return fac;
  },

  updateCurrentUserProfile(
    userId: number,
    data: {
      fullName?: string;
      prcLicense?: string;
      phone?: string;
      twoStepEnabled?: boolean;
      notifPrefs?: {
        incoming: boolean;
        statusUpdates: boolean;
        messages: boolean;
        backReferrals: boolean;
      };
    }
  ) {
    const s = getStore();
    const u = s.users.find((usr) => usr.userId === userId);
    if (!u) throw new MemoryHttpError(404, 'User not found');

    if (data.fullName !== undefined) {
      u.fullName = data.fullName;
      const parts = data.fullName.trim().split(/\s+/);
      u.firstName = (parts[0] || 'User').slice(0, 50);
      u.lastName = (parts.slice(1).join(' ') || 'Name').slice(0, 50);
    }
    if (data.prcLicense !== undefined) u.prcLicense = data.prcLicense;
    if (data.phone !== undefined) u.phone = data.phone;
    if (data.twoStepEnabled !== undefined) u.twoStepEnabled = data.twoStepEnabled;
    if (data.notifPrefs !== undefined) u.notifPrefs = data.notifPrefs;
    return u;
  },

  handleStaffApproval(
    targetUserId: number,
    actorName: string,
    decision: 'approve' | 'reject',
    actor?: { role: string; facilityId: number; assignedRoles: string[] }
  ) {
    const s = getStore();
    const target = s.users.find((u) => u.userId === targetUserId);
    if (!target) throw new MemoryHttpError(404, 'User not found');

    if (actor) {
      if (!canAccessUsersRoles(actor)) {
        throw new MemoryHttpError(403, 'Facility admin or Unit head permission required.');
      }
      if (actor.role !== 'Administrator' && target.facilityId !== actor.facilityId) {
        throw new MemoryHttpError(403, 'You can only approve or reject staff within your facility.');
      }
    }

    const nextStatus = decision === 'approve' ? 'Active' : 'Rejected';
    target.status = nextStatus;

    s.roleAuditLogs.push({
      auditId: ++s.seq.audit,
      facilityId: target.facilityId,
      actorName,
      description: `${actorName} ${decision === 'approve' ? 'approved' : 'rejected'} ${target.fullName}`,
      createdAt: new Date(),
    });
    return { userId: targetUserId, status: nextStatus };
  },

  updateStaffRolesAndStatus(
    targetUserId: number,
    actorName: string,
    payload: { assignedRoles: string[]; status: 'Active' | 'Suspended' },
    actor?: { role: string; facilityId: number; assignedRoles: string[] }
  ) {
    const s = getStore();
    const target = s.users.find((u) => u.userId === targetUserId);
    if (!target) throw new MemoryHttpError(404, 'User not found');

    const orderedRoles = sortRolesByHierarchy(payload.assignedRoles);

    if (actor) {
      if (!canAccessUsersRoles(actor)) {
        throw new MemoryHttpError(403, 'Facility admin or Unit head permission required.');
      }
      if (actor.role !== 'Administrator' && target.facilityId !== actor.facilityId) {
        throw new MemoryHttpError(403, 'You can only manage staff roles within your facility.');
      }
      const actorRank = getUserTopRoleRank(actor);
      const targetRank = getUserTopRoleRank(target);
      if (targetRank < actorRank) {
        throw new MemoryHttpError(
          403,
          'You cannot modify roles or status for a user with a higher role than yours.'
        );
      }
      if (orderedRoles.some((r) => getRoleHierarchyRank(r) < actorRank)) {
        throw new MemoryHttpError(403, 'You cannot assign a role higher than your own.');
      }
    }

    const nextSystemRole = orderedRoles.includes('Facility admin')
      ? 'Administrator'
      : orderedRoles.some((r) => r.startsWith('Unit head') || r === 'Referral coordinator')
      ? 'Moderator'
      : 'User';

    const wasSuspended = target.status === 'Suspended';
    target.assignedRoles = orderedRoles;
    target.role = nextSystemRole;
    target.status = payload.status;

    s.roleAuditLogs.push({
      auditId: ++s.seq.audit,
      facilityId: target.facilityId,
      actorName,
      description:
        payload.status === 'Suspended' && !wasSuspended
          ? `${actorName} suspended ${target.fullName}`
          : `${actorName} updated roles for ${target.fullName} (${orderedRoles.join(', ')})`,
      createdAt: new Date(),
    });

    return { userId: targetUserId, status: payload.status };
  },

  inviteStaffMember(
    facilityId: number,
    actorName: string,
    payload: { fullName: string; email: string; position: string; assignedRoles: string[] }
  ) {
    const s = getStore();
    const parts = payload.fullName.trim().split(/\s+/);
    const firstName = (parts[0] || 'Staff').slice(0, 50);
    const lastName = (parts.slice(1).join(' ') || 'Member').slice(0, 50);
    const orderedInviteRoles = sortRolesByHierarchy(payload.assignedRoles);
    const systemRole = orderedInviteRoles.includes('Facility admin') ? 'Administrator' : 'User';

    const created: UserRow = {
      userId: ++s.seq.user,
      firebaseUid: null,
      facilityId,
      firstName,
      lastName,
      middleName: null,
      fullName: payload.fullName,
      position: payload.position,
      prcLicense: null,
      accountType: 'phc',
      role: systemRole,
      assignedRoles: orderedInviteRoles,
      status: 'Pending',
      email: payload.email,
      phone: null,
      passwordHash: null,
      idDocumentName: 'Admin_Invitation',
      twoStepEnabled: true,
      notifPrefs: { incoming: true, statusUpdates: true, messages: true, backReferrals: true },
      createdAt: new Date(),
    };
    s.users.push(created);

    s.roleAuditLogs.push({
      auditId: ++s.seq.audit,
      facilityId,
      actorName,
      description: `${actorName} invited ${payload.fullName} (${payload.position})`,
      createdAt: new Date(),
    });
    return created;
  },

  markNotificationRead(
    notificationId?: number,
    facilityId?: number,
    includeAdminRequests = false
  ) {
    const s = getStore();
    const canAccess = (n: NotificationRow) => {
      const isUserRequest = n.type === 'user_request' || n.targetTab === 'users';
      if (isUserRequest) {
        return includeAdminRequests || (!facilityId || n.facilityId === facilityId);
      }
      return !facilityId || n.facilityId === null || n.facilityId === facilityId;
    };

    for (const n of s.notifications) {
      if (notificationId) {
        if (n.notificationId === notificationId && canAccess(n)) {
          n.isRead = true;
        }
      } else if (canAccess(n)) {
        n.isRead = true;
      }
    }
  },
};
