import React, { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { PrivacyPolicyModal } from './PrivacyPolicyModal.tsx';

export const DataPrivacyDisclaimer: React.FC<{
  variant?: 'default' | 'sidebar';
  className?: string;
}> = ({ variant = 'default', className = '' }) => {
  const isLightOnBlue = variant === 'sidebar';
  const [policyOpen, setPolicyOpen] = useState(false);

  return (
    <>
      <p
        className={`text-[11px] leading-relaxed ${
          isLightOnBlue ? 'text-white/85' : 'text-slate-600'
        } ${className}`}
      >
        Patient data in RUSH is handled under the{' '}
        <button
          type="button"
          onClick={() => setPolicyOpen(true)}
          className={`inline-flex items-center gap-1 font-semibold underline underline-offset-2 transition cursor-pointer text-left ${
            isLightOnBlue
              ? 'text-white hover:text-blue-100'
              : 'text-[#1C75B4] hover:text-[#155a8a]'
          }`}
        >
          <span>Data Privacy Act of 2012 (RA 10173) &amp; Policies</span>
          <ShieldCheck className="w-3 h-3 shrink-0" />
        </button>
        .
      </p>
      <PrivacyPolicyModal open={policyOpen} onClose={() => setPolicyOpen(false)} />
    </>
  );
};

export const RushLogo: React.FC<{
  variant?: 'sidebar' | 'mobile-header' | 'auth-hero' | 'auth-card' | 'register-header';
}> = ({ variant = 'sidebar' }) => {
  const RMark = ({ className = 'w-9 h-9' }: { className?: string }) => (
    <svg
      viewBox="33 20 38 62"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      shapeRendering="geometricPrecision"
      className={className}
      aria-label="RUSH Logo"
    >
      <polygon points="35.8,30.8 43.2,27.1 43.2,76.2 35.8,79.9" fill="#1D78B4" />
      <polygon points="43.2,27.1 51.4,22.5 64.2,29.2 61.2,35.8" fill="#1D78B4" />
      <polygon points="43.2,27.1 61.2,35.8 54.1,39.6 57.0,58.1 49.3,47.8 43.2,53.3" fill="#D00000" />
      <polygon points="54.1,39.6 61.2,35.8 63.7,52.3 57.0,58.1" fill="#1D78B4" />
      <polygon points="43.2,53.3 49.3,47.8 68.0,74.5 62.0,79.9" fill="#1D78B4" />
    </svg>
  );

  if (variant === 'sidebar') {
    return (
      <div className="flex items-center gap-3 select-none">
        <div className="w-11 h-11 bg-white rounded-xl flex items-center justify-center shadow-sm shrink-0 p-1.5">
          <RMark className="w-full h-full" />
        </div>
        <div className="leading-tight">
          <div className="text-[22px] font-extrabold tracking-tight text-[#D00000] drop-shadow-[0_1px_0_rgba(255,255,255,0.2)]">
            RUSH
          </div>
          <div className="text-[11px] font-medium text-white/95 tracking-tight">
            Referral Update &amp; Status Hub
          </div>
        </div>
      </div>
    );
  }

  if (variant === 'mobile-header') {
    return (
      <div className="flex items-center gap-2.5 select-none">
        <div className="w-8 h-8 bg-white rounded-lg flex items-center justify-center p-1 shrink-0">
          <RMark className="w-full h-full" />
        </div>
        <div className="leading-tight">
          <div className="text-[16px] font-extrabold tracking-tight text-white">RUSH</div>
          <div className="text-[9.5px] font-normal text-white/90">
            Referral Update &amp; Status Hub
          </div>
        </div>
      </div>
    );
  }

  if (variant === 'auth-hero') {
    return (
      <div className="flex items-center gap-4 select-none">
        <RMark className="w-20 h-24 sm:w-24 sm:h-28 shrink-0" />
        <div className="leading-none">
          <div className="text-4xl sm:text-5xl font-extrabold tracking-tight text-[#D00000]">
            RUSH
          </div>
          <div className="text-sm sm:text-base font-semibold text-[#1D78B4] mt-1">
            Referral Update &amp; Status Hub
          </div>
        </div>
      </div>
    );
  }

  if (variant === 'auth-card') {
    return (
      <div className="flex flex-col items-center select-none">
        <RMark className="w-9 h-10 mb-2" />
        <div className="text-2xl font-extrabold tracking-tight text-slate-900">
          Log in to <span className="text-[#D00000]">RUSH</span>
        </div>
        <div className="text-xs font-semibold text-[#1D78B4] mt-0.5">
          Referral Update &amp; Status Hub
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center justify-center gap-2.5 select-none">
      <RMark className="w-8 h-9 shrink-0" />
      <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
        Join your facility on <span className="text-[#D00000]">RUSH</span>
      </h1>
    </div>
  );
};

export const SectionTitle: React.FC<{
  title: string;
  rightContent?: React.ReactNode;
  className?: string;
}> = ({ title, rightContent, className = '' }) => (
  <div className={`flex items-center justify-between gap-2 ${className}`}>
    <div className="flex items-center gap-2.5">
      <span className="w-1 h-4 rounded-full bg-[#1C75B4] shrink-0" />
      <h2 className="text-[15px] font-bold text-slate-900 tracking-tight">{title}</h2>
    </div>
    {rightContent}
  </div>
);

export const StatusBadge: React.FC<{
  label: string;
  variant?: string;
}> = ({ label, variant }) => {
  const styles: Record<string, string> = {
    Emergency: 'bg-[#FEE2E2] text-[#DC2626]',
    Emergent: 'bg-[#FEE2E2] text-[#DC2626]',
    Resuscitation: 'bg-[#FEE2E2] text-[#DC2626]',
    Urgent: 'bg-[#FFEDD5] text-[#D97706]',
    'Semi-Urgent': 'bg-[#FFEDD5] text-[#D97706]',
    Routine: 'bg-[#DCFCE7] text-[#15803D]',
    'Non-Urgent': 'bg-[#DCFCE7] text-[#15803D]',
    'In transit': 'bg-[#DBEAFE] text-[#1D4ED8]',
    'In Progress': 'bg-[#DBEAFE] text-[#1D4ED8]',
    'Awaiting response': 'bg-[#FEF3C7] text-[#B45309]',
    Pending: 'bg-[#F1F5F9] text-slate-600',
    Accepted: 'bg-[#DCFCE7] text-[#15803D]',
    Received: 'bg-[#DCFCE7] text-[#15803D]',
    Arrived: 'bg-[#DCFCE7] text-[#15803D]',
    Completed: 'bg-[#DCFCE7] text-[#15803D]',
    'Back-referral sent': 'bg-[#F3E8FF] text-[#7E22CE]',
    Declined: 'bg-[#FEE2E2] text-[#DC2626]',
    Cancelled: 'bg-[#FEE2E2] text-[#DC2626]',
    'Accepting referrals': 'bg-[#DCFCE7] text-[#15803D]',
    'Limited intake': 'bg-[#FEF3C7] text-[#B45309]',
    'Not accepting': 'bg-[#FEE2E2] text-[#DC2626]',
    Available: 'bg-[#DCFCE7] text-[#15803D]',
    Limited: 'bg-[#FEF3C7] text-[#B45309]',
    Unavailable: 'bg-[#FEE2E2] text-[#DC2626]',
    Done: 'bg-[#DCFCE7] text-[#15803D]',
    Draft: 'bg-[#FEF3C7] text-[#B45309]',
    Active: 'bg-[#DCFCE7] text-[#15803D]',
    Suspended: 'bg-[#FFEDD5] text-[#D97706]',
    Rejected: 'bg-[#FEE2E2] text-[#DC2626]',
  };

  const applied = styles[variant || label] || 'bg-slate-100 text-slate-700';
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap shrink-0 ${applied}`}
    >
      {label}
    </span>
  );
};
