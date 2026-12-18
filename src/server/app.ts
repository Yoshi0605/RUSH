import express, { type NextFunction, type Request, type Response } from 'express';
import {
  acknowledgeBackReferral,
  advanceReferralTransport,
  assertReferralAccessInStore,
  authenticateWithCredentials,
  createReferralRecord,
  getFullBootstrapState,
  getPublicFacilities,
  getReferralFacilityIds,
  handleStaffApproval,
  HttpError,
  inviteStaffMember,
  markNotificationRead,
  postReferralMessage,
  registerCredentialsAccount,
  registerUserProfile,
  requestPasswordReset,
  respondToReferral,
  saveOrSendBackReferral,
  switchUserFacility,
  syncOrFetchUser,
  updateCurrentUserProfile,
  updateFacilityDetails,
  updateFacilityServices,
  updateStaffRolesAndStatus,
} from '../db/queries.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import {
  ALLOWED_DISCHARGE_CONDITIONS,
  ALLOWED_INTAKE_STATUSES,
  ALLOWED_POSITIONS,
  ALLOWED_SEX,
  ALLOWED_TRANSPORT,
  EMAIL_REGEX,
  FIELD_LIMITS,
  IDENTIFIER_REGEX,
  PRC_REGEX,
  getTodayIsoDate,
  isValidIsoDate,
  isValidPhilHealth,
  isValidPhone,
  validateBp,
} from '../lib/validation.ts';
import { canAccessUsersRoles } from '../types/rush.ts';

// Lightweight per-IP sliding-window rate limiter for auth endpoints
const authAttempts = new Map<string, number[]>();
function rateLimitAuth(req: Request, res: Response, next: NextFunction): void {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const windowMs = 60_000;
  const maxAttempts = 30;
  const recent = (authAttempts.get(ip) || []).filter((ts) => now - ts < windowMs);
  if (recent.length >= maxAttempts) {
    res.status(429).json({ error: 'Too many authentication attempts. Please wait a minute and retry.' });
    return;
  }
  recent.push(now);
  authAttempts.set(ip, recent);
  next();
}

function handleApiError(res: Response, context: string, error: unknown, fallback: string): void {
  if (error instanceof HttpError) {
    res.status(error.status).json({ error: error.message });
    return;
  }
  console.error(`${context}:`, error);
  res.status(500).json({ error: fallback });
}

export interface ApiAppOptions {
  onBroadcast?: (reason: string, extra?: Record<string, unknown>) => void;
}

