import React, { useState } from 'react';
import { Ambulance, Building2, CornerUpLeft, FilePlus2, Plus, Search } from 'lucide-react';
import { SectionTitle, StatusBadge } from './RushBrand.tsx';
import {
  formatRelativeTime,
  mapUrgencyToUi,
  type Facility,
  type ReferralRecord,
  type UserProfile,
} from '../types/rush.ts';

interface DashboardViewProps {
  currentUser: UserProfile;
  facilities: Facility[];
  referrals: ReferralRecord[];
  notificationButton: React.ReactNode;
  onNewReferral: () => void;
  onViewAllReferrals: () => void;
  onOpenDirectory: () => void;
  onTrackReferral: (referralId: number) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  currentUser,
  facilities,
  referrals,
  notificationButton,
  onNewReferral,
  onViewAllReferrals,
  onOpenDirectory,
  onTrackReferral,
}) => {
  const [dashSearch, setDashSearch] = useState('');
  const [dashDirection, setDashDirection] = useState<'sent' | 'incoming'>('sent');

  const sentReferrals = referrals.filter(
    (r) => r.originFacilityId === currentUser.facilityId && r.currentStatus !== 'Draft'
  );
  const incomingReferrals = referrals.filter(
    (r) => r.destinationFacilityId === currentUser.facilityId && r.currentStatus !== 'Draft'
  );

  const activeDirectionList =
    dashDirection === 'sent'
      ? sentReferrals.length > 0
        ? sentReferrals
        : referrals
      : incomingReferrals.length > 0
      ? incomingReferrals
      : referrals;

  // When searching, search across all non-draft referrals so patients/IDs in either Sent or Incoming are always found
  const searchPool = dashSearch.trim()
    ? referrals.filter((r) => r.currentStatus !== 'Draft')
    : activeDirectionList;

  const displayedList = searchPool
    .filter((r) => {
      if (!dashSearch.trim()) return true;
      const q = dashSearch.trim().toLowerCase();
      const firstLast = r.patient
        ? `${r.patient.firstName} ${r.patient.lastName}`.toLowerCase()
        : '';
      return (
        r.patientName.toLowerCase().includes(q) ||
        r.patientFullName.toLowerCase().includes(q) ||
        firstLast.includes(q) ||
        r.referralCode.toLowerCase().includes(q)
      );
    })
    .slice(0, 6);

  const activeSentCount = referrals.filter(
    (r) =>
      r.originFacilityId === currentUser.facilityId &&
      !['Completed', 'Cancelled', 'Declined', 'Draft'].includes(r.currentStatus)
  ).length;

  const incomingWaitingCount = referrals.filter(
    (r) =>
      (r.destinationFacilityId === currentUser.facilityId || currentUser.facilityId === 5) &&
      ['Awaiting response', 'Pending'].includes(r.currentStatus)
  ).length;

  const enRouteCount = referrals.filter((r) =>
    ['In transit', 'In Progress'].includes(r.currentStatus)
  ).length;

  const backReferralsToActCount = referrals.filter(
    (r) =>
      r.currentStatus === 'Arrived' ||
      (r.backReferral && (r.backReferral.reportStatus === 'Draft' || r.backReferral.phcAcknowledged === 'Pending'))
  ).length;

  const receivingFacilities = facilities
    .filter((f) => f.type !== 'PHC')
    .slice(0, 3);

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  return (
    <div className="space-y-5">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            {greeting}, {currentUser.fullName}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {currentUser.facilityName} · today&apos;s referral activity
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative hidden sm:block">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              maxLength={80}
              value={dashSearch}
              onChange={(e) => setDashSearch(e.target.value)}
              placeholder="Search patient or referral ID"
              className="bg-white border border-slate-200/80 rounded-full pl-9 pr-4 py-2 text-xs text-slate-700 placeholder:text-slate-400 w-56 focus:outline-none focus:ring-2 focus:ring-[#1C75B4]"
            />
          </div>

          {notificationButton}

          <button
            type="button"
            onClick={onNewReferral}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 bg-[#CC0000] hover:bg-[#B30000] text-white text-xs font-bold px-4 py-2.5 sm:py-2 rounded-full shadow-xs transition whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New referral</span>
          </button>
        </div>
      </div>

      {/* 4 KPI Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white rounded-2xl p-4 border border-slate-200/60 shadow-2xs">
          <div className="w-8 h-8 rounded-lg bg-blue-50 text-[#1C75B4] flex items-center justify-center mb-3">
            <FilePlus2 className="w-4 h-4" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 tabular-nums">
            {activeSentCount || sentReferrals.length}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">Sent referrals, active</div>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-slate-200/60 shadow-2xs">
          <div className="w-8 h-8 rounded-lg bg-orange-50 text-orange-600 flex items-center justify-center mb-3">
            <Building2 className="w-4 h-4" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 tabular-nums">
            {incomingWaitingCount}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">Incoming, waiting</div>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-slate-200/60 shadow-2xs">
          <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center mb-3">
            <Ambulance className="w-4 h-4" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 tabular-nums">
            {enRouteCount}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">Patients en route</div>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-slate-200/60 shadow-2xs">
          <div className="w-8 h-8 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center mb-3">
            <CornerUpLeft className="w-4 h-4" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 tabular-nums">
            {backReferralsToActCount}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">Back-referrals to act on</div>
        </div>
      </div>

      {/* Main 2-Column Content */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Recent Referrals */}
        <div className="lg:col-span-8 bg-white rounded-2xl p-5 border border-slate-200/60 shadow-2xs">
          <SectionTitle
            title="Recent referrals"
            rightContent={
              <button
                type="button"
                onClick={onViewAllReferrals}
                className="text-xs font-semibold text-[#1C75B4] hover:underline cursor-pointer"
              >
                View all
              </button>
            }
          />

          <div className="flex items-center gap-2 mt-3 mb-4">
            <button
              type="button"
              onClick={() => setDashDirection('sent')}
              className={`px-3.5 py-1 rounded-full text-xs font-semibold transition cursor-pointer ${
                dashDirection === 'sent'
                  ? 'bg-[#1C75B4] text-white'
                  : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              Sent ({sentReferrals.length})
            </button>
            <button
              type="button"
              onClick={() => setDashDirection('incoming')}
              className={`px-3.5 py-1 rounded-full text-xs font-semibold transition cursor-pointer ${
                dashDirection === 'incoming'
                  ? 'bg-[#1C75B4] text-white'
                  : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              Incoming ({incomingReferrals.length})
            </button>
          </div>

          {displayedList.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              No matching referrals found.
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden sm:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-100 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                      <th className="py-2.5 pr-3">Referral ID</th>
                      <th className="py-2.5 px-3">Patient</th>
                      <th className="py-2.5 px-3">Urgency</th>
                      <th className="py-2.5 px-3">
                        {dashDirection === 'sent' ? 'Receiving facility' : 'Origin facility'}
                      </th>
                      <th className="py-2.5 pl-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {displayedList.map((row) => (
                      <tr
                        key={row.referralId}
                        onClick={() => onTrackReferral(row.referralId)}
                        className="hover:bg-slate-50/80 transition cursor-pointer"
                      >
                        <td className="py-3.5 pr-3 font-bold text-[#1C75B4] font-mono-tabular">
                          {row.referralCode}
                        </td>
                        <td className="py-3.5 px-3 font-medium text-slate-800">
                          {row.patientName}
                        </td>
                        <td className="py-3.5 px-3">
                          <StatusBadge label={mapUrgencyToUi(row.urgencyLevel)} />
                        </td>
                        <td className="py-3.5 px-3 text-slate-600">
                          {dashDirection === 'sent'
                            ? row.destinationFacilityName
                            : row.originFacilityName}
                        </td>
                        <td className="py-3.5 pl-3">
                          <StatusBadge label={row.currentStatus} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile Stacked Cards */}
              <div className="sm:hidden divide-y divide-slate-100">
                {displayedList.slice(0, 4).map((row) => (
                  <div
                    key={row.referralId}
                    onClick={() => onTrackReferral(row.referralId)}
                    className="py-3 flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div>
                      <div className="text-xs font-bold text-[#1C75B4] font-mono-tabular">
                        {row.referralCode}
                      </div>
                      <div className="text-xs font-bold text-slate-900 mt-0.5">
                        {row.patientName}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {dashDirection === 'sent'
                          ? row.destinationFacilityName
                          : row.originFacilityName}{' '}
                        · {formatRelativeTime(row.updatedAt)}
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1.5">
                      <StatusBadge label={mapUrgencyToUi(row.urgencyLevel)} />
                      <StatusBadge label={row.currentStatus} />
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        {/* Right: Service Availability */}
        <div className="lg:col-span-4 bg-white rounded-2xl p-5 border border-slate-200/60 shadow-2xs">
          <SectionTitle
            title="Service availability"
            rightContent={
              <button
                type="button"
                onClick={onOpenDirectory}
                className="text-xs font-semibold text-[#1C75B4] hover:underline cursor-pointer"
              >
                Directory
              </button>
            }
          />

          <div className="mt-4 divide-y divide-slate-100">
            {receivingFacilities.map((fac) => (
              <div key={fac.facilityId} className="py-3.5 first:pt-1 last:pb-1">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-slate-900">{fac.name}</span>
                  <span className="text-[11px] text-slate-400 tabular-nums">
                    {Number(fac.distanceKm)} km
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {fac.services.slice(0, 3).map((srv) => (
                    <StatusBadge
                      key={srv.serviceId}
                      label={`${srv.serviceName} · ${srv.availabilityStatus}`}
                      variant={srv.availabilityStatus}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
