import React, { useState } from 'react';
import { Check, FileText, Lock, UserPlus, X } from 'lucide-react';
import { SectionTitle, StatusBadge } from './RushBrand.tsx';
import { EMAIL_REGEX, FIELD_LIMITS } from '../lib/validation.ts';
import {
  formatRelativeTime,
  getRoleHierarchyRank,
  getUserTopRoleRank,
  isFacilityAdminUser,
  sortRolesByHierarchy,
  sortStaffByRoleHierarchy,
  type RoleAuditLogItem,
  type UserProfile,
} from '../types/rush.ts';

interface UsersRolesViewProps {
  currentUser: UserProfile;
  users: UserProfile[];
  roleAuditLogs: RoleAuditLogItem[];
  notificationButton: React.ReactNode;
  onApproveOrReject: (targetUserId: number, decision: 'approve' | 'reject') => Promise<void>;
  onUpdateRoles: (
    targetUserId: number,
    payload: { assignedRoles: string[]; status: 'Active' | 'Suspended' }
  ) => Promise<void>;
  onInviteStaff: (payload: {
    fullName: string;
    email: string;
    position: string;
    assignedRoles: string[];
  }) => Promise<void>;
}

const ROLE_HIERARCHY_GROUPS = [
  {
    tier: 1,
    category: 'Administration & Leadership',
    hint: 'Account management & unit approvals',
    roles: ['Facility admin', 'Unit head: ER'],
  },
  {
    tier: 2,
    category: 'Referral Coordination',
    hint: 'Triage incoming referrals & assign units',
    roles: ['Referral coordinator'],
  },
  {
    tier: 3,
    category: 'Clinical Care',
    hint: 'Create, send, and manage clinical referrals',
    roles: ['Physician', 'Nurse', 'Midwife', 'Clinical staff'],
  },
  {
    tier: 4,
    category: 'Transport & Support',
    hint: 'Dispatch coordination & draft encoding',
    roles: ['Dispatch', 'Non-clinical staff'],
  },
] as const;

const getRoleChipStyle = (role: string) => {
  if (role === 'Facility admin') return 'bg-[#FEE2E2] text-[#DC2626]';
  if (role.startsWith('Unit head')) return 'bg-[#F3E8FF] text-[#7E22CE]';
  if (role === 'Referral coordinator') return 'bg-[#DBEAFE] text-[#1D4ED8]';
  return 'bg-slate-100 text-slate-700';
};

