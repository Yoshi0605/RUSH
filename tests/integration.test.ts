import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { WebSocket } from 'ws';
import { createApiApp } from '../src/server/app.ts';
import { createRealtimeSyncHub } from '../src/server/ws.ts';
import { resetMemoryStoreForTests } from '../src/db/memory-store.ts';
import { signSessionToken } from '../src/lib/session.ts';
import { syncOrFetchUser } from '../src/db/queries.ts';

let server: http.Server;
let baseUrl = '';
let wsBaseUrl = '';
let closeWss: (() => Promise<void>) | null = null;

async function startServer() {
  resetMemoryStoreForTests();
  let broadcastSync: (reason: string, extra?: Record<string, unknown>) => void = () => {};
  const app = createApiApp({
    onBroadcast: (reason, extra) => broadcastSync(reason, extra),
  });
  server = http.createServer(app);
  const hub = createRealtimeSyncHub(server);
  broadcastSync = hub.broadcastSync;
  closeWss = () =>
    new Promise<void>((resolve) => {
      hub.wss.clients.forEach((client) => client.terminate());
      hub.wss.close(() => resolve());
    });

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${addr.port}`;
  wsBaseUrl = `ws://127.0.0.1:${addr.port}/ws`;
}

async function stopServer() {
  if (closeWss) {
    await closeWss();
    closeWss = null;
  }
  if (server) {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

describe('Integration Tests — API Routes, RBAC & Validation', () => {
  beforeEach(async () => {
    await startServer();
  });

  afterEach(async () => {
    await stopServer();
  });

  it('serves health and public facility list without requiring auth', async () => {
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    assert.deepEqual(await healthRes.json(), { ok: true });

    const facRes = await fetch(`${baseUrl}/api/public/facilities`);
    assert.equal(facRes.status, 200);
    const facJson = await facRes.json();
    assert.ok(Array.isArray(facJson.facilities));
    assert.ok(facJson.facilities.length >= 5);

    const unauthBootstrap = await fetch(`${baseUrl}/api/bootstrap`);
    assert.equal(unauthBootstrap.status, 401);
  });

  it('enforces First-Admin-Only RBAC for Google sign-ins and notifies admins of pending sign-ups', async () => {
    // 1st Google sign-in becomes Administrator (Active)
    const firstGoogle = await syncOrFetchUser('google-uid-first-001', 'first.admin@gmail.com', 'First Admin', 5);
    assert.equal(firstGoogle.role, 'Administrator');
    assert.equal(firstGoogle.status, 'Active');

    // 2nd Google sign-in starts as User (Pending) and triggers a user_request notification
    const secondGoogle = await syncOrFetchUser('google-uid-second-002', 'second.nurse@gmail.com', 'Second Nurse', 5);
    assert.equal(secondGoogle.role, 'User');
    assert.equal(secondGoogle.status, 'Pending');

    // Pending user is blocked (403) from bootstrap until approved
    const secondToken = signSessionToken({
      userId: secondGoogle.userId,
      uid: `rush-user-${secondGoogle.userId}`,
      email: secondGoogle.email,
      facilityId: secondGoogle.facilityId,
      role: secondGoogle.role,
    });
    const pendingBootRes = await fetch(`${baseUrl}/api/bootstrap`, {
      headers: { Authorization: `Bearer ${secondToken}` },
    });
    assert.equal(pendingBootRes.status, 403);

    // First Admin sees the new-user notification in bootstrap
    const firstToken = signSessionToken({
      userId: firstGoogle.userId,
      uid: `rush-user-${firstGoogle.userId}`,
      email: firstGoogle.email,
      facilityId: firstGoogle.facilityId,
      role: firstGoogle.role,
    });
    const adminBootRes = await fetch(`${baseUrl}/api/bootstrap`, {
      headers: { Authorization: `Bearer ${firstToken}` },
    });
    assert.equal(adminBootRes.status, 200);
    const adminBoot = await adminBootRes.json();
    const signupNotif = adminBoot.notifications.find(
      (n: { type: string; description: string }) =>
        n.type === 'user_request' && n.description.includes('second.nurse@gmail.com')
    );
    assert.ok(signupNotif, 'Admin should receive a user_request notification for 2nd Google sign-in');
  });

  it('provisions non-existing credential login strictly as User (non-admin) and blocks admin actions', async () => {
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        facilityId: 5,
        identifier: 'test_encoder_01',
        password: 'Password123',
      }),
    });
    assert.equal(loginRes.status, 200);
    const loginJson = await loginRes.json();
    assert.equal(loginJson.user.role, 'User');
    assert.equal(loginJson.user.status, 'Active');

    // Standard User cannot approve pending staff (403)
    const approvalAttempt = await fetch(`${baseUrl}/api/users/6/approval`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${loginJson.token}`,
      },
      body: JSON.stringify({ decision: 'approve' }),
    });
    assert.equal(approvalAttempt.status, 403);

    // Non-admin bootstrap hides user_request / Users & roles notifications
    const userBootRes = await fetch(`${baseUrl}/api/bootstrap`, {
      headers: { Authorization: `Bearer ${loginJson.token}` },
    });
    assert.equal(userBootRes.status, 200);
    const userBoot = await userBootRes.json();
    const leakedAdminNotif = userBoot.notifications.find(
      (n: { type: string; targetTab: string }) => n.type === 'user_request' || n.targetTab === 'users'
    );
    assert.equal(leakedAdminNotif, undefined);
  });

  it('enforces referral clinical validation and immutable staff position', async () => {
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        facilityId: 5,
        identifier: 'd.santos@rhu-poblacion.gov.ph',
        password: 'Password123',
      }),
    });
    assert.equal(loginRes.status, 200);
    const { token } = await loginRes.json();

    // Same-facility referral rejected
    const sameFacRes = await fetch(`${baseUrl}/api/referrals`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        patientFullName: 'Dela Cruz, Mateo',
        dob: '1988-05-14',
        sex: 'Male',
        complaint: 'Persistent chest tightness',
        diagnosis: 'Rule out angina',
        destinationFacilityId: 5,
        bp: '130/80',
      }),
    });
    assert.equal(sameFacRes.status, 400);

    // Invalid BP (systolic <= diastolic) rejected
    const badBpRes = await fetch(`${baseUrl}/api/referrals`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        patientFullName: 'Dela Cruz, Mateo',
        dob: '1988-05-14',
        sex: 'Male',
        complaint: 'Persistent chest tightness',
        diagnosis: 'Rule out angina',
        destinationFacilityId: 2,
        bp: '80/120',
      }),
    });
    assert.equal(badBpRes.status, 400);

    // Attempt to mutate locked position rejected
    const posRes = await fetch(`${baseUrl}/api/me/profile`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        position: 'Facility admin',
      }),
    });
    assert.equal(posRes.status, 400);
  });

  it('allows signing in with non-existing email on /api/auth/login for testing as standard User', async () => {
    const nonExistingLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        facilityId: 2,
        identifier: 'nonexistent.demo@gmail.com',
        password: 'TestPassword123',
      }),
    });
    assert.equal(nonExistingLogin.status, 200);
    const data = await nonExistingLogin.json();
    assert.equal(data.user.email, 'nonexistent.demo@gmail.com');
    assert.equal(data.user.facilityId, 2);
    assert.equal(data.user.role, 'User');
    assert.equal(data.user.status, 'Active');
  });

  it('allows Unit head to approve/reject and edit non-higher roles in facility while blocking higher-role changes', async () => {
    // R. Gomez (userId 1, Facility 5) is Unit head: ER (Moderator)
    const unitHeadLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        facilityId: 5,
        identifier: 'r.gomez@rhu-poblacion.gov.ph',
        password: 'UnitHeadPassword123',
      }),
    });
    assert.equal(unitHeadLogin.status, 200);
    const { token: uhToken } = await unitHeadLogin.json();

    // Register a pending staff member in Facility 5
    const regRes = await fetch(`${baseUrl}/api/auth/register-credentials`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        accountType: 'phc',
        fullName: 'Pending Nurse Test',
        position: 'Nurse',
        facilityId: 5,
        email: 'pending.nurse@rhu-poblacion.gov.ph',
        phone: '0917-123-4567',
        password: 'Password123',
        confirmPassword: 'Password123',
        idDocumentName: 'PRC_Pending.pdf',
      }),
    });
    assert.equal(regRes.status, 201);
    const { user: pendingUser } = await regRes.json();

    // Unit head sees user_request notification for Facility 5
    const bootRes = await fetch(`${baseUrl}/api/bootstrap`, {
      headers: { Authorization: `Bearer ${uhToken}` },
    });
    const bootData = await bootRes.json();
    assert.ok(
      bootData.notifications.some(
        (n: { type: string; description: string }) =>
          n.type === 'user_request' && n.description.includes('Pending Nurse Test')
      )
    );

    // Unit head can approve pending user in Facility 5
    const approveRes = await fetch(`${baseUrl}/api/users/${pendingUser.userId}/approval`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${uhToken}`,
      },
      body: JSON.stringify({ decision: 'approve' }),
    });
    assert.equal(approveRes.status, 200);

    // Unit head can update roles at or below Unit head rank
    const editLowerRes = await fetch(`${baseUrl}/api/users/${pendingUser.userId}/roles`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${uhToken}`,
      },
      body: JSON.stringify({
        assignedRoles: ['Nurse', 'Referral coordinator'],
        status: 'Active',
      }),
    });
    assert.equal(editLowerRes.status, 200);

    // Unit head CANNOT assign Facility admin (higher role)
    const escalateRes = await fetch(`${baseUrl}/api/users/${pendingUser.userId}/roles`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${uhToken}`,
      },
      body: JSON.stringify({
        assignedRoles: ['Facility admin'],
        status: 'Active',
      }),
    });
    assert.equal(escalateRes.status, 403);

    // Unit head CANNOT modify Facility admin (T. Flores, userId 4)
    const modifyAdminRes = await fetch(`${baseUrl}/api/users/4/roles`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${uhToken}`,
      },
      body: JSON.stringify({
        assignedRoles: ['Clinical staff'],
        status: 'Active',
      }),
    });
    assert.equal(modifyAdminRes.status, 403);

    // Unit head CANNOT invite staff (Facility admin only)
    const inviteAttempt = await fetch(`${baseUrl}/api/users/invite`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${uhToken}`,
      },
      body: JSON.stringify({
        fullName: 'Unauthorized Invite',
        email: 'unauth.invite@rhu-poblacion.gov.ph',
        position: 'Nurse',
      }),
    });
    assert.equal(inviteAttempt.status, 403);
  });

  it('allows all active staff roles including Non-clinical staff and Dispatch to create referrals', async () => {
    // M. Dela Torre (userId 7, Facility 5) is Non-clinical staff
    const clerkLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        facilityId: 5,
        identifier: 'm.delatorre@rhu-poblacion.gov.ph',
        password: 'ClerkPassword123',
      }),
    });
    assert.equal(clerkLogin.status, 200);
    const { token: clerkToken } = await clerkLogin.json();

    const refRes = await fetch(`${baseUrl}/api/referrals`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${clerkToken}`,
      },
      body: JSON.stringify({
        patientFullName: 'Aquino, Marco',
        dob: '1991-04-12',
        sex: 'Male',
        complaint: 'Needs tertiary surgical evaluation not available here.',
        diagnosis: 'Acute cholecystitis',
        urgency: 'Urgent',
        destinationFacilityId: 2,
      }),
    });
    assert.equal(refRes.status, 201);
  });

  it('pushes instant message:created deltas over WebSocket only to participating facilities', async () => {
    // Facility 5 user (origin of RF-0012 -> Facility 2 Medical Center)
    const senderLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        facilityId: 5,
        identifier: 'd.santos@rhu-poblacion.gov.ph',
        password: 'Password123',
      }),
    });
    const { token: senderToken } = await senderLogin.json();

    // Facility 2 receiving user
    const receiverLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        facilityId: 2,
        identifier: 'mc_nurse_ws',
        password: 'Password123',
      }),
    });
    const { token: receiverToken } = await receiverLogin.json();

    // Unrelated Facility 3 user
    const unrelatedLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        facilityId: 3,
        identifier: 'district_observer',
        password: 'Password123',
      }),
    });
    const { token: unrelatedToken } = await unrelatedLogin.json();

    const connectClient = (token: string) =>
      new Promise<{ ws: WebSocket; frames: Array<Record<string, unknown>> }>((resolve, reject) => {
        const frames: Array<Record<string, unknown>> = [];
        const ws = new WebSocket(`${wsBaseUrl}?token=${encodeURIComponent(token)}`);
        ws.on('message', (data) => {
          const parsed = JSON.parse(String(data));
          if (parsed.type === 'ws:connected') {
            resolve({ ws, frames });
          } else {
            frames.push(parsed);
          }
        });
        ws.on('error', reject);
      });

    const receiver = await connectClient(receiverToken);
    const unrelated = await connectClient(unrelatedToken);

    try {
      const msgRes = await fetch(`${baseUrl}/api/referrals/2/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${senderToken}`,
        },
        body: JSON.stringify({ messageText: 'Ambulance ETA updated to 5 mins.' }),
      });
      assert.equal(msgRes.status, 201);

      await new Promise((r) => setTimeout(r, 80));

      const receivedFrame = receiver.frames.find((f) => f.reason === 'message:created');
      assert.ok(receivedFrame, 'Receiving facility WebSocket must receive instant message delta');
      assert.equal(
        (receivedFrame.message as { messageText: string }).messageText,
        'Ambulance ETA updated to 5 mins.'
      );

      const leakedFrame = unrelated.frames.find((f) => f.reason === 'message:created');
      assert.equal(leakedFrame, undefined, 'Unrelated facility must not receive private chat frame');
    } finally {
      receiver.ws.close();
      unrelated.ws.close();
    }
  });
});
