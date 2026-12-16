import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApiApp } from '../src/server/app.ts';
import { resetMemoryStoreForTests } from '../src/db/memory-store.ts';

let server: http.Server;
let baseUrl = '';

async function startServer() {
  resetMemoryStoreForTests();
  const app = createApiApp();
  server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${addr.port}`;
}

async function stopServer() {
  if (server) {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

describe('System Tests — End-to-End Clinical & Admin Workflows', () => {
  beforeEach(async () => {
    await startServer();
  });

  afterEach(async () => {
    await stopServer();
  });

  it('Flow 1: Staff Registration -> Admin Notification & Approval -> Approved Staff Login', async () => {
    // Step 1: New clinician registers with position "Facility admin" (must NOT auto-grant admin role)
    const regRes = await fetch(`${baseUrl}/api/auth/register-credentials`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        accountType: 'phc',
        fullName: 'Clara Mendoza',
        position: 'Facility admin',
        facilityId: 5,
        email: 'c.mendoza@rhu-poblacion.gov.ph',
        phone: '0917-555-8899',
        password: 'SecurePassword123',
        confirmPassword: 'SecurePassword123',
        idDocumentName: 'PRC_CMendoza.pdf',
        prcLicense: 'PRC 0998877',
      }),
    });
    assert.equal(regRes.status, 201);
    const regJson = await regRes.json();
    assert.equal(regJson.pendingApproval, true);
    assert.equal(regJson.user.status, 'Pending');
    assert.equal(regJson.user.role, 'User');
    assert.equal(regJson.user.assignedRoles.includes('Facility admin'), false);

    const newUserId = regJson.user.userId;

    // Step 2: Login blocked (403) while Pending
    const blockedLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        facilityId: 5,
        identifier: 'c.mendoza@rhu-poblacion.gov.ph',
        password: 'SecurePassword123',
      }),
    });
    assert.equal(blockedLogin.status, 403);

    // Step 3: Facility Admin logs in, sees notification, and approves the account
    const adminLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        facilityId: 5,
        identifier: 't.flores@rhu-poblacion.gov.ph',
        password: 'AdminPassword123',
      }),
    });
    assert.equal(adminLoginRes.status, 200);
    const { token: adminToken } = await adminLoginRes.json();

    const adminBootRes = await fetch(`${baseUrl}/api/bootstrap`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const adminBoot = await adminBootRes.json();
    const requestNotif = adminBoot.notifications.find(
      (n: { type: string; description: string }) =>
        n.type === 'user_request' && n.description.includes('Clara Mendoza')
    );
    assert.ok(requestNotif, 'Admin should see notification for Clara Mendoza');

    const approveRes = await fetch(`${baseUrl}/api/users/${newUserId}/approval`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ decision: 'approve' }),
    });
    assert.equal(approveRes.status, 200);

    // Step 4: Approved clinician can now log in as standard User
    const approvedLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        facilityId: 5,
        identifier: 'c.mendoza@rhu-poblacion.gov.ph',
        password: 'SecurePassword123',
      }),
    });
    assert.equal(approvedLogin.status, 200);
    const approvedJson = await approvedLogin.json();
    assert.equal(approvedJson.user.status, 'Active');
    assert.equal(approvedJson.user.role, 'User');
  });

  it('Flow 2: Full Multi-Facility Referral Lifecycle (Submit -> Accept -> Transit -> Chat -> Back-Referral -> Acknowledge)', async () => {
    // Step 1: PHC clinician (RHU Poblacion, Facility 5) logs in
    const phcLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        facilityId: 5,
        identifier: 'd.santos@rhu-poblacion.gov.ph',
        password: 'PhcPassword123',
      }),
    });
    assert.equal(phcLoginRes.status, 200);
    const { token: phcToken } = await phcLoginRes.json();

    // Step 2: Receiving hospital clinician (Medical Center, Facility 2) logs in separately (simulating Tab 2 / Device 2)
    const mcLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        facilityId: 2,
        identifier: 'mc_triage_nurse',
        password: 'McPassword123',
      }),
    });
    assert.equal(mcLoginRes.status, 200);
    const { token: mcToken } = await mcLoginRes.json();

    // Step 3: PHC submits a new emergency referral to Medical Center (Facility 2)
    const createRes = await fetch(`${baseUrl}/api/referrals`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${phcToken}`,
      },
      body: JSON.stringify({
        patientFullName: 'Bautista, Mateo',
        dob: '1975-03-10',
        sex: 'Male',
        philHealth: '12-094128412-3',
        contactPerson: 'Elena Bautista',
        contactNumber: '0917-444-5566',
        bp: '160/100',
        hr: 108,
        rr: 22,
        temp: '37.4',
        spo2: '94',
        complaint: 'Severe epigastric pain with diaphoresis for 1 hour.',
        diagnosis: 'Acute coronary syndrome, rule out inferior wall MI.',
        treatmentGiven: 'Aspirin 300mg PO, oxygen 4 LPM via nasal cannula.',
        urgency: 'Emergent',
        requiredService: 'ER',
        destinationFacilityId: 2,
        transportMode: 'Ambulance',
      }),
    });
    assert.equal(createRes.status, 201);
    const createJson = await createRes.json();
    const referralId = createJson.createdRef.referralId;
    assert.ok(referralId > 0);

    // Step 4: Medical Center accepts the referral
    const acceptRes = await fetch(`${baseUrl}/api/referrals/${referralId}/respond`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${mcToken}`,
      },
      body: JSON.stringify({
        action: 'accept',
        assignedUnit: 'Emergency Room Bay 2',
        responseNote: 'Cardio & ER standby.',
      }),
    });
    assert.equal(acceptRes.status, 200);

    // Step 5: PHC dispatches ambulance and advances transit to arrival
    for (const stage of ['dispatched', 'picked_up', 'arrived'] as const) {
      const trRes = await fetch(`${baseUrl}/api/referrals/${referralId}/transport`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${phcToken}`,
        },
        body: JSON.stringify({
          stage,
          vehiclePlate: 'SKT-901',
          driverName: 'R. Castillo',
          etaMinutes: stage === 'arrived' ? 0 : 10,
          distanceLeftKm: stage === 'arrived' ? '0.0' : '4.5',
        }),
      });
      assert.equal(trRes.status, 200);
    }

    // Step 6: Both facilities exchange messages
    const msg1 = await fetch(`${baseUrl}/api/referrals/${referralId}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${phcToken}`,
      },
      body: JSON.stringify({ messageText: 'Patient arrived at ER entrance.' }),
    });
    assert.equal(msg1.status, 201);

    const msg2 = await fetch(`${baseUrl}/api/referrals/${referralId}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${mcToken}`,
      },
      body: JSON.stringify({ messageText: 'Received and transferred to ER Bay 2.' }),
    });
    assert.equal(msg2.status, 201);

    // Step 7: Medical Center submits Back-Referral report
    const backRefRes = await fetch(`${baseUrl}/api/referrals/${referralId}/back-referral`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${mcToken}`,
      },
      body: JSON.stringify({
        finalDiagnosis: 'Unstable angina, stabilized on dual antiplatelet therapy.',
        treatmentGiven: 'Serial troponins negative, heparin infusion, telemetry monitoring.',
        medications: 'Aspirin 80mg OD, Clopidogrel 75mg OD, Atorvastatin 40mg OD.',
        patientOutcome: 'Recovered',
        followUpPlan: 'Weekly BP and lipid monitoring at RHU Poblacion.',
        followUpDate: '2026-12-30',
        attendingPhysician: 'Dr. L. Soriano',
        contactForQuestions: '(072) 619-4420',
        submit: true,
      }),
    });
    assert.equal(backRefRes.status, 200);

    // Step 8: PHC acknowledges Back-Referral receipt -> Status becomes Completed
    const ackRes = await fetch(`${baseUrl}/api/referrals/${referralId}/back-referral/acknowledge`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${phcToken}`,
      },
      body: JSON.stringify({}),
    });
    assert.equal(ackRes.status, 200);

    const finalBootRes = await fetch(`${baseUrl}/api/bootstrap`, {
      headers: { Authorization: `Bearer ${phcToken}` },
    });
    assert.equal(finalBootRes.status, 200);
    const finalBoot = await finalBootRes.json();
    const completedRef = finalBoot.referrals.find(
      (r: { referralId: number }) => r.referralId === referralId
    );
    assert.ok(completedRef);
    assert.equal(completedRef.currentStatus, 'Completed');
    assert.equal(completedRef.messages.length, 2);
    assert.equal(completedRef.backReferral.phcAcknowledged, 'Done');
  });

  it('Flow 3: Two-Tab Non-Existing Email Sign-In -> Strict Per-Facility Notification Isolation', async () => {
    // Tab 1: Admin at RHU Poblacion (Facility 5)
    const tab1Res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        facilityId: 5,
        identifier: 't.flores@rhu-poblacion.gov.ph',
        password: 'AdminPassword123',
      }),
    });
    assert.equal(tab1Res.status, 200);
    const { token: tab1Token } = await tab1Res.json();

    // Tab 2: Non-existing Gmail test user at Medical Center (Facility 2)
    const tab2Res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        facilityId: 2,
        identifier: 'tab2.mc@gmail.com',
        password: 'McPassword123',
      }),
    });
    assert.equal(tab2Res.status, 200);
    const { token: tab2Token, user: tab2User } = await tab2Res.json();
    assert.equal(tab2User.role, 'User');
    assert.equal(tab2User.facilityId, 2);

    // Tab 2 ONLY sees Medical Center (facility 2) notifications
    const tab2BootRes = await fetch(`${baseUrl}/api/bootstrap`, {
      headers: { Authorization: `Bearer ${tab2Token}` },
    });
    assert.equal(tab2BootRes.status, 200);
    const tab2Boot = await tab2BootRes.json();
    for (const n of tab2Boot.notifications) {
      assert.ok(n.facilityId === null || n.facilityId === 2, 'Tab 2 must not see Facility 5 notifications');
    }

    // Tab 1 (RHU Poblacion) sends referral to Medical Center (Facility 2)
    const createRes = await fetch(`${baseUrl}/api/referrals`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tab1Token}`,
      },
      body: JSON.stringify({
        patientFullName: 'Navarro, Lucia',
        dob: '1984-07-22',
        sex: 'Female',
        complaint: 'Acute appendicitis symptoms for surgical consult.',
        diagnosis: 'Acute abdomen, r/o appendicitis.',
        urgency: 'Urgent',
        destinationFacilityId: 2,
      }),
    });
    assert.equal(createRes.status, 201);
    const { createdRef } = await createRes.json();

    // Tab 2 (Medical Center) receives "New incoming referral" notification; Tab 1 does NOT
    const tab1AfterSend = await (
      await fetch(`${baseUrl}/api/bootstrap`, { headers: { Authorization: `Bearer ${tab1Token}` } })
    ).json();
    const tab2AfterSend = await (
      await fetch(`${baseUrl}/api/bootstrap`, { headers: { Authorization: `Bearer ${tab2Token}` } })
    ).json();

    assert.equal(
      tab1AfterSend.notifications.some(
        (n: { type: string; referralId: number | null }) =>
          n.type === 'incoming' && n.referralId === createdRef.referralId
      ),
      false
    );
    const mcIncomingNotif = tab2AfterSend.notifications.find(
      (n: { type: string; referralId: number | null; isRead: boolean }) =>
        n.type === 'incoming' && n.referralId === createdRef.referralId
    );
    assert.ok(mcIncomingNotif);
    assert.equal(mcIncomingNotif.isRead, false);

    // Tab 1 Admin clicking "Mark all as read" must NOT clear Tab 2's unread notification
    const markTab1Res = await fetch(`${baseUrl}/api/notifications/read`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tab1Token}`,
      },
      body: JSON.stringify({}),
    });
    assert.equal(markTab1Res.status, 200);

    const tab2AfterTab1Read = await (
      await fetch(`${baseUrl}/api/bootstrap`, { headers: { Authorization: `Bearer ${tab2Token}` } })
    ).json();
    const stillUnread = tab2AfterTab1Read.notifications.find(
      (n: { notificationId: number }) => n.notificationId === mcIncomingNotif.notificationId
    );
    assert.equal(stillUnread.isRead, false);
  });
});