export const UsersRolesView: React.FC<UsersRolesViewProps> = ({
  currentUser,
  users,
  roleAuditLogs,
  notificationButton,
  onApproveOrReject,
  onUpdateRoles,
  onInviteStaff,
}) => {
  const [subTab, setSubTab] = useState<'pending' | 'staff' | 'activity'>('pending');
  const [viewIdUser, setViewIdUser] = useState<UserProfile | null>(null);
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [editRolesList, setEditRolesList] = useState<string[]>([]);
  const [editStatus, setEditStatus] = useState<'Active' | 'Suspended'>('Active');
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviteForm, setInviteForm] = useState({
    fullName: '',
    email: '',
    position: 'Nurse',
    assignedRoles: ['Clinical staff'],
  });

  const isFacilityAdmin = isFacilityAdminUser(currentUser);
  const actorRank = getUserTopRoleRank(currentUser);
  const scopedUsers =
    currentUser.role === 'Administrator'
      ? users
      : users.filter((u) => u.facilityId === currentUser.facilityId);

  const pendingApprovals = scopedUsers.filter((u) => u.status === 'Pending');
  const activeOrSuspendedStaff = sortStaffByRoleHierarchy(
    scopedUsers.filter((u) => u.status === 'Active' || u.status === 'Suspended')
  );

  const initialsOf = (name: string) => {
    const parts = name.replace(/\./g, '').trim().split(/\s+/);
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    return name.slice(0, 2).toUpperCase();
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            Users &amp; roles
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {currentUser.facilityName} · approve sign-ups and manage staff access
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          {notificationButton}
          {isFacilityAdmin && (
            <button
              type="button"
              onClick={() => setInviteOpen(true)}
              className="inline-flex items-center gap-1.5 bg-[#CC0000] hover:bg-[#B30000] text-white text-xs font-bold px-4 py-2 rounded-full transition cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Invite staff</span>
            </button>
          )}
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setSubTab('pending')}
          className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer ${
            subTab === 'pending'
              ? 'bg-[#1C75B4] text-white'
              : 'bg-white border border-slate-200 text-slate-600'
          }`}
        >
          Pending approval ({pendingApprovals.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('staff')}
          className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer ${
            subTab === 'staff'
              ? 'bg-[#1C75B4] text-white'
              : 'bg-white border border-slate-200 text-slate-600'
          }`}
        >
          Staff ({activeOrSuspendedStaff.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('activity')}
          className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer ${
            subTab === 'activity'
              ? 'bg-[#1C75B4] text-white'
              : 'bg-white border border-slate-200 text-slate-600'
          }`}
        >
          Activity log ({roleAuditLogs.length})
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Main Area */}
        <div className="lg:col-span-8 space-y-5">
          {/* Pending approval section */}
          {(subTab === 'pending' || subTab === 'staff') && (
            <>
              {subTab === 'pending' && (
                <div className="bg-white rounded-2xl p-5 border border-slate-200/60 shadow-2xs">
                  <SectionTitle
                    title="Pending approval"
                    rightContent={
                      <span className="text-[11px] font-semibold text-[#1C75B4]">
                        {pendingApprovals.length} new
                      </span>
                    }
                    className="mb-4"
                  />

                  {pendingApprovals.length === 0 ? (
                    <div className="py-8 text-center text-xs text-slate-500">
                      All sign-up requests have been reviewed.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {pendingApprovals.map((req) => (
                        <div
                          key={req.userId}
                          className="py-3.5 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3">
                            <div className="w-9 h-9 rounded-full bg-blue-100 text-[#1C75B4] font-bold text-xs flex items-center justify-center shrink-0">
                              {initialsOf(req.fullName)}
                            </div>
                            <div>
                              <div className="text-sm font-bold text-slate-900">
                                {req.fullName}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {req.position} · {req.prcLicense || 'Employee ID'} ·{' '}
                                {formatRelativeTime(req.createdAt)}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 flex-wrap">
                            <button
                              type="button"
                              onClick={() => setViewIdUser(req)}
                              className="inline-flex items-center gap-1 bg-[#EDF3FB] text-[#1C75B4] text-[11px] font-semibold px-3 py-1.5 rounded-full hover:bg-blue-100 cursor-pointer"
                            >
                              <FileText className="w-3 h-3" />
                              <span>Uploaded ID</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onApproveOrReject(req.userId, 'approve')}
                              className="inline-flex items-center gap-1 bg-[#15803D] hover:bg-green-800 text-white text-[11px] font-bold px-3.5 py-1.5 rounded-full cursor-pointer"
                            >
                              <Check className="w-3 h-3" />
                              <span>Approve</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onApproveOrReject(req.userId, 'reject')}
                              className="inline-flex items-center gap-1 bg-white hover:bg-red-50 text-[#CC0000] border border-[#CC0000]/40 text-[11px] font-semibold px-3.5 py-1.5 rounded-full cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                              <span>Reject</span>
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Staff Table */}
              <div className="bg-white rounded-2xl p-5 border border-slate-200/60 shadow-2xs">
                <SectionTitle
                  title="Staff"
                  rightContent={
                    <button
                      type="button"
                      onClick={() => setSubTab('staff')}
                      className="text-xs font-semibold text-[#1C75B4] hover:underline cursor-pointer"
                    >
                      All {activeOrSuspendedStaff.length}
                    </button>
                  }
                  className="mb-4"
                />

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-100 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                        <th className="py-2 pr-3">Name</th>
                        <th className="py-2 px-3">Roles</th>
                        <th className="py-2 px-3">Status</th>
                        <th className="py-2 pl-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {activeOrSuspendedStaff.map((member) => (
                        <tr key={member.userId} className="hover:bg-slate-50/70">
                          <td className="py-3 pr-3">
                            <div className="flex items-center gap-2.5">
                              <div className="w-8 h-8 rounded-full bg-blue-100 text-[#1C75B4] font-bold text-[11px] flex items-center justify-center shrink-0">
                                {initialsOf(member.fullName)}
                              </div>
                              <div>
                                <div className="font-bold text-slate-900">{member.fullName}</div>
                                <div className="text-[11px] text-slate-500">
                                  {member.position}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            <div className="flex flex-wrap gap-1.5">
                              {sortRolesByHierarchy(member.assignedRoles).map((r) => (
                                <span
                                  key={r}
                                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap ${getRoleChipStyle(
                                    r
                                  )}`}
                                >
                                  {r}
                                </span>
                              ))}
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            <StatusBadge label={member.status} />
                          </td>
                          <td className="py-3 pl-3 text-right">
                            {getUserTopRoleRank(member) >= actorRank ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingUser(member);
                                  setEditRolesList(sortRolesByHierarchy(member.assignedRoles));
                                  setEditStatus(
                                    member.status === 'Suspended' ? 'Suspended' : 'Active'
                                  );
                                }}
                                className="text-xs font-semibold text-[#1C75B4] hover:underline cursor-pointer"
                              >
                                Edit roles
                              </button>
                            ) : (
                              <span
                                title="Cannot modify a user with a higher role than yours"
                                className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400"
                              >
                                <Lock className="w-3 h-3" />
                                <span>Higher role</span>
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {/* Activity Log Tab */}
          {subTab === 'activity' && (
            <div className="bg-white rounded-2xl p-5 border border-slate-200/60 shadow-2xs">
              <SectionTitle title="Activity log" className="mb-4" />
              <div className="divide-y divide-slate-100">
                {roleAuditLogs.map((log) => (
                  <div key={log.auditId} className="py-3 flex items-center justify-between gap-3">
                    <div className="text-xs font-medium text-slate-800">{log.description}</div>
                    <div className="text-[11px] text-slate-400 whitespace-nowrap">
                      {formatRelativeTime(log.createdAt)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Roles & Permissions + Recent Role Changes */}
        <div className="lg:col-span-4 space-y-5">
          <div className="bg-white rounded-2xl p-5 border border-slate-200/60 shadow-2xs space-y-3">
            <SectionTitle title="Roles & permissions" />
            <div className="space-y-3 pt-1 text-xs">
              <div>
                <span className="inline-block px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#FEE2E2] text-[#DC2626] mb-1">
                  Facility admin
                </span>
                <p className="text-[11px] text-slate-600">
                  Manage accounts and settings. No patient records.
                </p>
              </div>
              <div>
                <span className="inline-block px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#F3E8FF] text-[#7E22CE] mb-1">
                  Unit head
                </span>
                <p className="text-[11px] text-slate-600">
                  Approve staff in their unit, view unit reports.
                </p>
              </div>
              <div>
                <span className="inline-block px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#DBEAFE] text-[#1D4ED8] mb-1">
                  Referral coordinator
                </span>
                <p className="text-[11px] text-slate-600">
                  Accept or decline incoming referrals, assign units.
                </p>
              </div>
              <div>
                <span className="inline-block px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700 mb-1">
                  Clinical staff
                </span>
                <p className="text-[11px] text-slate-600">Create, send and track referrals.</p>
              </div>
              <div>
                <span className="inline-block px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700 mb-1">
                  Non-clinical staff
                </span>
                <p className="text-[11px] text-slate-600">Encode drafts; a clinician submits.</p>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl p-5 border border-slate-200/60 shadow-2xs">
            <SectionTitle
              title="Recent role changes"
              rightContent={
                <button
                  type="button"
                  onClick={() => setSubTab('activity')}
                  className="text-xs font-semibold text-[#1C75B4] hover:underline cursor-pointer"
                >
                  Activity log
                </button>
              }
              className="mb-3"
            />
            <div className="space-y-3 text-xs">
              {roleAuditLogs.slice(0, 4).map((log) => (
                <div key={log.auditId} className="border-b border-slate-100 last:border-0 pb-2.5">
                  <div className="font-medium text-slate-800">{log.description}</div>
                  <div className="text-[10px] text-slate-400 mt-0.5">
                    {formatRelativeTime(log.createdAt)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* View Uploaded ID Modal */}
      {viewIdUser && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-200 space-y-4">
            <div className="flex items-start justify-between">
              <h3 className="text-base font-bold text-slate-900">
                Credential Verification · {viewIdUser.fullName}
              </h3>
              <button
                type="button"
                onClick={() => setViewIdUser(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-[#F8FAFC] border border-slate-200 rounded-xl p-4 text-xs space-y-2">
              <p>
                <span className="text-slate-500">Position:</span>{' '}
                <span className="font-semibold text-slate-900">{viewIdUser.position}</span>
              </p>
              <p>
                <span className="text-slate-500">License / ID:</span>{' '}
                <span className="font-semibold text-slate-900">
                  {viewIdUser.prcLicense || 'On file'}
                </span>
              </p>
              <p>
                <span className="text-slate-500">Document File:</span>{' '}
                <span className="font-semibold text-[#1C75B4]">
                  {viewIdUser.idDocumentName || 'PRC_Credential.pdf'}
                </span>
              </p>
              <p>
                <span className="text-slate-500">Work Email:</span>{' '}
                <span className="font-semibold text-slate-900">{viewIdUser.email}</span>
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setViewIdUser(null)}
                className="px-4 py-2 rounded-full border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={async () => {
                  await onApproveOrReject(viewIdUser.userId, 'approve');
                  setViewIdUser(null);
                }}
                className="px-4 py-2 rounded-full bg-[#15803D] text-white text-xs font-bold cursor-pointer"
              >
                Approve Account
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Roles Modal */}
      {editingUser && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 shadow-xl border border-slate-200 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Edit Roles · {editingUser.fullName}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">{editingUser.position}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="text-xs font-semibold text-slate-700">
                  Assigned roles (ordered by hierarchy)
                </div>
                <span className="text-[11px] font-medium text-slate-400">
                  Highest tier first
                </span>
              </div>

              <div className="space-y-2.5">
                {ROLE_HIERARCHY_GROUPS.map((group) => (
                  <div
                    key={group.category}
                    className="rounded-xl border border-slate-200/80 bg-[#F8FAFC] p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                        {group.tier}. {group.category}
                      </span>
                      <span className="text-[10px] text-slate-400 text-right">
                        {group.hint}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {group.roles.map((roleName) => {
                        const selected = editRolesList.includes(roleName);
                        const roleHigherThanActor = getRoleHierarchyRank(roleName) < actorRank;
                        return (
                          <button
                            key={roleName}
                            type="button"
                            disabled={roleHigherThanActor}
                            title={
                              roleHigherThanActor
                                ? 'Cannot assign a role higher than your own'
                                : undefined
                            }
                            onClick={() => {
                              if (roleHigherThanActor) return;
                              setEditRolesList((prev) =>
                                sortRolesByHierarchy(
                                  prev.includes(roleName)
                                    ? prev.filter((r) => r !== roleName)
                                    : [...prev, roleName]
                                )
                              );
                            }}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition ${
                              roleHigherThanActor
                                ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                                : selected
                                ? 'bg-[#1C75B4] text-white border-[#1C75B4] shadow-2xs cursor-pointer'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50 cursor-pointer'
                            }`}
                          >
                            {roleHigherThanActor ? (
                              <Lock className="w-3 h-3" />
                            ) : selected ? (
                              <Check className="w-3 h-3" />
                            ) : null}
                            <span>{roleName}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <div className="text-xs font-semibold text-slate-700 mb-1.5">Account status</div>
              <div className="flex gap-2">
                {(['Active', 'Suspended'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setEditStatus(st)}
                    className={`px-4 py-1.5 rounded-full text-xs font-semibold border cursor-pointer ${
                      editStatus === st
                        ? st === 'Active'
                          ? 'bg-[#DCFCE7] text-[#15803D] border-[#15803D]'
                          : 'bg-[#FFEDD5] text-[#D97706] border-[#D97706]'
                        : 'bg-white text-slate-500 border-slate-200'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="px-4 py-2 rounded-full border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  await onUpdateRoles(editingUser.userId, {
                    assignedRoles:
                      editRolesList.length > 0
                        ? sortRolesByHierarchy(editRolesList)
                        : ['Clinical staff'],
                    status: editStatus,
                  });
                  setEditingUser(null);
                }}
                className="px-4 py-2 rounded-full bg-[#CC0000] text-white text-xs font-bold cursor-pointer"
              >
                Save roles
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Invite Staff Modal */}
      {inviteOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form
            noValidate
            onSubmit={async (e) => {
              e.preventDefault();
              setInviteError(null);
              const cleanName = inviteForm.fullName.trim();
              const cleanEmail = inviteForm.email.trim();
              if (
                cleanName.length < FIELD_LIMITS.fullNameMin ||
                cleanName.length > FIELD_LIMITS.fullNameMax
              ) {
                setInviteError(
                  `Full name must be ${FIELD_LIMITS.fullNameMin}–${FIELD_LIMITS.fullNameMax} characters.`
                );
                return;
              }
              if (!EMAIL_REGEX.test(cleanEmail) || cleanEmail.length > FIELD_LIMITS.emailMax) {
                setInviteError('Please enter a valid work email address.');
                return;
              }
              await onInviteStaff({
                ...inviteForm,
                fullName: cleanName,
                email: cleanEmail,
              });
              setInviteForm({
                fullName: '',
                email: '',
                position: 'Nurse',
                assignedRoles: ['Clinical staff'],
              });
              setInviteOpen(false);
            }}
            className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-200 space-y-4"
          >
            <div className="flex items-start justify-between">
              <h3 className="text-base font-bold text-slate-900">Invite Facility Staff</h3>
              <button
                type="button"
                onClick={() => {
                  setInviteError(null);
                  setInviteOpen(false);
                }}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Full name <span className="text-[#CC0000]">*</span>
                </label>
                <input
                  type="text"
                  maxLength={FIELD_LIMITS.fullNameMax}
                  value={inviteForm.fullName}
                  onChange={(e) => {
                    setInviteForm({ ...inviteForm, fullName: e.target.value });
                    setInviteError(null);
                  }}
                  placeholder="e.g., L. Villanueva"
                  className="w-full border border-slate-200 rounded-full px-3.5 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Work email <span className="text-[#CC0000]">*</span>
                </label>
                <input
                  type="email"
                  maxLength={FIELD_LIMITS.emailMax}
                  value={inviteForm.email}
                  onChange={(e) => {
                    setInviteForm({ ...inviteForm, email: e.target.value });
                    setInviteError(null);
                  }}
                  placeholder="name@facility.gov.ph"
                  className="w-full border border-slate-200 rounded-full px-3.5 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Position
                </label>
                <select
                  value={inviteForm.position}
                  onChange={(e) => setInviteForm({ ...inviteForm, position: e.target.value })}
                  className="w-full border border-slate-200 rounded-full px-3.5 py-2 text-xs"
                >
                  <option value="Physician">Physician</option>
                  <option value="Nurse">Nurse</option>
                  <option value="Midwife">Midwife</option>
                  <option value="Records clerk">Records clerk</option>
                  <option value="Driver">Driver</option>
                </select>
              </div>
              {inviteError && (
                <div className="text-xs font-medium text-[#CC0000] bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                  {inviteError}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setInviteError(null);
                  setInviteOpen(false);
                }}
                className="px-4 py-2 rounded-full border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-full bg-[#CC0000] text-white text-xs font-bold cursor-pointer"
              >
                Send invite
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
