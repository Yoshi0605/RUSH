import React, { useEffect, useRef, useState } from 'react';
import {
  Ambulance,
  Check,
  MapPin,
  Maximize2,
  Minimize2,
  Phone,
  Send,
  X,
} from 'lucide-react';
import { SectionTitle, StatusBadge } from './RushBrand.tsx';
import { FIELD_LIMITS } from '../lib/validation.ts';
import {
  formatClockTime,
  mapUrgencyToUi,
  type Facility,
  type ReferralRecord,
  type UserProfile,
} from '../types/rush.ts';

interface TrackingViewProps {
  currentUser: UserProfile;
  facilities: Facility[];
  referrals: ReferralRecord[];
  selectedReferralId: number | null;
  onSelectReferral: (referralId: number) => void;
  notificationButton: React.ReactNode;
  onAdvanceTransport: (
    referralId: number,
    payload: {
      stage: 'dispatched' | 'picked_up' | 'in_transit' | 'arrived';
      vehiclePlate?: string;
      driverName?: string;
      etaMinutes?: number;
      distanceLeftKm?: string;
    }
  ) => Promise<void>;
  onSendMessage: (referralId: number, text: string) => Promise<void>;
  onCancelReferral: (referralId: number) => Promise<void>;
}

export const TrackingView: React.FC<TrackingViewProps> = ({
  currentUser,
  facilities,
  referrals,
  selectedReferralId,
  onSelectReferral,
  notificationButton,
  onAdvanceTransport,
  onSendMessage,
  onCancelReferral,
}) => {
  const [trackingSubTab, setTrackingSubTab] = useState<'sent' | 'incoming'>('sent');
  const [messagesExpanded, setMessagesExpanded] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);
  const [callModalOpen, setCallModalOpen] = useState(false);
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);
  const messagesScrollRef = useRef<HTMLDivElement>(null);

  const sentReferrals = referrals.filter(
    (r) => r.currentStatus !== 'Draft' && r.originFacilityId === currentUser.facilityId
  );
  const incomingReferrals = referrals.filter(
    (r) =>
      r.currentStatus !== 'Draft' &&
      (r.destinationFacilityId === currentUser.facilityId ||
        ['In transit', 'In Progress'].includes(r.currentStatus))
  );

  const activePool =
    trackingSubTab === 'sent'
      ? sentReferrals.length > 0
        ? sentReferrals
        : referrals.filter((r) => r.currentStatus !== 'Draft')
      : incomingReferrals.length > 0
      ? incomingReferrals
      : referrals.filter((r) => r.currentStatus !== 'Draft');

  const tracked =
    referrals.find((r) => r.referralId === selectedReferralId) ||
    activePool.find((r) => r.referralCode === 'RF-0012') ||
    activePool[0] ||
    null;

  useEffect(() => {
    if (!selectedReferralId && tracked) {
      onSelectReferral(tracked.referralId);
    }
  }, [selectedReferralId, tracked?.referralId]);

  useEffect(() => {
    const el = messagesScrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [tracked?.referralId, tracked?.messages.length]);

  const handleChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!tracked || !chatInput.trim()) return;
    const text = chatInput.trim();
    setChatInput('');
    setSendingMsg(true);
    void onSendMessage(tracked.referralId, text).finally(() => {
      setSendingMsg(false);
    });
  };

  const destFacility = facilities.find(
    (f) => f.facilityId === tracked?.destinationFacilityId
  );
  const origFacility = facilities.find(
    (f) => f.facilityId === tracked?.originFacilityId
  );

  const timelineSteps = tracked
    ? [
        ...tracked.statusLogs.map((l) => ({
          key: `log-${l.logId}`,
          title: l.title,
          sub: `${formatClockTime(l.timestamp)}${l.actor ? ` · ${l.actor}` : ''}`,
          state:
            l.title === 'In transit' && tracked.currentStatus === 'In transit'
              ? ('active' as const)
              : ('done' as const),
        })),
        ...(!['Arrived', 'Back-referral sent', 'Completed', 'Cancelled'].includes(
          tracked.currentStatus
        )
          ? [
              {
                key: 'pending-arrived',
                title: 'Arrived at facility',
                sub: 'Pending',
                state: 'pending' as const,
              },
              {
                key: 'pending-backref',
                title: 'Back-referral received',
                sub: 'Pending',
                state: 'pending' as const,
              },
            ]
          : []),
      ]
    : [];

  return (
    <div className="space-y-5">
      {/* Top Sub-pills + Referral Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTrackingSubTab('sent')}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer ${
              trackingSubTab === 'sent'
                ? 'bg-[#1C75B4] text-white'
                : 'bg-white border border-slate-200 text-slate-600'
            }`}
          >
            Sent referrals ({sentReferrals.length})
          </button>
          <button
            type="button"
            onClick={() => setTrackingSubTab('incoming')}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer ${
              trackingSubTab === 'incoming'
                ? 'bg-[#1C75B4] text-white'
                : 'bg-white border border-slate-200 text-slate-600'
            }`}
          >
            Incoming · en route ({incomingReferrals.length})
          </button>
        </div>

        {/* Selectable Referral Switcher */}
        <div className="flex items-center gap-1.5 overflow-x-auto max-w-full pb-0.5">
          {activePool.slice(0, 6).map((ref) => (
            <button
              key={ref.referralId}
              type="button"
              onClick={() => onSelectReferral(ref.referralId)}
              className={`px-3 py-1 rounded-full text-[11px] font-bold font-mono-tabular whitespace-nowrap transition cursor-pointer ${
                tracked?.referralId === ref.referralId
                  ? 'bg-slate-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              {ref.referralCode}
            </button>
          ))}
        </div>
      </div>

      {!tracked ? (
        <div className="bg-white rounded-2xl p-10 text-center text-xs text-slate-500 border border-slate-200/60">
          No active referrals to track.
        </div>
      ) : (
        <>
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex items-center justify-between sm:justify-start gap-3">
                <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight font-mono-tabular">
                  Referral {tracked.referralCode}
                </h1>
                <span className="sm:hidden">
                  <StatusBadge label={mapUrgencyToUi(tracked.urgencyLevel)} />
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                <span className="hidden sm:inline">Live status from dispatch to arrival</span>
                <span className="sm:hidden">
                  {tracked.patientName} → {tracked.destinationFacilityName}
                </span>
              </p>
            </div>

            <div className="hidden sm:flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setCallModalOpen(true)}
                className="inline-flex items-center gap-1.5 bg-white hover:bg-slate-50 text-[#1C75B4] border border-slate-200 text-xs font-semibold px-4 py-2 rounded-full transition cursor-pointer"
              >
                <Phone className="w-3.5 h-3.5" />
                <span>Call facility</span>
              </button>
              {!['Completed', 'Cancelled'].includes(tracked.currentStatus) && (
                <button
                  type="button"
                  onClick={() => setCancelConfirmOpen(true)}
                  className="inline-flex items-center gap-1.5 bg-white hover:bg-red-50 text-[#CC0000] border border-[#CC0000]/50 text-xs font-semibold px-4 py-2 rounded-full transition cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Cancel referral</span>
                </button>
              )}
              {notificationButton}
            </div>
          </div>

          {/* Mobile Blue Transit Banner */}
          <div className="sm:hidden bg-[#1C75B4] text-white rounded-2xl p-3.5 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white text-[#1C75B4] flex items-center justify-center shrink-0">
              <Ambulance className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-bold">
                {tracked.currentStatus} ·{' '}
                {tracked.transport?.etaMinutes !== null &&
                tracked.transport?.etaMinutes !== undefined
                  ? `ETA ${tracked.transport.etaMinutes} min`
                  : 'Tracking active'}
              </div>
              <div className="text-[11px] text-white/85">
                {tracked.transport?.distanceLeftKm ?? '5.2'} km left ·{' '}
                {tracked.transport?.vehiclePlate || 'Ambulance assigned'}
              </div>
            </div>
          </div>

          {/* Desktop Metadata Summary Bar */}
          <div className="hidden sm:grid bg-white rounded-2xl p-4 border border-slate-200/60 shadow-2xs grid-cols-6 gap-4 items-center">
            <div>
              <div className="text-[10px] font-medium text-slate-400">Patient</div>
              <div className="text-xs font-bold text-slate-900 mt-0.5">{tracked.patientName}</div>
            </div>
            <div>
              <div className="text-[10px] font-medium text-slate-400 mb-0.5">Urgency</div>
              <StatusBadge label={mapUrgencyToUi(tracked.urgencyLevel)} />
            </div>
            <div>
              <div className="text-[10px] font-medium text-slate-400">From</div>
              <div className="text-xs font-bold text-slate-900 mt-0.5 truncate">
                {tracked.originFacilityName}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-medium text-slate-400">To</div>
              <div className="text-xs font-bold text-slate-900 mt-0.5 truncate">
                {tracked.destinationFacilityName}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-medium text-slate-400">Transport</div>
              <div className="text-xs font-bold text-slate-900 mt-0.5">
                {tracked.transportMode || 'Ambulance'}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-medium text-slate-400 mb-0.5">Status</div>
              <StatusBadge label={tracked.currentStatus} />
            </div>
          </div>

          {/* 2-Column Live Location + Timeline & Messages */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            {/* Left Column */}
            <div className="lg:col-span-5 space-y-5">
              {/* Live Location Map */}
              <div className="bg-white rounded-2xl p-5 border border-slate-200/60 shadow-2xs">
                <SectionTitle title="Transfer progress" className="mb-3" />
                <div className="relative h-44 rounded-xl bg-[#DCE7F7] overflow-hidden border border-slate-200/60">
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
                    {tracked.transportMode || 'Ambulance'} · {tracked.currentStatus}
                  </span>

                  {/* Route line SVG */}
                  <svg
                    viewBox="0 0 100 100"
                    preserveAspectRatio="none"
                    className="absolute inset-0 w-full h-full pointer-events-none"
                  >
                    <path
                      d="M 22 65 Q 50 32 78 35"
                      stroke="#1C75B4"
                      strokeWidth="1.4"
                      strokeDasharray="3 2"
                      fill="none"
                    />
                  </svg>

                  {/* Origin Pin */}
                  <div
                    className="absolute text-[#CC0000]"
                    style={{ left: '18%', top: '58%' }}
                    title={tracked.originFacilityName}
                  >
                    <MapPin className="w-6 h-6 fill-white" />
                  </div>
                  {/* Destination Pin */}
                  <div
                    className="absolute text-[#1C75B4]"
                    style={{ left: '75%', top: '26%' }}
                    title={tracked.destinationFacilityName}
                  >
                    <MapPin className="w-6 h-6 fill-white" />
                  </div>
                  {/* Vehicle Position Marker */}
                  <div
                    className="absolute -translate-x-1/2 -translate-y-1/2 bg-[#1C75B4] text-white p-1.5 rounded-full shadow-md"
                    style={{
                      left:
                        tracked.currentStatus === 'Arrived' ||
                        tracked.currentStatus === 'Completed'
                          ? '78%'
                          : tracked.currentStatus === 'In transit'
                          ? '52%'
                          : '24%',
                      top:
                        tracked.currentStatus === 'Arrived' ||
                        tracked.currentStatus === 'Completed'
                          ? '35%'
                          : tracked.currentStatus === 'In transit'
                          ? '42%'
                          : '62%',
                    }}
                  >
                    <Ambulance className="w-3.5 h-3.5" />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 mt-3.5 pt-1">
                  <div>
                    <div className="text-[10px] text-slate-400">ETA</div>
                    <div className="text-sm font-bold text-slate-900 tabular-nums">
                      {tracked.currentStatus === 'Arrived'
                        ? 'Arrived'
                        : `${tracked.transport?.etaMinutes ?? 12} min`}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-400">Distance left</div>
                    <div className="text-sm font-bold text-slate-900 tabular-nums">
                      {tracked.currentStatus === 'Arrived'
                        ? '0.0 km'
                        : `${tracked.transport?.distanceLeftKm ?? '5.2'} km`}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-400">Driver</div>
                    <div className="text-xs font-bold text-slate-900 truncate">
                      {tracked.transport?.driverName || 'M. Navarro'} ·{' '}
                      {tracked.transport?.vehiclePlate || 'SKT-412'}
                    </div>
                  </div>
                </div>

                {/* Live Transport Stage Controls */}
                {!['Arrived', 'Back-referral sent', 'Completed', 'Cancelled'].includes(
                  tracked.currentStatus
                ) && (
                  <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        onAdvanceTransport(tracked.referralId, {
                          stage: 'dispatched',
                          vehiclePlate: tracked.transport?.vehiclePlate || 'SKT-412',
                          driverName: tracked.transport?.driverName || 'M. Navarro',
                          etaMinutes: 18,
                          distanceLeftKm: '7.5',
                        })
                      }
                      className="px-2.5 py-1 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold cursor-pointer"
                    >
                      Dispatch
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onAdvanceTransport(tracked.referralId, {
                          stage: 'picked_up',
                          etaMinutes: 12,
                          distanceLeftKm: '5.2',
                        })
                      }
                      className="px-2.5 py-1 rounded-full bg-blue-50 hover:bg-blue-100 text-[#1C75B4] text-[11px] font-semibold cursor-pointer"
                    >
                      Picked up
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onAdvanceTransport(tracked.referralId, {
                          stage: 'in_transit',
                          etaMinutes: 6,
                          distanceLeftKm: '2.4',
                        })
                      }
                      className="px-2.5 py-1 rounded-full bg-blue-50 hover:bg-blue-100 text-[#1C75B4] text-[11px] font-semibold cursor-pointer"
                    >
                      Update ETA (6m)
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onAdvanceTransport(tracked.referralId, {
                          stage: 'arrived',
                          etaMinutes: 0,
                          distanceLeftKm: '0.0',
                        })
                      }
                      className="px-2.5 py-1 rounded-full bg-[#15803D] hover:bg-green-800 text-white text-[11px] font-semibold cursor-pointer"
                    >
                      Mark arrived
                    </button>
                  </div>
                )}
              </div>

              {/* Status Timeline */}
              <div className="bg-white rounded-2xl p-5 border border-slate-200/60 shadow-2xs">
                <SectionTitle title="Status timeline" className="mb-4" />
                <div className="space-y-4 relative pl-7 before:content-[''] before:absolute before:left-[11px] before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200">
                  {timelineSteps.map((step) => (
                    <div key={step.key} className="relative">
                      {step.state === 'done' && (
                        <span className="absolute -left-7 top-0.5 w-6 h-6 rounded-full bg-[#15803D] text-white flex items-center justify-center">
                          <Check className="w-3.5 h-3.5" />
                        </span>
                      )}
                      {step.state === 'active' && (
                        <span className="absolute -left-7 top-0.5 w-6 h-6 rounded-full bg-[#1C75B4] text-white flex items-center justify-center ring-4 ring-blue-100">
                          <span className="w-2 h-2 rounded-full bg-white" />
                        </span>
                      )}
                      {step.state === 'pending' && (
                        <span className="absolute -left-7 top-0.5 w-6 h-6 rounded-full bg-white border-2 border-slate-300" />
                      )}

                      <div
                        className={`text-xs font-bold ${
                          step.state === 'pending' ? 'text-slate-400' : 'text-slate-900'
                        }`}
                      >
                        {step.title}
                      </div>
                      <div
                        className={`text-[11px] mt-0.5 tabular-nums ${
                          step.state === 'active'
                            ? 'text-[#1C75B4] font-semibold'
                            : 'text-slate-400'
                        }`}
                      >
                        {step.sub}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Right Column: Messages with receiving facility */}
            <div
              className={`lg:col-span-7 bg-white rounded-2xl p-5 border border-slate-200/60 shadow-2xs flex flex-col justify-between ${
                messagesExpanded ? 'fixed inset-4 z-50 lg:static' : ''
              }`}
            >
              <div>
                <SectionTitle
                  title="Messages with receiving facility"
                  rightContent={
                    <button
                      type="button"
                      onClick={() => setMessagesExpanded((e) => !e)}
                      className="lg:hidden p-1.5 rounded-lg border border-slate-200 text-slate-600"
                    >
                      {messagesExpanded ? (
                        <Minimize2 className="w-3.5 h-3.5" />
                      ) : (
                        <Maximize2 className="w-3.5 h-3.5" />
                      )}
                    </button>
                  }
                  className="mb-4"
                />

                {tracked.messages.length === 0 ? (
                  <div className="py-12 text-center text-xs text-slate-400">
                    No messages yet. Start coordinating arrival details below.
                  </div>
                ) : (
                  <div
                    ref={messagesScrollRef}
                    className="space-y-3.5 max-h-[420px] overflow-y-auto pr-1"
                  >
                    {tracked.messages.map((msg) => {
                      const isMe =
                        msg.senderFacilityId === currentUser.facilityId ||
                        msg.senderName === 'You' ||
                        msg.senderUserId === currentUser.userId;
                      return (
                        <div
                          key={msg.messageId}
                          className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
                        >
                          <div
                            className={`max-w-[85%] sm:max-w-[75%] rounded-2xl p-3.5 text-xs ${
                              isMe
                                ? 'bg-[#EEF5FF] text-slate-800'
                                : 'bg-[#F1F5F9] text-slate-800'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-3 text-[10px] font-semibold text-slate-500 mb-1">
                              <span>{isMe ? 'You' : msg.senderName}</span>
                              <span className="tabular-nums">
                                {formatClockTime(msg.createdAt)}
                              </span>
                            </div>
                            <p className="leading-relaxed">{msg.messageText}</p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <form onSubmit={handleChatSubmit} className="mt-6 pt-3">
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <input
                      type="text"
                      maxLength={FIELD_LIMITS.chatMessageMax}
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      placeholder="Type a message"
                      className="w-full border border-slate-200 rounded-full pl-4 pr-11 py-2.5 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1C75B4]"
                    />
                    <button
                      type="submit"
                      disabled={!chatInput.trim()}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-[#1C75B4] hover:bg-blue-50 disabled:opacity-40 rounded-full transition cursor-pointer"
                      aria-label="Send message"
                    >
                      <Send className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                {chatInput.length > 1500 && (
                  <div className="text-[10px] text-slate-400 text-right mt-1 pr-2 tabular-nums">
                    {chatInput.length}/{FIELD_LIMITS.chatMessageMax}
                  </div>
                )}
              </form>
            </div>
          </div>
        </>
      )}

      {/* Call Facility Modal */}
      {callModalOpen && tracked && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Facility Contact Desk</h3>
              <button
                type="button"
                onClick={() => setCallModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div className="p-3 rounded-xl bg-[#F8FAFC] border border-slate-200/80">
                <div className="text-slate-400 text-[10px]">Receiving Facility</div>
                <div className="font-bold text-slate-900 mt-0.5">{destFacility?.name}</div>
                <div className="text-[#1C75B4] font-semibold mt-1 font-mono-tabular">
                  {destFacility?.contactNo || '(072) 607-1102'}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[#F8FAFC] border border-slate-200/80">
                <div className="text-slate-400 text-[10px]">Origin Facility</div>
                <div className="font-bold text-slate-900 mt-0.5">{origFacility?.name}</div>
                <div className="text-[#1C75B4] font-semibold mt-1 font-mono-tabular">
                  {origFacility?.contactNo || '(072) 601-1940'}
                </div>
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setCallModalOpen(false)}
                className="px-4 py-2 rounded-full bg-[#1C75B4] text-white text-xs font-semibold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cancel Confirmation Modal */}
      {cancelConfirmOpen && tracked && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-xl border border-slate-200 space-y-4">
            <h3 className="text-base font-bold text-slate-900">
              Cancel Referral {tracked.referralCode}?
            </h3>
            <p className="text-xs text-slate-600">
              This will mark the referral as Cancelled and notify {tracked.destinationFacilityName}{' '}
              immediately.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCancelConfirmOpen(false)}
                className="px-4 py-2 rounded-full border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
              >
                Keep active
              </button>
              <button
                type="button"
                onClick={async () => {
                  await onCancelReferral(tracked.referralId);
                  setCancelConfirmOpen(false);
                }}
                className="px-4 py-2 rounded-full bg-[#CC0000] text-white text-xs font-bold cursor-pointer"
              >
                Cancel referral
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
