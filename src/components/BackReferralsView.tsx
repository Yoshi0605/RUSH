import React, { useEffect, useState } from 'react';
import { Check, ChevronDown, Send, Upload } from 'lucide-react';
import { SectionTitle, StatusBadge } from './RushBrand.tsx';
import { RushDatePicker } from './RushDatePicker.tsx';
import {
  ALLOWED_DISCHARGE_CONDITIONS,
  EMAIL_REGEX,
  FIELD_LIMITS,
  getTodayIsoDate,
  isValidIsoDate,
  isValidPhone,
} from '../lib/validation.ts';
import type { ReferralRecord, UserProfile } from '../types/rush.ts';

interface BackReferralsViewProps {
  currentUser: UserProfile;
  referrals: ReferralRecord[];
  notificationButton: React.ReactNode;
  onSaveOrSendBackReferral: (
    referralId: number,
    payload: {
      finalDiagnosis: string;
      treatmentGiven: string;
      medications: string;
      patientOutcome: string;
      followUpPlan: string;
      followUpDate: string;
      attendingPhysician: string;
      contactForQuestions: string;
      attachmentName?: string;
      submit: boolean;
    }
  ) => Promise<void>;
  onAcknowledgeBackReferral: (referralId: number) => Promise<void>;
}

export const BackReferralsView: React.FC<BackReferralsViewProps> = ({
  currentUser,
  referrals,
  notificationButton,
  onSaveOrSendBackReferral,
  onAcknowledgeBackReferral,
}) => {
  const [backRefTab, setBackRefTab] = useState<'tosend' | 'received'>('tosend');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const toSendList = referrals.filter(
    (r) =>
      r.currentStatus === 'Arrived' ||
      r.currentStatus === 'Accepted' ||
      (r.backReferral && r.backReferral.reportStatus === 'Draft')
  );

  const receivedList = referrals.filter(
    (r) => r.backReferral && r.backReferral.reportStatus === 'Done'
  );

  const activePool = backRefTab === 'tosend' ? toSendList : receivedList;

  const activeRef =
    activePool.find((r) => r.referralId === selectedId) ||
    activePool.find((r) => r.referralCode === 'RF-0009') ||
    activePool[0] ||
    null;

  const [form, setForm] = useState({
    finalDiagnosis: '',
    treatmentDone: '',
    medications: '',
    recommendations: '',
    followUpDate: '',
    conditionOnDischarge: '',
    attendingPhysician: '',
    contactQuestions: '',
    attachmentName: '',
  });

  useEffect(() => {
    if (!activeRef) return;
    const br = activeRef.backReferral;
    setForm({
      finalDiagnosis: br?.finalDiagnosis || '',
      treatmentDone: br?.treatmentGiven || '',
      medications: br?.medications || '',
      recommendations: br?.followUpPlan || '',
      followUpDate: br?.followUpDate || '',
      conditionOnDischarge: br?.patientOutcome || '',
      attendingPhysician: br?.attendingPhysician || currentUser.fullName,
      contactQuestions: br?.contactForQuestions || currentUser.phone || currentUser.email,
      attachmentName: br?.attachmentName || '',
    });
  }, [activeRef?.referralId]);

  const handleSave = async (submit: boolean) => {
    if (!activeRef) return;
    setFormError(null);
    if (form.followUpDate && !isValidIsoDate(form.followUpDate)) {
      setFormError('Please select a valid follow-up date.');
      return;
    }
    const contactVal = form.contactQuestions.trim();
    if (contactVal && !EMAIL_REGEX.test(contactVal) && !isValidPhone(contactVal)) {
      setFormError('Contact for questions must be a valid phone number or email address.');
      return;
    }
    if (submit) {
      if (form.finalDiagnosis.trim().length < FIELD_LIMITS.diagnosisMin) {
        setFormError('Final diagnosis is required (at least 3 characters) before sending to PHC.');
        return;
      }
      if (form.treatmentDone.trim().length < FIELD_LIMITS.diagnosisMin) {
        setFormError('Treatment and procedures done is required before sending.');
        return;
      }
      if (form.recommendations.trim().length < FIELD_LIMITS.diagnosisMin) {
        setFormError('Follow-up recommendations for PHC are required.');
        return;
      }
      if (
        !ALLOWED_DISCHARGE_CONDITIONS.includes(
          form.conditionOnDischarge as (typeof ALLOWED_DISCHARGE_CONDITIONS)[number]
        )
      ) {
        setFormError('Please select a valid condition on discharge.');
        return;
      }
      if (form.attendingPhysician.trim().length < FIELD_LIMITS.fullNameMin) {
        setFormError('Attending physician name is required (at least 2 characters).');
        return;
      }
    }
    setSaving(true);
    try {
      await onSaveOrSendBackReferral(activeRef.referralId, {
        finalDiagnosis: form.finalDiagnosis.trim(),
        treatmentGiven: form.treatmentDone.trim(),
        medications: form.medications.trim(),
        patientOutcome: form.conditionOnDischarge,
        followUpPlan: form.recommendations.trim(),
        followUpDate: form.followUpDate,
        attendingPhysician: form.attendingPhysician.trim(),
        contactForQuestions: form.contactQuestions.trim(),
        attachmentName: form.attachmentName || undefined,
        submit,
      });
      if (submit) {
        setBackRefTab('received');
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save back-referral.');
    } finally {
      setSaving(false);
    }
  };

  const reportStatus = activeRef?.backReferral?.reportStatus || 'Draft';
  const phcAck = activeRef?.backReferral?.phcAcknowledged || 'Pending';

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center justify-between sm:justify-start gap-2">
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
              Back-referrals
            </h1>
            <span className="sm:hidden">
              <StatusBadge label={reportStatus} />
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            {activeRef ? (
              <>
                <span className="hidden sm:inline">
                  Report for {activeRef.referralCode} · send treatment results back to{' '}
                  {activeRef.originFacilityName}
                </span>
                <span className="sm:hidden">
                  {activeRef.referralCode} · {activeRef.patientName} →{' '}
                  {activeRef.originFacilityName}
                </span>
              </>
            ) : (
              'Post-treatment updates and follow-up instructions'
            )}
          </p>
        </div>

        <div className="hidden sm:flex items-center gap-2.5">
          {activeRef && backRefTab === 'tosend' && (
            <>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSave(false)}
                className="bg-white hover:bg-slate-50 text-[#1C75B4] border border-slate-200 text-xs font-semibold px-4 py-2 rounded-full transition cursor-pointer"
              >
                Save draft
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSave(true)}
                className="inline-flex items-center gap-1.5 bg-[#CC0000] hover:bg-[#B30000] disabled:opacity-60 text-white text-xs font-bold px-4 py-2 rounded-full transition cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Send to PHC</span>
              </button>
            </>
          )}
          {activeRef && backRefTab === 'received' && phcAck !== 'Done' && (
            <button
              type="button"
              onClick={() => onAcknowledgeBackReferral(activeRef.referralId)}
              className="inline-flex items-center gap-1.5 bg-[#15803D] hover:bg-green-800 text-white text-xs font-bold px-4 py-2 rounded-full transition cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Acknowledge receipt</span>
            </button>
          )}
          {notificationButton}
        </div>
      </div>

      {/* Sub-pills & Case Picker */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setBackRefTab('tosend');
              setSelectedId(null);
            }}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer ${
              backRefTab === 'tosend'
                ? 'bg-[#1C75B4] text-white'
                : 'bg-white border border-slate-200 text-slate-600'
            }`}
          >
            To send ({toSendList.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setBackRefTab('received');
              setSelectedId(null);
            }}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer ${
              backRefTab === 'received'
                ? 'bg-[#1C75B4] text-white'
                : 'bg-white border border-slate-200 text-slate-600'
            }`}
          >
            Received ({receivedList.length})
          </button>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto max-w-full">
          {activePool.map((item) => (
            <button
              key={item.referralId}
              type="button"
              onClick={() => setSelectedId(item.referralId)}
              className={`px-3 py-1 rounded-full text-[11px] font-bold font-mono-tabular whitespace-nowrap transition cursor-pointer ${
                activeRef?.referralId === item.referralId
                  ? 'bg-slate-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              {item.referralCode} · {item.patientName}
            </button>
          ))}
        </div>
      </div>

      {!activeRef ? (
        <div className="bg-white rounded-2xl p-10 text-center text-xs text-slate-500 border border-slate-200/60">
          No back-referral cases in this tab.
        </div>
      ) : (
        <>
          {/* Metadata Bar */}
          <div className="hidden sm:grid bg-white rounded-2xl p-4 border border-slate-200/60 shadow-2xs grid-cols-5 gap-4">
            <div>
              <div className="text-[10px] font-medium text-slate-400">Referral ID</div>
              <div className="text-xs font-bold text-slate-900 mt-0.5 font-mono-tabular">
                {activeRef.referralCode}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-medium text-slate-400">Patient</div>
              <div className="text-xs font-bold text-slate-900 mt-0.5">
                {activeRef.patientName}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-medium text-slate-400">Referring facility</div>
              <div className="text-xs font-bold text-slate-900 mt-0.5">
                {activeRef.originFacilityName}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-medium text-slate-400">Admitted</div>
              <div className="text-xs font-bold text-slate-900 mt-0.5 tabular-nums">
                {activeRef.backReferral?.admittedDate ||
                  new Date(activeRef.createdAt).toLocaleDateString()}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-medium text-slate-400">Discharged</div>
              <div className="text-xs font-bold text-slate-900 mt-0.5 tabular-nums">
                {activeRef.backReferral?.dischargedDate || new Date().toLocaleDateString()}
              </div>
            </div>
          </div>

          {formError && (
            <div className="bg-red-50 border border-red-200 text-[#CC0000] text-xs font-semibold px-4 py-3 rounded-xl">
              {formError}
            </div>
          )}

          {/* 2-Column Form Layout */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left Form Cards */}
            <div className="lg:col-span-8 space-y-5">
              <div className="bg-white rounded-2xl p-5 border border-slate-200/60 shadow-2xs space-y-3.5">
                <SectionTitle title="Treatment summary" />
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[11px] font-semibold text-slate-700">
                      Final diagnosis
                    </label>
                    <span className="text-[10px] text-slate-400 tabular-nums">
                      {form.finalDiagnosis.length}/{FIELD_LIMITS.diagnosisMax}
                    </span>
                  </div>
                  <textarea
                    rows={2}
                    maxLength={FIELD_LIMITS.diagnosisMax}
                    value={form.finalDiagnosis}
                    onChange={(e) => setForm({ ...form, finalDiagnosis: e.target.value })}
                    placeholder="Diagnosis at discharge"
                    className="w-full border border-slate-200 rounded-2xl p-3 text-xs focus:outline-none focus:ring-2 focus:ring-[#1C75B4]"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[11px] font-semibold text-slate-700">
                      Treatment and procedures done
                    </label>
                    <span className="text-[10px] text-slate-400 tabular-nums">
                      {form.treatmentDone.length}/{FIELD_LIMITS.backRefTreatmentMax}
                    </span>
                  </div>
                  <textarea
                    rows={2}
                    maxLength={FIELD_LIMITS.backRefTreatmentMax}
                    value={form.treatmentDone}
                    onChange={(e) => setForm({ ...form, treatmentDone: e.target.value })}
                    placeholder="Summary of care given"
                    className="w-full border border-slate-200 rounded-2xl p-3 text-xs focus:outline-none focus:ring-2 focus:ring-[#1C75B4]"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[11px] font-semibold text-slate-700">
                      Medications on discharge
                    </label>
                    <span className="text-[10px] text-slate-400 tabular-nums">
                      {form.medications.length}/{FIELD_LIMITS.backRefMedsMax}
                    </span>
                  </div>
                  <textarea
                    rows={2}
                    maxLength={FIELD_LIMITS.backRefMedsMax}
                    value={form.medications}
                    onChange={(e) => setForm({ ...form, medications: e.target.value })}
                    placeholder="Drug, dose, frequency"
                    className="w-full border border-slate-200 rounded-2xl p-3 text-xs focus:outline-none focus:ring-2 focus:ring-[#1C75B4]"
                  />
                </div>
              </div>

              <div className="bg-white rounded-2xl p-5 border border-slate-200/60 shadow-2xs space-y-3.5">
                <SectionTitle title="Follow-up instructions for PHC" />
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[11px] font-semibold text-slate-700">
                      Recommendations
                    </label>
                    <span className="text-[10px] text-slate-400 tabular-nums">
                      {form.recommendations.length}/{FIELD_LIMITS.backRefPlanMax}
                    </span>
                  </div>
                  <textarea
                    rows={2}
                    maxLength={FIELD_LIMITS.backRefPlanMax}
                    value={form.recommendations}
                    onChange={(e) => setForm({ ...form, recommendations: e.target.value })}
                    placeholder="What the PHC should monitor or continue"
                    className="w-full border border-slate-200 rounded-2xl p-3 text-xs focus:outline-none focus:ring-2 focus:ring-[#1C75B4]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Follow-up date
                    </label>
                    <RushDatePicker
                      value={form.followUpDate}
                      onChange={(iso) => setForm({ ...form, followUpDate: iso })}
                      minDate={getTodayIsoDate()}
                      yearStart={new Date().getFullYear()}
                      yearEnd={new Date().getFullYear() + 5}
                      presets={[
                        { label: '+7 days', daysFromToday: 7 },
                        { label: '+14 days', daysFromToday: 14 },
                        { label: '+1 month', daysFromToday: 30 },
                      ]}
                      placeholder="MM/DD/YYYY"
                      ariaLabel="Follow-up date"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Condition on discharge
                    </label>
                    <div className="relative">
                      <select
                        value={form.conditionOnDischarge}
                        onChange={(e) =>
                          setForm({ ...form, conditionOnDischarge: e.target.value })
                        }
                        className="w-full appearance-none bg-white border border-slate-200 rounded-full px-3.5 py-2 pr-8 text-xs text-slate-600 focus:outline-none"
                      >
                        <option value="">Select</option>
                        {ALLOWED_DISCHARGE_CONDITIONS.map((cond) => (
                          <option key={cond} value={cond}>
                            {cond}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    </div>
                  </div>
                </div>

                <label className="flex items-center justify-center gap-2 bg-[#F8FAFC] border border-dashed border-[#1C75B4]/60 hover:border-[#1C75B4] rounded-xl py-3.5 px-4 text-xs font-semibold text-[#1C75B4] cursor-pointer transition">
                  <Upload className="w-4 h-4" />
                  <span>
                    {form.attachmentName || 'Attach discharge summary or results'}
                  </span>
                  <input
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      if (file.size > 10 * 1024 * 1024) {
                        setFormError('Attachment file size must not exceed 10 MB.');
                        return;
                      }
                      setFormError(null);
                      setForm({ ...form, attachmentName: file.name.slice(0, 140) });
                    }}
                  />
                </label>
              </div>
            </div>

            {/* Right Column: Report Status & Prepared By */}
            <div className="lg:col-span-4 space-y-5">
              <div className="hidden sm:block bg-white rounded-2xl p-5 border border-slate-200/60 shadow-2xs">
                <SectionTitle title="Report status" className="mb-3.5" />
                <div className="divide-y divide-slate-100 text-xs">
                  <div className="py-2.5 flex items-center justify-between">
                    <span className="text-slate-700 font-medium">Patient arrived</span>
                    <StatusBadge label="Done" />
                  </div>
                  <div className="py-2.5 flex items-center justify-between">
                    <span className="text-slate-700 font-medium">Treatment</span>
                    <StatusBadge label="Done" />
                  </div>
                  <div className="py-2.5 flex items-center justify-between">
                    <span className="text-slate-700 font-medium">Back-referral report</span>
                    <StatusBadge label={reportStatus} />
                  </div>
                  <div className="py-2.5 flex items-center justify-between">
                    <span className="text-slate-700 font-medium">PHC acknowledged</span>
                    <StatusBadge label={phcAck} />
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-2xl p-5 border border-slate-200/60 shadow-2xs space-y-3.5">
                <SectionTitle title="Prepared by" />
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Attending physician
                  </label>
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.attendingPhysicianMax}
                    value={form.attendingPhysician}
                    onChange={(e) => setForm({ ...form, attendingPhysician: e.target.value })}
                    placeholder="Name, PRC license no."
                    className="w-full border border-slate-200 rounded-full px-3.5 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#1C75B4]"
                  />
                </div>
                <div className="hidden sm:block">
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Contact for questions
                  </label>
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.contactQuestionsMax}
                    value={form.contactQuestions}
                    onChange={(e) => setForm({ ...form, contactQuestions: e.target.value })}
                    placeholder="Phone or email"
                    className="w-full border border-slate-200 rounded-full px-3.5 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#1C75B4]"
                  />
                </div>
              </div>

              {/* Mobile Action Buttons */}
              <div className="sm:hidden space-y-2.5">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSave(true)}
                  className="w-full flex items-center justify-center gap-1.5 bg-[#CC0000] text-white text-xs font-bold py-3 rounded-full"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Send to PHC</span>
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSave(false)}
                  className="w-full bg-white text-[#1C75B4] border border-[#1C75B4] text-xs font-semibold py-2.5 rounded-full"
                >
                  Save draft
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
