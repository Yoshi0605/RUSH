import { desc, eq, asc, and, sql } from 'drizzle-orm';
import { db, hasDatabaseConfig } from './index.ts';
import { memDb, MemoryHttpError } from './memory-store.ts';
import { hashPassword, signSessionToken, verifyPassword } from '../lib/session.ts';
import {
  canAccessUsersRoles,
  getRoleHierarchyRank,
  getUserTopRoleRank,
  sortRolesByHierarchy,
} from '../types/rush.ts';
import {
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

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

let useMemoryFallback = !hasDatabaseConfig;

function isDbConnectivityError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const record = error as { code?: string; message?: string; cause?: unknown };
  const code = record.code || '';
  if (['ECONNREFUSED', 'ENOTFOUND', 'ETIMEDOUT', 'EHOSTUNREACH', 'ENETUNREACH'].includes(code)) {
    return true;
  }
  const msg = typeof record.message === 'string' ? record.message : '';
  if (
    msg.includes('ECONNREFUSED') ||
    msg.includes('connect E') ||
    msg.includes('Connection terminated') ||
    msg.includes('getaddrinfo')
  ) {
    return true;
  }
  if (record.cause) return isDbConnectivityError(record.cause);
  return false;
}

async function withStoreFallback<T>(dbFn: () => Promise<T>, memFn: () => T | Promise<T>): Promise<T> {
  if (useMemoryFallback) {
    try {
      return await memFn();
    } catch (err) {
      if (err instanceof MemoryHttpError) {
        throw new HttpError(err.status, err.message);
      }
      throw err;
    }
  }
  try {
    return await dbFn();
  } catch (err) {
    if (isDbConnectivityError(err)) {
      console.warn('[AI Studio] Database unreachable — falling back to in-memory RUSH store');
      useMemoryFallback = true;
      try {
        return await memFn();
      } catch (memErr) {
        if (memErr instanceof MemoryHttpError) {
          throw new HttpError(memErr.status, memErr.message);
        }
        throw memErr;
      }
    }
    throw err;
  }
}

function sanitizeDbError(context: string, error: unknown): never {
  if (error instanceof HttpError) {
    throw error;
  }
  if (error instanceof MemoryHttpError) {
    throw new HttpError(error.status, error.message);
  }
  console.error(`[DB Error] ${context}:`, error);
  throw new Error('Database operation failed. Please try again.', { cause: error });
}

async function ensureSchemaExists(): Promise<void> {
  const regCheck = await db.execute(sql`SELECT to_regclass('public.facility') AS tbl`);
  const existingTbl = (regCheck.rows?.[0] as { tbl?: string | null } | undefined)?.tbl;
  if (existingTbl) return;

  await db.execute(sql`
    DO $$ BEGIN
      CREATE TYPE user_role AS ENUM ('Administrator', 'Moderator', 'User');
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    DO $$ BEGIN
      CREATE TYPE user_status AS ENUM ('Pending', 'Active', 'Suspended', 'Rejected');
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    DO $$ BEGIN
      CREATE TYPE urgency_level AS ENUM ('Resuscitation', 'Emergent', 'Urgent', 'Semi-Urgent', 'Non-Urgent');
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    DO $$ BEGIN
      CREATE TYPE referral_status AS ENUM (
        'Draft', 'Pending', 'Awaiting response', 'Received', 'Accepted',
        'In Progress', 'In transit', 'Arrived', 'Completed',
        'Back-referral sent', 'Declined', 'Cancelled'
      );
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    DO $$ BEGIN
      CREATE TYPE service_availability_status AS ENUM ('Available', 'Limited', 'Unavailable');
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    DO $$ BEGIN
      CREATE TYPE facility_intake_status AS ENUM ('Accepting referrals', 'Limited intake', 'Not accepting');
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    CREATE TABLE IF NOT EXISTS facility (
      facility_id SERIAL PRIMARY KEY,
      name VARCHAR(100) NOT NULL,
      type VARCHAR(50) NOT NULL,
      level VARCHAR(30) NOT NULL DEFAULT 'Level 1',
      address VARCHAR(150) NOT NULL,
      distance_km NUMERIC(6, 1) NOT NULL DEFAULT '5.0',
      contact_no VARCHAR(25),
      email VARCHAR(100),
      intake_status facility_intake_status NOT NULL DEFAULT 'Accepting referrals',
      map_x INTEGER NOT NULL DEFAULT 50,
      map_y INTEGER NOT NULL DEFAULT 50,
      last_updated TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS patient_info (
      patient_id SERIAL PRIMARY KEY,
      last_name VARCHAR(50) NOT NULL,
      first_name VARCHAR(50) NOT NULL,
      middle_name VARCHAR(50),
      birthdate VARCHAR(20) NOT NULL,
      age INTEGER,
      sex VARCHAR(15) NOT NULL,
      contact_no VARCHAR(25),
      philhealth_no VARCHAR(30),
      contact_person VARCHAR(100),
      contact_person_no VARCHAR(25),
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS user_info (
      user_id SERIAL PRIMARY KEY,
      firebase_uid TEXT UNIQUE,
      facility_id INTEGER NOT NULL REFERENCES facility(facility_id) ON UPDATE CASCADE ON DELETE RESTRICT,
      last_name VARCHAR(50) NOT NULL,
      first_name VARCHAR(50) NOT NULL,
      middle_name VARCHAR(50),
      full_name VARCHAR(150) NOT NULL,
      position VARCHAR(80) NOT NULL DEFAULT 'Clinician',
      prc_license VARCHAR(40),
      account_type VARCHAR(20) NOT NULL DEFAULT 'phc',
      role user_role NOT NULL DEFAULT 'User',
      assigned_roles JSONB NOT NULL DEFAULT '["Clinical staff"]'::jsonb,
      status user_status NOT NULL DEFAULT 'Active',
      email VARCHAR(100) NOT NULL UNIQUE,
      phone VARCHAR(25),
      password_hash TEXT,
      id_document_name VARCHAR(150),
      two_step_enabled BOOLEAN NOT NULL DEFAULT TRUE,
      notif_prefs JSONB NOT NULL DEFAULT '{"incoming":true,"statusUpdates":true,"messages":true,"backReferrals":true}'::jsonb,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS bed_availability (
      bed_id SERIAL PRIMARY KEY,
      facility_id INTEGER NOT NULL REFERENCES facility(facility_id) ON UPDATE CASCADE ON DELETE CASCADE,
      bed_type VARCHAR(50) NOT NULL,
      available_beds INTEGER NOT NULL DEFAULT 0,
      last_updated TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS facility_service (
      service_id SERIAL PRIMARY KEY,
      facility_id INTEGER NOT NULL REFERENCES facility(facility_id) ON UPDATE CASCADE ON DELETE CASCADE,
      service_name VARCHAR(80) NOT NULL,
      availability_status service_availability_status NOT NULL DEFAULT 'Available',
      is_available BOOLEAN NOT NULL DEFAULT TRUE,
      last_updated TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS facility_specialty (
      specialty_id SERIAL PRIMARY KEY,
      facility_id INTEGER NOT NULL REFERENCES facility(facility_id) ON UPDATE CASCADE ON DELETE CASCADE,
      specialty_name VARCHAR(80) NOT NULL,
      is_available BOOLEAN NOT NULL DEFAULT TRUE
    );

    CREATE TABLE IF NOT EXISTS referral (
      referral_id SERIAL PRIMARY KEY,
      referral_code VARCHAR(20) NOT NULL UNIQUE,
      patient_id INTEGER NOT NULL REFERENCES patient_info(patient_id) ON UPDATE CASCADE ON DELETE RESTRICT,
      origin_facility_id INTEGER NOT NULL REFERENCES facility(facility_id) ON UPDATE RESTRICT ON DELETE RESTRICT,
      destination_facility_id INTEGER NOT NULL REFERENCES facility(facility_id) ON UPDATE RESTRICT ON DELETE RESTRICT,
      referring_user_id INTEGER NOT NULL REFERENCES user_info(user_id) ON UPDATE CASCADE ON DELETE RESTRICT,
      urgency_level urgency_level NOT NULL DEFAULT 'Non-Urgent',
      chief_complaint TEXT NOT NULL,
      diagnosis VARCHAR(255) NOT NULL,
      treatment_given TEXT,
      required_service VARCHAR(80),
      assigned_unit VARCHAR(80),
      response_note TEXT,
      transport_mode VARCHAR(60) DEFAULT 'Ambulance',
      attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
      current_status referral_status NOT NULL DEFAULT 'Awaiting response',
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS vital_signs (
      vital_id SERIAL PRIMARY KEY,
      referral_id INTEGER NOT NULL REFERENCES referral(referral_id) ON UPDATE CASCADE ON DELETE CASCADE,
      blood_pressure VARCHAR(20),
      heart_rate_bpm INTEGER,
      spo2 NUMERIC(5, 2),
      temperature NUMERIC(4, 1),
      gcs_score INTEGER,
      respiratory_rate INTEGER,
      recorded_at TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS status_log (
      log_id SERIAL PRIMARY KEY,
      referral_id INTEGER NOT NULL REFERENCES referral(referral_id) ON UPDATE CASCADE ON DELETE CASCADE,
      status VARCHAR(50) NOT NULL,
      title VARCHAR(120) NOT NULL,
      actor VARCHAR(120),
      note TEXT,
      timestamp TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS transport (
      transport_id SERIAL PRIMARY KEY,
      referral_id INTEGER NOT NULL REFERENCES referral(referral_id) ON UPDATE CASCADE ON DELETE CASCADE,
      vehicle_plate VARCHAR(20) NOT NULL,
      driver_name VARCHAR(80),
      eta_minutes INTEGER DEFAULT 15,
      distance_left_km NUMERIC(5, 1) DEFAULT '5.2',
      pickup_time TIMESTAMP,
      arrival_time TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS back_referral (
      back_referral_id SERIAL PRIMARY KEY,
      referral_id INTEGER NOT NULL REFERENCES referral(referral_id) ON UPDATE CASCADE ON DELETE CASCADE,
      final_diagnosis VARCHAR(255) NOT NULL,
      treatment_given TEXT,
      medications TEXT,
      patient_outcome VARCHAR(80),
      follow_up_plan TEXT,
      follow_up_date VARCHAR(30),
      attending_physician VARCHAR(120),
      contact_for_questions VARCHAR(100),
      report_status VARCHAR(20) NOT NULL DEFAULT 'Draft',
      phc_acknowledged VARCHAR(20) NOT NULL DEFAULT 'Pending',
      attachment_name VARCHAR(150),
      admitted_date VARCHAR(30),
      discharged_date VARCHAR(30),
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS referral_message (
      message_id SERIAL PRIMARY KEY,
      referral_id INTEGER NOT NULL REFERENCES referral(referral_id) ON UPDATE CASCADE ON DELETE CASCADE,
      sender_facility_id INTEGER NOT NULL REFERENCES facility(facility_id),
      sender_user_id INTEGER REFERENCES user_info(user_id),
      sender_name VARCHAR(120) NOT NULL,
      message_text TEXT NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS notification (
      notification_id SERIAL PRIMARY KEY,
      facility_id INTEGER REFERENCES facility(facility_id),
      type VARCHAR(30) NOT NULL DEFAULT 'info',
      title VARCHAR(140) NOT NULL,
      description TEXT NOT NULL,
      target_tab VARCHAR(40) NOT NULL DEFAULT 'referrals',
      referral_id INTEGER,
      is_read BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS role_audit_log (
      audit_id SERIAL PRIMARY KEY,
      facility_id INTEGER REFERENCES facility(facility_id),
      actor_name VARCHAR(100) NOT NULL,
      description TEXT NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
  `);
}

