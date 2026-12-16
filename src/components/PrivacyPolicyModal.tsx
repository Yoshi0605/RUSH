import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Building2,
  ExternalLink,
  FileCheck2,
  Lock,
  Scale,
  ShieldCheck,
  X,
} from 'lucide-react';

interface PrivacyPolicyModalProps {
  open: boolean;
  onClose: () => void;
}

type PolicySectionId =
  | 'dpa'
  | 'uhc'
  | 'confidentiality'
  | 'security'
  | 'rights';

const POLICY_SECTIONS: Array<{
  id: PolicySectionId;
  num: string;
  title: string;
  shortTitle: string;
  subtitle: string;
  icon: typeof ShieldCheck;
  clauses: Array<{ heading: string; body: string }>;
}> = [
  {
    id: 'dpa',
    num: '01',
    title: 'Data Privacy Act of 2012 (Republic Act No. 10173)',
    shortTitle: 'RA 10173 · Data Privacy',
    subtitle:
      'Lawful processing, proportionality, and protection of personal and sensitive health information',
    icon: ShieldCheck,
    clauses: [
      {
        heading: 'Lawful Basis for Sensitive Personal Information (Section 13)',
        body: 'All patient demographics, vital signs, clinical impressions, diagnostic attachments, and staff credentials encoded in RUSH constitute Sensitive Personal Information. Processing is strictly anchored on Section 13(e) of RA 10173, which authorizes processing necessary for medical treatment, emergency triage, and healthcare coordination carried out by licensed medical practitioners and accredited healthcare institutions.',
      },
      {
        heading: 'Transparency, Legitimate Purpose, and Proportionality',
        body: 'Only clinical and administrative data directly required to coordinate inter-facility patient transfers, ambulance dispatch, and back-referral continuity of care are collected. Facility personnel must refrain from encoding extraneous personal identifiers unrelated to the clinical encounter.',
      },
      {
        heading: 'Retention, Archiving, and Disposal',
        body: 'Referral logs, status timelines, and back-referral summaries are retained in encrypted facility databases in accordance with Department of Health (DOH) medical records retention schedules and National Privacy Commission (NPC) Circulars on Healthcare Data Governance.',
      },
    ],
  },
  {
    id: 'uhc',
    num: '02',
    title: 'Universal Health Care Act (RA 11223) & Two-Way Referral Standards',
    shortTitle: 'RA 11223 · UHC Network',
    subtitle:
      'Integrated Health Care Provider Network (HCPN) coordination and back-referral continuity',
    icon: Building2,
    clauses: [
      {
        heading: 'Primary Care to Specialized Facility Navigation',
        body: 'Consistent with Republic Act No. 11223 and DOH Administrative Order No. 2020-0019, Primary Healthcare Centers (PHCs) and Specialized Receiving Hospitals share real-time bed, service availability, and triage urgency classifications to prevent unsafe transfers and minimize delays in emergency stabilization.',
      },
      {
        heading: 'Mandatory Back-Referral & Continuity of Care',
        body: 'Upon stabilization, inpatient management, or discharge at the receiving facility, attending clinicians must transmit a formal Back-Referral Summary (final diagnosis, procedures rendered, discharge medications, and follow-up schedule) back to the originating PHC for ongoing community-level monitoring.',
      },
      {
        heading: 'Inter-Facility Communication Accountability',
        body: 'Live referral messaging threads and transport status updates form part of the official clinical coordination record between the referring and receiving facilities and must remain professional, accurate, and clinically relevant.',
      },
    ],
  },
  {
    id: 'confidentiality',
    num: '03',
    title: 'Health Sector Confidentiality & Telemedicine Ethics',
    shortTitle: 'Medical Confidentiality',
    subtitle:
      'Professional secrecy, DOH eHealth guidelines, and authorized clinical disclosure',
    icon: FileCheck2,
    clauses: [
      {
        heading: 'Duty of Confidentiality Across Staff Roles',
        body: 'Physicians, nurses, midwives, referral coordinators, records officers, and facility administrators accessing RUSH are bound by professional medical secrecy and the Data Privacy Act oath of confidentiality. Viewing or discussing patient referrals outside legitimate care duties is strictly prohibited.',
      },
      {
        heading: 'Administrative Boundary Principle',
        body: 'Facility Administrators manage staff onboarding, PRC/employee credential verification, role assignments, and service directories. Role-based separation ensures non-clinical administrative duties remain distinct from clinical sign-off.',
      },
      {
        heading: 'Patient & Next-of-Kin Informed Notification',
        body: 'Referring facilities must inform the patient or authorized representative that clinical details and transfer status are electronically transmitted to the designated receiving hospital for timely medical care.',
      },
    ],
  },
  {
    id: 'security',
    num: '04',
    title: 'Information Security & Cybercrime Compliance (RA 10175)',
    shortTitle: 'RA 10175 · Security',
    subtitle:
      'Technical, organizational, and physical safeguards governing the RUSH platform',
    icon: Lock,
    clauses: [
      {
        heading: 'Access Control, Authentication, and Facility Isolation',
        body: 'All accounts require facility affiliation verification and administrator approval prior to clinical access. Staff positions, work email addresses, and assigned facilities are locked against unauthorized self-modification after onboarding.',
      },
      {
        heading: 'Encryption, Validation, and Audit Logging',
        body: 'Communications between client browsers and RUSH servers are protected over HTTPS/TLS, and referral databases enforce strict input validation, parameterized queries, and immutable audit trails recording referral acceptance, transport progression, role edits, and staff approvals.',
      },
      {
        heading: 'Prohibited Conduct (RA 10175 Alignment)',
        body: 'Sharing login credentials, falsifying triage urgency or PRC license entries, attempting unauthorized cross-facility data access, or exporting patient records to unapproved personal devices constitutes a violation of facility policy and the Cybercrime Prevention Act of 2012.',
      },
    ],
  },
  {
    id: 'rights',
    num: '05',
    title: 'Data Subject Rights & Incident Escalation',
    shortTitle: 'Rights & Governance',
    subtitle:
      'Patient & staff rights under Chapter IV of RA 10173 and breach notification procedures',
    icon: Scale,
    clauses: [
      {
        heading: 'Rights of Data Subjects (Patients & Health Workers)',
        body: 'Under RA 10173, patients and registered health workers hold the right to be informed of data processing activities, the right to reasonable access to their records, the right to rectification of inaccurate or outdated entries, and the right to file formal privacy inquiries with their Facility Data Protection Officer (DPO).',
      },
      {
        heading: 'Correction of Locked Account Attributes',
        body: 'To preserve institutional accountability, your assigned Facility, Work Email, and Position cannot be altered independently in Profile Settings. Should a reassignment or promotion occur, submit a verification update through your Facility Administrator.',
      },
      {
        heading: 'Security Incident & Breach Reporting (NPC Circular 16-03)',
        body: 'Suspected unauthorized disclosure, misplaced mobile terminals with active sessions, or erroneous cross-facility transmissions must be reported immediately to the Facility Administrator and DPO for containment and regulatory assessment within the statutory 72-hour window.',
      },
    ],
  },
];

