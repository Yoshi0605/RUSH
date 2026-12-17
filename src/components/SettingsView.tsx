import React, { useEffect, useState } from 'react';
import {
  Bell,
  Building2,
  ChevronRight,
  Lock,
  LogOut,
  ShieldCheck,
  SlidersHorizontal,
  Users,
} from 'lucide-react';
import { DataPrivacyDisclaimer, SectionTitle } from './RushBrand.tsx';
import { PrivacyPolicyModal } from './PrivacyPolicyModal.tsx';
import {
  ALLOWED_INTAKE_STATUSES,
  FIELD_LIMITS,
  PRC_REGEX,
  isValidPhone,
  sanitizePhoneInput,
} from '../lib/validation.ts';
import {
  canAccessUsersRoles,
  getPrimaryDisplayRole,
  isFacilityAdminUser,
  sortRolesByHierarchy,
  type Facility,
  type UserProfile,
} from '../types/rush.ts';

interface SettingsViewProps {
  currentUser: UserProfile;
  facilities: Facility[];
  authMethodLabel?: string;
  notificationButton: React.ReactNode;
  onSaveProfile: (payload: {
    fullName: string;
    prcLicense: string;
    phone: string;
    twoStepEnabled: boolean;
    notifPrefs: {
      incoming: boolean;
      statusUpdates: boolean;
      messages: boolean;
      backReferrals: boolean;
    };
  }) => Promise<void>;
  onSaveFacilityDetails: (
    facilityId: number,
    payload: {
      name: string;
      address: string;
      contactNo: string;
      email: string;
      intakeStatus: 'Accepting referrals' | 'Limited intake' | 'Not accepting';
    }
  ) => Promise<void>;
  onSwitchFacility: (facilityId: number) => Promise<void>;
  onOpenUsersRoles: () => void;
  onOpenDirectory: () => void;
  onLogout: () => Promise<void>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  currentUser,
  facilities,
  authMethodLabel = 'RUSH Session Verified',
  notificationButton,
  onSaveProfile,
  onSaveFacilityDetails,
  onSwitchFacility,
  onOpenUsersRoles,
  onOpenDirectory,
  onLogout,
}) => {
  const [settingsSection, setSettingsSection] = useState<
    'profile' | 'facility' | 'security' | 'notifications'
  >('profile');
  const [policyModalOpen, setPolicyModalOpen] = useState(false);

  const [profileForm, setProfileForm] = useState({
    fullName: currentUser.fullName,
    prcLicense: currentUser.prcLicense || '',
    phone: currentUser.phone || '',
  });
  const [profileErrors, setProfileErrors] = useState<Record<string, string>>({});
  const [savingProfile, setSavingProfile] = useState(false);

  const [twoStep, setTwoStep] = useState(currentUser.twoStepEnabled);
  const [notifPrefs, setNotifPrefs] = useState(currentUser.notifPrefs);

  const myFacility =
    facilities.find((f) => f.facilityId === currentUser.facilityId) || facilities[0];

  const [facForm, setFacForm] = useState({
    name: myFacility?.name || '',
    address: myFacility?.address || '',
    contactNo: myFacility?.contactNo || '',
    email: myFacility?.email || '',
    intakeStatus: myFacility?.intakeStatus || ('Accepting referrals' as const),
  });
  const [facErrors, setFacErrors] = useState<Record<string, string>>({});
  const [savingFac, setSavingFac] = useState(false);

  useEffect(() => {
    setProfileForm({
      fullName: currentUser.fullName,
      prcLicense: currentUser.prcLicense || '',
      phone: currentUser.phone || '',
    });
    setProfileErrors({});
    setTwoStep(currentUser.twoStepEnabled);
    setNotifPrefs(currentUser.notifPrefs);
  }, [currentUser.userId, currentUser.facilityId]);

  useEffect(() => {
    if (!myFacility) return;
    setFacForm({
      name: myFacility.name,
      address: myFacility.address,
      contactNo: myFacility.contactNo || '',
      email: myFacility.email || '',
      intakeStatus: myFacility.intakeStatus,
    });
    setFacErrors({});
  }, [myFacility?.facilityId]);

  const isAdmin = isFacilityAdminUser(currentUser);
  const canManageUsers = canAccessUsersRoles(currentUser);
  const primaryRole = getPrimaryDisplayRole(currentUser);
  const orderedAssignedRoles = sortRolesByHierarchy(currentUser.assignedRoles);

  const initials = currentUser.fullName
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const validateProfile = () => {
    const errs: Record<string, string> = {};
    const name = profileForm.fullName.trim();
    if (name.length < FIELD_LIMITS.fullNameMin || name.length > FIELD_LIMITS.fullNameMax) {
      errs.fullName = `Full name must be ${FIELD_LIMITS.fullNameMin}–${FIELD_LIMITS.fullNameMax} characters.`;
    }
    const prc = profileForm.prcLicense.trim();
    if (prc && !PRC_REGEX.test(prc)) {
      errs.prcLicense = 'PRC license must be 4–30 alphanumeric characters or hyphens.';
    }
    const phone = profileForm.phone.trim();
    if (phone && !isValidPhone(phone)) {
      errs.phone = 'Enter a valid mobile or landline number (e.g., 09XX XXX XXXX).';
    }
    setProfileErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSaveProfileClick = async () => {
    if (!validateProfile()) return;
    setSavingProfile(true);
    try {
      await onSaveProfile({
        fullName: profileForm.fullName.trim(),
        prcLicense: profileForm.prcLicense.trim(),
        phone: profileForm.phone.trim(),
        twoStepEnabled: twoStep,
        notifPrefs,
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const validateFacility = () => {
    const errs: Record<string, string> = {};
    const name = facForm.name.trim();
    const address = facForm.address.trim();
    const contactNo = facForm.contactNo.trim();
    if (name.length < FIELD_LIMITS.facilityNameMin || name.length > FIELD_LIMITS.facilityNameMax) {
      errs.name = `Facility name must be ${FIELD_LIMITS.facilityNameMin}–${FIELD_LIMITS.facilityNameMax} characters.`;
    }
    if (
      address.length < FIELD_LIMITS.facilityAddressMin ||
      address.length > FIELD_LIMITS.facilityAddressMax
    ) {
      errs.address = `Address must be ${FIELD_LIMITS.facilityAddressMin}–${FIELD_LIMITS.facilityAddressMax} characters.`;
    }
    if (contactNo && !isValidPhone(contactNo)) {
      errs.contactNo = 'Enter a valid hotline or telephone number (7–13 digits).';
    }
    if (!ALLOWED_INTAKE_STATUSES.includes(facForm.intakeStatus)) {
      errs.intakeStatus = 'Select a valid intake status.';
    }
    setFacErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSaveFacilityClick = async () => {
    if (!myFacility || !isAdmin || !validateFacility()) return;
    setSavingFac(true);
    try {
      await onSaveFacilityDetails(myFacility.facilityId, {
        ...facForm,
        name: facForm.name.trim(),
        address: facForm.address.trim(),
        contactNo: facForm.contactNo.trim(),
      });
    } finally {
      setSavingFac(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            Settings
          </h1>
          <p className="hidden sm:block text-xs text-slate-500 mt-0.5">
            Manage your account, facility details and notifications
          </p>
        </div>
        <div className="hidden sm:block">{notificationButton}</div>
      </div>

      {/* Mobile Settings List */}
      <div className="sm:hidden space-y-4">
        <div className="bg-white rounded-2xl p-4 border border-slate-200/60 flex items-center gap-3">
          <div className="w-11 h-11 rounded-full bg-blue-50 text-[#1C75B4] font-bold text-sm flex items-center justify-center">
            {initials}
          </div>
          <div>
            <div className="text-sm font-bold text-slate-900">{currentUser.fullName}</div>
            <div className="text-[11px] text-slate-500">
              {primaryRole} · {currentUser.facilityName}
            </div>
          </div>
        </div>

        <div>
          <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5 px-1">
            Facility
          </div>
          <div className="bg-white rounded-2xl border border-slate-200/60 divide-y divide-slate-100">
            <button
              type="button"
              onClick={onOpenDirectory}
              className="w-full p-3.5 flex items-center justify-between text-xs font-semibold cursor-pointer"
            >
              <span className="flex items-center gap-2.5">
                <SlidersHorizontal className="w-4 h-4 text-[#1C75B4]" /> Our facility&apos;s
                services
              </span>
              <ChevronRight className="w-4 h-4 text-slate-400" />
            </button>
          </div>
        </div>

        {canManageUsers && (
          <div>
            <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5 px-1">
              {isAdmin ? 'Admin · Facility admins only' : 'Admin · Unit head access'}
            </div>
            <div className="bg-white rounded-2xl border border-slate-200/60">
              <button
                type="button"
                onClick={onOpenUsersRoles}
                className="w-full p-3.5 flex items-center justify-between text-xs font-semibold cursor-pointer"
              >
                <span className="flex items-center gap-2.5">
                  <Users className="w-4 h-4 text-[#1C75B4]" /> Users &amp; roles
                </span>
                <ChevronRight className="w-4 h-4 text-slate-400" />
              </button>
            </div>
          </div>
        )}

        <div>
          <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5 px-1">
            Legal &amp; Governance
          </div>
          <div className="bg-white rounded-2xl border border-slate-200/60">
            <button
              type="button"
              onClick={() => setPolicyModalOpen(true)}
              className="w-full p-3.5 flex items-center justify-between text-xs font-semibold cursor-pointer"
            >
              <span className="flex items-center gap-2.5">
                <ShieldCheck className="w-4 h-4 text-[#1C75B4]" /> Data Privacy Act &amp; Policies
              </span>
              <ChevronRight className="w-4 h-4 text-slate-400" />
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={onLogout}
          className="w-full bg-white border border-[#CC0000] text-[#CC0000] font-bold text-xs py-3 rounded-full flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          <span>Log out</span>
        </button>

        <DataPrivacyDisclaimer className="text-center pt-1 px-2" />
      </div>

      {/* Desktop 2-Column Settings */}
      <div className="hidden sm:grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Inner Sub-nav */}
        <div className="lg:col-span-3 bg-white rounded-2xl p-3 border border-slate-200/60 shadow-2xs space-y-1">
          {[
            { id: 'profile' as const, label: 'Profile', icon: Users },
            { id: 'facility' as const, label: 'Facility details', icon: Building2 },
            { id: 'security' as const, label: 'Security', icon: Lock },
            { id: 'notifications' as const, label: 'Notification preferences', icon: Bell },
          ].map((item) => {
            const Icon = item.icon;
            const active = settingsSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSettingsSection(item.id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                  active
                    ? 'bg-[#EEF5FF] text-[#1C75B4]'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Icon className="w-4 h-4 text-[#1C75B4]" />
                <span>{item.label}</span>
              </button>
            );
          })}

          {canManageUsers && (
            <button
              type="button"
              onClick={onOpenUsersRoles}
              className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
            >
              <span className="flex items-center gap-2.5">
                <Users className="w-4 h-4 text-[#1C75B4]" />
                <span>Users &amp; roles</span>
              </span>
              <span className="bg-[#F3E8FF] text-[#7E22CE] text-[10px] font-bold px-2 py-0.5 rounded-full">
                {isAdmin ? 'Admin' : 'Unit head'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setPolicyModalOpen(true)}
            className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4 text-[#1C75B4]" />
            <span>Privacy Act &amp; Policies</span>
          </button>

          <div className="pt-2 mt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onLogout}
              className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold text-[#CC0000] hover:bg-red-50 transition cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>Log out</span>
            </button>
          </div>
        </div>

        {/* Right Settings Cards */}
        <div className="lg:col-span-9 space-y-5">
          {/* Profile Card */}
          <div className="bg-white rounded-2xl p-6 border border-slate-200/60 shadow-2xs">
            <SectionTitle title="Profile" className="mb-4" />

            <div className="flex items-center justify-between gap-4 pb-5 border-b border-slate-100">
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-full bg-[#EDF3FB] text-[#1C75B4] font-bold text-base flex items-center justify-center">
                  {initials}
                </div>
                <div>
                  <div className="text-sm font-bold text-slate-900">{currentUser.fullName}</div>
                  <div className="text-xs text-slate-500">
                    {primaryRole} · {currentUser.facilityName}
                  </div>
                </div>
              </div>
              {isAdmin && (
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-slate-500">Active facility:</span>
                  <select
                    value={currentUser.facilityId}
                    onChange={(e) => onSwitchFacility(Number(e.target.value))}
                    className="border border-slate-200 rounded-full px-3 py-1.5 text-xs font-semibold text-[#1C75B4] bg-white"
                  >
                    {facilities.map((f) => (
                      <option key={f.facilityId} value={f.facilityId}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Full name <span className="text-[#CC0000]">*</span>
                </label>
                <input
                  type="text"
                  maxLength={FIELD_LIMITS.fullNameMax}
                  value={profileForm.fullName}
                  onChange={(e) => {
                    setProfileForm({ ...profileForm, fullName: e.target.value });
                    if (profileErrors.fullName) {
                      setProfileErrors((prev) => ({ ...prev, fullName: '' }));
                    }
                  }}
                  aria-invalid={Boolean(profileErrors.fullName)}
                  className={`w-full border rounded-full px-3.5 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#1C75B4] ${
                    profileErrors.fullName ? 'border-[#CC0000]' : 'border-slate-200'
                  }`}
                />
                {profileErrors.fullName && (
                  <p className="text-[11px] font-semibold text-[#CC0000] mt-1 px-2">
                    {profileErrors.fullName}
                  </p>
                )}
              </div>

              <div>
                <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-700 mb-1">
                  <span>Position</span>
                  <Lock className="w-3 h-3 text-slate-400" aria-hidden="true" />
                </label>
                <input
                  type="text"
                  disabled
                  value={currentUser.position}
                  title="Position is fixed once assigned during onboarding"
                  className="w-full bg-slate-100 border border-slate-200 rounded-full px-3.5 py-2 text-xs text-slate-500 cursor-not-allowed"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  PRC license no.
                </label>
                <input
                  type="text"
                  maxLength={FIELD_LIMITS.prcLicenseMax}
                  placeholder="Optional (4–30 chars)"
                  value={profileForm.prcLicense}
                  onChange={(e) => {
                    setProfileForm({
                      ...profileForm,
                      prcLicense: e.target.value.replace(/[^A-Za-z0-9\-\s]/g, ''),
                    });
                    if (profileErrors.prcLicense) {
                      setProfileErrors((prev) => ({ ...prev, prcLicense: '' }));
                    }
                  }}
                  aria-invalid={Boolean(profileErrors.prcLicense)}
                  className={`w-full border rounded-full px-3.5 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#1C75B4] ${
                    profileErrors.prcLicense ? 'border-[#CC0000]' : 'border-slate-200'
                  }`}
                />
                {profileErrors.prcLicense && (
                  <p className="text-[11px] font-semibold text-[#CC0000] mt-1 px-2">
                    {profileErrors.prcLicense}
                  </p>
                )}
              </div>

              <div>
                <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-700 mb-1">
                  <span>Work email</span>
                  <Lock className="w-3 h-3 text-slate-400" aria-hidden="true" />
                </label>
                <input
                  type="email"
                  disabled
                  value={currentUser.email}
                  className="w-full bg-slate-100 border border-slate-200 rounded-full px-3.5 py-2 text-xs text-slate-500 cursor-not-allowed"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Mobile number
                </label>
                <input
                  type="tel"
                  maxLength={FIELD_LIMITS.phoneMax}
                  placeholder="09XX XXX XXXX"
                  value={profileForm.phone}
                  onChange={(e) => {
                    setProfileForm({
                      ...profileForm,
                      phone: sanitizePhoneInput(e.target.value),
                    });
                    if (profileErrors.phone) {
                      setProfileErrors((prev) => ({ ...prev, phone: '' }));
                    }
                  }}
                  aria-invalid={Boolean(profileErrors.phone)}
                  className={`w-full border rounded-full px-3.5 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#1C75B4] ${
                    profileErrors.phone ? 'border-[#CC0000]' : 'border-slate-200'
                  }`}
                />
                {profileErrors.phone && (
                  <p className="text-[11px] font-semibold text-[#CC0000] mt-1 px-2">
                    {profileErrors.phone}
                  </p>
                )}
              </div>

              <div>
                <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-700 mb-1">
                  <span>Facility</span>
                  <Lock className="w-3 h-3 text-slate-400" aria-hidden="true" />
                </label>
                <input
                  type="text"
                  disabled
                  value={currentUser.facilityName}
                  className="w-full bg-slate-100 border border-slate-200 rounded-full px-3.5 py-2 text-xs text-slate-500 cursor-not-allowed"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-700 mb-1">
                  <span>Assigned roles</span>
                  <Lock className="w-3 h-3 text-slate-400" aria-hidden="true" />
                </label>
                <div
                  title="Assigned roles are updated by your Facility Administrator or Unit head"
                  className="w-full bg-slate-100 border border-slate-200 rounded-2xl px-3.5 py-2 text-xs text-slate-600 cursor-not-allowed flex flex-wrap gap-1.5"
                >
                  {orderedAssignedRoles.map((r) => (
                    <span
                      key={r}
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                        r === 'Facility admin'
                          ? 'bg-[#FEE2E2] text-[#DC2626]'
                          : r.startsWith('Unit head')
                          ? 'bg-[#F3E8FF] text-[#7E22CE]'
                          : r === 'Referral coordinator'
                          ? 'bg-[#DBEAFE] text-[#1D4ED8]'
                          : 'bg-white text-slate-700 border border-slate-200'
                      }`}
                    >
                      {r}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2.5 mt-5">
              <span className="text-[11px] text-slate-400">
                Position, assigned roles, work email, and facility are locked and managed by your administrator.
              </span>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setProfileForm({
                      fullName: currentUser.fullName,
                      prcLicense: currentUser.prcLicense || '',
                      phone: currentUser.phone || '',
                    });
                    setProfileErrors({});
                  }}
                  className="border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-semibold px-4 py-2 rounded-full transition cursor-pointer"
                >
                  Reset
                </button>
                <button
                  type="button"
                  disabled={savingProfile}
                  onClick={handleSaveProfileClick}
                  className="bg-[#CC0000] hover:bg-[#B30000] disabled:opacity-60 text-white text-xs font-bold px-4 py-2 rounded-full transition cursor-pointer"
                >
                  {savingProfile ? 'Saving...' : 'Save changes'}
                </button>
              </div>
            </div>
          </div>

          {/* Facility Details Card */}
          {settingsSection === 'facility' && myFacility && (
            <div className="bg-white rounded-2xl p-6 border border-slate-200/60 shadow-2xs space-y-4">
              <SectionTitle
                title="Facility details"
                rightContent={
                  !isAdmin ? (
                    <span className="text-[11px] font-medium text-slate-400">
                      Read-only (Facility admin required to edit)
                    </span>
                  ) : undefined
                }
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Facility name <span className="text-[#CC0000]">*</span>
                  </label>
                  <input
                    type="text"
                    disabled={!isAdmin}
                    maxLength={FIELD_LIMITS.facilityNameMax}
                    value={facForm.name}
                    onChange={(e) => {
                      setFacForm({ ...facForm, name: e.target.value });
                      setFacErrors((p) => ({ ...p, name: '' }));
                    }}
                    className={`w-full border rounded-full px-3.5 py-2 text-xs ${
                      !isAdmin
                        ? 'bg-slate-100 border-slate-200 text-slate-500 cursor-not-allowed'
                        : facErrors.name
                        ? 'border-[#CC0000]'
                        : 'border-slate-200'
                    }`}
                  />
                  {facErrors.name && (
                    <p className="text-[11px] font-semibold text-[#CC0000] mt-1 px-2">
                      {facErrors.name}
                    </p>
                  )}
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Intake status
                  </label>
                  <select
                    disabled={!isAdmin}
                    value={facForm.intakeStatus}
                    onChange={(e) =>
                      setFacForm({
                        ...facForm,
                        intakeStatus: e.target.value as typeof facForm.intakeStatus,
                      })
                    }
                    className={`w-full border border-slate-200 rounded-full px-3.5 py-2 text-xs ${
                      !isAdmin ? 'bg-slate-100 text-slate-500 cursor-not-allowed' : ''
                    }`}
                  >
                    {ALLOWED_INTAKE_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Address <span className="text-[#CC0000]">*</span>
                  </label>
                  <input
                    type="text"
                    disabled={!isAdmin}
                    maxLength={FIELD_LIMITS.facilityAddressMax}
                    value={facForm.address}
                    onChange={(e) => {
                      setFacForm({ ...facForm, address: e.target.value });
                      setFacErrors((p) => ({ ...p, address: '' }));
                    }}
                    className={`w-full border rounded-full px-3.5 py-2 text-xs ${
                      !isAdmin
                        ? 'bg-slate-100 border-slate-200 text-slate-500 cursor-not-allowed'
                        : facErrors.address
                        ? 'border-[#CC0000]'
                        : 'border-slate-200'
                    }`}
                  />
                  {facErrors.address && (
                    <p className="text-[11px] font-semibold text-[#CC0000] mt-1 px-2">
                      {facErrors.address}
                    </p>
                  )}
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Contact number
                  </label>
                  <input
                    type="tel"
                    disabled={!isAdmin}
                    maxLength={FIELD_LIMITS.facilityContactMax}
                    value={facForm.contactNo}
                    onChange={(e) => {
                      setFacForm({
                        ...facForm,
                        contactNo: sanitizePhoneInput(e.target.value).slice(
                          0,
                          FIELD_LIMITS.facilityContactMax
                        ),
                      });
                      setFacErrors((p) => ({ ...p, contactNo: '' }));
                    }}
                    className={`w-full border rounded-full px-3.5 py-2 text-xs ${
                      !isAdmin
                        ? 'bg-slate-100 border-slate-200 text-slate-500 cursor-not-allowed'
                        : facErrors.contactNo
                        ? 'border-[#CC0000]'
                        : 'border-slate-200'
                    }`}
                  />
                  {facErrors.contactNo && (
                    <p className="text-[11px] font-semibold text-[#CC0000] mt-1 px-2">
                      {facErrors.contactNo}
                    </p>
                  )}
                </div>
              </div>
              {isAdmin && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={savingFac}
                    onClick={handleSaveFacilityClick}
                    className="bg-[#CC0000] hover:bg-[#B30000] disabled:opacity-60 text-white text-xs font-bold px-4 py-2 rounded-full cursor-pointer"
                  >
                    {savingFac ? 'Saving...' : 'Save facility details'}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Bottom 2 Cards: Security & Notification preferences */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Security */}
            <div className="bg-white rounded-2xl p-5 border border-slate-200/60 shadow-2xs flex flex-col justify-between">
              <div>
                <SectionTitle title="Security" className="mb-3.5" />
                <div className="text-[11px] font-semibold text-slate-700 mb-1">
                  Authentication method
                </div>
                <div className="bg-slate-100 text-slate-600 text-xs px-3.5 py-2 rounded-full">
                  {authMethodLabel}
                </div>
              </div>

              <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-bold text-slate-900">Two-step verification</div>
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    Require verification prompt on sensitive referral exports
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const next = !twoStep;
                    setTwoStep(next);
                    await onSaveProfile({
                      fullName: currentUser.fullName,
                      prcLicense: currentUser.prcLicense || '',
                      phone: currentUser.phone || '',
                      twoStepEnabled: next,
                      notifPrefs,
                    });
                  }}
                  className={`w-10 h-5 rounded-full transition p-0.5 shrink-0 cursor-pointer ${
                    twoStep ? 'bg-[#1C75B4]' : 'bg-slate-300'
                  }`}
                >
                  <div
                    className={`w-4 h-4 rounded-full bg-white transition-transform ${
                      twoStep ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            </div>

            {/* Notification preferences */}
            <div className="bg-white rounded-2xl p-5 border border-slate-200/60 shadow-2xs">
              <SectionTitle title="Notification preferences" className="mb-3.5" />
              <div className="divide-y divide-slate-100">
                {[
                  {
                    key: 'incoming' as const,
                    title: 'New incoming referral',
                    sub: 'When another facility refers a patient to you',
                  },
                  {
                    key: 'statusUpdates' as const,
                    title: 'Referral status updates',
                    sub: 'Accepted, picked up, arrived',
                  },
                  {
                    key: 'messages' as const,
                    title: 'New messages',
                    sub: 'From facilities you are working with',
                  },
                  {
                    key: 'backReferrals' as const,
                    title: 'Back-referrals',
                    sub: 'When one is received or due to send',
                  },
                ].map((pref) => (
                  <div
                    key={pref.key}
                    className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                  >
                    <div>
                      <div className="text-xs font-bold text-slate-900">{pref.title}</div>
                      <div className="text-[10px] text-slate-500">{pref.sub}</div>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        const updated = { ...notifPrefs, [pref.key]: !notifPrefs[pref.key] };
                        setNotifPrefs(updated);
                        await onSaveProfile({
                          fullName: currentUser.fullName,
                          prcLicense: currentUser.prcLicense || '',
                          phone: currentUser.phone || '',
                          twoStepEnabled: twoStep,
                          notifPrefs: updated,
                        });
                      }}
                      className={`w-10 h-5 rounded-full transition p-0.5 shrink-0 cursor-pointer ${
                        notifPrefs[pref.key] ? 'bg-[#1C75B4]' : 'bg-slate-300'
                      }`}
                    >
                      <div
                        className={`w-4 h-4 rounded-full bg-white transition-transform ${
                          notifPrefs[pref.key] ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      <PrivacyPolicyModal open={policyModalOpen} onClose={() => setPolicyModalOpen(false)} />
    </div>
  );
};