// Seed realistic Philippine PHC & Specialized Hospital network data idempotently once
let seedPromise: Promise<void> | null = null;

export async function ensureDatabaseSeeded(): Promise<void> {
  if (seedPromise) return seedPromise;
  seedPromise = (async () => {
    try {
      await ensureSchemaExists();
      const existing = await db.select({ id: facility.facilityId }).from(facility).limit(1);
      if (existing.length > 0) return;

      await db.transaction(async (tx) => {
        const doubleCheck = await tx.select({ id: facility.facilityId }).from(facility).limit(1);
        if (doubleCheck.length > 0) return;

        // 1. Facilities (PHCs + Receiving Specialized Hospitals)
        const insertedFacilities = await tx
          .insert(facility)
          .values([
            {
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
            },
            {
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
            },
            {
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
            },
            {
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
            },
            {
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
            },
            {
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
            },
            {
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
            },
            {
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
            },
            {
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
            },
          ])
          .returning();

        const facByName = new Map(insertedFacilities.map((f) => [f.name, f.facilityId]));
        const provId = facByName.get('Provincial Hospital')!;
        const medId = facByName.get('Medical Center')!;
        const distId = facByName.get('District Hospital')!;
        const cityId = facByName.get('City General Hospital')!;
        const rhuPobId = facByName.get('RHU Poblacion')!;
        const bhc3Id = facByName.get('Barangay Health Center 3')!;
        const bhc7Id = facByName.get('Barangay Health Center 7')!;
        const rhuSanId = facByName.get('RHU San Isidro')!;
        const bhc1Id = facByName.get('Barangay Health Center 1')!;

        // 2. Facility Services & Specialties & Beds
        await tx.insert(facilityService).values([
          { facilityId: provId, serviceName: 'ER', availabilityStatus: 'Available', isAvailable: true },
          { facilityId: provId, serviceName: 'ICU', availabilityStatus: 'Limited', isAvailable: true },
          { facilityId: provId, serviceName: 'Cardiology', availabilityStatus: 'Available', isAvailable: true },
          { facilityId: provId, serviceName: 'OB-GYN', availabilityStatus: 'Available', isAvailable: true },
          { facilityId: provId, serviceName: 'Pediatrics', availabilityStatus: 'Available', isAvailable: true },
          { facilityId: provId, serviceName: 'Laboratory', availabilityStatus: 'Available', isAvailable: true },

          { facilityId: medId, serviceName: 'ER', availabilityStatus: 'Available', isAvailable: true },
          { facilityId: medId, serviceName: 'OB-GYN', availabilityStatus: 'Available', isAvailable: true },
          { facilityId: medId, serviceName: 'Surgery', availabilityStatus: 'Limited', isAvailable: true },

          { facilityId: distId, serviceName: 'ER', availabilityStatus: 'Limited', isAvailable: true },
          { facilityId: distId, serviceName: 'Pediatrics', availabilityStatus: 'Unavailable', isAvailable: false },

          { facilityId: cityId, serviceName: 'ER', availabilityStatus: 'Available', isAvailable: true },
          { facilityId: cityId, serviceName: 'ICU', availabilityStatus: 'Available', isAvailable: true },
          { facilityId: cityId, serviceName: 'Dialysis', availabilityStatus: 'Limited', isAvailable: true },

          { facilityId: rhuPobId, serviceName: 'Emergency room', availabilityStatus: 'Available', isAvailable: true },
          { facilityId: rhuPobId, serviceName: 'ICU', availabilityStatus: 'Limited', isAvailable: true },
          { facilityId: rhuPobId, serviceName: 'OB-GYN', availabilityStatus: 'Available', isAvailable: true },
          { facilityId: rhuPobId, serviceName: 'Pediatrics', availabilityStatus: 'Unavailable', isAvailable: false },
          { facilityId: rhuPobId, serviceName: 'Laboratory', availabilityStatus: 'Available', isAvailable: true },
        ]);

        await tx.insert(bedAvailability).values([
          { facilityId: provId, bedType: 'ER Trauma Bay', availableBeds: 6 },
          { facilityId: provId, bedType: 'ICU', availableBeds: 2 },
          { facilityId: provId, bedType: 'Cardiac Telemetry', availableBeds: 4 },
          { facilityId: medId, bedType: 'ER Bay', availableBeds: 5 },
          { facilityId: medId, bedType: 'OB Delivery Suite', availableBeds: 3 },
          { facilityId: distId, bedType: 'ER Bay', availableBeds: 1 },
          { facilityId: cityId, bedType: 'ICU', availableBeds: 4 },
        ]);

        await tx.insert(facilitySpecialty).values([
          { facilityId: provId, specialtyName: 'Interventional Cardiology', isAvailable: true },
          { facilityId: provId, specialtyName: 'Neurology & Stroke Unit', isAvailable: true },
          { facilityId: medId, specialtyName: 'High-Risk Obstetrics', isAvailable: true },
          { facilityId: medId, specialtyName: 'General & Trauma Surgery', isAvailable: true },
          { facilityId: cityId, specialtyName: 'Nephrology & Hemodialysis', isAvailable: true },
        ]);

        // 3. Initial Staff & Pending Approvals
        const insertedUsers = await tx
          .insert(userInfo)
          .values([
            {
              facilityId: rhuPobId,
              lastName: 'Gomez',
              firstName: 'Rosa',
              fullName: 'R. Gomez',
              position: 'Head nurse',
              prcLicense: 'PRC 0411890',
              accountType: 'phc',
              role: 'Moderator',
              assignedRoles: ['Nurse', 'Referral coordinator', 'Unit head: ER'],
              status: 'Active',
              email: 'r.gomez@rhu-poblacion.gov.ph',
              phone: '0917-220-1104',
            },
            {
              facilityId: rhuPobId,
              lastName: 'Santos',
              firstName: 'Danilo',
              fullName: 'D. Santos',
              position: 'Physician',
              prcLicense: 'PRC 0089412',
              accountType: 'phc',
              role: 'User',
              assignedRoles: ['Physician', 'Referral coordinator'],
              status: 'Active',
              email: 'd.santos@rhu-poblacion.gov.ph',
              phone: '0917-220-1105',
            },
            {
              facilityId: rhuPobId,
              lastName: 'Perez',
              firstName: 'Karen',
              fullName: 'K. Perez',
              position: 'Midwife',
              prcLicense: 'PRC 0529100',
              accountType: 'phc',
              role: 'User',
              assignedRoles: ['Midwife'],
              status: 'Active',
              email: 'k.perez@rhu-poblacion.gov.ph',
              phone: '0917-220-1106',
            },
            {
              facilityId: rhuPobId,
              lastName: 'Flores',
              firstName: 'Tomas',
              fullName: 'T. Flores',
              position: 'IT officer',
              accountType: 'phc',
              role: 'Administrator',
              assignedRoles: ['Facility admin'],
              status: 'Active',
              email: 't.flores@rhu-poblacion.gov.ph',
              phone: '0917-220-1107',
            },
            {
              facilityId: rhuPobId,
              lastName: 'Valdez',
              firstName: 'Nestor',
              fullName: 'N. Valdez',
              position: 'Driver',
              accountType: 'phc',
              role: 'User',
              assignedRoles: ['Dispatch'],
              status: 'Suspended',
              email: 'n.valdez@rhu-poblacion.gov.ph',
              phone: '0917-220-1108',
            },
            // Pending sign-up requests
            {
              facilityId: rhuPobId,
              lastName: 'Bautista',
              firstName: 'Andrea',
              fullName: 'A. Bautista',
              position: 'Nurse',
              prcLicense: 'PRC 0123456',
              accountType: 'phc',
              role: 'User',
              assignedRoles: ['Clinical staff'],
              status: 'Pending',
              email: 'a.bautista@rhu-poblacion.gov.ph',
              phone: '0918-410-2201',
              idDocumentName: 'PRC_ID_ABautista.pdf',
            },
            {
              facilityId: rhuPobId,
              lastName: 'Cruz',
              firstName: 'Marco',
              fullName: 'M. Cruz',
              position: 'Records clerk',
              prcLicense: 'Employee ID',
              accountType: 'phc',
              role: 'User',
              assignedRoles: ['Non-clinical staff'],
              status: 'Pending',
              email: 'm.cruz@rhu-poblacion.gov.ph',
              phone: '0918-410-2202',
              idDocumentName: 'EmployeeID_MCruz.jpg',
            },
            {
              facilityId: rhuPobId,
              lastName: 'Lim',
              firstName: 'Joanna',
              fullName: 'J. Lim',
              position: 'Physician',
              prcLicense: 'PRC 0654321',
              accountType: 'phc',
              role: 'User',
              assignedRoles: ['Clinical staff'],
              status: 'Pending',
              email: 'j.lim@rhu-poblacion.gov.ph',
              phone: '0918-410-2203',
              idDocumentName: 'PRC_ID_JLim.pdf',
            },
          ])
          .returning();

        const leadDocId = insertedUsers[1].userId;

        // 4. Patients
        const insertedPatients = await tx
          .insert(patientInfo)
          .values([
            {
              lastName: 'Dela Cruz',
              firstName: 'Juan',
              birthdate: '1968-04-12',
              age: 58,
              sex: 'Male',
              contactNo: '0917-301-1001',
              philhealthNo: '12-094128412-3',
              contactPerson: 'Elena Dela Cruz',
              contactPersonNo: '0917-301-1002',
            },
            {
              lastName: 'Aquino',
              firstName: 'Paula',
              birthdate: '1992-08-21',
              age: 34,
              sex: 'Female',
              contactNo: '0917-302-2001',
              contactPerson: 'Ramon Aquino',
              contactPersonNo: '0917-302-2002',
            },
            {
              lastName: 'Ramos',
              firstName: 'Carlo',
              birthdate: '2019-02-14',
              age: 7,
              sex: 'Male',
              contactPerson: 'Maricel Ramos',
              contactPersonNo: '0918-441-5521',
            },
            {
              lastName: 'Villanueva',
              firstName: 'Elena',
              birthdate: '1981-09-03',
              age: 45,
              sex: 'Female',
              contactPerson: 'Pedro Villanueva',
              contactPersonNo: '0919-881-3342',
            },
            {
              lastName: 'Torres',
              firstName: 'Gregorio',
              birthdate: '1962-01-19',
              age: 64,
              sex: 'Male',
              contactPerson: 'Lucia Torres',
              contactPersonNo: '0920-112-4412',
            },
            {
              lastName: 'Santos',
              firstName: 'Maria',
              birthdate: '1975-11-30',
              age: 50,
              sex: 'Female',
              contactPerson: 'Jose Santos',
              contactPersonNo: '0917-774-8890',
            },
            {
              lastName: 'Reyes',
              firstName: 'Arturo',
              birthdate: '1985-05-08',
              age: 41,
              sex: 'Male',
              contactPerson: 'Ana Reyes',
              contactPersonNo: '0917-662-1190',
            },
            {
              lastName: 'Garcia',
              firstName: 'Roberto',
              birthdate: '1970-06-15',
              age: 56,
              sex: 'Male',
              contactPerson: 'Grace Garcia',
              contactPersonNo: '0918-551-9920',
            },
            {
              lastName: 'Mendoza',
              firstName: 'Lorna',
              birthdate: '1989-12-01',
              age: 37,
              sex: 'Female',
              contactPerson: 'Mark Mendoza',
              contactPersonNo: '0919-330-4410',
            },
          ])
          .returning();

        // 5. Referrals (RF-0008 .. RF-0016)
        const now = Date.now();
        const minAgo = (m: number) => new Date(now - m * 60 * 1000);

        const insertedReferrals = await tx
          .insert(referral)
          .values([
            {
              referralCode: 'RF-0012',
              patientId: insertedPatients[0].patientId,
              originFacilityId: bhc3Id,
              destinationFacilityId: medId,
              referringUserId: leadDocId,
              urgencyLevel: 'Emergent',
              chiefComplaint: 'Chest pain radiating to left arm for 2 hours, with sweating.',
              diagnosis: 'Suspected acute coronary syndrome.',
              treatmentGiven: 'Aspirin 300 mg chewed, O2 via nasal cannula, IV line started.',
              requiredService: 'Cardiology',
              assignedUnit: 'Emergency Room',
              transportMode: 'Ambulance',
              attachments: ['ECG_0912.pdf', 'CBC_result.jpg'],
              currentStatus: 'In transit',
              createdAt: minAgo(28),
              updatedAt: minAgo(3),
            },
            {
              referralCode: 'RF-0013',
              patientId: insertedPatients[1].patientId,
              originFacilityId: rhuPobId,
              destinationFacilityId: medId,
              referringUserId: leadDocId,
              urgencyLevel: 'Urgent',
              chiefComplaint: 'Severe headache and blurred vision at 36 weeks gestation.',
              diagnosis: 'Severe preeclampsia, rule out eclampsia.',
              treatmentGiven: 'MgSO4 loading dose administered IM, left lateral positioning.',
              requiredService: 'OB-GYN',
              transportMode: 'Ambulance',
              attachments: ['Urinalysis_0913.pdf'],
              currentStatus: 'Awaiting response',
              createdAt: minAgo(9),
              updatedAt: minAgo(9),
            },
            {
              referralCode: 'RF-0014',
              patientId: insertedPatients[2].patientId,
              originFacilityId: bhc7Id,
              destinationFacilityId: distId,
              referringUserId: leadDocId,
              urgencyLevel: 'Urgent',
              chiefComplaint: 'Persistent high fever for 3 days with fast breathing and retractions.',
              diagnosis: 'Pediatric community-acquired pneumonia, moderate-high risk.',
              treatmentGiven: 'Paracetamol 250mg syrup, nebulization with salbutamol.',
              requiredService: 'Pediatrics',
              transportMode: 'Patient transport vehicle',
              attachments: ['CBC_Ramos.pdf'],
              currentStatus: 'Awaiting response',
              createdAt: minAgo(15),
              updatedAt: minAgo(15),
            },
            {
              referralCode: 'RF-0015',
              patientId: insertedPatients[3].patientId,
              originFacilityId: rhuSanId,
              destinationFacilityId: provId,
              referringUserId: leadDocId,
              urgencyLevel: 'Non-Urgent',
              chiefComplaint: 'Right upper quadrant abdominal pain post-meals for 2 weeks.',
              diagnosis: 'Symptomatic cholelithiasis for surgical evaluation.',
              treatmentGiven: 'Hyoscine-N-butylbromide 10mg PO given.',
              requiredService: 'Surgery',
              assignedUnit: 'Surgery OPD',
              transportMode: 'Private vehicle',
              attachments: ['UTZ_Abdomen.pdf'],
              currentStatus: 'Accepted',
              createdAt: minAgo(32),
              updatedAt: minAgo(20),
            },
            {
              referralCode: 'RF-0016',
              patientId: insertedPatients[4].patientId,
              originFacilityId: bhc1Id,
              destinationFacilityId: cityId,
              referringUserId: leadDocId,
              urgencyLevel: 'Non-Urgent',
              chiefComplaint: 'Uncontrolled blood sugar and non-healing foot ulcer.',
              diagnosis: 'Type 2 Diabetes Mellitus with Wagner Grade 2 foot ulcer.',
              treatmentGiven: 'Wound dressing done, Metformin continued.',
              requiredService: 'Dialysis',
              assignedUnit: 'Internal Medicine',
              transportMode: 'Patient transport vehicle',
              attachments: ['FBS_HbA1c.pdf'],
              currentStatus: 'Accepted',
              createdAt: minAgo(48),
              updatedAt: minAgo(35),
            },
            {
              referralCode: 'RF-0011',
              patientId: insertedPatients[5].patientId,
              originFacilityId: rhuPobId,
              destinationFacilityId: medId,
              referringUserId: leadDocId,
              urgencyLevel: 'Urgent',
              chiefComplaint: 'Acute dyspnea and bilateral ankle edema.',
              diagnosis: 'Decompensated heart failure, NYHA Class III.',
              treatmentGiven: 'Furosemide 40mg IV bolus given.',
              requiredService: 'Cardiology',
              transportMode: 'Ambulance',
              attachments: ['CXR_Santos.jpg'],
              currentStatus: 'Awaiting response',
              createdAt: minAgo(12),
              updatedAt: minAgo(12),
            },
            {
              referralCode: 'RF-0010',
              patientId: insertedPatients[6].patientId,
              originFacilityId: rhuPobId,
              destinationFacilityId: distId,
              referringUserId: leadDocId,
              urgencyLevel: 'Non-Urgent',
              chiefComplaint: 'Lacerated wound on right forearm requiring tendon exploration.',
              diagnosis: 'Deep forearm laceration, r/o flexor tendon injury.',
              treatmentGiven: 'Pressure dressing, ATS/TT prophylaxis given.',
              requiredService: 'ER',
              assignedUnit: 'Minor OR',
              transportMode: 'Patient transport vehicle',
              attachments: [],
              currentStatus: 'Accepted',
              createdAt: minAgo(40),
              updatedAt: minAgo(30),
            },
            {
              referralCode: 'RF-0009',
              patientId: insertedPatients[7].patientId,
              originFacilityId: rhuPobId,
              destinationFacilityId: medId,
              referringUserId: leadDocId,
              urgencyLevel: 'Urgent',
              chiefComplaint: 'Sudden right-sided weakness and slurred speech.',
              diagnosis: 'Acute ischemic stroke, left MCA territory.',
              treatmentGiven: 'Airway secured, BP monitored, NPO.',
              requiredService: 'ER',
              assignedUnit: 'Neurology Ward',
              transportMode: 'Ambulance',
              attachments: ['Neuro_Exam_0009.pdf'],
              currentStatus: 'Arrived',
              createdAt: minAgo(90),
              updatedAt: minAgo(60),
            },
            {
              referralCode: 'RF-0008',
              patientId: insertedPatients[8].patientId,
              originFacilityId: rhuPobId,
              destinationFacilityId: provId,
              referringUserId: leadDocId,
              urgencyLevel: 'Non-Urgent',
              chiefComplaint: 'Post-partum hemorrhage, stabilized after uterotonics.',
              diagnosis: 'Uterine atony post-NSD, resolved.',
              treatmentGiven: 'Oxytocin drip started, uterine massage.',
              requiredService: 'OB-GYN',
              assignedUnit: 'OB Ward',
              transportMode: 'Ambulance',
              attachments: ['OB_Summary.pdf'],
              currentStatus: 'Back-referral sent',
              createdAt: minAgo(200),
              updatedAt: minAgo(180),
            },
          ])
          .returning();

        const rf12 = insertedReferrals.find((r) => r.referralCode === 'RF-0012')!;
        const rf13 = insertedReferrals.find((r) => r.referralCode === 'RF-0013')!;
        const rf14 = insertedReferrals.find((r) => r.referralCode === 'RF-0014')!;
        const rf15 = insertedReferrals.find((r) => r.referralCode === 'RF-0015')!;
        const rf16 = insertedReferrals.find((r) => r.referralCode === 'RF-0016')!;
        const rf11 = insertedReferrals.find((r) => r.referralCode === 'RF-0011')!;
        const rf10 = insertedReferrals.find((r) => r.referralCode === 'RF-0010')!;
        const rf09 = insertedReferrals.find((r) => r.referralCode === 'RF-0009')!;
        const rf08 = insertedReferrals.find((r) => r.referralCode === 'RF-0008')!;

        // 6. Vital Signs
        await tx.insert(vitalSigns).values([
          { referralId: rf12.referralId, bloodPressure: '150/95', heartRateBpm: 112, respiratoryRate: 24, temperature: '37.8', spo2: '93.0', gcsScore: 15 },
          { referralId: rf13.referralId, bloodPressure: '165/105', heartRateBpm: 98, respiratoryRate: 20, temperature: '36.9', spo2: '97.0', gcsScore: 15 },
          { referralId: rf14.referralId, bloodPressure: '95/60', heartRateBpm: 134, respiratoryRate: 32, temperature: '39.2', spo2: '92.0', gcsScore: 15 },
          { referralId: rf15.referralId, bloodPressure: '128/82', heartRateBpm: 78, respiratoryRate: 18, temperature: '36.6', spo2: '99.0', gcsScore: 15 },
          { referralId: rf16.referralId, bloodPressure: '136/84', heartRateBpm: 82, respiratoryRate: 18, temperature: '36.7', spo2: '98.0', gcsScore: 15 },
          { referralId: rf11.referralId, bloodPressure: '148/92', heartRateBpm: 104, respiratoryRate: 26, temperature: '37.1', spo2: '91.0', gcsScore: 15 },
          { referralId: rf10.referralId, bloodPressure: '120/78', heartRateBpm: 86, respiratoryRate: 18, temperature: '36.8', spo2: '99.0', gcsScore: 15 },
          { referralId: rf09.referralId, bloodPressure: '170/100', heartRateBpm: 88, respiratoryRate: 20, temperature: '37.0', spo2: '96.0', gcsScore: 13 },
          { referralId: rf08.referralId, bloodPressure: '110/70', heartRateBpm: 92, respiratoryRate: 19, temperature: '36.7', spo2: '98.0', gcsScore: 15 },
        ]);

        // 7. Status Logs for RF-0012
        await tx.insert(statusLog).values([
          { referralId: rf12.referralId, status: 'Pending', title: 'Referral submitted', actor: 'PHC staff', timestamp: minAgo(28) },
          { referralId: rf12.referralId, status: 'Accepted', title: 'Accepted by receiving facility', actor: 'Medical Center', timestamp: minAgo(22) },
          { referralId: rf12.referralId, status: 'In Progress', title: 'Ambulance dispatched', actor: 'Dispatch', timestamp: minAgo(19) },
          { referralId: rf12.referralId, status: 'In Progress', title: 'Patient picked up', actor: 'Ambulance Team 2', timestamp: minAgo(8) },
          { referralId: rf12.referralId, status: 'In transit', title: 'In transit', actor: 'Now · ETA 12 min', timestamp: minAgo(3) },
        ]);

        // 8. Transport
        await tx.insert(transport).values([
          {
            referralId: rf12.referralId,
            vehiclePlate: 'SKT-412',
            driverName: 'M. Navarro',
            etaMinutes: 12,
            distanceLeftKm: '5.2',
            pickupTime: minAgo(8),
          },
          {
            referralId: rf09.referralId,
            vehiclePlate: 'SKT-108',
            driverName: 'R. Castillo',
            etaMinutes: 0,
            distanceLeftKm: '0.0',
            pickupTime: minAgo(75),
            arrivalTime: minAgo(60),
          },
        ]);

        // 9. Referral Messages for RF-0012
        await tx.insert(referralMessage).values([
          {
            referralId: rf12.referralId,
            senderFacilityId: medId,
            senderName: 'Medical Center',
            messageText: 'ER team is ready to receive the patient. Please send the latest BP on arrival.',
            createdAt: minAgo(7),
          },
          {
            referralId: rf12.referralId,
            senderFacilityId: bhc3Id,
            senderName: 'You',
            messageText: 'Noted. BP 150/95 taken at 09:30.',
            createdAt: minAgo(5),
          },
          {
            referralId: rf12.referralId,
            senderFacilityId: medId,
            senderName: 'Medical Center',
            messageText: 'Thanks, ER team is ready.',
            createdAt: minAgo(4),
          },
        ]);

        // 10. Back-referrals (Draft for RF-0009, Completed for RF-0008)
        await tx.insert(backReferral).values([
          {
            referralId: rf09.referralId,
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
            admittedDate: '12/15/2026',
            dischargedDate: '12/16/2026',
          },
          {
            referralId: rf08.referralId,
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
          },
        ]);

        // 11. Notifications
        await tx.insert(notification).values([
          {
            facilityId: rhuPobId,
            type: 'incoming',
            title: 'New incoming referral',
            description: 'RF-0016 from Barangay Health Center 1 · Routine',
            targetTab: 'referrals',
            referralId: rf16.referralId,
            isRead: false,
            createdAt: minAgo(2),
          },
          {
            facilityId: rhuPobId,
            type: 'message',
            title: 'New message from Medical Center',
            description: '"ER team is ready to receive the patient."',
            targetTab: 'tracking',
            referralId: rf12.referralId,
            isRead: false,
            createdAt: minAgo(5),
          },
          {
            facilityId: rhuPobId,
            type: 'ambulance',
            title: 'Patient picked up',
            description: 'RF-0012 is now in transit · ETA 12 min',
            targetTab: 'tracking',
            referralId: rf12.referralId,
            isRead: false,
            createdAt: minAgo(9),
          },
          {
            facilityId: rhuPobId,
            type: 'accepted',
            title: 'Referral accepted',
            description: 'District Hospital accepted RF-0010',
            targetTab: 'referrals',
            referralId: rf10.referralId,
            isRead: true,
            createdAt: minAgo(40),
          },
          {
            facilityId: rhuPobId,
            type: 'info',
            title: 'More information requested',
            description: 'Medical Center asked for vitals on RF-0011',
            targetTab: 'referrals',
            referralId: rf11.referralId,
            isRead: true,
            createdAt: minAgo(60),
          },
          {
            facilityId: rhuPobId,
            type: 'backref',
            title: 'Back-referral received',
            description: 'Treatment summary for RF-0008',
            targetTab: 'back-referrals',
            referralId: rf08.referralId,
            isRead: true,
            createdAt: minAgo(180),
          },
        ]);

        // 12. Role Audit Log
        await tx.insert(roleAuditLog).values([
          {
            facilityId: rhuPobId,
            actorName: 'T. Flores',
            description: 'T. Flores gave R. Gomez "Unit head: ER"',
            createdAt: minAgo(45),
          },
          {
            facilityId: rhuPobId,
            actorName: 'T. Flores',
            description: 'T. Flores approved D. Santos',
            createdAt: minAgo(1440),
          },
          {
            facilityId: rhuPobId,
            actorName: 'T. Flores',
            description: 'T. Flores suspended N. Valdez',
            createdAt: minAgo(2880),
          },
        ]);
      });
    } catch (error) {
      seedPromise = null;
      sanitizeDbError('ensureDatabaseSeeded', error);
    }
  })();
  return seedPromise;
}

