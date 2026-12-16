import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
  varchar,
} from 'drizzle-orm/pg-core';

// Enums aligned with Referral-System_d4366101.sql + workflow statuses
export const userRoleEnum = pgEnum('user_role', [
  'Administrator',
  'Moderator',
  'User',
]);

export const userStatusEnum = pgEnum('user_status', [
  'Pending',
  'Active',
  'Suspended',
  'Rejected',
]);

export const urgencyLevelEnum = pgEnum('urgency_level', [
  'Resuscitation',
  'Emergent',
  'Urgent',
  'Semi-Urgent',
  'Non-Urgent',
]);

export const referralStatusEnum = pgEnum('referral_status', [
  'Draft',
  'Pending',
  'Awaiting response',
  'Received',
  'Accepted',
  'In Progress',
  'In transit',
  'Arrived',
  'Completed',
  'Back-referral sent',
  'Declined',
  'Cancelled',
]);

export const serviceAvailabilityStatusEnum = pgEnum(
  'service_availability_status',
  ['Available', 'Limited', 'Unavailable']
);

export const facilityIntakeStatusEnum = pgEnum('facility_intake_status', [
  'Accepting referrals',
  'Limited intake',
  'Not accepting',
]);

// 1. FACILITY
export const facility = pgTable('facility', {
  facilityId: serial('facility_id').primaryKey(),
  name: varchar('name', { length: 100 }).notNull(),
  type: varchar('type', { length: 50 }).notNull(), // e.g., 'PHC' | 'Specialized Hospital'
  level: varchar('level', { length: 30 }).notNull().default('Level 1'),
  address: varchar('address', { length: 150 }).notNull(),
  distanceKm: numeric('distance_km', { precision: 6, scale: 1 })
    .notNull()
    .default('5.0'),
  contactNo: varchar('contact_no', { length: 25 }),
  email: varchar('email', { length: 100 }),
  intakeStatus: facilityIntakeStatusEnum('intake_status')
    .notNull()
    .default('Accepting referrals'),
  mapX: integer('map_x').notNull().default(50),
  mapY: integer('map_y').notNull().default(50),
  lastUpdated: timestamp('last_updated').defaultNow().notNull(),
});

