import React, { useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  FileText,
  HelpCircle,
  Send,
  Upload,
  X,
} from 'lucide-react';
import { SectionTitle, StatusBadge } from './RushBrand.tsx';
import { RushDatePicker } from './RushDatePicker.tsx';
import {
  ALLOWED_SEX,
  ALLOWED_TRANSPORT,
  FIELD_LIMITS,
  getTodayIsoDate,
  isValidIsoDate,
  isValidPhilHealth,
  isValidPhone,
  sanitizePhilHealthInput,
  sanitizePhoneInput,
  validateBp,
} from '../lib/validation.ts';
import {
  formatRelativeTime,
  mapUrgencyToUi,
  type Facility,
  type ReferralRecord,
  type UrgencyUi,
  type UserProfile,
} from '../types/rush.ts';

interface ReferralsViewProps {
  currentUser: UserProfile;
  facilities: Facility[];
  referrals: ReferralRecord[];
  initialSubTab?: 'incoming' | 'sent' | 'new';
  preselectedDestinationId?: number | null;
  notificationButton: React.ReactNode;
  onCreateReferral: (payload: Record<string, unknown>) => Promise<void>;
  onRespondReferral: (
    referralId: number,
    payload: {
      action: 'accept' | 'request_info' | 'decline' | 'cancel';
      assignedUnit?: string;
      responseNote?: string;
      alternativeFacilityId?: number;
    }
  ) => Promise<void>;
  onOpenTracking: (referralId: number) => void;
  onOpenDirectory: () => void;
}

const URGENCY_WEIGHT: Record<string, number> = {
  Resuscitation: 0,
  Emergency: 1,
  Emergent: 1,
  Urgent: 2,
  'Semi-Urgent': 3,
  'Non-Urgent': 4,
};