export const PrivacyPolicyModal: React.FC<PrivacyPolicyModalProps> = ({ open, onClose }) => {
  const [activeSection, setActiveSection] = useState<PolicySectionId>('dpa');

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  const current =
    POLICY_SECTIONS.find((s) => s.id === activeSection) || POLICY_SECTIONS[0];
  const ActiveIcon = current.icon;

  return createPortal(
    <div
      className="fixed inset-0 z-[999] bg-slate-900/55 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rush-privacy-policy-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white rounded-2xl sm:rounded-3xl max-w-4xl w-full h-[min(640px,88vh)] flex flex-col shadow-2xl border border-slate-200 overflow-hidden text-left">
        {/* Formal RUSH Blue Header */}
        <div className="bg-[#1C75B4] text-white px-5 py-4 sm:px-7 sm:py-5 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-blue-100 tracking-wide">
                RUSH · Governance &amp; Legal Compliance
              </div>
              <h2
                id="rush-privacy-policy-title"
                className="text-base sm:text-lg font-bold text-white leading-snug mt-0.5"
              >
                Data Privacy Act (RA 10173) &amp; Healthcare Referral Policies
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close privacy policy panel"
            className="p-2 rounded-xl text-white/85 hover:text-white hover:bg-white/15 transition cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body Layout: Left Section Index + Right Formal Policy Clauses */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row bg-[#EDF3FB]/45">
          {/* Left Navigation Rail */}
          <nav
            aria-label="Policy sections"
            className="md:w-64 shrink-0 bg-[#EDF3FB] border-b md:border-b-0 md:border-r border-slate-200/80 p-3 sm:p-4 flex md:flex-col gap-1.5 overflow-x-auto"
          >
            {POLICY_SECTIONS.map((sec) => {
              const Icon = sec.icon;
              const isSelected = sec.id === activeSection;
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => setActiveSection(sec.id)}
                  className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-left text-xs font-semibold transition whitespace-nowrap md:whitespace-normal shrink-0 cursor-pointer ${
                    isSelected
                      ? 'bg-[#1C75B4] text-white shadow-xs'
                      : 'bg-white/80 md:bg-transparent text-slate-700 hover:bg-white'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isSelected ? 'text-white' : 'text-[#1C75B4]'
                    }`}
                  />
                  <span className="leading-tight">
                    <span
                      className={`mr-1.5 font-mono-tabular text-[11px] ${
                        isSelected ? 'text-blue-100' : 'text-slate-400'
                      }`}
                    >
                      {sec.num}.
                    </span>
                    {sec.shortTitle}
                  </span>
                </button>
              );
            })}
          </nav>

          {/* Right Formal Content Area */}
          <div className="flex-1 overflow-y-auto p-5 sm:p-7 bg-white">
            <div className="pb-4 border-b border-slate-100">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#1C75B4]">
                <ActiveIcon className="w-4 h-4" />
                <span>Section {current.num}</span>
              </div>
              <h3 className="text-base sm:text-lg font-bold text-slate-900 mt-1 leading-snug">
                {current.title}
              </h3>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                {current.subtitle}
              </p>
            </div>

            <div className="divide-y divide-slate-100 mt-2">
              {current.clauses.map((clause, index) => (
                <section key={clause.heading} className="py-4 first:pt-3 last:pb-1">
                  <h4 className="text-xs sm:text-[13px] font-bold text-slate-900">
                    {current.num}.{index + 1} {clause.heading}
                  </h4>
                  <p className="text-xs text-slate-600 leading-relaxed mt-1.5">
                    {clause.body}
                  </p>
                </section>
              ))}
            </div>

            <div className="mt-5 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
              <span>
                Applicable Frameworks: RA 10173 · RA 11223 · RA 10175 · DOH HCPN Standards
              </span>
              <a
                href="https://privacy.gov.ph/data-privacy-act/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-[#1C75B4] hover:underline"
              >
                <span>National Privacy Commission</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="bg-slate-50 border-t border-slate-200 px-5 py-3.5 sm:px-7 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
          <p className="text-[11px] text-slate-500">
            By using RUSH, authorized facility personnel agree to handle patient records strictly
            within these statutory safeguards.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="bg-[#CC0000] hover:bg-[#B30000] text-white text-xs font-bold px-5 py-2.5 rounded-full transition whitespace-nowrap shrink-0 cursor-pointer self-end sm:self-auto"
          >
            Acknowledge &amp; close
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