// 2. PATIENT INFO
export const patientInfo = pgTable('patient_info', {
  patientId: serial('patient_id').primaryKey(),
  lastName: varchar('last_name', { length: 50 }).notNull(),
  firstName: varchar('first_name', { length: 50 }).notNull(),
  middleName: varchar('middle_name', { length: 50 }),
  birthdate: varchar('birthdate', { length: 20 }).notNull(), // YYYY-MM-DD or MM/DD/YYYY
  age: integer('age'),
  sex: varchar('sex', { length: 15 }).notNull(),
  contactNo: varchar('contact_no', { length: 25 }),
  philhealthNo: varchar('philhealth_no', { length: 30 }),
  contactPerson: varchar('contact_person', { length: 100 }),
  contactPersonNo: varchar('contact_person_no', { length: 25 }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 3. USER INFO
export const userInfo = pgTable('user_info', {
  userId: serial('user_id').primaryKey(),
  firebaseUid: text('firebase_uid').unique(),
  facilityId: integer('facility_id')
    .references(() => facility.facilityId, { onUpdate: 'cascade', onDelete: 'restrict' })
    .notNull(),
  lastName: varchar('last_name', { length: 50 }).notNull(),
  firstName: varchar('first_name', { length: 50 }).notNull(),
  middleName: varchar('middle_name', { length: 50 }),
  fullName: varchar('full_name', { length: 150 }).notNull(),
  position: varchar('position', { length: 80 }).notNull().default('Clinician'),
  prcLicense: varchar('prc_license', { length: 40 }),
  accountType: varchar('account_type', { length: 20 }).notNull().default('phc'), // 'phc' | 'specialized'
  role: userRoleEnum('role').notNull().default('User'),
  assignedRoles: jsonb('assigned_roles')
    .$type<string[]>()
    .notNull()
    .default(['Clinical staff']),
  status: userStatusEnum('status').notNull().default('Active'),
  email: varchar('email', { length: 100 }).notNull().unique(),
  phone: varchar('phone', { length: 25 }),
  passwordHash: text('password_hash'),
  idDocumentName: varchar('id_document_name', { length: 150 }),
  twoStepEnabled: boolean('two_step_enabled').notNull().default(true),
  notifPrefs: jsonb('notif_prefs')
    .$type<{
      incoming: boolean;
      statusUpdates: boolean;
      messages: boolean;
      backReferrals: boolean;
    }>()
    .notNull()
    .default({
      incoming: true,
      statusUpdates: true,
      messages: true,
      backReferrals: true,
    }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 4. BED AVAILABILITY
export const bedAvailability = pgTable('bed_availability', {
  bedId: serial('bed_id').primaryKey(),
  facilityId: integer('facility_id')
    .references(() => facility.facilityId, { onUpdate: 'cascade', onDelete: 'cascade' })
    .notNull(),
  bedType: varchar('bed_type', { length: 50 }).notNull(),
  availableBeds: integer('available_beds').notNull().default(0),
  lastUpdated: timestamp('last_updated').defaultNow().notNull(),
});

// 5. FACILITY SERVICE
export const facilityService = pgTable('facility_service', {
  serviceId: serial('service_id').primaryKey(),
  facilityId: integer('facility_id')
    .references(() => facility.facilityId, { onUpdate: 'cascade', onDelete: 'cascade' })
    .notNull(),
  serviceName: varchar('service_name', { length: 80 }).notNull(),
  availabilityStatus: serviceAvailabilityStatusEnum('availability_status')
    .notNull()
    .default('Available'),
  isAvailable: boolean('is_available').notNull().default(true),
  lastUpdated: timestamp('last_updated').defaultNow().notNull(),
});

// 6. FACILITY SPECIALTY
export const facilitySpecialty = pgTable('facility_specialty', {
  specialtyId: serial('specialty_id').primaryKey(),
  facilityId: integer('facility_id')
    .references(() => facility.facilityId, { onUpdate: 'cascade', onDelete: 'cascade' })
    .notNull(),
  specialtyName: varchar('specialty_name', { length: 80 }).notNull(),
  isAvailable: boolean('is_available').notNull().default(true),
});

// 7. REFERRAL
export const referral = pgTable('referral', {
  referralId: serial('referral_id').primaryKey(),
  referralCode: varchar('referral_code', { length: 20 }).notNull().unique(),
  patientId: integer('patient_id')
    .references(() => patientInfo.patientId, { onUpdate: 'cascade', onDelete: 'restrict' })
    .notNull(),
  originFacilityId: integer('origin_facility_id')
    .references(() => facility.facilityId, { onUpdate: 'restrict', onDelete: 'restrict' })
    .notNull(),
  destinationFacilityId: integer('destination_facility_id')
    .references(() => facility.facilityId, { onUpdate: 'restrict', onDelete: 'restrict' })
    .notNull(),
  referringUserId: integer('referring_user_id')
    .references(() => userInfo.userId, { onUpdate: 'cascade', onDelete: 'restrict' })
    .notNull(),
  urgencyLevel: urgencyLevelEnum('urgency_level')
    .notNull()
    .default('Non-Urgent'),
  chiefComplaint: text('chief_complaint').notNull(),
  diagnosis: varchar('diagnosis', { length: 255 }).notNull(),
  treatmentGiven: text('treatment_given'),
  requiredService: varchar('required_service', { length: 80 }),
  assignedUnit: varchar('assigned_unit', { length: 80 }),
  responseNote: text('response_note'),
  transportMode: varchar('transport_mode', { length: 60 }).default('Ambulance'),
  attachments: jsonb('attachments').$type<string[]>().notNull().default([]),
  currentStatus: referralStatusEnum('current_status')
    .notNull()
    .default('Awaiting response'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 8. VITAL SIGNS
export const vitalSigns = pgTable('vital_signs', {
  vitalId: serial('vital_id').primaryKey(),
  referralId: integer('referral_id')
    .references(() => referral.referralId, { onUpdate: 'cascade', onDelete: 'cascade' })
    .notNull(),
  bloodPressure: varchar('blood_pressure', { length: 20 }),
  heartRateBpm: integer('heart_rate_bpm'),
  spo2: numeric('spo2', { precision: 5, scale: 2 }),
  temperature: numeric('temperature', { precision: 4, scale: 1 }),
  gcsScore: integer('gcs_score'),
  respiratoryRate: integer('respiratory_rate'),
  recordedAt: timestamp('recorded_at').defaultNow().notNull(),
});

// 9. STATUS LOG
export const statusLog = pgTable('status_log', {
  logId: serial('log_id').primaryKey(),
  referralId: integer('referral_id')
    .references(() => referral.referralId, { onUpdate: 'cascade', onDelete: 'cascade' })
    .notNull(),
  status: varchar('status', { length: 50 }).notNull(),
  title: varchar('title', { length: 120 }).notNull(),
  actor: varchar('actor', { length: 120 }),
  note: text('note'),
  timestamp: timestamp('timestamp').defaultNow().notNull(),
});

// 10. TRANSPORT
export const transport = pgTable('transport', {
  transportId: serial('transport_id').primaryKey(),
  referralId: integer('referral_id')
    .references(() => referral.referralId, { onUpdate: 'cascade', onDelete: 'cascade' })
    .notNull(),
  vehiclePlate: varchar('vehicle_plate', { length: 20 }).notNull(),
  driverName: varchar('driver_name', { length: 80 }),
  etaMinutes: integer('eta_minutes').default(15),
  distanceLeftKm: numeric('distance_left_km', { precision: 5, scale: 1 }).default('5.2'),
  pickupTime: timestamp('pickup_time'),
  arrivalTime: timestamp('arrival_time'),
});

// 11. BACK REFERRAL
export const backReferral = pgTable('back_referral', {
  backReferralId: serial('back_referral_id').primaryKey(),
  referralId: integer('referral_id')
    .references(() => referral.referralId, { onUpdate: 'cascade', onDelete: 'cascade' })
    .notNull(),
  finalDiagnosis: varchar('final_diagnosis', { length: 255 }).notNull(),
  treatmentGiven: text('treatment_given'),
  medications: text('medications'),
  patientOutcome: varchar('patient_outcome', { length: 80 }),
  followUpPlan: text('follow_up_plan'),
  followUpDate: varchar('follow_up_date', { length: 30 }),
  attendingPhysician: varchar('attending_physician', { length: 120 }),
  contactForQuestions: varchar('contact_for_questions', { length: 100 }),
  reportStatus: varchar('report_status', { length: 20 }).notNull().default('Draft'),
  phcAcknowledged: varchar('phc_acknowledged', { length: 20 }).notNull().default('Pending'),
  attachmentName: varchar('attachment_name', { length: 150 }),
  admittedDate: varchar('admitted_date', { length: 30 }),
  dischargedDate: varchar('discharged_date', { length: 30 }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 12. REFERRAL MESSAGES (Real-time inter-facility communication)
export const referralMessage = pgTable('referral_message', {
  messageId: serial('message_id').primaryKey(),
  referralId: integer('referral_id')
    .references(() => referral.referralId, { onUpdate: 'cascade', onDelete: 'cascade' })
    .notNull(),
  senderFacilityId: integer('sender_facility_id')
    .references(() => facility.facilityId)
    .notNull(),
  senderUserId: integer('sender_user_id').references(() => userInfo.userId),
  senderName: varchar('sender_name', { length: 120 }).notNull(),
  messageText: text('message_text').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 13. NOTIFICATIONS
export const notification = pgTable('notification', {
  notificationId: serial('notification_id').primaryKey(),
  facilityId: integer('facility_id').references(() => facility.facilityId),
  type: varchar('type', { length: 30 }).notNull().default('info'),
  title: varchar('title', { length: 140 }).notNull(),
  description: text('description').notNull(),
  targetTab: varchar('target_tab', { length: 40 }).notNull().default('referrals'),
  referralId: integer('referral_id'),
  isRead: boolean('is_read').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 14. ROLE AUDIT LOG
export const roleAuditLog = pgTable('role_audit_log', {
  auditId: serial('audit_id').primaryKey(),
  facilityId: integer('facility_id').references(() => facility.facilityId),
  actorName: varchar('actor_name', { length: 100 }).notNull(),
  description: text('description').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Relations
export const facilityRelations = relations(facility, ({ many }) => ({
  users: many(userInfo),
  beds: many(bedAvailability),
  services: many(facilityService),
  specialties: many(facilitySpecialty),
}));

export const referralRelations = relations(referral, ({ one, many }) => ({
  patient: one(patientInfo, {
    fields: [referral.patientId],
    references: [patientInfo.patientId],
  }),
  originFacility: one(facility, {
    fields: [referral.originFacilityId],
    references: [facility.facilityId],
  }),
  destinationFacility: one(facility, {
    fields: [referral.destinationFacilityId],
    references: [facility.facilityId],
  }),
  referringUser: one(userInfo, {
    fields: [referral.referringUserId],
    references: [userInfo.userId],
  }),
  vitals: many(vitalSigns),
  statusLogs: many(statusLog),
  transports: many(transport),
  backReferrals: many(backReferral),
  messages: many(referralMessage),
}));