export const ReferralsView: React.FC<ReferralsViewProps> = ({
  currentUser,
  facilities,
  referrals,
  initialSubTab = 'incoming',
  preselectedDestinationId,
  notificationButton,
  onCreateReferral,
  onRespondReferral,
  onOpenTracking,
  onOpenDirectory,
}) => {
  const [subTab, setSubTab] = useState<'incoming' | 'sent' | 'new'>(initialSubTab);
  const [urgencyFilter, setUrgencyFilter] = useState<'All' | UrgencyUi>('All');
  const [selectedRefId, setSelectedRefId] = useState<number | null>(null);
  const [assignUnit, setAssignUnit] = useState('');
  const [responseNote, setResponseNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Decline & Suggest Another Modal
  const [declineModalOpen, setDeclineModalOpen] = useState(false);
  const [altFacilityId, setAltFacilityId] = useState('');
  const [declineReason, setDeclineReason] = useState('');
  const [declineError, setDeclineError] = useState<string | null>(null);

  // Attachment Viewer Modal
  const [previewAttachment, setPreviewAttachment] = useState<string | null>(null);

  // New Referral Wizard State
  const [newRefStep, setNewRefStep] = useState(1);
  const receivingHospitals = facilities.filter(
    (f) => f.facilityId !== currentUser.facilityId
  );

  const [newRefForm, setNewRefForm] = useState({
    fullName: '',
    dob: '',
    sex: '',
    philHealth: '',
    contactPerson: '',
    contactNumber: '',
    bp: '',
    hr: '',
    rr: '',
    temp: '',
    spo2: '',
    complaint: '',
    diagnosis: '',
    treatment: '',
    urgency: 'Emergency' as UrgencyUi,
    requiredService: '',
    destinationFacilityId: preselectedDestinationId || receivingHospitals[0]?.facilityId || 1,
    transport: 'Ambulance',
    attachmentName: '',
  });
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  useEffect(() => {
    if (preselectedDestinationId) {
      setNewRefForm((f) => ({ ...f, destinationFacilityId: preselectedDestinationId }));
    }
  }, [preselectedDestinationId]);

  const incomingAll = referrals
    .filter(
      (r) =>
        r.currentStatus !== 'Draft' &&
        (r.destinationFacilityId === currentUser.facilityId ||
          // When logged into a PHC in demo, show incoming queue to receiving network so incoming review works seamlessly
          (facilities.find((f) => f.facilityId === currentUser.facilityId)?.type === 'PHC' &&
            ['Awaiting response', 'In transit', 'Accepted', 'Pending'].includes(r.currentStatus)))
    )
    .sort(
      (a, b) =>
        (URGENCY_WEIGHT[a.urgencyLevel] ?? 9) - (URGENCY_WEIGHT[b.urgencyLevel] ?? 9)
    );

  const filteredIncoming = incomingAll.filter((r) =>
    urgencyFilter === 'All' ? true : mapUrgencyToUi(r.urgencyLevel) === urgencyFilter
  );

  const selectedReferral =
    filteredIncoming.find((r) => r.referralId === selectedRefId) ||
    filteredIncoming[0] ||
    null;

  const sentList = referrals.filter(
    (r) =>
      r.originFacilityId === currentUser.facilityId ||
      (facilities.find((f) => f.facilityId === currentUser.facilityId)?.type !== 'PHC' &&
        r.originFacilityId !== currentUser.facilityId)
  );

  const handleSubmitNewReferral = async (isDraft: boolean) => {
    setFormError(null);
    const fullName = newRefForm.fullName.trim();
    if (fullName.length < FIELD_LIMITS.fullNameMin || fullName.length > FIELD_LIMITS.fullNameMax) {
      setFormError(`Patient full name must be ${FIELD_LIMITS.fullNameMin}–${FIELD_LIMITS.fullNameMax} characters.`);
      setNewRefStep(1);
      return;
    }
    if (!newRefForm.destinationFacilityId) {
      setFormError('Please select a receiving facility.');
      setNewRefStep(3);
      return;
    }
    if (!isValidPhilHealth(newRefForm.philHealth)) {
      setFormError('PhilHealth number must contain 12 digits (e.g., 01-234567890-1).');
      setNewRefStep(1);
      return;
    }
    if (newRefForm.contactNumber.trim() && !isValidPhone(newRefForm.contactNumber)) {
      setFormError('Contact number must be a valid mobile or landline number (e.g., 09XX XXX XXXX).');
      setNewRefStep(1);
      return;
    }

    if (newRefForm.dob) {
      if (!isValidIsoDate(newRefForm.dob) || newRefForm.dob > getTodayIsoDate()) {
        setFormError('Please select a valid date of birth (not in the future).');
        setNewRefStep(1);
        return;
      }
    }

    const bpError = validateBp(newRefForm.bp);
    if (bpError) {
      setFormError(bpError);
      setNewRefStep(2);
      return;
    }
    if (newRefForm.hr && (Number(newRefForm.hr) < 20 || Number(newRefForm.hr) > 260)) {
      setFormError('Heart rate must be between 20 and 260 bpm.');
      setNewRefStep(2);
      return;
    }
    if (newRefForm.rr && (Number(newRefForm.rr) < 5 || Number(newRefForm.rr) > 80)) {
      setFormError('Respiratory rate must be between 5 and 80 /min.');
      setNewRefStep(2);
      return;
    }
    if (newRefForm.temp && (Number(newRefForm.temp) < 30 || Number(newRefForm.temp) > 44)) {
      setFormError('Temperature must be between 30.0 and 44.0 °C.');
      setNewRefStep(2);
      return;
    }
    if (newRefForm.spo2 && (Number(newRefForm.spo2) < 40 || Number(newRefForm.spo2) > 100)) {
      setFormError('SpO₂ must be between 40 and 100%.');
      setNewRefStep(2);
      return;
    }

    if (!isDraft) {
      if (!newRefForm.dob) {
        setFormError('Patient date of birth is required.');
        setNewRefStep(1);
        return;
      }
      if (!ALLOWED_SEX.includes(newRefForm.sex as (typeof ALLOWED_SEX)[number])) {
        setFormError('Please select the patient sex.');
        setNewRefStep(1);
        return;
      }
      if (
        newRefForm.complaint.trim().length < FIELD_LIMITS.complaintMin ||
        newRefForm.complaint.trim().length > FIELD_LIMITS.complaintMax
      ) {
        setFormError(
          `Chief complaint must be ${FIELD_LIMITS.complaintMin}–${FIELD_LIMITS.complaintMax} characters.`
        );
        setNewRefStep(2);
        return;
      }
      if (
        newRefForm.diagnosis.trim().length < FIELD_LIMITS.diagnosisMin ||
        newRefForm.diagnosis.trim().length > FIELD_LIMITS.diagnosisMax
      ) {
        setFormError(
          `Preliminary diagnosis must be ${FIELD_LIMITS.diagnosisMin}–${FIELD_LIMITS.diagnosisMax} characters.`
        );
        setNewRefStep(2);
        return;
      }
    }

    setSubmitting(true);
    try {
      await onCreateReferral({
        patientFullName: fullName,
        dob: newRefForm.dob.trim(),
        sex: newRefForm.sex || 'Male',
        philHealth: newRefForm.philHealth.trim(),
        contactPerson: newRefForm.contactPerson.trim(),
        contactNumber: newRefForm.contactNumber.trim(),
        bp: newRefForm.bp.trim(),
        hr: newRefForm.hr ? Number(newRefForm.hr) : undefined,
        rr: newRefForm.rr ? Number(newRefForm.rr) : undefined,
        temp: newRefForm.temp.trim(),
        spo2: newRefForm.spo2.trim(),
        complaint: newRefForm.complaint.trim() || 'Acute referral evaluation',
        diagnosis: newRefForm.diagnosis.trim() || 'Working diagnosis pending',
        treatmentGiven: newRefForm.treatment.trim(),
        urgency: newRefForm.urgency,
        requiredService: newRefForm.requiredService,
        destinationFacilityId: Number(newRefForm.destinationFacilityId),
        transportMode: newRefForm.transport,
        attachments: newRefForm.attachmentName ? [newRefForm.attachmentName] : [],
        isDraft,
      });
      setNewRefForm({
        fullName: '',
        dob: '',
        sex: '',
        philHealth: '',
        contactPerson: '',
        contactNumber: '',
        bp: '',
        hr: '',
        rr: '',
        temp: '',
        spo2: '',
        complaint: '',
        diagnosis: '',
        treatment: '',
        urgency: 'Emergency',
        requiredService: '',
        destinationFacilityId: receivingHospitals[0]?.facilityId || 1,
        transport: 'Ambulance',
        attachmentName: '',
      });
      setNewRefStep(1);
      setSubTab('sent');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to submit referral.');
    } finally {
      setSubmitting(false);
    }
  };

  const selectedDestFacility = facilities.find(
    (f) => f.facilityId === Number(newRefForm.destinationFacilityId)
  );

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            Referrals
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {subTab === 'new'
              ? 'Create a new referral to another facility'
              : 'Review and respond to referrals across the network'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {subTab === 'new' && (
            <>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleSubmitNewReferral(true)}
                className="hidden sm:inline-flex bg-white hover:bg-slate-50 text-[#1C75B4] border border-slate-200 text-xs font-semibold px-4 py-2 rounded-full transition cursor-pointer"
              >
                Save draft
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleSubmitNewReferral(false)}
                className="hidden sm:inline-flex items-center gap-1.5 bg-[#CC0000] hover:bg-[#B30000] disabled:opacity-60 text-white text-xs font-bold px-4 py-2 rounded-full transition cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{submitting ? 'Submitting...' : 'Submit referral'}</span>
              </button>
            </>
          )}
          {notificationButton}
        </div>
      </div>

      {/* Top Sub-pills & Urgency Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSubTab('incoming')}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer ${
              subTab === 'incoming'
                ? 'bg-[#1C75B4] text-white'
                : 'bg-white border border-slate-200 text-slate-600'
            }`}
          >
            Incoming ({incomingAll.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('sent')}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer ${
              subTab === 'sent'
                ? 'bg-[#1C75B4] text-white'
                : 'bg-white border border-slate-200 text-slate-600'
            }`}
          >
            Sent ({sentList.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('new')}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer ${
              subTab === 'new'
                ? 'bg-[#1C75B4] text-white'
                : 'bg-white border border-slate-200 text-slate-600'
            }`}
          >
            + New referral
          </button>
        </div>

        {subTab === 'incoming' && (
          <div className="flex items-center gap-1.5 flex-wrap">
            {(['All', 'Emergency', 'Urgent', 'Routine'] as const).map((u) => (
              <button
                key={u}
                type="button"
                onClick={() => setUrgencyFilter(u)}
                className={`px-3 py-1 rounded-full text-xs font-semibold transition cursor-pointer ${
                  urgencyFilter === u
                    ? 'bg-[#1C75B4] text-white'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                {u === 'All' ? `All (${incomingAll.length})` : u}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* SUB-VIEW A: INCOMING */}
      {subTab === 'incoming' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Queue */}
          <div className="lg:col-span-4 bg-white rounded-2xl p-4 border border-slate-200/60 shadow-2xs order-2 lg:order-1">
            <SectionTitle
              title="Queue"
              rightContent={
                <span className="text-[11px] font-semibold text-[#1C75B4]">
                  Sorted by urgency
                </span>
              }
              className="mb-3"
            />

            {filteredIncoming.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">
                No incoming referrals in this filter.
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredIncoming.map((item) => {
                  const active = selectedReferral?.referralId === item.referralId;
                  return (
                    <div
                      key={item.referralId}
                      onClick={() => {
                        setSelectedRefId(item.referralId);
                        setAssignUnit(item.assignedUnit || '');
                        setResponseNote(item.responseNote || '');
                      }}
                      className={`p-3.5 rounded-xl border transition cursor-pointer ${
                        active
                          ? 'bg-[#F0F6FF] border-[#1C75B4]'
                          : 'bg-white border-slate-200/80 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#1C75B4] font-mono-tabular">
                          {item.referralCode}
                        </span>
                        <StatusBadge label={mapUrgencyToUi(item.urgencyLevel)} />
                      </div>
                      <div className="text-sm font-bold text-slate-900 mt-1">
                        {item.patientName}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 flex items-center justify-between gap-2">
                        <span className="truncate">
                          From {item.originFacilityName} · {formatRelativeTime(item.createdAt)}
                        </span>
                        <StatusBadge label={item.currentStatus} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Selected Referral Detail */}
          <div className="lg:col-span-8 bg-white rounded-2xl p-5 sm:p-6 border border-slate-200/60 shadow-2xs order-1 lg:order-2">
            {!selectedReferral ? (
              <div className="py-12 text-center text-xs text-slate-500">
                Select a referral from the queue to inspect clinical details and respond.
              </div>
            ) : (
              <>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900">
                      {selectedReferral.patientName}
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {selectedReferral.patient?.age ?? '—'} ·{' '}
                      {selectedReferral.patient?.sex ?? '—'} ·{' '}
                      <span className="font-mono-tabular font-semibold">
                        {selectedReferral.referralCode}
                      </span>{' '}
                      from {selectedReferral.originFacilityName} →{' '}
                      {selectedReferral.destinationFacilityName}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <StatusBadge label={selectedReferral.currentStatus} />
                    <StatusBadge label={mapUrgencyToUi(selectedReferral.urgencyLevel)} />
                  </div>
                </div>

                {/* 5 Vitals Grid */}
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-2.5 mt-4">
                  <div className="bg-[#F8FAFC] border border-slate-200/70 rounded-xl p-2.5">
                    <div className="text-[10px] font-medium text-slate-400">BP (mmHg)</div>
                    <div className="text-sm font-bold text-slate-900 mt-0.5 font-mono-tabular">
                      {selectedReferral.vitals?.bloodPressure || '—'}
                    </div>
                  </div>
                  <div className="bg-[#F8FAFC] border border-slate-200/70 rounded-xl p-2.5">
                    <div className="text-[10px] font-medium text-slate-400">HR</div>
                    <div className="text-sm font-bold text-slate-900 mt-0.5 font-mono-tabular">
                      {selectedReferral.vitals?.heartRateBpm ?? '—'}{' '}
                      <span className="text-[10px] font-normal text-slate-500">bpm</span>
                    </div>
                  </div>
                  <div className="bg-[#F8FAFC] border border-slate-200/70 rounded-xl p-2.5">
                    <div className="text-[10px] font-medium text-slate-400">RR</div>
                    <div className="text-sm font-bold text-slate-900 mt-0.5 font-mono-tabular">
                      {selectedReferral.vitals?.respiratoryRate ?? '—'}{' '}
                      <span className="text-[10px] font-normal text-slate-500">/min</span>
                    </div>
                  </div>
                  <div className="bg-[#F8FAFC] border border-slate-200/70 rounded-xl p-2.5">
                    <div className="text-[10px] font-medium text-slate-400">Temp</div>
                    <div className="text-sm font-bold text-slate-900 mt-0.5 font-mono-tabular">
                      {selectedReferral.vitals?.temperature ?? '—'}{' '}
                      <span className="text-[10px] font-normal text-slate-500">°C</span>
                    </div>
                  </div>
                  <div className="bg-[#F8FAFC] border border-slate-200/70 rounded-xl p-2.5">
                    <div className="text-[10px] font-medium text-slate-400">SpO₂</div>
                    <div className="text-sm font-bold text-slate-900 mt-0.5 font-mono-tabular">
                      {selectedReferral.vitals?.spo2
                        ? Number(selectedReferral.vitals.spo2)
                        : '—'}{' '}
                      <span className="text-[10px] font-normal text-slate-500">%</span>
                    </div>
                  </div>
                </div>

                {/* Clinical Info */}
                <div className="mt-5 space-y-3.5 text-xs">
                  <div>
                    <div className="text-[11px] font-medium text-slate-400">Chief complaint</div>
                    <div className="text-slate-800 font-medium mt-0.5">
                      {selectedReferral.chiefComplaint}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-medium text-slate-400">
                      Preliminary diagnosis
                    </div>
                    <div className="text-slate-800 font-medium mt-0.5">
                      {selectedReferral.diagnosis}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-medium text-slate-400">
                      Treatment given at PHC
                    </div>
                    <div className="text-slate-800 font-medium mt-0.5">
                      {selectedReferral.treatmentGiven || 'None documented'}
                    </div>
                  </div>

                  {/* Attachments */}
                  {selectedReferral.attachments && selectedReferral.attachments.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {selectedReferral.attachments.map((file) => (
                        <button
                          key={file}
                          type="button"
                          onClick={() => setPreviewAttachment(file)}
                          className="inline-flex items-center gap-1.5 bg-[#EDF3FB] hover:bg-blue-100 text-[#1C75B4] text-[11px] font-semibold px-3 py-1.5 rounded-lg transition cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>{file}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Response Section */}
                <div className="mt-6 pt-5 border-t border-slate-100">
                  <SectionTitle
                    title="Response"
                    rightContent={
                      <button
                        type="button"
                        onClick={() => onOpenTracking(selectedReferral.referralId)}
                        className="text-xs font-semibold text-[#1C75B4] hover:underline cursor-pointer"
                      >
                        Open live tracking →
                      </button>
                    }
                    className="mb-3.5"
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Assign unit / service
                      </label>
                      <div className="relative">
                        <select
                          value={assignUnit}
                          onChange={(e) => setAssignUnit(e.target.value)}
                          className="w-full appearance-none bg-white border border-slate-200 rounded-full px-3.5 py-2 pr-8 text-xs text-slate-600 focus:outline-none"
                        >
                          <option value="">Select unit or service</option>
                          <option value="Emergency Room">Emergency Room</option>
                          <option value="Cardiology ICU">Cardiology ICU</option>
                          <option value="OB-GYN Ward">OB-GYN Ward</option>
                          <option value="Pediatrics">Pediatrics</option>
                          <option value="Surgery Ward">Surgery Ward</option>
                          <option value="Neurology Ward">Neurology Ward</option>
                        </select>
                        <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Note to referring PHC
                      </label>
                      <input
                        type="text"
                        maxLength={FIELD_LIMITS.responseNoteMax}
                        value={responseNote}
                        onChange={(e) => setResponseNote(e.target.value)}
                        placeholder="Optional handoff note"
                        className="w-full bg-white border border-slate-200 rounded-full px-3.5 py-2 text-xs text-slate-700 placeholder:text-slate-400 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 mt-4">
                    <button
                      type="button"
                      onClick={() =>
                        onRespondReferral(selectedReferral.referralId, {
                          action: 'accept',
                          assignedUnit: assignUnit || 'Emergency Room',
                          responseNote,
                        })
                      }
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 bg-[#15803D] hover:bg-green-800 text-white text-xs font-bold px-4 py-2.5 rounded-full transition cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Accept referral</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        onRespondReferral(selectedReferral.referralId, {
                          action: 'request_info',
                          responseNote:
                            responseNote || 'Please provide updated vitals and lab results.',
                        })
                      }
                      className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 bg-white hover:bg-blue-50 text-[#1C75B4] border border-[#1C75B4]/40 text-xs font-semibold px-4 py-2 rounded-full transition cursor-pointer"
                    >
                      <HelpCircle className="w-3.5 h-3.5" />
                      <span>Request more info</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const firstAlt = facilities.find(
                          (f) =>
                            f.type !== 'PHC' &&
                            f.facilityId !== selectedReferral.destinationFacilityId &&
                            f.facilityId !== selectedReferral.originFacilityId
                        );
                        setAltFacilityId(firstAlt ? String(firstAlt.facilityId) : '');
                        setDeclineReason('');
                        setDeclineError(null);
                        setDeclineModalOpen(true);
                      }}
                      className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 bg-white hover:bg-red-50 text-[#CC0000] border border-[#CC0000]/40 text-xs font-semibold px-4 py-2 rounded-full transition cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Decline &amp; suggest another</span>
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* SUB-VIEW B: SENT REFERRALS */}
      {subTab === 'sent' && (
        <div className="bg-white rounded-2xl p-5 border border-slate-200/60 shadow-2xs">
          <SectionTitle title="Sent referrals" className="mb-4" />
          {sentList.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              No sent referrals yet. Create one using &ldquo;+ New referral&rdquo;.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {sentList.map((row) => (
                <div
                  key={row.referralId}
                  onClick={() => onOpenTracking(row.referralId)}
                  className="py-3.5 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50 px-2 rounded-xl cursor-pointer transition"
                >
                  <div className="flex items-center gap-4">
                    <span className="text-xs font-bold text-[#1C75B4] font-mono-tabular">
                      {row.referralCode}
                    </span>
                    <div>
                      <div className="text-sm font-bold text-slate-900">{row.patientName}</div>
                      <div className="text-xs text-slate-500">
                        {row.originFacilityName} → {row.destinationFacilityName} ·{' '}
                        {formatRelativeTime(row.createdAt)}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge label={mapUrgencyToUi(row.urgencyLevel)} />
                    <StatusBadge label={row.currentStatus} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SUB-VIEW C: + NEW REFERRAL */}
      {subTab === 'new' && (
        <div className="space-y-5">
          {/* 4-Step Progress Bar */}
          <div className="bg-white rounded-2xl p-3.5 sm:px-6 border border-slate-200/60 shadow-2xs flex items-center justify-between overflow-x-auto gap-3">
            {[
              { step: 1, label: 'Patient' },
              { step: 2, label: 'Clinical details' },
              { step: 3, label: 'Receiving facility' },
              { step: 4, label: 'Review & submit' },
            ].map((s, idx) => (
              <React.Fragment key={s.step}>
                <button
                  type="button"
                  onClick={() => setNewRefStep(s.step)}
                  className="flex items-center gap-2 shrink-0 cursor-pointer"
                >
                  <span
                    className={`w-6 h-6 rounded-full text-xs font-bold flex items-center justify-center ${
                      newRefStep === s.step
                        ? 'bg-[#1C75B4] text-white'
                        : newRefStep > s.step
                        ? 'bg-[#15803D] text-white'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {newRefStep > s.step ? <Check className="w-3.5 h-3.5" /> : s.step}
                  </span>
                  <span
                    className={`text-xs font-semibold hidden sm:inline ${
                      newRefStep === s.step ? 'text-slate-900' : 'text-slate-400'
                    }`}
                  >
                    {s.label}
                  </span>
                </button>
                {idx < 3 && <div className="flex-1 h-px bg-slate-200 min-w-[20px]" />}
              </React.Fragment>
            ))}
          </div>

          {formError && (
            <div className="bg-red-50 border border-red-200 text-[#CC0000] text-xs font-semibold px-4 py-3 rounded-xl">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left Form Cards */}
            <div className="lg:col-span-8 space-y-5">
              {/* Patient information */}
              <div className="bg-white rounded-2xl p-5 border border-slate-200/60 shadow-2xs space-y-4">
                <SectionTitle title="Patient information" />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Full name <span className="text-[#CC0000]">*</span>
                    </label>
                    <input
                      type="text"
                      maxLength={FIELD_LIMITS.fullNameMax}
                      value={newRefForm.fullName}
                      onChange={(e) => setNewRefForm({ ...newRefForm, fullName: e.target.value })}
                      onFocus={() => setNewRefStep(1)}
                      placeholder="Last name, First name M."
                      className="w-full border border-slate-200 rounded-full px-3.5 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#1C75B4]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Date of birth <span className="text-[#CC0000]">*</span>
                    </label>
                    <RushDatePicker
                      value={newRefForm.dob}
                      onChange={(iso) => {
                        setNewRefStep(1);
                        setNewRefForm({ ...newRefForm, dob: iso });
                      }}
                      minDate="1900-01-01"
                      maxDate={getTodayIsoDate()}
                      yearStart={1900}
                      yearEnd={new Date().getFullYear()}
                      placeholder="MM/DD/YYYY"
                      ariaLabel="Date of birth"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Sex <span className="text-[#CC0000]">*</span>
                    </label>
                    <div className="relative">
                      <select
                        value={newRefForm.sex}
                        onChange={(e) => setNewRefForm({ ...newRefForm, sex: e.target.value })}
                        className="w-full appearance-none bg-white border border-slate-200 rounded-full px-3.5 py-2 pr-8 text-xs text-slate-600 focus:outline-none"
                      >
                        <option value="">Select</option>
                        {ALLOWED_SEX.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      PhilHealth no.
                    </label>
                    <input
                      type="text"
                      maxLength={FIELD_LIMITS.philHealthMax}
                      value={newRefForm.philHealth}
                      onChange={(e) =>
                        setNewRefForm({
                          ...newRefForm,
                          philHealth: sanitizePhilHealthInput(e.target.value),
                        })
                      }
                      placeholder="Optional (12 digits)"
                      className="w-full border border-slate-200 rounded-full px-3.5 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#1C75B4]"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Contact person
                    </label>
                    <input
                      type="text"
                      maxLength={FIELD_LIMITS.contactPersonMax}
                      value={newRefForm.contactPerson}
                      onChange={(e) =>
                        setNewRefForm({ ...newRefForm, contactPerson: e.target.value })
                      }
                      placeholder="Name of relative"
                      className="w-full border border-slate-200 rounded-full px-3.5 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#1C75B4]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Contact number
                    </label>
                    <input
                      type="tel"
                      maxLength={FIELD_LIMITS.phoneMax}
                      value={newRefForm.contactNumber}
                      onChange={(e) =>
                        setNewRefForm({
                          ...newRefForm,
                          contactNumber: sanitizePhoneInput(e.target.value),
                        })
                      }
                      placeholder="09XX XXX XXXX"
                      className="w-full border border-slate-200 rounded-full px-3.5 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#1C75B4]"
                    />
                  </div>
                </div>
              </div>

              {/* Vital signs */}
              <div className="bg-white rounded-2xl p-5 border border-slate-200/60 shadow-2xs space-y-3.5">
                <SectionTitle title="Vital signs" />
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                      BP (mmHg)
                    </label>
                    <input
                      type="text"
                      maxLength={FIELD_LIMITS.bpMax}
                      placeholder="120/80"
                      value={newRefForm.bp}
                      onFocus={() => setNewRefStep(2)}
                      onChange={(e) =>
                        setNewRefForm({
                          ...newRefForm,
                          bp: e.target.value.replace(/[^0-9/]/g, '').slice(0, FIELD_LIMITS.bpMax),
                        })
                      }
                      className="w-full border border-slate-200 rounded-full px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#1C75B4]"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                      HR (bpm)
                    </label>
                    <input
                      type="number"
                      min={20}
                      max={260}
                      placeholder="88"
                      value={newRefForm.hr}
                      onChange={(e) => setNewRefForm({ ...newRefForm, hr: e.target.value })}
                      className="w-full border border-slate-200 rounded-full px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#1C75B4]"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                      RR (/min)
                    </label>
                    <input
                      type="number"
                      min={5}
                      max={80}
                      placeholder="20"
                      value={newRefForm.rr}
                      onChange={(e) => setNewRefForm({ ...newRefForm, rr: e.target.value })}
                      className="w-full border border-slate-200 rounded-full px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#1C75B4]"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                      Temp (°C)
                    </label>
                    <input
                      type="text"
                      maxLength={FIELD_LIMITS.tempMax}
                      placeholder="36.8"
                      value={newRefForm.temp}
                      onChange={(e) =>
                        setNewRefForm({
                          ...newRefForm,
                          temp: e.target.value.replace(/[^0-9.]/g, '').slice(0, FIELD_LIMITS.tempMax),
                        })
                      }
                      className="w-full border border-slate-200 rounded-full px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#1C75B4]"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                      SpO₂ (%)
                    </label>
                    <input
                      type="text"
                      maxLength={FIELD_LIMITS.spo2Max}
                      placeholder="98"
                      value={newRefForm.spo2}
                      onChange={(e) =>
                        setNewRefForm({
                          ...newRefForm,
                          spo2: e.target.value.replace(/[^0-9.]/g, '').slice(0, FIELD_LIMITS.spo2Max),
                        })
                      }
                      className="w-full border border-slate-200 rounded-full px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#1C75B4]"
                    />
                  </div>
                </div>
              </div>

              {/* Clinical details */}
              <div className="bg-white rounded-2xl p-5 border border-slate-200/60 shadow-2xs space-y-3.5">
                <SectionTitle title="Clinical details" />
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[11px] font-semibold text-slate-700">
                      Chief complaint <span className="text-[#CC0000]">*</span>
                    </label>
                    <span className="text-[10px] text-slate-400 tabular-nums">
                      {newRefForm.complaint.length}/{FIELD_LIMITS.complaintMax}
                    </span>
                  </div>
                  <textarea
                    rows={2}
                    maxLength={FIELD_LIMITS.complaintMax}
                    value={newRefForm.complaint}
                    onFocus={() => setNewRefStep(2)}
                    onChange={(e) => setNewRefForm({ ...newRefForm, complaint: e.target.value })}
                    placeholder="Main reason for referral"
                    className="w-full border border-slate-200 rounded-2xl p-3 text-xs focus:outline-none focus:ring-2 focus:ring-[#1C75B4]"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[11px] font-semibold text-slate-700">
                      Preliminary diagnosis <span className="text-[#CC0000]">*</span>
                    </label>
                    <span className="text-[10px] text-slate-400 tabular-nums">
                      {newRefForm.diagnosis.length}/{FIELD_LIMITS.diagnosisMax}
                    </span>
                  </div>
                  <textarea
                    rows={2}
                    maxLength={FIELD_LIMITS.diagnosisMax}
                    value={newRefForm.diagnosis}
                    onChange={(e) => setNewRefForm({ ...newRefForm, diagnosis: e.target.value })}
                    placeholder="Working diagnosis"
                    className="w-full border border-slate-200 rounded-2xl p-3 text-xs focus:outline-none focus:ring-2 focus:ring-[#1C75B4]"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[11px] font-semibold text-slate-700">
                      Treatment given at PHC
                    </label>
                    <span className="text-[10px] text-slate-400 tabular-nums">
                      {newRefForm.treatment.length}/{FIELD_LIMITS.treatmentMax}
                    </span>
                  </div>
                  <textarea
                    rows={2}
                    maxLength={FIELD_LIMITS.treatmentMax}
                    value={newRefForm.treatment}
                    onChange={(e) => setNewRefForm({ ...newRefForm, treatment: e.target.value })}
                    placeholder="Medications, procedures done"
                    className="w-full border border-slate-200 rounded-2xl p-3 text-xs focus:outline-none focus:ring-2 focus:ring-[#1C75B4]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1.5">
                    Urgency level
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {(
                      [
                        {
                          level: 'Emergency' as UrgencyUi,
                          desc: 'Life-threatening, transfer now',
                          activeBg: 'bg-[#FFF5F5] border-[#CC0000]',
                          dot: 'border-[#CC0000] bg-[#CC0000]',
                          text: 'text-[#CC0000]',
                        },
                        {
                          level: 'Urgent' as UrgencyUi,
                          desc: 'Transfer within hours',
                          activeBg: 'bg-orange-50 border-orange-500',
                          dot: 'border-orange-500 bg-orange-500',
                          text: 'text-orange-700',
                        },
                        {
                          level: 'Routine' as UrgencyUi,
                          desc: 'Scheduled referral',
                          activeBg: 'bg-emerald-50 border-emerald-600',
                          dot: 'border-emerald-600 bg-emerald-600',
                          text: 'text-emerald-700',
                        },
                      ] as const
                    ).map((u) => {
                      const selected = newRefForm.urgency === u.level;
                      return (
                        <button
                          key={u.level}
                          type="button"
                          onClick={() => setNewRefForm({ ...newRefForm, urgency: u.level })}
                          className={`flex items-start gap-2.5 p-3 rounded-xl border text-left transition cursor-pointer ${
                            selected ? u.activeBg : 'bg-white border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          <span
                            className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center shrink-0 mt-0.5 ${
                              selected ? u.dot : 'border-slate-300'
                            }`}
                          >
                            {selected && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                          </span>
                          <div>
                            <div
                              className={`text-xs font-bold ${
                                selected ? u.text : 'text-slate-800'
                              }`}
                            >
                              {u.level}
                            </div>
                            <div className="text-[10px] text-slate-500 mt-0.5 leading-tight">
                              {u.desc}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <label className="flex items-center justify-center gap-2 bg-[#F8FAFC] border border-dashed border-[#1C75B4]/60 hover:border-[#1C75B4] rounded-xl py-3.5 px-4 text-xs font-semibold text-[#1C75B4] cursor-pointer transition">
                  <Upload className="w-4 h-4" />
                  <span>
                    {newRefForm.attachmentName || 'Attach lab results, ECG or X-ray'}
                  </span>
                  <input
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      if (file.size > 10 * 1024 * 1024) {
                        setFormError('Diagnostic attachment size must not exceed 10 MB.');
                        return;
                      }
                      setFormError(null);
                      setNewRefForm({
                        ...newRefForm,
                        attachmentName: file.name.slice(0, 140),
                      });
                    }}
                  />
                </label>
              </div>
            </div>

            {/* Right Column: Receiving facility & Referral summary */}
            <div className="lg:col-span-4 space-y-5">
              <div className="bg-white rounded-2xl p-5 border border-slate-200/60 shadow-2xs space-y-3.5">
                <SectionTitle title="Receiving facility" />
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Required service
                  </label>
                  <div className="relative">
                    <select
                      value={newRefForm.requiredService}
                      onFocus={() => setNewRefStep(3)}
                      onChange={(e) =>
                        setNewRefForm({ ...newRefForm, requiredService: e.target.value })
                      }
                      className="w-full appearance-none bg-white border border-slate-200 rounded-full px-3.5 py-2 pr-8 text-xs text-slate-600 focus:outline-none"
                    >
                      <option value="">e.g. Cardiology, ICU</option>
                      <option value="Cardiology">Cardiology</option>
                      <option value="ICU">ICU</option>
                      <option value="ER">ER</option>
                      <option value="OB-GYN">OB-GYN</option>
                      <option value="Pediatrics">Pediatrics</option>
                      <option value="Surgery">Surgery</option>
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                </div>

                <div className="space-y-2.5 max-h-[300px] overflow-y-auto pr-1">
                  {receivingHospitals
                    .filter((f) => f.type === 'Specialized Hospital')
                    .map((fac) => {
                      const selected =
                        Number(newRefForm.destinationFacilityId) === fac.facilityId;
                      return (
                        <button
                          key={fac.facilityId}
                          type="button"
                          onClick={() => {
                            setNewRefStep(3);
                            setNewRefForm({
                              ...newRefForm,
                              destinationFacilityId: fac.facilityId,
                            });
                          }}
                          className={`w-full flex items-start gap-2.5 p-3 rounded-xl border text-left transition cursor-pointer ${
                            selected
                              ? 'bg-[#EEF5FF] border-[#1C75B4]'
                              : 'bg-white border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          <span
                            className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 mt-0.5 ${
                              selected ? 'border-[#1C75B4]' : 'border-slate-300'
                            }`}
                          >
                            {selected && (
                              <span className="w-2 h-2 rounded-full bg-[#1C75B4]" />
                            )}
                          </span>
                          <div>
                            <div className="text-xs font-bold text-slate-900">{fac.name}</div>
                            <div className="text-[10px] text-slate-500 mt-0.5">
                              {Number(fac.distanceKm)} km away · {fac.intakeStatus}
                            </div>
                            <div className="text-[10px] text-slate-400 mt-0.5">
                              {fac.services.map((s) => s.serviceName).join(' · ')}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                </div>

                <button
                  type="button"
                  onClick={onOpenDirectory}
                  className="text-xs font-semibold text-[#1C75B4] hover:underline cursor-pointer"
                >
                  Browse facility directory
                </button>
              </div>

              <div className="bg-white rounded-2xl p-5 border border-slate-200/60 shadow-2xs space-y-3">
                <SectionTitle title="Referral summary" />
                <div className="space-y-2 text-xs pt-1">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Patient</span>
                    <span className="font-bold text-slate-800">
                      {newRefForm.fullName || '—'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Urgency</span>
                    <span
                      className={`font-bold ${
                        newRefForm.urgency === 'Emergency'
                          ? 'text-[#CC0000]'
                          : newRefForm.urgency === 'Urgent'
                          ? 'text-orange-600'
                          : 'text-emerald-600'
                      }`}
                    >
                      {newRefForm.urgency}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Facility</span>
                    <span className="font-bold text-slate-800">
                      {selectedDestFacility?.name || '—'}
                    </span>
                  </div>
                </div>

                <div className="pt-2">
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Transport
                  </label>
                  <div className="relative">
                    <select
                      value={newRefForm.transport}
                      onFocus={() => setNewRefStep(4)}
                      onChange={(e) =>
                        setNewRefForm({ ...newRefForm, transport: e.target.value })
                      }
                      className="w-full appearance-none bg-white border border-slate-200 rounded-full px-3.5 py-2 pr-8 text-xs text-slate-700 focus:outline-none"
                    >
                      {ALLOWED_TRANSPORT.map((mode) => (
                        <option key={mode} value={mode}>
                          {mode}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                </div>
              </div>

              {/* Mobile Bottom Action Buttons */}
              <div className="sm:hidden space-y-2.5">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleSubmitNewReferral(false)}
                  className="w-full flex items-center justify-center gap-1.5 bg-[#CC0000] text-white text-xs font-bold py-3 rounded-full"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{submitting ? 'Submitting...' : 'Submit referral'}</span>
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleSubmitNewReferral(true)}
                  className="w-full bg-white text-[#1C75B4] border border-[#1C75B4] text-xs font-semibold py-2.5 rounded-full"
                >
                  Save draft
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Decline & Suggest Another Facility Modal */}
      {declineModalOpen && selectedReferral && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-200 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Decline &amp; Suggest Alternative Facility
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Re-route {selectedReferral.referralCode} ({selectedReferral.patientName}) or
                  decline with clinical reason.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDeclineModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Suggested receiving facility (optional)
                </label>
                <select
                  value={altFacilityId}
                  onChange={(e) => setAltFacilityId(e.target.value)}
                  className="w-full border border-slate-200 rounded-full px-3.5 py-2 text-xs text-slate-700"
                >
                  <option value="">Decline without re-routing</option>
                  {facilities
                    .filter(
                      (f) =>
                        f.type !== 'PHC' &&
                        f.facilityId !== selectedReferral.destinationFacilityId &&
                        f.facilityId !== selectedReferral.originFacilityId
                    )
                    .map((f) => (
                      <option key={f.facilityId} value={String(f.facilityId)}>
                        {f.name} ({f.intakeStatus})
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-slate-700">
                    Clinical reason / handoff note
                  </label>
                  <span className="text-[10px] text-slate-400 tabular-nums">
                    {declineReason.length}/{FIELD_LIMITS.responseNoteMax}
                  </span>
                </div>
                <textarea
                  rows={3}
                  maxLength={FIELD_LIMITS.responseNoteMax}
                  value={declineReason}
                  onChange={(e) => {
                    setDeclineReason(e.target.value);
                    setDeclineError(null);
                  }}
                  placeholder="e.g., ICU beds at capacity; redirecting to Provincial Hospital"
                  className="w-full border border-slate-200 rounded-2xl p-3 text-xs"
                />
                {declineError && (
                  <p className="text-[11px] font-semibold text-[#CC0000] mt-1">
                    {declineError}
                  </p>
                )}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeclineModalOpen(false)}
                className="px-4 py-2 rounded-full border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (!altFacilityId && declineReason.trim().length < 5) {
                    setDeclineError(
                      'Please provide a clinical reason (at least 5 characters) or select an alternative facility.'
                    );
                    return;
                  }
                  await onRespondReferral(selectedReferral.referralId, {
                    action: 'decline',
                    responseNote: declineReason.trim(),
                    alternativeFacilityId: altFacilityId ? Number(altFacilityId) : undefined,
                  });
                  setDeclineModalOpen(false);
                }}
                className="px-4 py-2 rounded-full bg-[#CC0000] hover:bg-[#B30000] text-white text-xs font-bold cursor-pointer"
              >
                {altFacilityId ? 'Re-route referral' : 'Confirm decline'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Attachment Preview Modal */}
      {previewAttachment && selectedReferral && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-200 space-y-4">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-2">
                <FileText className="w-5 h-5 text-[#1C75B4]" />
                <h3 className="text-sm font-bold text-slate-900">{previewAttachment}</h3>
              </div>
              <button
                type="button"
                onClick={() => setPreviewAttachment(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-[#F8FAFC] border border-slate-200 rounded-xl p-4 text-xs text-slate-600 space-y-2">
              <p className="font-semibold text-slate-800">
                Attached Diagnostic Document · {selectedReferral.referralCode}
              </p>
              <p>Patient: {selectedReferral.patientName}</p>
              <p>Origin: {selectedReferral.originFacilityName}</p>
              <p>Preliminary Diagnosis: {selectedReferral.diagnosis}</p>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setPreviewAttachment(null)}
                className="px-4 py-2 rounded-full bg-[#1C75B4] text-white text-xs font-semibold cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
