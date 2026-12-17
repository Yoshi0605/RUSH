import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatNotificationBadge,
  getTodayIsoDate,
  isValidIsoDate,
  isValidPhilHealth,
  isValidPhone,
  sanitizePhilHealthInput,
  sanitizePhoneInput,
  validateBp,
} from '../src/lib/validation.ts';
import {
  hashPassword,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
} from '../src/lib/session.ts';
import {
  formatRelativeTime,
  mapUrgencyToUi,
  sortRolesByHierarchy,
  sortStaffByRoleHierarchy,
} from '../src/types/rush.ts';

describe('Unit Tests — Clinical & Form Validation', () => {
  it('validates Philippine mobile and landline numbers correctly', () => {
    assert.equal(isValidPhone('0917-220-1105'), true);
    assert.equal(isValidPhone('+639171234567'), true);
    assert.equal(isValidPhone('(072) 607-1102'), true);
    assert.equal(isValidPhone('123'), false);
    assert.equal(isValidPhone(''), false);
    assert.equal(sanitizePhoneInput('0917-abc-1234!'), '0917--1234');
  });

  it('validates 12-digit PhilHealth numbers (and allows blank optional value)', () => {
    assert.equal(isValidPhilHealth(''), true);
    assert.equal(isValidPhilHealth('12-094128412-3'), true);
    assert.equal(isValidPhilHealth('120941284123'), true);
    assert.equal(isValidPhilHealth('12-09412841-3'), false);
    assert.equal(sanitizePhilHealthInput('12-094128412-3abc'), '12-094128412-3');
  });

  it('validates blood pressure systolic/diastolic format and physiological limits', () => {
    assert.equal(validateBp(''), null);
    assert.equal(validateBp('120/80'), null);
    assert.equal(validateBp('165/105'), null);
    assert.match(validateBp('120-80') || '', /formatted as systolic\/diastolic/i);
    assert.match(validateBp('80/120') || '', /systolic BP must be higher/i);
    assert.match(validateBp('80/80') || '', /systolic BP must be higher/i);
    assert.match(validateBp('350/90') || '', /physiological limits/i);
  });

  it('validates ISO calendar dates and rejects non-existent calendar dates', () => {
    assert.equal(isValidIsoDate('2026-02-28'), true);
    assert.equal(isValidIsoDate('2024-02-29'), true);
    assert.equal(isValidIsoDate('2026-02-29'), false);
    assert.equal(isValidIsoDate('2026-13-01'), false);
    assert.equal(isValidIsoDate('12/25/2026'), false);
    assert.match(getTodayIsoDate(), /^\d{4}-\d{2}-\d{2}$/);
  });

  it('caps unread notification badge display at 99+', () => {
    assert.equal(formatNotificationBadge(0), '0');
    assert.equal(formatNotificationBadge(7), '7');
    assert.equal(formatNotificationBadge(99), '99');
    assert.equal(formatNotificationBadge(100), '99+');
    assert.equal(formatNotificationBadge(-3), '0');
  });
});

describe('Unit Tests — Password Hashing & Session Tokens', () => {
  it('hashes and verifies passwords with unique random salts', () => {
    const hashA = hashPassword('ClinicalPass123!');
    const hashB = hashPassword('ClinicalPass123!');
    assert.notEqual(hashA, hashB);
    assert.equal(verifyPassword('ClinicalPass123!', hashA), true);
    assert.equal(verifyPassword('WrongPassword', hashA), false);
    assert.equal(verifyPassword('ClinicalPass123!', 'malformed-hash'), false);
  });

  it('signs and verifies RUSH HMAC session tokens and rejects tampered or expired tokens', () => {
    const token = signSessionToken({
      userId: 42,
      uid: 'rush-user-42',
      email: 'nurse@rhu-poblacion.gov.ph',
      facilityId: 5,
      role: 'User',
    });

    const verified = verifySessionToken(token);
    assert.ok(verified);
    assert.equal(verified.userId, 42);
    assert.equal(verified.facilityId, 5);
    assert.equal(verified.role, 'User');

    // Tamper signature
    const parts = token.split('.');
    const tampered = `${parts[0]}.${parts[1]}.${parts[2]}.${parts[3].slice(0, -2)}AA`;
    assert.equal(verifySessionToken(tampered), null);

    // Expired token
    const expired = signSessionToken(
      {
        userId: 42,
        uid: 'rush-user-42',
        email: 'nurse@rhu-poblacion.gov.ph',
        facilityId: 5,
        role: 'User',
      },
      -1000
    );
    assert.equal(verifySessionToken(expired), null);
  });
});

describe('Unit Tests — UI Domain Formatters', () => {
  it('maps database urgency levels to UI urgency badges', () => {
    assert.equal(mapUrgencyToUi('Resuscitation'), 'Emergency');
    assert.equal(mapUrgencyToUi('Emergent'), 'Emergency');
    assert.equal(mapUrgencyToUi('Urgent'), 'Urgent');
    assert.equal(mapUrgencyToUi('Semi-Urgent'), 'Urgent');
    assert.equal(mapUrgencyToUi('Non-Urgent'), 'Routine');
  });

  it('formats relative timestamps cleanly', () => {
    const nowIso = new Date().toISOString();
    assert.equal(formatRelativeTime(nowIso), 'Just now');
    const tenMinAgo = new Date(Date.now() - 10 * 60_000).toISOString();
    assert.equal(formatRelativeTime(tenMinAgo), '10 min ago');
    assert.equal(formatRelativeTime('invalid-date'), 'Just now');
  });

  it('sorts role badges and staff rows strictly by role hierarchy', () => {
    assert.deepEqual(
      sortRolesByHierarchy(['Nurse', 'Referral coordinator', 'Unit head: ER']),
      ['Unit head: ER', 'Referral coordinator', 'Nurse']
    );

    const sortedStaff = sortStaffByRoleHierarchy([
      { fullName: 'N. Valdez', assignedRoles: ['Dispatch'], status: 'Suspended' },
      { fullName: 'K. Perez', assignedRoles: ['Midwife'], status: 'Active' },
      {
        fullName: 'R. Gomez',
        assignedRoles: ['Nurse', 'Referral coordinator', 'Unit head: ER'],
        status: 'Active',
      },
      { fullName: 'T. Flores', assignedRoles: ['Facility admin'], status: 'Active' },
      {
        fullName: 'Jhune Garnace',
        assignedRoles: ['Referral coordinator', 'Clinical staff'],
        status: 'Suspended',
      },
      {
        fullName: 'Staff',
        assignedRoles: ['Clinical staff', 'Referral coordinator'],
        status: 'Active',
      },
    ]);

    assert.deepEqual(
      sortedStaff.map((u) => u.fullName),
      ['T. Flores', 'R. Gomez', 'Staff', 'Jhune Garnace', 'K. Perez', 'N. Valdez']
    );
  });
});