export function createApiApp(options: ApiAppOptions = {}) {
  const app = express();
  const broadcastSync = options.onBroadcast || (() => {});

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // Baseline security headers (avoid X-Frame-Options because preview runs inside iframe)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Normalize Netlify Functions paths (/.netlify/functions/api/* -> /api/*)
  app.use((req, _res, next) => {
    if (req.url.startsWith('/.netlify/functions/api')) {
      const rest = req.url.slice('/.netlify/functions/api'.length);
      req.url = `/api${rest.startsWith('/') ? rest : `/${rest}`}`;
    }
    next();
  });

  const resolveActiveUser = async (req: AuthRequest) => {
    const uid = req.user!.uid;
    const email = req.user!.email || '';
    const name = typeof req.user!.name === 'string' ? req.user!.name : undefined;
    return await syncOrFetchUser(uid, email, name, undefined, req.user!.userId);
  };

  const assertReferralAccess = async (
    referralId: number,
    user: { role: string; facilityId: number }
  ): Promise<boolean> => {
    return await assertReferralAccessInStore(referralId, user);
  };

  // Health endpoint
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Public minimal facility list (no PII) for Login / Registration selects
  app.get('/api/public/facilities', async (_req, res) => {
    try {
      const facilities = await getPublicFacilities();
      res.json({ facilities });
    } catch (error) {
      handleApiError(res, 'Public facilities error', error, 'Unable to load facilities');
    }
  });

  // Credential Login (accepts existing accounts AND non-existing dummy encoding data with strict required fields)
  app.post('/api/auth/login', rateLimitAuth, async (req, res) => {
    try {
      const { facilityId, identifier, password } = req.body || {};
      const parsedFacilityId = Number(facilityId);
      const rawIdentifier = typeof identifier === 'string' ? identifier.trim() : '';
      const rawPassword = typeof password === 'string' ? password : '';

      if (!Number.isInteger(parsedFacilityId) || parsedFacilityId <= 0) {
        res.status(400).json({ error: 'Please select your facility.' });
        return;
      }
      if (!rawIdentifier || !IDENTIFIER_REGEX.test(rawIdentifier)) {
        res.status(400).json({
          error: 'Please enter a valid work email or username (at least 3 characters, no spaces).',
        });
        return;
      }
      if (!rawPassword || rawPassword.length < 6 || rawPassword.length > 128) {
        res.status(400).json({
          error: 'Password is required and must be at least 6 characters.',
        });
        return;
      }

      const session = await authenticateWithCredentials({
        facilityId: parsedFacilityId,
        identifier: rawIdentifier,
        password: rawPassword,
      });

      broadcastSync('user:updated');
      res.json(session);
    } catch (error) {
      handleApiError(res, 'Credential login error', error, 'Unable to sign in');
    }
  });

  // Credential Registration (strict required fields, creates Pending user for Admin approval)
  app.post('/api/auth/register-credentials', rateLimitAuth, async (req, res) => {
    try {
      const {
        accountType,
        fullName,
        position,
        facilityId,
        email,
        phone,
        password,
        confirmPassword,
        idDocumentName,
        prcLicense,
      } = req.body || {};

      const parsedFacilityId = Number(facilityId);
      const trimmedName = typeof fullName === 'string' ? fullName.trim() : '';
      const trimmedPos = typeof position === 'string' ? position.trim() : '';
      const trimmedEmail = typeof email === 'string' ? email.trim() : '';
      const trimmedPhone = typeof phone === 'string' ? phone.trim() : '';
      const trimmedPrc = typeof prcLicense === 'string' ? prcLicense.trim() : '';
      const trimmedIdDoc = typeof idDocumentName === 'string' ? idDocumentName.trim() : '';

      if (!['phc', 'specialized'].includes(accountType)) {
        res.status(400).json({ error: 'Account type must be PHC staff or Specialized facility staff.' });
        return;
      }
      if (
        trimmedName.length < FIELD_LIMITS.fullNameMin ||
        trimmedName.length > FIELD_LIMITS.fullNameMax
      ) {
        res.status(400).json({
          error: `Full name must be ${FIELD_LIMITS.fullNameMin}–${FIELD_LIMITS.fullNameMax} characters.`,
        });
        return;
      }
      if (!ALLOWED_POSITIONS.includes(trimmedPos as (typeof ALLOWED_POSITIONS)[number])) {
        res.status(400).json({ error: 'Please select a valid staff position.' });
        return;
      }
      if (trimmedPrc && !PRC_REGEX.test(trimmedPrc)) {
        res.status(400).json({
          error: 'PRC license must be 4–30 alphanumeric characters or hyphens.',
        });
        return;
      }
      if (!Number.isInteger(parsedFacilityId) || parsedFacilityId <= 0) {
        res.status(400).json({ error: 'Please select your facility.' });
        return;
      }
      if (!trimmedIdDoc || trimmedIdDoc.length > 150) {
        res.status(400).json({ error: 'Please upload your PRC or Employee ID document.' });
        return;
      }
      if (!EMAIL_REGEX.test(trimmedEmail) || trimmedEmail.length > FIELD_LIMITS.emailMax) {
        res.status(400).json({ error: 'Please enter a valid work email address.' });
        return;
      }
      if (!isValidPhone(trimmedPhone)) {
        res.status(400).json({ error: 'Please enter a valid mobile number (e.g., 09XX XXX XXXX).' });
        return;
      }
      if (
        typeof password !== 'string' ||
        password.length < FIELD_LIMITS.passwordMin ||
        password.length > FIELD_LIMITS.passwordMax
      ) {
        res.status(400).json({
          error: `Password must be ${FIELD_LIMITS.passwordMin}–${FIELD_LIMITS.passwordMax} characters.`,
        });
        return;
      }
      if (password !== confirmPassword) {
        res.status(400).json({ error: 'Passwords do not match.' });
        return;
      }

      const result = await registerCredentialsAccount({
        accountType,
        fullName: trimmedName,
        position: trimmedPos,
        facilityId: parsedFacilityId,
        email: trimmedEmail,
        phone: trimmedPhone,
        password,
        idDocumentName: trimmedIdDoc,
        prcLicense: trimmedPrc || undefined,
      });

      broadcastSync('user:registered');
      res.status(201).json(result);
    } catch (error) {
      handleApiError(res, 'Credential registration error', error, 'Registration failed');
    }
  });

  // Forgot password request
  app.post('/api/auth/forgot-password', rateLimitAuth, async (req, res) => {
    try {
      const { facilityId, identifier } = req.body || {};
      const rawIdentifier = typeof identifier === 'string' ? identifier.trim() : '';
      if (!rawIdentifier || rawIdentifier.length < 3) {
        res.status(400).json({ error: 'Please enter your work email or username.' });
        return;
      }
      const result = await requestPasswordReset({
        facilityId: facilityId ? Number(facilityId) : undefined,
        identifier: rawIdentifier,
      });
      broadcastSync('user:password_reset_requested');
      res.json(result);
    } catch (error) {
      handleApiError(res, 'Forgot password error', error, 'Unable to process reset request');
    }
  });

  // Register / Update account onboarding via Google
  app.post('/api/auth/register', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { fullName, position, facilityId, accountType, phone, idDocumentName, prcLicense } = req.body || {};
      const parsedFacilityId = Number(facilityId);
      const trimmedName = typeof fullName === 'string' ? fullName.trim() : '';
      const trimmedPos = typeof position === 'string' && position.trim() ? position.trim() : 'Physician';
      const trimmedPhone = typeof phone === 'string' ? phone.trim() : '';
      const trimmedPrc = typeof prcLicense === 'string' ? prcLicense.trim() : '';

      if (
        trimmedName.length < FIELD_LIMITS.fullNameMin ||
        trimmedName.length > FIELD_LIMITS.fullNameMax ||
        !Number.isInteger(parsedFacilityId) ||
        parsedFacilityId <= 0
      ) {
        res.status(400).json({ error: 'Valid full name and facility are required.' });
        return;
      }
      if (trimmedPhone && !isValidPhone(trimmedPhone)) {
        res.status(400).json({ error: 'Please enter a valid mobile number (e.g., 09XX XXX XXXX).' });
        return;
      }
      if (trimmedPrc && !PRC_REGEX.test(trimmedPrc)) {
        res.status(400).json({ error: 'PRC license must be 4–30 alphanumeric characters or hyphens.' });
        return;
      }
      const user = await registerUserProfile(req.user!.uid, {
        email: req.user!.email || `${req.user!.uid}@rush.local`,
        fullName: trimmedName,
        position: ALLOWED_POSITIONS.includes(trimmedPos as (typeof ALLOWED_POSITIONS)[number])
          ? trimmedPos
          : 'Clinician',
        facilityId: parsedFacilityId,
        accountType: accountType === 'specialized' ? 'specialized' : 'phc',
        phone: trimmedPhone,
        idDocumentName: typeof idDocumentName === 'string' ? idDocumentName.slice(0, 150) : undefined,
        prcLicense: trimmedPrc || undefined,
      });
      broadcastSync('user:registered');
      res.json({ user, pendingApproval: user.status === 'Pending' });
    } catch (error) {
      handleApiError(res, 'Google register error', error, 'Registration failed');
    }
  });

  // Full live state bootstrap
  app.get('/api/bootstrap', requireAuth, async (req: AuthRequest, res) => {
    try {
      const requestedFacilityId = req.query.facilityId ? Number(req.query.facilityId) : undefined;
      const user = await syncOrFetchUser(
        req.user!.uid,
        req.user!.email || '',
        typeof req.user!.name === 'string' ? req.user!.name : undefined,
        requestedFacilityId,
        req.user!.userId
      );
      if (user.status !== 'Active') {
        broadcastSync('user:registered');
        res.status(403).json({ error: `Account is currently ${user.status.toLowerCase()}.` });
        return;
      }
      const data = await getFullBootstrapState(user.userId);
      res.json(data);
    } catch (error) {
      handleApiError(res, 'Bootstrap error', error, 'Failed to load workspace data');
    }
  });

  // Switch active facility (for Facility Admin / cross-facility workflow)
  app.patch('/api/me/facility', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveActiveUser(req);
      const facilityId = Number(req.body?.facilityId);
      if (!Number.isInteger(facilityId) || facilityId <= 0) {
        res.status(400).json({ error: 'Valid facilityId is required' });
        return;
      }
      if (user.role !== 'Administrator' && !user.assignedRoles.includes('Facility admin')) {
        res.status(403).json({ error: 'Only facility administrators can switch active facility' });
        return;
      }
      await switchUserFacility(user.userId, facilityId);
      broadcastSync('user:facility_switched');
      res.json({ ok: true, facilityId });
    } catch (error) {
      handleApiError(res, 'Switch facility error', error, 'Failed to switch facility');
    }
  });

  // Update current user's profile / security / notification preferences (position is immutable once assigned)
  app.patch('/api/me/profile', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveActiveUser(req);
      const { fullName, position, prcLicense, phone, twoStepEnabled, notifPrefs } = req.body || {};

      if (
        position !== undefined &&
        typeof position === 'string' &&
        position.trim() !== user.position
      ) {
        res.status(400).json({
          error: 'Position is locked after onboarding. Contact your Facility Administrator to change it.',
        });
        return;
      }
      if (fullName !== undefined) {
        if (
          typeof fullName !== 'string' ||
          fullName.trim().length < FIELD_LIMITS.fullNameMin ||
          fullName.trim().length > FIELD_LIMITS.fullNameMax
        ) {
          res.status(400).json({
            error: `Full name must be ${FIELD_LIMITS.fullNameMin}–${FIELD_LIMITS.fullNameMax} characters.`,
          });
          return;
        }
      }
      if (prcLicense !== undefined && typeof prcLicense === 'string' && prcLicense.trim()) {
        if (!PRC_REGEX.test(prcLicense.trim())) {
          res.status(400).json({
            error: 'PRC license must be 4–30 alphanumeric characters or hyphens.',
          });
          return;
        }
      }
      if (phone !== undefined && typeof phone === 'string' && phone.trim()) {
        if (!isValidPhone(phone.trim())) {
          res.status(400).json({
            error: 'Enter a valid mobile or landline number (e.g., 09XX XXX XXXX).',
          });
          return;
        }
      }

      const updated = await updateCurrentUserProfile(user.userId, {
        fullName: typeof fullName === 'string' ? fullName.trim() : undefined,
        prcLicense: typeof prcLicense === 'string' ? prcLicense.trim() : undefined,
        phone: typeof phone === 'string' ? phone.trim() : undefined,
        twoStepEnabled,
        notifPrefs,
      });
      broadcastSync('user:profile_updated');
      res.json({ user: updated });
    } catch (error) {
      handleApiError(res, 'Update profile error', error, 'Failed to update profile');
    }
  });

  // Create new referral with strict required-field & clinical vital validation
  app.post('/api/referrals', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveActiveUser(req);
      if (user.status !== 'Active') {
        res.status(403).json({ error: 'Account must be active to submit referrals.' });
        return;
      }
      const body = req.body || {};
      const isDraft = Boolean(body.isDraft);
      const destId = Number(body.destinationFacilityId);
      const patientName = typeof body.patientFullName === 'string' ? body.patientFullName.trim() : '';

      if (
        patientName.length < FIELD_LIMITS.fullNameMin ||
        patientName.length > FIELD_LIMITS.fullNameMax
      ) {
        res.status(400).json({
          error: `Patient full name must be ${FIELD_LIMITS.fullNameMin}–${FIELD_LIMITS.fullNameMax} characters.`,
        });
        return;
      }
      if (!Number.isInteger(destId) || destId <= 0) {
        res.status(400).json({ error: 'Please select a receiving facility.' });
        return;
      }
      if (destId === user.facilityId) {
        res.status(400).json({ error: 'Origin and receiving facility must be different.' });
        return;
      }

      const dob = typeof body.dob === 'string' ? body.dob.trim() : '';
      const sex = typeof body.sex === 'string' ? body.sex.trim() : '';
      const philHealth = typeof body.philHealth === 'string' ? body.philHealth.trim() : '';
      const contactPerson = typeof body.contactPerson === 'string' ? body.contactPerson.trim() : '';
      const contactNumber = typeof body.contactNumber === 'string' ? body.contactNumber.trim() : '';
      const complaint = typeof body.complaint === 'string' ? body.complaint.trim() : '';
      const diagnosis = typeof body.diagnosis === 'string' ? body.diagnosis.trim() : '';
      const treatmentGiven = typeof body.treatmentGiven === 'string' ? body.treatmentGiven.trim() : '';
      const bp = typeof body.bp === 'string' ? body.bp.trim() : '';
      const hr = body.hr !== undefined && body.hr !== '' ? Number(body.hr) : undefined;
      const rr = body.rr !== undefined && body.rr !== '' ? Number(body.rr) : undefined;
      const temp = typeof body.temp === 'string' ? body.temp.trim() : '';
      const spo2 = typeof body.spo2 === 'string' ? body.spo2.trim() : '';
      const transportMode =
        typeof body.transportMode === 'string' && body.transportMode.trim()
          ? body.transportMode.trim()
          : 'Ambulance';

      if (philHealth && !isValidPhilHealth(philHealth)) {
        res.status(400).json({ error: 'PhilHealth number must contain 12 digits.' });
        return;
      }
      if (contactPerson.length > FIELD_LIMITS.contactPersonMax) {
        res.status(400).json({
          error: `Contact person must not exceed ${FIELD_LIMITS.contactPersonMax} characters.`,
        });
        return;
      }
      if (contactNumber && !isValidPhone(contactNumber)) {
        res.status(400).json({ error: 'Please enter a valid patient contact number.' });
        return;
      }
      if (dob && (!isValidIsoDate(dob) || dob > getTodayIsoDate())) {
        res.status(400).json({ error: 'Please enter a valid date of birth (not in the future).' });
        return;
      }
      if (complaint.length > FIELD_LIMITS.complaintMax) {
        res.status(400).json({
          error: `Chief complaint must not exceed ${FIELD_LIMITS.complaintMax} characters.`,
        });
        return;
      }
      if (diagnosis.length > FIELD_LIMITS.diagnosisMax) {
        res.status(400).json({
          error: `Preliminary diagnosis must not exceed ${FIELD_LIMITS.diagnosisMax} characters.`,
        });
        return;
      }
      if (treatmentGiven.length > FIELD_LIMITS.treatmentMax) {
        res.status(400).json({
          error: `Treatment given must not exceed ${FIELD_LIMITS.treatmentMax} characters.`,
        });
        return;
      }
      if (!ALLOWED_TRANSPORT.includes(transportMode as (typeof ALLOWED_TRANSPORT)[number])) {
        res.status(400).json({ error: 'Please select an allowable transport mode.' });
        return;
      }

      if (!isDraft) {
        if (!dob) {
          res.status(400).json({ error: 'Patient date of birth is required to submit a referral.' });
          return;
        }
        if (!ALLOWED_SEX.includes(sex as (typeof ALLOWED_SEX)[number])) {
          res.status(400).json({ error: 'Patient sex (Male or Female) is required.' });
          return;
        }
        if (complaint.length < FIELD_LIMITS.complaintMin) {
          res.status(400).json({
            error: `Chief complaint is required (at least ${FIELD_LIMITS.complaintMin} characters).`,
          });
          return;
        }
        if (diagnosis.length < FIELD_LIMITS.diagnosisMin) {
          res.status(400).json({
            error: `Preliminary diagnosis is required (at least ${FIELD_LIMITS.diagnosisMin} characters).`,
          });
          return;
        }
      }

      const bpError = validateBp(bp);
      if (bpError) {
        res.status(400).json({ error: bpError });
        return;
      }
      if (hr !== undefined && (Number.isNaN(hr) || hr < 20 || hr > 260)) {
        res.status(400).json({ error: 'Heart rate must be between 20 and 260 bpm.' });
        return;
      }
      if (rr !== undefined && (Number.isNaN(rr) || rr < 5 || rr > 80)) {
        res.status(400).json({ error: 'Respiratory rate must be between 5 and 80 /min.' });
        return;
      }
      if (temp) {
        const tNum = Number(temp);
        if (Number.isNaN(tNum) || tNum < 30 || tNum > 44) {
          res.status(400).json({ error: 'Temperature must be between 30.0 and 44.0 °C.' });
          return;
        }
      }
      if (spo2) {
        const sNum = Number(spo2);
        if (Number.isNaN(sNum) || sNum < 40 || sNum > 100) {
          res.status(400).json({ error: 'SpO₂ must be between 40 and 100%.' });
          return;
        }
      }

      const validUrgencies = ['Emergency', 'Emergent', 'Urgent', 'Routine', 'Resuscitation', 'Semi-Urgent', 'Non-Urgent'];
      const urgency = validUrgencies.includes(body.urgency) ? body.urgency : 'Urgent';

      const result = await createReferralRecord(user.userId, user.facilityId, {
        patientFullName: patientName,
        dob: dob || '1990-01-01',
        sex: sex || 'Male',
        philHealth: philHealth || undefined,
        contactPerson: contactPerson || undefined,
        contactNumber: contactNumber || undefined,
        bp: bp || undefined,
        hr,
        rr,
        temp: temp || undefined,
        spo2: spo2 || undefined,
        gcs: body.gcs ? Number(body.gcs) : undefined,
        complaint: complaint || 'Urgent clinical evaluation',
        diagnosis: diagnosis || 'Pending specialist evaluation',
        treatmentGiven: treatmentGiven || undefined,
        urgency,
        requiredService: body.requiredService ? String(body.requiredService).trim().slice(0, 80) : undefined,
        destinationFacilityId: destId,
        transportMode,
        attachments: Array.isArray(body.attachments) ? body.attachments.map(String).slice(0, 10) : [],
        isDraft,
      });

      broadcastSync('referral:created', { referralId: result.createdRef.referralId });
      res.status(201).json(result);
    } catch (error) {
      handleApiError(res, 'Create referral error', error, 'Failed to create referral');
    }
  });

  // Respond to incoming referral (accept / request_info / decline / cancel)
  app.patch('/api/referrals/:id/respond', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveActiveUser(req);
      if (user.status !== 'Active') {
        res.status(403).json({ error: 'Active account required.' });
        return;
      }
      const referralId = Number(req.params.id);
      if (!Number.isInteger(referralId) || referralId <= 0) {
        res.status(400).json({ error: 'Invalid referral ID' });
        return;
      }
      await assertReferralAccess(referralId, user);

      const { action, assignedUnit, responseNote, alternativeFacilityId } = req.body || {};
      if (!['accept', 'request_info', 'decline', 'cancel'].includes(action)) {
        res.status(400).json({ error: 'Invalid response action' });
        return;
      }
      const trimmedNote = typeof responseNote === 'string' ? responseNote.trim() : '';
      if (trimmedNote.length > FIELD_LIMITS.responseNoteMax) {
        res.status(400).json({
          error: `Response note must not exceed ${FIELD_LIMITS.responseNoteMax} characters.`,
        });
        return;
      }
      if (action === 'request_info' && !trimmedNote) {
        res.status(400).json({ error: 'Please specify what additional information is needed.' });
        return;
      }
      if (action === 'decline' && !alternativeFacilityId && trimmedNote.length < 5) {
        res.status(400).json({
          error: 'Please provide a clinical reason (at least 5 characters) or select an alternative receiving facility.',
        });
        return;
      }

      const result = await respondToReferral(
        referralId,
        { fullName: user.fullName, facilityId: user.facilityId },
        {
          action,
          assignedUnit: typeof assignedUnit === 'string' ? assignedUnit.slice(0, 80) : undefined,
          responseNote: trimmedNote || undefined,
          alternativeFacilityId: alternativeFacilityId ? Number(alternativeFacilityId) : undefined,
        }
      );

      broadcastSync('referral:updated', { referralId });
      res.json(result);
    } catch (error) {
      handleApiError(res, 'Respond referral error', error, 'Failed to update referral response');
    }
  });

  // Advance live transport / tracking stage
  app.patch('/api/referrals/:id/transport', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveActiveUser(req);
      if (user.status !== 'Active') {
        res.status(403).json({ error: 'Active account required.' });
        return;
      }
      const referralId = Number(req.params.id);
      if (!Number.isInteger(referralId) || referralId <= 0) {
        res.status(400).json({ error: 'Invalid referral ID' });
        return;
      }
      await assertReferralAccess(referralId, user);

      const { stage, vehiclePlate, driverName, etaMinutes, distanceLeftKm } = req.body || {};
      if (!['dispatched', 'picked_up', 'in_transit', 'arrived'].includes(stage)) {
        res.status(400).json({ error: 'Invalid transport stage' });
        return;
      }

      const result = await advanceReferralTransport(referralId, user.fullName, {
        stage,
        vehiclePlate,
        driverName,
        etaMinutes: etaMinutes !== undefined ? Number(etaMinutes) : undefined,
        distanceLeftKm: distanceLeftKm !== undefined ? String(distanceLeftKm) : undefined,
      });

      broadcastSync('referral:transport_updated', { referralId });
      res.json(result);
    } catch (error) {
      handleApiError(res, 'Transport update error', error, 'Failed to update transport tracking');
    }
  });

  // Post live chat message on a referral
  app.post('/api/referrals/:id/messages', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveActiveUser(req);
      if (user.status !== 'Active') {
        res.status(403).json({ error: 'Active account required.' });
        return;
      }
      const referralId = Number(req.params.id);
      if (!Number.isInteger(referralId) || referralId <= 0) {
        res.status(400).json({ error: 'Invalid referral ID' });
        return;
      }
      await assertReferralAccess(referralId, user);

      const text = String(req.body?.messageText || '').trim();
      if (!text || text.length > FIELD_LIMITS.chatMessageMax) {
        res.status(400).json({
          error: `Message text is required (1–${FIELD_LIMITS.chatMessageMax} characters).`,
        });
        return;
      }

      const [msg, allowedFacilityIds] = await Promise.all([
        postReferralMessage(
          referralId,
          user.facilityId,
          user.userId,
          user.fullName,
          text
        ),
        getReferralFacilityIds(referralId),
      ]);

      broadcastSync('message:created', {
        referralId,
        message: msg,
        allowedFacilityIds,
      });
      res.status(201).json({ message: msg });
    } catch (error) {
      handleApiError(res, 'Post message error', error, 'Failed to send message');
    }
  });

  // Save draft or send Back-Referral report
  app.post('/api/referrals/:id/back-referral', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveActiveUser(req);
      if (user.status !== 'Active') {
        res.status(403).json({ error: 'Active account required.' });
        return;
      }
      const referralId = Number(req.params.id);
      if (!Number.isInteger(referralId) || referralId <= 0) {
        res.status(400).json({ error: 'Invalid referral ID' });
        return;
      }
      await assertReferralAccess(referralId, user);

      const body = req.body || {};
      const submit = Boolean(body.submit);
      const finalDiagnosis = String(body.finalDiagnosis || '').trim();
      const treatmentGiven = String(body.treatmentGiven || '').trim();
      const medications = String(body.medications || '').trim();
      const patientOutcome = String(body.patientOutcome || '').trim();
      const followUpPlan = String(body.followUpPlan || '').trim();
      const followUpDate = String(body.followUpDate || '').trim();
      const attendingPhysician = String(body.attendingPhysician || '').trim();
      const contactForQuestions = String(body.contactForQuestions || user.phone || user.email).trim();

      if (finalDiagnosis.length > FIELD_LIMITS.diagnosisMax) {
        res.status(400).json({ error: `Final diagnosis must not exceed ${FIELD_LIMITS.diagnosisMax} characters.` });
        return;
      }
      if (treatmentGiven.length > FIELD_LIMITS.backRefTreatmentMax) {
        res.status(400).json({ error: `Treatment summary must not exceed ${FIELD_LIMITS.backRefTreatmentMax} characters.` });
        return;
      }
      if (medications.length > FIELD_LIMITS.backRefMedsMax) {
        res.status(400).json({ error: `Medications must not exceed ${FIELD_LIMITS.backRefMedsMax} characters.` });
        return;
      }
      if (followUpPlan.length > FIELD_LIMITS.backRefPlanMax) {
        res.status(400).json({ error: `Recommendations must not exceed ${FIELD_LIMITS.backRefPlanMax} characters.` });
        return;
      }
      if (followUpDate && !isValidIsoDate(followUpDate)) {
        res.status(400).json({ error: 'Please select a valid follow-up date.' });
        return;
      }
      if (attendingPhysician.length > FIELD_LIMITS.attendingPhysicianMax) {
        res.status(400).json({ error: `Attending physician must not exceed ${FIELD_LIMITS.attendingPhysicianMax} characters.` });
        return;
      }
      if (
        contactForQuestions &&
        (contactForQuestions.length > FIELD_LIMITS.contactQuestionsMax ||
          (!EMAIL_REGEX.test(contactForQuestions) && !isValidPhone(contactForQuestions)))
      ) {
        res.status(400).json({ error: 'Contact for questions must be a valid phone number or email address.' });
        return;
      }

      if (submit) {
        if (finalDiagnosis.length < FIELD_LIMITS.diagnosisMin) {
          res.status(400).json({ error: 'Final diagnosis is required (at least 3 characters) before sending to PHC.' });
          return;
        }
        if (treatmentGiven.length < FIELD_LIMITS.diagnosisMin) {
          res.status(400).json({ error: 'Treatment and procedures done is required before sending.' });
          return;
        }
        if (
          !ALLOWED_DISCHARGE_CONDITIONS.includes(
            patientOutcome as (typeof ALLOWED_DISCHARGE_CONDITIONS)[number]
          )
        ) {
          res.status(400).json({ error: 'Please select a valid condition on discharge.' });
          return;
        }
        if (followUpPlan.length < FIELD_LIMITS.diagnosisMin) {
          res.status(400).json({ error: 'Follow-up recommendations for PHC are required.' });
          return;
        }
        if (attendingPhysician.length < FIELD_LIMITS.fullNameMin) {
          res.status(400).json({ error: 'Attending physician name is required (at least 2 characters).' });
          return;
        }
      }

      const result = await saveOrSendBackReferral(referralId, {
        finalDiagnosis,
        treatmentGiven,
        medications,
        patientOutcome,
        followUpPlan,
        followUpDate,
        attendingPhysician: attendingPhysician || user.fullName,
        contactForQuestions,
        attachmentName: body.attachmentName ? String(body.attachmentName).trim().slice(0, 150) : undefined,
        submit,
      });

      broadcastSync('back_referral:updated', { referralId });
      res.json(result);
    } catch (error) {
      handleApiError(res, 'Back-referral error', error, 'Failed to save back-referral report');
    }
  });

  // Acknowledge back-referral receipt
  app.patch('/api/referrals/:id/back-referral/acknowledge', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveActiveUser(req);
      const referralId = Number(req.params.id);
      if (!Number.isInteger(referralId) || referralId <= 0) {
        res.status(400).json({ error: 'Invalid referral ID' });
        return;
      }
      await assertReferralAccess(referralId, user);
      const result = await acknowledgeBackReferral(referralId, user.fullName);
      broadcastSync('back_referral:acknowledged', { referralId });
      res.json(result);
    } catch (error) {
      handleApiError(res, 'Acknowledge back-referral error', error, 'Failed to acknowledge back-referral');
    }
  });

  // Update facility services & intake availability
  app.patch('/api/facilities/:id/services', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveActiveUser(req);
      if (user.status !== 'Active') {
        res.status(403).json({ error: 'Active account required.' });
        return;
      }
      const facilityId = Number(req.params.id);
      if (!Number.isInteger(facilityId) || facilityId <= 0) {
        res.status(400).json({ error: 'Invalid facility ID' });
        return;
      }
      if (
        user.facilityId !== facilityId &&
        user.role !== 'Administrator' &&
        !user.assignedRoles.includes('Facility admin')
      ) {
        res.status(403).json({ error: 'Not authorized to update services for this facility' });
        return;
      }
      const { services, intakeStatus } = req.body || {};
      if (!Array.isArray(services) || services.length === 0) {
        res.status(400).json({ error: 'services array is required' });
        return;
      }
      const validStatuses = ['Available', 'Limited', 'Unavailable'];
      for (const s of services) {
        if (!s || typeof s.serviceName !== 'string' || !s.serviceName.trim() || !validStatuses.includes(s.availabilityStatus)) {
          res.status(400).json({ error: 'Each service must include a valid name and availability status.' });
          return;
        }
      }
      const result = await updateFacilityServices(facilityId, services, intakeStatus);
      broadcastSync('facility:updated', { facilityId });
      res.json(result);
    } catch (error) {
      handleApiError(res, 'Update facility services error', error, 'Failed to update facility services');
    }
  });

  // Update facility details
  app.patch('/api/facilities/:id/details', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveActiveUser(req);
      if (user.role !== 'Administrator' && !user.assignedRoles.includes('Facility admin')) {
        res.status(403).json({ error: 'Admin role required to update facility details.' });
        return;
      }
      const facilityId = Number(req.params.id);
      if (!Number.isInteger(facilityId) || facilityId <= 0) {
        res.status(400).json({ error: 'Invalid facility ID' });
        return;
      }
      if (user.facilityId !== facilityId && user.role !== 'Administrator') {
        res.status(403).json({ error: 'Not authorized to update details for this facility' });
        return;
      }
      const { name, address, contactNo, email, intakeStatus } = req.body || {};
      const cleanName = typeof name === 'string' ? name.trim() : '';
      const cleanAddress = typeof address === 'string' ? address.trim() : '';
      const cleanContact = typeof contactNo === 'string' ? contactNo.trim() : '';
      const cleanEmail = typeof email === 'string' ? email.trim() : '';
      const cleanStatus = intakeStatus || 'Accepting referrals';

      if (
        cleanName.length < FIELD_LIMITS.facilityNameMin ||
        cleanName.length > FIELD_LIMITS.facilityNameMax
      ) {
        res.status(400).json({
          error: `Facility name must be ${FIELD_LIMITS.facilityNameMin}–${FIELD_LIMITS.facilityNameMax} characters.`,
        });
        return;
      }
      if (
        cleanAddress.length < FIELD_LIMITS.facilityAddressMin ||
        cleanAddress.length > FIELD_LIMITS.facilityAddressMax
      ) {
        res.status(400).json({
          error: `Address must be ${FIELD_LIMITS.facilityAddressMin}–${FIELD_LIMITS.facilityAddressMax} characters.`,
        });
        return;
      }
      if (cleanContact && (cleanContact.length > FIELD_LIMITS.facilityContactMax || !isValidPhone(cleanContact))) {
        res.status(400).json({ error: 'Please enter a valid facility hotline or telephone number.' });
        return;
      }
      if (cleanEmail && (!EMAIL_REGEX.test(cleanEmail) || cleanEmail.length > FIELD_LIMITS.emailMax)) {
        res.status(400).json({ error: 'Please enter a valid facility email address.' });
        return;
      }
      if (!ALLOWED_INTAKE_STATUSES.includes(cleanStatus)) {
        res.status(400).json({ error: 'Select a valid facility intake status.' });
        return;
      }

      const updated = await updateFacilityDetails(facilityId, {
        name: cleanName,
        address: cleanAddress,
        contactNo: cleanContact,
        email: cleanEmail,
        intakeStatus: cleanStatus,
      });
      broadcastSync('facility:updated', { facilityId });
      res.json({ facility: updated });
    } catch (error) {
      handleApiError(res, 'Update facility details error', error, 'Failed to update facility details');
    }
  });

  // Admin or Unit head: Approve or reject pending staff sign-up
  app.patch('/api/users/:id/approval', requireAuth, async (req: AuthRequest, res) => {
    try {
      const actor = await resolveActiveUser(req);
      if (actor.status !== 'Active' || !canAccessUsersRoles(actor)) {
        res.status(403).json({ error: 'Facility admin or Unit head permission required' });
        return;
      }
      const targetUserId = Number(req.params.id);
      if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
        res.status(400).json({ error: 'Invalid user ID' });
        return;
      }
      const decision = req.body?.decision === 'reject' ? 'reject' : 'approve';
      const result = await handleStaffApproval(targetUserId, actor.fullName, decision, {
        role: actor.role,
        facilityId: actor.facilityId,
        assignedRoles: actor.assignedRoles,
      });
      broadcastSync('user:updated');
      res.json(result);
    } catch (error) {
      handleApiError(res, 'Staff approval error', error, 'Failed to process staff approval');
    }
  });

  // Admin or Unit head: Edit roles & status (Unit heads cannot modify or assign roles higher than their own)
  app.patch('/api/users/:id/roles', requireAuth, async (req: AuthRequest, res) => {
    try {
      const actor = await resolveActiveUser(req);
      if (actor.status !== 'Active' || !canAccessUsersRoles(actor)) {
        res.status(403).json({ error: 'Facility admin or Unit head permission required' });
        return;
      }
      const targetUserId = Number(req.params.id);
      if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
        res.status(400).json({ error: 'Invalid user ID' });
        return;
      }
      const { assignedRoles, status } = req.body || {};
      const cleanedRoles = Array.isArray(assignedRoles)
        ? Array.from(new Set(assignedRoles.map((r) => String(r).trim()).filter(Boolean)))
        : [];
      if (cleanedRoles.length === 0) {
        res.status(400).json({ error: 'At least one assigned role is required.' });
        return;
      }
      if (targetUserId === actor.userId && status === 'Suspended') {
        res.status(400).json({ error: 'You cannot suspend your own active account.' });
        return;
      }
      const result = await updateStaffRolesAndStatus(
        targetUserId,
        actor.fullName,
        {
          assignedRoles: cleanedRoles,
          status: status === 'Suspended' ? 'Suspended' : 'Active',
        },
        {
          role: actor.role,
          facilityId: actor.facilityId,
          assignedRoles: actor.assignedRoles,
        }
      );
      broadcastSync('user:updated');
      res.json(result);
    } catch (error) {
      handleApiError(res, 'Update staff roles error', error, 'Failed to update staff roles');
    }
  });

  // Admin: Invite staff member
  app.post('/api/users/invite', requireAuth, async (req: AuthRequest, res) => {
    try {
      const actor = await resolveActiveUser(req);
      if (actor.role !== 'Administrator' && !actor.assignedRoles.includes('Facility admin')) {
        res.status(403).json({ error: 'Facility admin permission required' });
        return;
      }
      const { fullName, email, position, assignedRoles } = req.body || {};
      const cleanName = typeof fullName === 'string' ? fullName.trim() : '';
      const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
      const cleanPos = typeof position === 'string' ? position.trim() : 'Nurse';

      if (
        cleanName.length < FIELD_LIMITS.fullNameMin ||
        cleanName.length > FIELD_LIMITS.fullNameMax
      ) {
        res.status(400).json({
          error: `Staff full name must be ${FIELD_LIMITS.fullNameMin}–${FIELD_LIMITS.fullNameMax} characters.`,
        });
        return;
      }
      if (!EMAIL_REGEX.test(cleanEmail) || cleanEmail.length > FIELD_LIMITS.emailMax) {
        res.status(400).json({ error: 'Please enter a valid work email address.' });
        return;
      }
      if (!ALLOWED_POSITIONS.includes(cleanPos as (typeof ALLOWED_POSITIONS)[number])) {
        res.status(400).json({ error: 'Please select a valid staff position.' });
        return;
      }
      const created = await inviteStaffMember(actor.facilityId, actor.fullName, {
        fullName: cleanName,
        email: cleanEmail,
        position: cleanPos,
        assignedRoles:
          Array.isArray(assignedRoles) && assignedRoles.length > 0
            ? assignedRoles.map(String)
            : ['Clinical staff'],
      });
      broadcastSync('user:updated');
      res.status(201).json({ user: created });
    } catch (error) {
      handleApiError(res, 'Invite staff error', error, 'Failed to invite staff');
    }
  });

  // Mark notification(s) as read (strictly scoped to user's facility, plus admin requests for Administrator)
  app.patch('/api/notifications/read', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveActiveUser(req);
      const notificationId = req.body?.notificationId ? Number(req.body.notificationId) : undefined;
      await markNotificationRead(
        notificationId,
        user.facilityId,
        user.role === 'Administrator'
      );
      broadcastSync('notification:read');
      res.json({ ok: true });
    } catch (error) {
      handleApiError(res, 'Mark notification read error', error, 'Failed to update notifications');
    }
  });

  return app;
}
