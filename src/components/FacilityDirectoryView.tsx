import React, { useEffect, useState } from 'react';
import { Building2, ChevronDown, MapPin, Phone, Mail, Search, X, BedDouble } from 'lucide-react';
import { SectionTitle, StatusBadge } from './RushBrand.tsx';
import { formatRelativeTime, type Facility, type UserProfile } from '../types/rush.ts';

interface FacilityDirectoryViewProps {
  currentUser: UserProfile;
  facilities: Facility[];
  notificationButton: React.ReactNode;
  onReferToFacility: (facilityId: number) => void;
  onSaveFacilityServices: (
    facilityId: number,
    services: Array<{ serviceName: string; availabilityStatus: 'Available' | 'Limited' | 'Unavailable' }>
  ) => Promise<void>;
}

const DEFAULT_SERVICE_NAMES = ['Emergency room', 'ICU', 'OB-GYN', 'Pediatrics', 'Laboratory'];

export const FacilityDirectoryView: React.FC<FacilityDirectoryViewProps> = ({
  currentUser,
  facilities,
  notificationButton,
  onReferToFacility,
  onSaveFacilityServices,
}) => {
  const [dirSubTab, setDirSubTab] = useState<'all' | 'ours'>('all');
  const [dirSearch, setDirSearch] = useState('');
  const [dirServiceFilter, setDirServiceFilter] = useState('All services');
  const [dirDistanceFilter, setDirDistanceFilter] = useState('Within 25 km');
  const [dirStatusFilter, setDirStatusFilter] = useState('Any status');
  const [selectedDetailFacility, setSelectedDetailFacility] = useState<Facility | null>(null);
  const [selectedMapFacility, setSelectedMapFacility] = useState<Facility | null>(null);
  const [savingServices, setSavingServices] = useState(false);

  const myFacility =
    facilities.find((f) => f.facilityId === currentUser.facilityId) || facilities[0];

  const [editableServices, setEditableServices] = useState<
    Array<{ serviceName: string; availabilityStatus: 'Available' | 'Limited' | 'Unavailable' }>
  >([]);

  useEffect(() => {
    if (!myFacility) return;
    if (myFacility.services.length > 0) {
      setEditableServices(
        myFacility.services.map((s) => ({
          serviceName: s.serviceName,
          availabilityStatus: s.availabilityStatus,
        }))
      );
    } else {
      setEditableServices(
        DEFAULT_SERVICE_NAMES.map((name) => ({
          serviceName: name,
          availabilityStatus: 'Available',
        }))
      );
    }
  }, [myFacility?.facilityId, myFacility?.services]);

  const maxDistance =
    dirDistanceFilter === 'Within 10 km'
      ? 10
      : dirDistanceFilter === 'Within 25 km'
      ? 25
      : 100;

  const filteredFacilities = facilities.filter((f) => {
    if (dirSubTab === 'ours') {
      return f.facilityId === currentUser.facilityId;
    }
    if (f.type === 'PHC' && dirSearch.trim() === '' && dirStatusFilter === 'Any status') {
      // Prioritize receiving hospitals in default All Facilities listing, or show all if searching
      return true;
    }
    const q = dirSearch.toLowerCase();
    const matchesSearch =
      !q ||
      f.name.toLowerCase().includes(q) ||
      f.address.toLowerCase().includes(q) ||
      f.level.toLowerCase().includes(q);
    const matchesStatus =
      dirStatusFilter === 'Any status' || f.intakeStatus === dirStatusFilter;
    const matchesDistance = Number(f.distanceKm) <= maxDistance;
    const matchesService =
      dirServiceFilter === 'All services' ||
      f.services.some(
        (s) =>
          s.serviceName.toLowerCase().includes(dirServiceFilter.toLowerCase()) &&
          s.availabilityStatus !== 'Unavailable'
      );
    return matchesSearch && matchesStatus && matchesDistance && matchesService;
  });

  // Sort receiving hospitals first
  const sortedFacilities = [...filteredFacilities].sort((a, b) => {
    if (a.type !== b.type) return a.type === 'Specialized Hospital' ? -1 : 1;
    return Number(a.distanceKm) - Number(b.distanceKm);
  });

  const handleSaveServices = async () => {
    if (!myFacility) return;
    setSavingServices(true);
    try {
      await onSaveFacilityServices(myFacility.facilityId, editableServices);
    } finally {
      setSavingServices(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            Facility directory
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Services offered by each facility and their current availability
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <span className="bg-[#DCFCE7] text-[#15803D] text-[11px] font-semibold px-3 py-1.5 rounded-full">
            Updated {myFacility ? formatRelativeTime(myFacility.lastUpdated) : 'just now'}
          </span>
          {notificationButton}
        </div>
      </div>

      {/* Sub-pills */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setDirSubTab('all')}
          className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer ${
            dirSubTab === 'all'
              ? 'bg-[#1C75B4] text-white'
              : 'bg-white border border-slate-200 text-slate-600'
          }`}
        >
          All facilities ({facilities.length})
        </button>
        <button
          type="button"
          onClick={() => setDirSubTab('ours')}
          className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer ${
            dirSubTab === 'ours'
              ? 'bg-[#1C75B4] text-white'
              : 'bg-white border border-slate-200 text-slate-600'
          }`}
        >
          Our facility&apos;s services
        </button>
      </div>

      {/* Filter Bar Card */}
      <div className="bg-white rounded-2xl p-4 border border-slate-200/60 shadow-2xs grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
        <div className="lg:col-span-5 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            maxLength={80}
            value={dirSearch}
            onChange={(e) => setDirSearch(e.target.value)}
            placeholder="Search facility name or location"
            className="w-full border border-slate-200 rounded-full pl-10 pr-4 py-2 text-xs text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1C75B4]"
          />
        </div>

        <div className="grid grid-cols-3 lg:col-span-7 gap-2.5">
          <div>
            <label className="hidden sm:block text-[11px] font-semibold text-slate-700 mb-1">
              Service
            </label>
            <div className="relative">
              <select
                value={dirServiceFilter}
                onChange={(e) => setDirServiceFilter(e.target.value)}
                className="w-full appearance-none bg-white border border-slate-200 rounded-full px-3.5 py-2 pr-8 text-xs text-slate-700 focus:outline-none"
              >
                <option>All services</option>
                <option>ER</option>
                <option>ICU</option>
                <option>Cardiology</option>
                <option>OB-GYN</option>
                <option>Pediatrics</option>
                <option>Surgery</option>
                <option>Dialysis</option>
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>

          <div>
            <label className="hidden sm:block text-[11px] font-semibold text-slate-700 mb-1">
              Distance
            </label>
            <div className="relative">
              <select
                value={dirDistanceFilter}
                onChange={(e) => setDirDistanceFilter(e.target.value)}
                className="w-full appearance-none bg-white border border-slate-200 rounded-full px-3.5 py-2 pr-8 text-xs text-slate-700 focus:outline-none"
              >
                <option>Within 25 km</option>
                <option>Within 10 km</option>
                <option>Within 50 km</option>
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>

          <div>
            <label className="hidden sm:block text-[11px] font-semibold text-slate-700 mb-1">
              Service status
            </label>
            <div className="relative">
              <select
                value={dirStatusFilter}
                onChange={(e) => setDirStatusFilter(e.target.value)}
                className="w-full appearance-none bg-white border border-slate-200 rounded-full px-3.5 py-2 pr-8 text-xs text-slate-700 focus:outline-none"
              >
                <option>Any status</option>
                <option>Accepting referrals</option>
                <option>Limited intake</option>
                <option>Not accepting</option>
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>
        </div>
      </div>

      {/* 2-Column Directory Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Facility Cards */}
        <div className="lg:col-span-8 space-y-3.5">
          {sortedFacilities.length === 0 ? (
            <div className="bg-white rounded-2xl p-8 border border-slate-200/60 text-center text-xs text-slate-500">
              No facilities match your current filter criteria.
            </div>
          ) : (
            sortedFacilities.map((fac) => (
              <div
                key={fac.facilityId}
                className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/60 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="flex items-start gap-3.5 flex-1">
                  <div className="hidden sm:flex w-10 h-10 rounded-xl bg-blue-50 text-[#1C75B4] items-center justify-center shrink-0 mt-0.5">
                    <Building2 className="w-5 h-5" />
                  </div>
                  <div className="flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-slate-900">{fac.name}</h3>
                      <StatusBadge label={fac.intakeStatus} />
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                      {fac.level} · <span className="tabular-nums">{Number(fac.distanceKm)} km</span> ·{' '}
                      {fac.address}
                    </p>
                    <div className="flex flex-wrap gap-1.5 mt-3">
                      {fac.services.length > 0 ? (
                        fac.services.map((srv) => (
                          <StatusBadge
                            key={srv.serviceId}
                            label={`${srv.serviceName} · ${srv.availabilityStatus}`}
                            variant={srv.availabilityStatus}
                          />
                        ))
                      ) : (
                        <span className="text-[11px] text-slate-400">
                          Primary healthcare unit · General outpatient intake
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex sm:flex-col gap-2 shrink-0 sm:w-28">
                  <button
                    type="button"
                    disabled={fac.facilityId === currentUser.facilityId}
                    onClick={() => onReferToFacility(fac.facilityId)}
                    className="flex-1 bg-[#CC0000] hover:bg-[#B30000] disabled:opacity-40 text-white text-xs font-bold py-2 px-4 rounded-full text-center transition cursor-pointer"
                  >
                    {fac.facilityId === currentUser.facilityId ? 'Your facility' : 'Refer here'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedDetailFacility(fac)}
                    className="flex-1 bg-white hover:bg-slate-50 text-[#1C75B4] border border-[#1C75B4]/40 text-xs font-semibold py-1.5 px-4 rounded-full text-center transition cursor-pointer"
                  >
                    Details
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Right Column: Our Facility's Services + Map View */}
        <div className="lg:col-span-4 space-y-5">
          {/* Our facility's services */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200/60 shadow-2xs">
            <SectionTitle
              title={`Our facility's services`}
              rightContent={
                <span className="text-[11px] font-semibold text-[#1C75B4]">
                  {myFacility?.name}
                </span>
              }
            />

            <div className="mt-4 space-y-3.5">
              {editableServices.map((srv, idx) => (
                <div key={srv.serviceName}>
                  <div className="text-xs font-bold text-slate-800 mb-1.5">
                    {srv.serviceName}
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['Available', 'Limited', 'Unavailable'] as const).map((opt) => {
                      const active = srv.availabilityStatus === opt;
                      const activeStyles =
                        opt === 'Available'
                          ? 'bg-[#DCFCE7] text-[#15803D] border-[#15803D]'
                          : opt === 'Limited'
                          ? 'bg-[#FEF3C7] text-[#B45309] border-[#B45309]'
                          : 'bg-[#FEE2E2] text-[#DC2626] border-[#DC2626]';
                      return (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => {
                            const updated = [...editableServices];
                            updated[idx] = { ...updated[idx], availabilityStatus: opt };
                            setEditableServices(updated);
                          }}
                          className={`py-1 px-2 rounded-full text-[11px] font-semibold border transition cursor-pointer ${
                            active
                              ? activeStyles
                              : 'bg-slate-50 text-slate-500 border-transparent hover:bg-slate-100'
                          }`}
                        >
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <button
              type="button"
              disabled={savingServices}
              onClick={handleSaveServices}
              className="w-full mt-5 bg-[#CC0000] hover:bg-[#B30000] disabled:opacity-60 text-white text-xs font-bold py-2.5 rounded-full transition cursor-pointer"
            >
              {savingServices ? 'Saving...' : 'Save changes'}
            </button>
          </div>

          {/* Interactive Map view */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200/60 shadow-2xs">
            <SectionTitle title="Map view" className="mb-3" />
            <div className="relative h-52 rounded-xl bg-[#DCE7F7] overflow-hidden border border-slate-200/60">
              <div className="absolute inset-0 grid grid-cols-3 grid-rows-3 gap-2 p-2 opacity-60">
                <div className="bg-[#CFE0F5] rounded-md" />
                <div className="bg-[#CFE0F5] rounded-md" />
                <div className="bg-[#CFE0F5] rounded-md" />
                <div className="bg-[#CFE0F5] rounded-md" />
                <div className="bg-[#CFE0F5] rounded-md" />
                <div className="bg-[#CFE0F5] rounded-md" />
                <div className="bg-[#CFE0F5] rounded-md" />
                <div className="bg-[#CFE0F5] rounded-md" />
                <div className="bg-[#CFE0F5] rounded-md" />
              </div>
              <span className="relative z-10 inline-flex items-center gap-1.5 bg-white text-[#1C75B4] text-[11px] font-semibold px-3 py-1 rounded-full shadow-xs m-2.5">
                <MapPin className="w-3 h-3" />
                {sortedFacilities.length} facilities in network
              </span>

              {sortedFacilities.map((fac) => {
                const isSelected = selectedMapFacility?.facilityId === fac.facilityId;
                const isMine = fac.facilityId === currentUser.facilityId;
                return (
                  <button
                    key={fac.facilityId}
                    type="button"
                    onClick={() => setSelectedMapFacility(fac)}
                    style={{ left: `${fac.mapX}%`, top: `${fac.mapY}%` }}
                    title={`${fac.name} (${fac.intakeStatus})`}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 transition cursor-pointer ${
                      isSelected ? 'scale-125 z-20' : 'hover:scale-110 z-10'
                    } ${isMine ? 'text-[#CC0000]' : 'text-[#1C75B4]'}`}
                  >
                    <MapPin className="w-6 h-6 fill-white drop-shadow-xs" />
                  </button>
                );
              })}
            </div>

            {selectedMapFacility && (
              <div className="mt-3 p-3 rounded-xl bg-[#F4F8FE] border border-slate-200/70 flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-slate-900">
                    {selectedMapFacility.name}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {selectedMapFacility.level} · {Number(selectedMapFacility.distanceKm)} km ·{' '}
                    {selectedMapFacility.intakeStatus}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedDetailFacility(selectedMapFacility)}
                  className="text-xs font-semibold text-[#1C75B4] hover:underline shrink-0 cursor-pointer"
                >
                  Inspect
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Facility Details Modal */}
      {selectedDetailFacility && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-xl border border-slate-200 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  {selectedDetailFacility.name}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {selectedDetailFacility.type} · {selectedDetailFacility.level} ·{' '}
                  {Number(selectedDetailFacility.distanceKm)} km away
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDetailFacility(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
              <StatusBadge label={selectedDetailFacility.intakeStatus} />
              <span className="inline-flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-[#1C75B4]" />
                {selectedDetailFacility.address}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs bg-[#F8FAFC] p-3.5 rounded-xl border border-slate-200/70">
              <div className="flex items-center gap-2">
                <Phone className="w-3.5 h-3.5 text-[#1C75B4]" />
                <span>{selectedDetailFacility.contactNo || 'Not listed'}</span>
              </div>
              <div className="flex items-center gap-2 truncate">
                <Mail className="w-3.5 h-3.5 text-[#1C75B4] shrink-0" />
                <span className="truncate">{selectedDetailFacility.email || 'Not listed'}</span>
              </div>
            </div>

            {selectedDetailFacility.beds.length > 0 && (
              <div>
                <div className="text-xs font-bold text-slate-800 mb-2 flex items-center gap-1.5">
                  <BedDouble className="w-3.5 h-3.5 text-[#1C75B4]" />
                  <span>Reported Bed Availability</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {selectedDetailFacility.beds.map((b) => (
                    <div
                      key={b.bedId}
                      className="p-2.5 rounded-xl border border-slate-200/80 bg-white"
                    >
                      <div className="text-[10px] text-slate-500">{b.bedType}</div>
                      <div className="text-sm font-bold text-slate-900 tabular-nums mt-0.5">
                        {b.availableBeds} {b.availableBeds === 1 ? 'bed' : 'beds'}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {selectedDetailFacility.specialties.length > 0 && (
              <div>
                <div className="text-xs font-bold text-slate-800 mb-1.5">
                  Available Specialties
                </div>
                <div className="text-xs text-slate-600">
                  {selectedDetailFacility.specialties.map((s) => s.specialtyName).join(' · ')}
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSelectedDetailFacility(null)}
                className="px-4 py-2 rounded-full border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Close
              </button>
              {selectedDetailFacility.facilityId !== currentUser.facilityId && (
                <button
                  type="button"
                  onClick={() => {
                    const id = selectedDetailFacility.facilityId;
                    setSelectedDetailFacility(null);
                    onReferToFacility(id);
                  }}
                  className="px-4 py-2 rounded-full bg-[#CC0000] hover:bg-[#B30000] text-white text-xs font-bold cursor-pointer"
                >
                  Refer patient here
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