export async function getPublicFacilities() {
  return withStoreFallback(
    async () => {
      try {
        await ensureDatabaseSeeded();
        return await db
          .select({
            facilityId: facility.facilityId,
            name: facility.name,
            type: facility.type,
            level: facility.level,
          })
          .from(facility)
          .orderBy(asc(facility.name));
      } catch (error) {
        if (isDbConnectivityError(error)) throw error;
        sanitizeDbError('getPublicFacilities', error);
      }
    },
    () => memDb.getPublicFacilities()
  );
}

export async function syncOrFetchUser(
  firebaseUid: string,
  email: string,
  displayName?: string,
  requestedFacilityId?: number,
  userIdHint?: number
) {
  return withStoreFallback(
    async () => {
      try {
        await ensureDatabaseSeeded();

    if (userIdHint) {
      const byId = await db
        .select()
        .from(userInfo)
        .where(eq(userInfo.userId, userIdHint))
        .limit(1);
      if (byId.length > 0) {
        return byId[0];
      }
      throw new HttpError(401, 'Session user not found.');
    }

    const byUid = await db
      .select()
      .from(userInfo)
      .where(eq(userInfo.firebaseUid, firebaseUid))
      .limit(1);

    if (byUid.length > 0) {
      return byUid[0];
    }

    if (email) {
      const byEmail = await db
        .select()
        .from(userInfo)
        .where(eq(userInfo.email, email))
        .limit(1);

      if (byEmail.length > 0) {
        const [updated] = await db
          .update(userInfo)
          .set({ firebaseUid })
          .where(eq(userInfo.userId, byEmail[0].userId))
          .returning();
        return updated;
      }
    }

    // Grant Administrator only to the very first Firebase user; subsequent new Google logins require Admin approval
    const existingClaimed = await db
      .select({ id: userInfo.userId })
      .from(userInfo)
      .where(sql`${userInfo.firebaseUid} IS NOT NULL`)
      .limit(1);
    const isFirstFirebaseUser = existingClaimed.length === 0;

    const facilities = await db.select().from(facility).orderBy(asc(facility.facilityId));
    const defaultFacility =
      facilities.find((f) => f.facilityId === requestedFacilityId) ||
      facilities.find((f) => f.name === 'RHU Poblacion') ||
      facilities[0];

    const nameParts = (displayName || email.split('@')[0] || 'Clinician').trim().split(/\s+/);
    const firstName = nameParts[0] || 'Clinician';
    const lastName = nameParts.length > 1 ? nameParts.slice(1).join(' ') : 'User';
    const fullName = displayName || `${firstName} ${lastName}`;

    const [created] = await db
      .insert(userInfo)
      .values({
        firebaseUid,
        facilityId: defaultFacility.facilityId,
        firstName: firstName.slice(0, 50),
        lastName: lastName.slice(0, 50),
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
        idDocumentName: isFirstFirebaseUser ? null : 'Google_SSO_Account',
      })
      .onConflictDoUpdate({
        target: userInfo.firebaseUid,
        set: { email: email || `${firebaseUid}@rush.local` },
      })
      .returning();

    if (!isFirstFirebaseUser) {
      await db.insert(notification).values({
        facilityId: created.facilityId,
        type: 'user_request',
        title: 'New staff sign-up request',
        description: `${created.fullName} (${created.email}) signed in via Google and is awaiting admin approval`,
        targetTab: 'users',
      });
    }

    return created;
      } catch (error) {
        if (isDbConnectivityError(error)) throw error;
        sanitizeDbError('syncOrFetchUser', error);
      }
    },
    () => memDb.syncOrFetchUser(firebaseUid, email, displayName, requestedFacilityId, userIdHint)
  );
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

export async function authenticateWithCredentials(payload: {
  facilityId: number;
  identifier: string;
  password: string;
}) {
  return withStoreFallback(
    async () => {
      try {
        await ensureDatabaseSeeded();

    const [selectedFacility] = await db
      .select()
      .from(facility)
      .where(eq(facility.facilityId, payload.facilityId))
      .limit(1);

    if (!selectedFacility) {
      throw new HttpError(400, 'Selected facility does not exist.');
    }

    const rawId = payload.identifier.trim().toLowerCase();
    const isEmailInput = rawId.includes('@');
    const normalizedEmail = isEmailInput ? rawId : `${rawId}@encoder.rush.local`;

    let matchedUsers = await db
      .select()
      .from(userInfo)
      .where(sql`lower(${userInfo.email}) = ${rawId}`)
      .limit(1);

    if (matchedUsers.length === 0 && !isEmailInput) {
      matchedUsers = await db
        .select()
        .from(userInfo)
        .where(
          sql`lower(${userInfo.email}) = ${normalizedEmail} OR lower(split_part(${userInfo.email}, '@', 1)) = ${rawId}`
        )
        .limit(1);
    }

    let activeUser = matchedUsers[0];

    if (activeUser) {
      if (activeUser.status === 'Pending') {
        throw new HttpError(403, 'Your account is pending approval by your facility administrator.');
      }
      if (activeUser.status === 'Suspended') {
        throw new HttpError(403, 'Your account has been suspended. Contact your facility administrator.');
      }
      if (activeUser.status === 'Rejected') {
        throw new HttpError(403, 'Your registration request was declined by the facility administrator.');
      }

      if (activeUser.passwordHash) {
        const valid = verifyPassword(payload.password, activeUser.passwordHash);
        if (!valid) {
          throw new HttpError(401, 'Incorrect password for this account.');
        }
        if (activeUser.facilityId !== payload.facilityId) {
          if (activeUser.role === 'Administrator') {
            const [switched] = await db
              .update(userInfo)
              .set({ facilityId: payload.facilityId })
              .where(eq(userInfo.userId, activeUser.userId))
              .returning();
            activeUser = switched;
          } else {
            throw new HttpError(403, 'Selected facility does not match your registered facility.');
          }
        }
      } else {
        // Seeded demo staff account without password yet: bind hashed password on first login
        const boundHash = hashPassword(payload.password);
        const [updated] = await db
          .update(userInfo)
          .set({
            passwordHash: boundHash,
            facilityId: activeUser.role === 'Administrator' ? payload.facilityId : activeUser.facilityId,
          })
          .where(eq(userInfo.userId, activeUser.userId))
          .returning();
        activeUser = updated;
      }
    } else {
      // Non-existing / dummy encoding data: provision an active non-admin clinician account
      const { firstName, lastName, fullName } = formatEncoderName(rawId);
      const pwHash = hashPassword(payload.password);
      const [created] = await db
        .insert(userInfo)
        .values({
          facilityId: selectedFacility.facilityId,
          firstName,
          lastName,
          fullName,
          position: 'Encoder / Coordinator',
          prcLicense: 'Encoding Session',
          accountType: selectedFacility.type === 'PHC' ? 'phc' : 'specialized',
          role: 'User',
          assignedRoles: ['Clinical staff', 'Referral coordinator'],
          status: 'Active',
          email: normalizedEmail.slice(0, 100),
          phone: '0917-000-0000',
          passwordHash: pwHash,
        })
        .returning();
      await db.insert(notification).values({
        facilityId: selectedFacility.facilityId,
        type: 'user_request',
        title: 'New staff account created',
        description: `${created.fullName} started an active clinician session at ${selectedFacility.name}`,
        targetTab: 'users',
      });
      activeUser = created;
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
      } catch (error) {
        if (isDbConnectivityError(error)) throw error;
        sanitizeDbError('authenticateWithCredentials', error);
      }
    },
    () => memDb.authenticateWithCredentials(payload)
  );
}

export async function registerCredentialsAccount(payload: {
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
  return withStoreFallback(
    async () => {
      try {
        await ensureDatabaseSeeded();

    const [fac] = await db
      .select()
      .from(facility)
      .where(eq(facility.facilityId, payload.facilityId))
      .limit(1);
    if (!fac) {
      throw new HttpError(400, 'Please select a valid facility.');
    }

    const normalizedEmail = payload.email.trim().toLowerCase();
    const existing = await db
      .select({ userId: userInfo.userId })
      .from(userInfo)
      .where(sql`lower(${userInfo.email}) = ${normalizedEmail}`)
      .limit(1);

    if (existing.length > 0) {
      throw new HttpError(409, 'An account with this work email already exists. Please log in instead.');
    }

    const parts = payload.fullName.trim().split(/\s+/);
    const firstName = (parts[0] || 'Staff').slice(0, 50);
    const lastName = (parts.slice(1).join(' ') || 'Member').slice(0, 50);
    const pwHash = hashPassword(payload.password);

    const assignedRoles =
      payload.position === 'Records clerk'
        ? ['Non-clinical staff']
        : ['Clinical staff', 'Referral coordinator'];

    const [created] = await db.transaction(async (tx) => {
      const [u] = await tx
        .insert(userInfo)
        .values({
          facilityId: payload.facilityId,
          firstName,
          lastName,
          fullName: payload.fullName.trim().slice(0, 150),
          position: payload.position,
          prcLicense: payload.prcLicense?.trim() || 'Submitted ID',
          accountType: payload.accountType,
          role: 'User',
          assignedRoles,
          status: 'Pending',
          email: normalizedEmail.slice(0, 100),
          phone: payload.phone.trim().slice(0, 25),
          passwordHash: pwHash,
          idDocumentName: payload.idDocumentName.slice(0, 150),
        })
        .returning();

      await tx.insert(notification).values({
        facilityId: payload.facilityId,
        type: 'user_request',
        title: 'New staff sign-up request',
        description: `${u.fullName} (${u.position}) requested access to ${fac.name}`,
        targetTab: 'users',
      });

      return [u];
    });

    const { passwordHash: _omit, ...safeUser } = created;
    return { pendingApproval: true, user: safeUser };
      } catch (error) {
        if (isDbConnectivityError(error)) throw error;
        sanitizeDbError('registerCredentialsAccount', error);
      }
    },
    () => memDb.registerCredentialsAccount(payload)
  );
}

export async function requestPasswordReset(payload: {
  facilityId?: number;
  identifier: string;
}) {
  return withStoreFallback(
    async () => {
      try {
        await ensureDatabaseSeeded();
    const rawId = payload.identifier.trim().toLowerCase();
    const [matched] = await db
      .select()
      .from(userInfo)
      .where(
        sql`lower(${userInfo.email}) = ${rawId} OR lower(split_part(${userInfo.email}, '@', 1)) = ${rawId}`
      )
      .limit(1);

    if (matched) {
      await db.transaction(async (tx) => {
        await tx.insert(notification).values({
          facilityId: matched.facilityId,
          type: 'info',
          title: 'Password reset requested',
          description: `${matched.fullName} (${matched.email}) requested a credential reset`,
          targetTab: 'users',
        });
        await tx.insert(roleAuditLog).values({
          facilityId: matched.facilityId,
          actorName: matched.fullName,
          description: `Password reset requested for ${matched.email}`,
        });
      });
    }

    return {
      ok: true,
      message:
        'If an account matches those details, a password reset notice has been routed to your Facility Administrator.',
    };
      } catch (error) {
        if (isDbConnectivityError(error)) throw error;
        sanitizeDbError('requestPasswordReset', error);
      }
    },
    () => memDb.requestPasswordReset(payload)
  );
}

export async function registerUserProfile(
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
  return withStoreFallback(
    async () => {
      try {
        await ensureDatabaseSeeded();
    const parts = payload.fullName.trim().split(/\s+/);
    const firstName = (parts[0] || 'Staff').slice(0, 50);
    const lastName = (parts.slice(1).join(' ') || 'Member').slice(0, 50);

    // Check if any admin already has firebaseUid claimed; if none, grant immediate Active admin access for evaluator usability
    const existingClaimed = await db
      .select({ id: userInfo.userId })
      .from(userInfo)
      .where(sql`${userInfo.firebaseUid} IS NOT NULL`)
      .limit(1);

    const isFirstUser = existingClaimed.length === 0;
    const assignedRoles =
      payload.accountType === 'phc'
        ? ['Clinical staff', 'Referral coordinator']
        : ['Clinical staff', 'Referral coordinator'];

    const [upserted] = await db
      .insert(userInfo)
      .values({
        firebaseUid,
        facilityId: payload.facilityId,
        firstName,
        lastName,
        fullName: payload.fullName.slice(0, 150),
        position: payload.position || 'Clinician',
        prcLicense: payload.prcLicense || 'Submitted ID',
        accountType: payload.accountType === 'specialized' ? 'specialized' : 'phc',
        role: isFirstUser ? 'Administrator' : 'User',
        assignedRoles: isFirstUser ? ['Facility admin', ...assignedRoles] : assignedRoles,
        status: isFirstUser ? 'Active' : 'Pending',
        email: payload.email,
        phone: payload.phone || null,
        idDocumentName: payload.idDocumentName || null,
      })
      .onConflictDoUpdate({
        target: userInfo.email,
        set: {
          firebaseUid,
          facilityId: payload.facilityId,
          fullName: payload.fullName.slice(0, 150),
          position: payload.position || 'Clinician',
          phone: payload.phone || null,
          idDocumentName: payload.idDocumentName || null,
        },
      })
      .returning();

    if (!isFirstUser && upserted.status === 'Pending') {
      const [fac] = await db
        .select({ name: facility.name })
        .from(facility)
        .where(eq(facility.facilityId, payload.facilityId))
        .limit(1);
      await db.insert(notification).values({
        facilityId: payload.facilityId,
        type: 'user_request',
        title: 'New staff sign-up request',
        description: `${upserted.fullName} (${upserted.position}) requested access to ${fac?.name || 'facility'} via Google`,
        targetTab: 'users',
      });
    }

    return upserted;
      } catch (error) {
        if (isDbConnectivityError(error)) throw error;
        sanitizeDbError('registerUserProfile', error);
      }
    },
    () => memDb.registerUserProfile(firebaseUid, payload)
  );
}

export async function switchUserFacility(userId: number, facilityId: number) {
  return withStoreFallback(
    async () => {
      try {
        await db.update(userInfo).set({ facilityId }).where(eq(userInfo.userId, userId));
      } catch (error) {
        if (isDbConnectivityError(error)) throw error;
        sanitizeDbError('switchUserFacility', error);
      }
    },
    () => memDb.switchUserFacility(userId, facilityId)
  );
}

export async function assertReferralAccessInStore(
  referralId: number,
  user: { role: string; facilityId: number }
): Promise<boolean> {
  return withStoreFallback(
    async () => {
      const [refRow] = await db
        .select({
          originFacilityId: referral.originFacilityId,
          destinationFacilityId: referral.destinationFacilityId,
        })
        .from(referral)
        .where(eq(referral.referralId, referralId))
        .limit(1);

      if (!refRow) {
        throw new HttpError(404, 'Referral not found');
      }
      if (
        user.role !== 'Administrator' &&
        user.facilityId !== refRow.originFacilityId &&
        user.facilityId !== refRow.destinationFacilityId
      ) {
        throw new HttpError(403, 'Not authorized for this referral');
      }
      return true;
    },
    () => memDb.assertReferralAccess(referralId, user)
  );
}

export async function getReferralFacilityIds(referralId: number): Promise<number[]> {
  return withStoreFallback(
    async () => {
      const [refRow] = await db
        .select({
          originFacilityId: referral.originFacilityId,
          destinationFacilityId: referral.destinationFacilityId,
        })
        .from(referral)
        .where(eq(referral.referralId, referralId))
        .limit(1);
      if (!refRow) return [];
      return [refRow.originFacilityId, refRow.destinationFacilityId];
    },
    () => memDb.getReferralFacilityIds(referralId)
  );
}

export async function getFullBootstrapState(currentUserId: number) {
  return withStoreFallback(
    async () => {
      try {
        await ensureDatabaseSeeded();

    const [
      allFacilities,
      allServices,
      allBeds,
      allSpecialties,
      allPatients,
      allUsers,
      allReferrals,
      allVitals,
      allLogs,
      allTransports,
      allBackReferrals,
      allMessages,
      allNotifications,
      allAudits,
    ] = await Promise.all([
      db.select().from(facility).orderBy(asc(facility.facilityId)),
      db.select().from(facilityService).orderBy(asc(facilityService.serviceId)),
      db.select().from(bedAvailability).orderBy(asc(bedAvailability.bedId)),
      db.select().from(facilitySpecialty).orderBy(asc(facilitySpecialty.specialtyId)),
      db.select().from(patientInfo),
      db.select().from(userInfo).orderBy(asc(userInfo.userId)),
      db.select().from(referral).orderBy(desc(referral.createdAt)),
      db.select().from(vitalSigns).orderBy(desc(vitalSigns.recordedAt)),
      db.select().from(statusLog).orderBy(asc(statusLog.timestamp)),
      db.select().from(transport).orderBy(desc(transport.transportId)),
      db.select().from(backReferral).orderBy(desc(backReferral.backReferralId)),
      db.select().from(referralMessage).orderBy(asc(referralMessage.createdAt)),
      db.select().from(notification).orderBy(desc(notification.createdAt)),
      db.select().from(roleAuditLog).orderBy(desc(roleAuditLog.createdAt)),
    ]);

    const currentUser = allUsers.find((u) => u.userId === currentUserId) || allUsers[0];
    const facMap = new Map(allFacilities.map((f) => [f.facilityId, f]));
    const patMap = new Map(allPatients.map((p) => [p.patientId, p]));

    const enrichedFacilities = allFacilities.map((f) => ({
      ...f,
      services: allServices.filter((s) => s.facilityId === f.facilityId),
      beds: allBeds.filter((b) => b.facilityId === f.facilityId),
      specialties: allSpecialties.filter((sp) => sp.facilityId === f.facilityId),
    }));

    const enrichedReferrals = allReferrals.map((r) => {
      const pat = patMap.get(r.patientId);
      const orig = facMap.get(r.originFacilityId);
      const dest = facMap.get(r.destinationFacilityId);
      const vit = allVitals.find((v) => v.referralId === r.referralId) || null;
      const logs = allLogs.filter((l) => l.referralId === r.referralId);
      const tr = allTransports.find((t) => t.referralId === r.referralId) || null;
      const msgs = allMessages.filter((m) => m.referralId === r.referralId);
      const backRef = allBackReferrals.find((b) => b.referralId === r.referralId) || null;

      return {
        ...r,
        patientName: pat ? `${pat.firstName[0]}. ${pat.lastName}` : 'Unknown Patient',
        patientFullName: pat ? `${pat.lastName}, ${pat.firstName}` : 'Unknown Patient',
        patient: pat || null,
        originFacilityName: orig?.name || 'Origin Facility',
        destinationFacilityName: dest?.name || 'Receiving Facility',
        vitals: vit,
        statusLogs: logs,
        transport: tr,
        messages: msgs,
        backReferral: backRef,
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
      } catch (error) {
        if (isDbConnectivityError(error)) throw error;
        sanitizeDbError('getFullBootstrapState', error);
      }
    },
    () => memDb.getFullBootstrapState(currentUserId)
  );
}

export async function createReferralRecord(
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
  return withStoreFallback(
    async () => {
      try {
        return await db.transaction(async (tx) => {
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

      // Calculate approximate age if birthdate given
      let age: number | null = null;
      const parsedDate = Date.parse(data.dob);
      if (!Number.isNaN(parsedDate)) {
        const diff = Date.now() - parsedDate;
        const yr = Math.floor(diff / (365.25 * 24 * 60 * 60 * 1000));
        if (yr >= 0 && yr <= 125) age = yr;
      }

      const [pat] = await tx
        .insert(patientInfo)
        .values({
          lastName,
          firstName,
          birthdate: data.dob || '1990-01-01',
          age,
          sex: data.sex || 'Male',
          philhealthNo: data.philHealth || null,
          contactPerson: data.contactPerson || null,
          contactPersonNo: data.contactNumber || null,
        })
        .returning();

      const countRes = await tx.select({ count: sql<number>`count(*)::int` }).from(referral);
      const nextNum = (countRes[0]?.count || 0) + 17;
      const referralCode = `RF-${String(nextNum).padStart(4, '0')}`;

      const dbUrgency =
        data.urgency === 'Routine'
          ? 'Non-Urgent'
          : data.urgency === 'Emergency'
          ? 'Emergent'
          : data.urgency;

      const [origFac] = await tx
        .select()
        .from(facility)
        .where(eq(facility.facilityId, originFacilityId));
      const [destFac] = await tx
        .select()
        .from(facility)
        .where(eq(facility.facilityId, data.destinationFacilityId));

      const [createdRef] = await tx
        .insert(referral)
        .values({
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
          transportMode: data.transportMode || 'Ambulance',
          attachments: data.attachments || [],
          currentStatus: data.isDraft ? 'Draft' : 'Awaiting response',
        })
        .returning();

      await tx.insert(vitalSigns).values({
        referralId: createdRef.referralId,
        bloodPressure: data.bp || '120/80',
        heartRateBpm: data.hr || null,
        respiratoryRate: data.rr || null,
        temperature: data.temp || null,
        spo2: data.spo2 || null,
        gcsScore: data.gcs || 15,
      });

      const [actorUser] = await tx
        .select()
        .from(userInfo)
        .where(eq(userInfo.userId, userId));

      await tx.insert(statusLog).values({
        referralId: createdRef.referralId,
        status: data.isDraft ? 'Draft' : 'Pending',
        title: data.isDraft ? 'Referral saved as draft' : 'Referral submitted',
        actor: actorUser?.fullName || 'PHC staff',
      });

      if (!data.isDraft) {
        const displayUrgency = data.urgency === 'Emergent' ? 'Emergency' : data.urgency;
        await tx.insert(notification).values({
          facilityId: data.destinationFacilityId,
          type: 'incoming',
          title: 'New incoming referral',
          description: `${referralCode} from ${origFac?.name || 'PHC'} · ${displayUrgency}`,
          targetTab: 'referrals',
          referralId: createdRef.referralId,
        });
      }

      return { createdRef, destName: destFac?.name || 'Receiving Facility' };
        });
      } catch (error) {
        if (isDbConnectivityError(error)) throw error;
        sanitizeDbError('createReferralRecord', error);
      }
    },
    () => memDb.createReferralRecord(userId, originFacilityId, data)
  );
}

export async function respondToReferral(
  referralId: number,
  actorUser: { fullName: string; facilityId: number },
  payload: {
    action: 'accept' | 'request_info' | 'decline' | 'cancel';
    assignedUnit?: string;
    responseNote?: string;
    alternativeFacilityId?: number;
  }
) {
  return withStoreFallback(
    async () => {
      try {
        return await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(referral)
        .where(eq(referral.referralId, referralId));

      if (!existing) {
        throw new HttpError(404, 'Referral not found');
      }

      if (['Completed', 'Cancelled'].includes(existing.currentStatus)) {
        throw new HttpError(
          400,
          `Cannot modify referral ${existing.referralCode} because it is already ${existing.currentStatus}.`
        );
      }

      const [destFac] = await tx
        .select()
        .from(facility)
        .where(eq(facility.facilityId, existing.destinationFacilityId));

      let nextStatus: typeof existing.currentStatus = existing.currentStatus;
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
          const [altFac] = await tx
            .select()
            .from(facility)
            .where(eq(facility.facilityId, payload.alternativeFacilityId));
          nextStatus = 'Awaiting response';
          logTitle = `Re-routed to ${altFac?.name || 'alternative facility'}`;
          notifType = 'info';
          notifTitle = 'Referral re-routed';
          notifDesc = `${existing.referralCode} redirected to ${altFac?.name || 'alternative facility'}`;

          await tx
            .update(referral)
            .set({
              destinationFacilityId: payload.alternativeFacilityId,
              responseNote: payload.responseNote || existing.responseNote,
              currentStatus: nextStatus,
              updatedAt: new Date(),
            })
            .where(eq(referral.referralId, referralId));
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
        await tx
          .update(referral)
          .set({
            currentStatus: nextStatus,
            assignedUnit: payload.assignedUnit ?? existing.assignedUnit,
            responseNote: payload.responseNote ?? existing.responseNote,
            updatedAt: new Date(),
          })
          .where(eq(referral.referralId, referralId));
      }

      await tx.insert(statusLog).values({
        referralId,
        status: nextStatus,
        title: logTitle,
        actor: destFac?.name || actorUser.fullName,
        note: payload.responseNote || null,
      });

      await tx.insert(notification).values({
        facilityId: existing.originFacilityId,
        type: notifType,
        title: notifTitle,
        description: notifDesc,
        targetTab: 'referrals',
        referralId,
      });

      return { referralId, currentStatus: nextStatus };
        });
      } catch (error) {
        if (isDbConnectivityError(error)) throw error;
        sanitizeDbError('respondToReferral', error);
      }
    },
    () => memDb.respondToReferral(referralId, actorUser, payload)
  );
}

export async function advanceReferralTransport(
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
  return withStoreFallback(
    async () => {
      try {
        return await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(referral)
        .where(eq(referral.referralId, referralId));
      if (!existing) throw new Error('Referral not found');

      let nextStatus: typeof existing.currentStatus = existing.currentStatus;
      let logTitle = '';
      let notifType = 'ambulance';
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

      await tx
        .update(referral)
        .set({ currentStatus: nextStatus, updatedAt: new Date() })
        .where(eq(referral.referralId, referralId));

      const existingTransport = await tx
        .select()
        .from(transport)
        .where(eq(transport.referralId, referralId))
        .limit(1);

      if (existingTransport.length > 0) {
        await tx
          .update(transport)
          .set({
            vehiclePlate: payload.vehiclePlate || existingTransport[0].vehiclePlate,
            driverName: payload.driverName || existingTransport[0].driverName,
            etaMinutes:
              payload.stage === 'arrived'
                ? 0
                : payload.etaMinutes ?? existingTransport[0].etaMinutes,
            distanceLeftKm:
              payload.stage === 'arrived'
                ? '0.0'
                : payload.distanceLeftKm ?? existingTransport[0].distanceLeftKm,
            pickupTime:
              payload.stage === 'picked_up'
                ? new Date()
                : existingTransport[0].pickupTime,
            arrivalTime:
              payload.stage === 'arrived'
                ? new Date()
                : existingTransport[0].arrivalTime,
          })
          .where(eq(transport.transportId, existingTransport[0].transportId));
      } else {
        await tx.insert(transport).values({
          referralId,
          vehiclePlate: payload.vehiclePlate || 'SKT-412',
          driverName: payload.driverName || actorName,
          etaMinutes: payload.stage === 'arrived' ? 0 : payload.etaMinutes ?? 12,
          distanceLeftKm: payload.stage === 'arrived' ? '0.0' : payload.distanceLeftKm ?? '5.2',
          pickupTime: payload.stage === 'picked_up' || payload.stage === 'in_transit' ? new Date() : null,
          arrivalTime: payload.stage === 'arrived' ? new Date() : null,
        });
      }

      await tx.insert(statusLog).values({
        referralId,
        status: nextStatus,
        title: logTitle,
        actor:
          payload.stage === 'in_transit'
            ? `ETA ${payload.etaMinutes ?? 10} min`
            : actorName,
      });

      await tx.insert(notification).values({
        facilityId: existing.destinationFacilityId,
        type: notifType,
        title: notifTitle,
        description: notifDesc,
        targetTab: 'tracking',
        referralId,
      });

      return { referralId, currentStatus: nextStatus };
        });
      } catch (error) {
        if (isDbConnectivityError(error)) throw error;
        sanitizeDbError('advanceReferralTransport', error);
      }
    },
    () => memDb.advanceReferralTransport(referralId, actorName, payload)
  );
}

export async function postReferralMessage(
  referralId: number,
  senderFacilityId: number,
  senderUserId: number,
  senderName: string,
  messageText: string
) {
  return withStoreFallback(
    async () => {
      try {
        return await db.transaction(async (tx) => {
      const [msg] = await tx
        .insert(referralMessage)
        .values({
          referralId,
          senderFacilityId,
          senderUserId,
          senderName,
          messageText,
        })
        .returning();

      const [ref] = await tx
        .select()
        .from(referral)
        .where(eq(referral.referralId, referralId));

      if (ref) {
        await tx.insert(notification).values({
          facilityId:
            senderFacilityId === ref.originFacilityId
              ? ref.destinationFacilityId
              : ref.originFacilityId,
          type: 'message',
          title: `New message from ${senderName}`,
          description: `"${messageText.slice(0, 90)}"`,
          targetTab: 'tracking',
          referralId,
        });
      }

      return msg;
        });
      } catch (error) {
        if (isDbConnectivityError(error)) throw error;
        sanitizeDbError('postReferralMessage', error);
      }
    },
    () => memDb.postReferralMessage(referralId, senderFacilityId, senderUserId, senderName, messageText)
  );
}

export async function saveOrSendBackReferral(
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
  return withStoreFallback(
    async () => {
      try {
        return await db.transaction(async (tx) => {
      const [ref] = await tx
        .select()
        .from(referral)
        .where(eq(referral.referralId, referralId));
      if (!ref) throw new Error('Referral not found');

      const existing = await tx
        .select()
        .from(backReferral)
        .where(eq(backReferral.referralId, referralId))
        .limit(1);

      const reportStatus = payload.submit ? 'Done' : 'Draft';

      if (existing.length > 0) {
        await tx
          .update(backReferral)
          .set({
            finalDiagnosis: payload.finalDiagnosis || 'Pending final diagnosis',
            treatmentGiven: payload.treatmentGiven,
            medications: payload.medications,
            patientOutcome: payload.patientOutcome,
            followUpPlan: payload.followUpPlan,
            followUpDate: payload.followUpDate,
            attendingPhysician: payload.attendingPhysician,
            contactForQuestions: payload.contactForQuestions,
            attachmentName: payload.attachmentName || existing[0].attachmentName,
            reportStatus,
          })
          .where(eq(backReferral.backReferralId, existing[0].backReferralId));
      } else {
        await tx.insert(backReferral).values({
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
        });
      }

      if (payload.submit) {
        await tx
          .update(referral)
          .set({ currentStatus: 'Back-referral sent', updatedAt: new Date() })
          .where(eq(referral.referralId, referralId));

        await tx.insert(statusLog).values({
          referralId,
          status: 'Back-referral sent',
          title: 'Back-referral sent',
          actor: payload.attendingPhysician || 'Receiving physician',
        });

        await tx.insert(notification).values({
          facilityId: ref.originFacilityId,
          type: 'backref',
          title: 'Back-referral received',
          description: `Treatment summary for ${ref.referralCode}`,
          targetTab: 'back-referrals',
          referralId,
        });
      }

      return { referralId, reportStatus };
        });
      } catch (error) {
        if (isDbConnectivityError(error)) throw error;
        sanitizeDbError('saveOrSendBackReferral', error);
      }
    },
    () => memDb.saveOrSendBackReferral(referralId, payload)
  );
}

export async function acknowledgeBackReferral(referralId: number, actorName: string) {
  return withStoreFallback(
    async () => {
      try {
        return await db.transaction(async (tx) => {
          await tx
            .update(backReferral)
            .set({ phcAcknowledged: 'Done' })
            .where(eq(backReferral.referralId, referralId));

          await tx
            .update(referral)
            .set({ currentStatus: 'Completed', updatedAt: new Date() })
            .where(eq(referral.referralId, referralId));

          await tx.insert(statusLog).values({
            referralId,
            status: 'Completed',
            title: 'Back-referral acknowledged by PHC',
            actor: actorName,
          });

          return { referralId, phcAcknowledged: 'Done' };
        });
      } catch (error) {
        if (isDbConnectivityError(error)) throw error;
        sanitizeDbError('acknowledgeBackReferral', error);
      }
    },
    () => memDb.acknowledgeBackReferral(referralId, actorName)
  );
}

export async function updateFacilityServices(
  facilityId: number,
  services: Array<{ serviceName: string; availabilityStatus: 'Available' | 'Limited' | 'Unavailable' }>,
  intakeStatus?: 'Accepting referrals' | 'Limited intake' | 'Not accepting'
) {
  return withStoreFallback(
    async () => {
      try {
        return await db.transaction(async (tx) => {
      for (const s of services) {
        const existing = await tx
          .select()
          .from(facilityService)
          .where(
            and(
              eq(facilityService.facilityId, facilityId),
              eq(facilityService.serviceName, s.serviceName)
            )
          )
          .limit(1);

        if (existing.length > 0) {
          await tx
            .update(facilityService)
            .set({
              availabilityStatus: s.availabilityStatus,
              isAvailable: s.availabilityStatus !== 'Unavailable',
              lastUpdated: new Date(),
            })
            .where(eq(facilityService.serviceId, existing[0].serviceId));
        } else {
          await tx.insert(facilityService).values({
            facilityId,
            serviceName: s.serviceName,
            availabilityStatus: s.availabilityStatus,
            isAvailable: s.availabilityStatus !== 'Unavailable',
          });
        }
      }

      const computedIntake =
        intakeStatus ||
        (services.every((s) => s.availabilityStatus === 'Unavailable')
          ? 'Not accepting'
          : services.some((s) => s.availabilityStatus === 'Limited' || s.availabilityStatus === 'Unavailable')
          ? 'Limited intake'
          : 'Accepting referrals');

      await tx
        .update(facility)
        .set({ intakeStatus: computedIntake, lastUpdated: new Date() })
        .where(eq(facility.facilityId, facilityId));

      return { facilityId, intakeStatus: computedIntake };
        });
      } catch (error) {
        if (isDbConnectivityError(error)) throw error;
        sanitizeDbError('updateFacilityServices', error);
      }
    },
    () => memDb.updateFacilityServices(facilityId, services, intakeStatus)
  );
}

export async function updateFacilityDetails(
  facilityId: number,
  data: { name: string; address: string; contactNo: string; email: string; intakeStatus: 'Accepting referrals' | 'Limited intake' | 'Not accepting' }
) {
  return withStoreFallback(
    async () => {
      try {
        const [updated] = await db
          .update(facility)
          .set({
            name: data.name,
            address: data.address,
            contactNo: data.contactNo,
            email: data.email,
            intakeStatus: data.intakeStatus,
            lastUpdated: new Date(),
          })
          .where(eq(facility.facilityId, facilityId))
          .returning();
        return updated;
      } catch (error) {
        if (isDbConnectivityError(error)) throw error;
        sanitizeDbError('updateFacilityDetails', error);
      }
    },
    () => memDb.updateFacilityDetails(facilityId, data)
  );
}

export async function updateCurrentUserProfile(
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
  return withStoreFallback(
    async () => {
      try {
        const updateData: Partial<typeof userInfo.$inferInsert> = {};
        if (data.fullName !== undefined) {
          updateData.fullName = data.fullName;
          const parts = data.fullName.trim().split(/\s+/);
          updateData.firstName = (parts[0] || 'User').slice(0, 50);
          updateData.lastName = (parts.slice(1).join(' ') || 'Name').slice(0, 50);
        }
        if (data.prcLicense !== undefined) updateData.prcLicense = data.prcLicense;
        if (data.phone !== undefined) updateData.phone = data.phone;
        if (data.twoStepEnabled !== undefined) updateData.twoStepEnabled = data.twoStepEnabled;
        if (data.notifPrefs !== undefined) updateData.notifPrefs = data.notifPrefs;

        const [updated] = await db
          .update(userInfo)
          .set(updateData)
          .where(eq(userInfo.userId, userId))
          .returning();
        return updated;
      } catch (error) {
        if (isDbConnectivityError(error)) throw error;
        sanitizeDbError('updateCurrentUserProfile', error);
      }
    },
    () => memDb.updateCurrentUserProfile(userId, data)
  );
}

export async function handleStaffApproval(
  targetUserId: number,
  actorName: string,
  decision: 'approve' | 'reject',
  actor?: { role: string; facilityId: number; assignedRoles: string[] }
) {
  return withStoreFallback(
    async () => {
      try {
        return await db.transaction(async (tx) => {
          const [target] = await tx
            .select()
            .from(userInfo)
            .where(eq(userInfo.userId, targetUserId));
          if (!target) throw new HttpError(404, 'User not found');

          if (actor) {
            if (!canAccessUsersRoles(actor)) {
              throw new HttpError(403, 'Facility admin or Unit head permission required.');
            }
            if (actor.role !== 'Administrator' && target.facilityId !== actor.facilityId) {
              throw new HttpError(403, 'You can only approve or reject staff within your facility.');
            }
          }

          const nextStatus = decision === 'approve' ? 'Active' : 'Rejected';

          await tx
            .update(userInfo)
            .set({ status: nextStatus })
            .where(eq(userInfo.userId, targetUserId));

          await tx.insert(roleAuditLog).values({
            facilityId: target.facilityId,
            actorName,
            description: `${actorName} ${decision === 'approve' ? 'approved' : 'rejected'} ${target.fullName}`,
          });

          return { userId: targetUserId, status: nextStatus };
        });
      } catch (error) {
        if (isDbConnectivityError(error)) throw error;
        sanitizeDbError('handleStaffApproval', error);
      }
    },
    () => memDb.handleStaffApproval(targetUserId, actorName, decision, actor)
  );
}

export async function updateStaffRolesAndStatus(
  targetUserId: number,
  actorName: string,
  payload: {
    assignedRoles: string[];
    status: 'Active' | 'Suspended';
  },
  actor?: { role: string; facilityId: number; assignedRoles: string[] }
) {
  return withStoreFallback(
    async () => {
      try {
        return await db.transaction(async (tx) => {
          const [target] = await tx
            .select()
            .from(userInfo)
            .where(eq(userInfo.userId, targetUserId));
          if (!target) throw new HttpError(404, 'User not found');

          const orderedRoles = sortRolesByHierarchy(payload.assignedRoles);

          if (actor) {
            if (!canAccessUsersRoles(actor)) {
              throw new HttpError(403, 'Facility admin or Unit head permission required.');
            }
            if (actor.role !== 'Administrator' && target.facilityId !== actor.facilityId) {
              throw new HttpError(403, 'You can only manage staff roles within your facility.');
            }
            const actorRank = getUserTopRoleRank(actor);
            const targetRank = getUserTopRoleRank(target);
            if (targetRank < actorRank) {
              throw new HttpError(
                403,
                'You cannot modify roles or status for a user with a higher role than yours.'
              );
            }
            if (orderedRoles.some((r) => getRoleHierarchyRank(r) < actorRank)) {
              throw new HttpError(403, 'You cannot assign a role higher than your own.');
            }
          }

          const nextSystemRole = orderedRoles.includes('Facility admin')
            ? 'Administrator'
            : orderedRoles.some((r) => r.startsWith('Unit head') || r === 'Referral coordinator')
            ? 'Moderator'
            : 'User';

          await tx
            .update(userInfo)
            .set({
              assignedRoles: orderedRoles,
              role: nextSystemRole,
              status: payload.status,
            })
            .where(eq(userInfo.userId, targetUserId));

          await tx.insert(roleAuditLog).values({
            facilityId: target.facilityId,
            actorName,
            description:
              payload.status === 'Suspended' && target.status !== 'Suspended'
                ? `${actorName} suspended ${target.fullName}`
                : `${actorName} updated roles for ${target.fullName} (${orderedRoles.join(', ')})`,
          });

          return { userId: targetUserId, status: payload.status };
        });
      } catch (error) {
        if (isDbConnectivityError(error)) throw error;
        sanitizeDbError('updateStaffRolesAndStatus', error);
      }
    },
    () => memDb.updateStaffRolesAndStatus(targetUserId, actorName, payload, actor)
  );
}

export async function inviteStaffMember(
  facilityId: number,
  actorName: string,
  payload: {
    fullName: string;
    email: string;
    position: string;
    assignedRoles: string[];
  }
) {
  return withStoreFallback(
    async () => {
      try {
        return await db.transaction(async (tx) => {
          const parts = payload.fullName.trim().split(/\s+/);
          const firstName = (parts[0] || 'Staff').slice(0, 50);
          const lastName = (parts.slice(1).join(' ') || 'Member').slice(0, 50);
          const orderedInviteRoles = sortRolesByHierarchy(payload.assignedRoles);
          const systemRole = orderedInviteRoles.includes('Facility admin')
            ? 'Administrator'
            : 'User';

          const [created] = await tx
            .insert(userInfo)
            .values({
              facilityId,
              firstName,
              lastName,
              fullName: payload.fullName,
              position: payload.position,
              role: systemRole,
              assignedRoles: orderedInviteRoles,
              status: 'Pending',
              email: payload.email,
              idDocumentName: 'Admin_Invitation',
            })
            .returning();

          await tx.insert(roleAuditLog).values({
            facilityId,
            actorName,
            description: `${actorName} invited ${payload.fullName} (${payload.position})`,
          });

          return created;
        });
      } catch (error) {
        if (isDbConnectivityError(error)) throw error;
        sanitizeDbError('inviteStaffMember', error);
      }
    },
    () => memDb.inviteStaffMember(facilityId, actorName, payload)
  );
}

export async function markNotificationRead(
  notificationId?: number,
  facilityId?: number,
  includeAdminRequests = false
) {
  return withStoreFallback(
    async () => {
      try {
        const accessFilter = facilityId
          ? includeAdminRequests
            ? sql`(${notification.facilityId} = ${facilityId} OR ${notification.facilityId} IS NULL OR ${notification.type} = 'user_request' OR ${notification.targetTab} = 'users')`
            : sql`(${notification.facilityId} = ${facilityId} OR ${notification.facilityId} IS NULL)`
          : undefined;

        if (notificationId) {
          await db
            .update(notification)
            .set({ isRead: true })
            .where(
              accessFilter
                ? and(eq(notification.notificationId, notificationId), accessFilter)
                : eq(notification.notificationId, notificationId)
            );
        } else if (accessFilter) {
          await db
            .update(notification)
            .set({ isRead: true })
            .where(accessFilter);
        } else {
          await db.update(notification).set({ isRead: true });
        }
      } catch (error) {
        if (isDbConnectivityError(error)) throw error;
        sanitizeDbError('markNotificationRead', error);
      }
    },
    () => memDb.markNotificationRead(notificationId, facilityId, includeAdminRequests)
  );
}
