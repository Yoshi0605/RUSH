import React, { useState } from 'react';
import { CheckCircle2, ChevronDown, Eye, EyeOff, Loader2, Upload, X } from 'lucide-react';
import { DataPrivacyDisclaimer, RushLogo, SectionTitle } from './RushBrand.tsx';
import {
  EMAIL_REGEX,
  FIELD_LIMITS,
  IDENTIFIER_REGEX,
  PRC_REGEX,
  isValidPhone,
  sanitizePhoneInput,
} from '../lib/validation.ts';
import type { PublicFacilityOption } from '../types/rush.ts';

interface LoginViewProps {
  facilities: PublicFacilityOption[];
  facilitiesLoading?: boolean;
  facilitiesError?: string | null;
  onRetryFacilities?: () => void;
  selectedFacilityId: string;
  onSelectFacilityId: (id: string) => void;
  onCredentialLogin: (payload: {
    facilityId: number;
    identifier: string;
    password: string;
  }) => Promise<void>;
  onForgotPassword: (payload: { facilityId?: number; identifier: string }) => Promise<string>;
  onGoogleLogin: () => Promise<void>;
  onSwitchToRegister: () => void;
  authLoading: boolean;
  authError: string | null;
}

export const LoginView: React.FC<LoginViewProps> = ({
  facilities,
  facilitiesLoading = false,
  facilitiesError = null,
  onRetryFacilities,
  selectedFacilityId,
  onSelectFacilityId,
  onCredentialLogin,
  onForgotPassword,
  onGoogleLogin,
  onSwitchToRegister,
  authLoading,
  authError,
}) => {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{
    facility?: string;
    identifier?: string;
    password?: string;
  }>({});

  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotIdentifier, setForgotIdentifier] = useState('');
  const [forgotMessage, setForgotMessage] = useState<string | null>(null);
  const [forgotError, setForgotError] = useState<string | null>(null);
  const [forgotLoading, setForgotLoading] = useState(false);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextErrors: { facility?: string; identifier?: string; password?: string } = {};

    if (!selectedFacilityId) {
      nextErrors.facility = 'Please select your facility.';
    }
    const cleanId = identifier.trim();
    if (!cleanId) {
      nextErrors.identifier = 'Email or username is required.';
    } else if (!IDENTIFIER_REGEX.test(cleanId)) {
      nextErrors.identifier = 'Enter a valid email or username (min. 3 characters, no spaces).';
    }
    if (!password) {
      nextErrors.password = 'Password is required.';
    } else if (password.length < 6) {
      nextErrors.password = 'Password must be at least 6 characters.';
    }

    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    await onCredentialLogin({
      facilityId: Number(selectedFacilityId),
      identifier: cleanId,
      password,
    });
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotError(null);
    setForgotMessage(null);
    const clean = forgotIdentifier.trim();
    if (clean.length < 3) {
      setForgotError('Please enter your work email or username.');
      return;
    }
    setForgotLoading(true);
    try {
      const msg = await onForgotPassword({
        facilityId: selectedFacilityId ? Number(selectedFacilityId) : undefined,
        identifier: clean,
      });
      setForgotMessage(msg);
    } catch (err) {
      setForgotError(err instanceof Error ? err.message : 'Unable to send reset request.');
    } finally {
      setForgotLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-white flex flex-col lg:flex-row items-center justify-center p-6 sm:p-10 lg:p-16 gap-10 lg:gap-24">
      {/* Left Hero Brand Section */}
      <div className="w-full max-w-md flex flex-col items-center lg:items-start text-center lg:text-left">
        <RushLogo variant="auth-hero" />
        <p className="mt-6 text-sm sm:text-[15px] text-slate-900 leading-relaxed max-w-sm">
          Welcome to <span className="text-[#CC0000] font-semibold">RUSH</span>: A Referral Update
          &amp; Status Hub of Real-Time Electronic Referral Tracking for Primary Healthcare &amp;
          Specialized Facilities.
        </p>
      </div>

      {/* Right #A6C8FF Login Card matching Log in · Desktop & Mobile PDFs */}
      <div className="w-full max-w-[400px] flex flex-col items-center">
        <div className="w-full bg-[#A6C8FF] rounded-[28px] p-7 sm:p-9 shadow-sm">
          <RushLogo variant="auth-card" />

          <form onSubmit={handleLoginSubmit} noValidate className="mt-6 space-y-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-900 mb-1.5">
                Facility type <span className="text-[#CC0000]">*</span>
              </label>
              <div className="relative">
                <select
                  value={selectedFacilityId}
                  onChange={(e) => {
                    onSelectFacilityId(e.target.value);
                    if (fieldErrors.facility) {
                      setFieldErrors((prev) => ({ ...prev, facility: undefined }));
                    }
                  }}
                  aria-invalid={Boolean(fieldErrors.facility)}
                  className={`w-full appearance-none bg-white text-sm rounded-full px-4 py-3 pr-10 focus:outline-none focus:ring-2 focus:ring-[#1C75B4] ${
                    selectedFacilityId ? 'text-slate-900' : 'text-slate-500'
                  } ${fieldErrors.facility ? 'ring-2 ring-[#CC0000]' : ''}`}
                >
                  <option value="">
                    {facilitiesLoading ? 'Loading facilities...' : 'Select your Facility'}
                  </option>
                  {facilities.some((f) => f.type === 'PHC') && (
                    <optgroup label="Primary Care (PHC / RHU)">
                      {facilities
                        .filter((f) => f.type === 'PHC')
                        .map((f) => (
                          <option key={f.facilityId} value={String(f.facilityId)}>
                            {f.name}
                          </option>
                        ))}
                    </optgroup>
                  )}
                  {facilities.some((f) => f.type !== 'PHC') && (
                    <optgroup label="Specialized / Receiving Hospitals">
                      {facilities
                        .filter((f) => f.type !== 'PHC')
                        .map((f) => (
                          <option key={f.facilityId} value={String(f.facilityId)}>
                            {f.name} ({f.level})
                          </option>
                        ))}
                    </optgroup>
                  )}
                </select>
                <ChevronDown className="w-4 h-4 text-slate-500 absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
              {facilitiesError && (
                <div className="mt-1.5 px-2 flex items-center justify-between gap-2 text-[11px] font-semibold text-[#B30000]">
                  <span>{facilitiesError}</span>
                  {onRetryFacilities && (
                    <button
                      type="button"
                      onClick={onRetryFacilities}
                      className="underline hover:no-underline shrink-0 cursor-pointer"
                    >
                      Retry
                    </button>
                  )}
                </div>
              )}
              {fieldErrors.facility && (
                <p className="text-[11px] font-semibold text-[#B30000] mt-1 px-2">
                  {fieldErrors.facility}
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-900 mb-1.5">
                Email or username <span className="text-[#CC0000]">*</span>
              </label>
              <input
                type="text"
                maxLength={FIELD_LIMITS.identifierMax}
                autoComplete="username"
                placeholder="name@facility.gov.ph"
                value={identifier}
                onChange={(e) => {
                  setIdentifier(e.target.value);
                  if (fieldErrors.identifier) {
                    setFieldErrors((prev) => ({ ...prev, identifier: undefined }));
                  }
                }}
                aria-invalid={Boolean(fieldErrors.identifier)}
                className={`w-full bg-white text-sm text-slate-900 placeholder:text-slate-400 rounded-full px-4 py-3 focus:outline-none focus:ring-2 focus:ring-[#1C75B4] ${
                  fieldErrors.identifier ? 'ring-2 ring-[#CC0000]' : ''
                }`}
              />
              {fieldErrors.identifier && (
                <p className="text-[11px] font-semibold text-[#B30000] mt-1 px-2">
                  {fieldErrors.identifier}
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-900 mb-1.5">
                Password <span className="text-[#CC0000]">*</span>
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  maxLength={FIELD_LIMITS.passwordMax}
                  autoComplete="current-password"
                  placeholder="********"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (fieldErrors.password) {
                      setFieldErrors((prev) => ({ ...prev, password: undefined }));
                    }
                  }}
                  aria-invalid={Boolean(fieldErrors.password)}
                  className={`w-full bg-white text-sm text-slate-900 placeholder:text-slate-400 rounded-full pl-4 pr-11 py-3 focus:outline-none focus:ring-2 focus:ring-[#1C75B4] ${
                    fieldErrors.password ? 'ring-2 ring-[#CC0000]' : ''
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {fieldErrors.password && (
                <p className="text-[11px] font-semibold text-[#B30000] mt-1 px-2">
                  {fieldErrors.password}
                </p>
              )}
            </div>

            {authError && (
              <div className="bg-white/95 border border-red-300 text-[#CC0000] text-xs font-medium rounded-2xl px-3.5 py-2.5">
                {authError}
              </div>
            )}

            <div className="pt-2">
              <button
                type="submit"
                disabled={authLoading}
                className="w-full bg-[#CC0000] hover:bg-[#B30000] disabled:opacity-70 text-white font-bold text-sm sm:text-base py-3 px-4 rounded-full shadow-xs transition flex items-center justify-center gap-2 cursor-pointer"
              >
                {authLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Logging in...</span>
                  </>
                ) : (
                  <span>Log in</span>
                )}
              </button>
            </div>

            <div className="text-center space-y-2.5 pt-1">
              <div>
                <button
                  type="button"
                  onClick={() => {
                    setForgotIdentifier(identifier);
                    setForgotError(null);
                    setForgotMessage(null);
                    setForgotOpen(true);
                  }}
                  className="text-xs font-medium text-slate-900 hover:underline cursor-pointer"
                >
                  Forgot password?
                </button>
              </div>

              <p className="text-xs text-slate-900">
                Don&apos;t have an account?{' '}
                <button
                  type="button"
                  onClick={onSwitchToRegister}
                  className="text-[#CC0000] font-semibold hover:underline cursor-pointer"
                >
                  Register now
                </button>
              </p>

              <div className="flex items-center gap-2.5 pt-1">
                <div className="h-px bg-[#1C75B4]/25 flex-1" />
                <span className="text-[10px] font-semibold text-slate-700 uppercase">or</span>
                <div className="h-px bg-[#1C75B4]/25 flex-1" />
              </div>

              <button
                type="button"
                disabled={authLoading}
                onClick={onGoogleLogin}
                className="w-full bg-white hover:bg-slate-50 disabled:opacity-70 text-slate-800 font-semibold text-xs py-2.5 px-4 rounded-full shadow-2xs transition flex items-center justify-center gap-2 cursor-pointer"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-8.97Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
                <span>Continue with Google</span>
              </button>
            </div>
          </form>
        </div>

        <DataPrivacyDisclaimer className="mt-4 text-center max-w-xs" />
      </div>

      {/* Forgot Password Modal */}
      {forgotOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleForgotSubmit}
            className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-xl border border-slate-200 space-y-4"
          >
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">Reset RUSH Password</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Send a credential reset request to your Facility Administrator.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setForgotOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Work email or username <span className="text-[#CC0000]">*</span>
              </label>
              <input
                type="text"
                value={forgotIdentifier}
                onChange={(e) => setForgotIdentifier(e.target.value)}
                placeholder="name@facility.gov.ph"
                className="w-full border border-slate-200 rounded-full px-3.5 py-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#1C75B4]"
              />
            </div>

            {forgotError && (
              <div className="text-xs font-medium text-[#CC0000] bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                {forgotError}
              </div>
            )}

            {forgotMessage && (
              <div className="text-xs font-medium text-[#15803D] bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
                {forgotMessage}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setForgotOpen(false)}
                className="px-4 py-2 rounded-full border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={forgotLoading}
                className="px-4 py-2 rounded-full bg-[#CC0000] hover:bg-[#B30000] disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
              >
                {forgotLoading ? 'Sending...' : 'Request reset'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

interface RegisterViewProps {
  facilities: PublicFacilityOption[];
  facilitiesLoading?: boolean;
  facilitiesError?: string | null;
  onRetryFacilities?: () => void;
  onSubmitCredentialRegistration: (payload: {
    accountType: 'phc' | 'specialized';
    fullName: string;
    position: string;
    facilityId: number;
    email: string;
    phone: string;
    password: string;
    confirmPassword: string;
    idDocumentName: string;
    prcLicense: string;
  }) => Promise<void>;
  onGoogleRegister: (payload: {
    accountType: 'phc' | 'specialized';
    fullName: string;
    position: string;
    facilityId: number;
    phone: string;
    idDocumentName: string;
    prcLicense: string;
  }) => Promise<void>;
  onSwitchToLogin: () => void;
  authLoading: boolean;
  authError: string | null;
}

export const RegisterView: React.FC<RegisterViewProps> = ({
  facilities,
  facilitiesLoading = false,
  facilitiesError = null,
  onRetryFacilities,
  onSubmitCredentialRegistration,
  onGoogleRegister,
  onSwitchToLogin,
  authLoading,
  authError,
}) => {
  const [accountType, setAccountType] = useState<'phc' | 'specialized'>('phc');
  const [fullName, setFullName] = useState('');
  const [position, setPosition] = useState('');
  const [facilityId, setFacilityId] = useState('');
  const [prcLicense, setPrcLicense] = useState('');
  const [idFileName, setIdFileName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submittedSuccess, setSubmittedSuccess] = useState(false);

  const steps = [
    { num: 1, title: 'Create your account', sub: 'Fill in your details and facility' },
    { num: 2, title: 'Get verified', sub: "Wait for your facility's confirmation" },
    {
      num: 3,
      title: 'Welcome to RUSH',
      sub: 'You get an email once access is approved',
      highlightRush: true,
    },
  ];

  const validateRequiredFields = (requireCredentials: boolean) => {
    const errors: Record<string, string> = {};
    const trimmedName = fullName.trim();
    if (
      trimmedName.length < FIELD_LIMITS.fullNameMin ||
      trimmedName.length > FIELD_LIMITS.fullNameMax
    ) {
      errors.fullName = `Full name must be ${FIELD_LIMITS.fullNameMin}–${FIELD_LIMITS.fullNameMax} characters.`;
    }
    if (!position) {
      errors.position = 'Please select your position.';
    }
    const trimmedPrc = prcLicense.trim();
    if (trimmedPrc && !PRC_REGEX.test(trimmedPrc)) {
      errors.prcLicense = 'PRC license must be 4–30 alphanumeric characters or hyphens.';
    }
    if (!facilityId) {
      errors.facilityId = 'Please select your facility.';
    }
    if (!idFileName) {
      errors.idFileName = 'Please attach your PRC or employee ID file.';
    }
    if (phone.trim() && !isValidPhone(phone)) {
      errors.phone = 'Enter a valid mobile number (e.g., 09XX XXX XXXX).';
    }
    if (requireCredentials) {
      if (!EMAIL_REGEX.test(email.trim()) || email.trim().length > FIELD_LIMITS.emailMax) {
        errors.email = 'Please enter a valid work email address.';
      }
      if (!isValidPhone(phone)) {
        errors.phone = 'Enter a valid mobile number (e.g., 09XX XXX XXXX).';
      }
      if (password.length < FIELD_LIMITS.passwordMin || password.length > FIELD_LIMITS.passwordMax) {
        errors.password = `Password must be ${FIELD_LIMITS.passwordMin}–${FIELD_LIMITS.passwordMax} characters.`;
      }
      if (password !== confirmPassword) {
        errors.confirmPassword = 'Passwords do not match.';
      }
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateRequiredFields(true)) return;
    await onSubmitCredentialRegistration({
      accountType,
      fullName: fullName.trim(),
      position,
      facilityId: Number(facilityId),
      email: email.trim(),
      phone: phone.trim(),
      password,
      confirmPassword,
      idDocumentName: idFileName,
      prcLicense: prcLicense.trim(),
    });
    setSubmittedSuccess(true);
  };

  const handleGoogleSubmit = async () => {
    if (!validateRequiredFields(false)) return;
    await onGoogleRegister({
      accountType,
      fullName: fullName.trim(),
      position,
      facilityId: Number(facilityId),
      phone: phone.trim(),
      idDocumentName: idFileName,
      prcLicense: prcLicense.trim(),
    });
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row">
      {/* Left Blue Sidebar Panel (#1C75B4) */}
      <div className="w-full lg:w-[340px] xl:w-[380px] lg:sticky lg:top-0 lg:h-screen bg-[#1C75B4] text-white p-7 sm:p-10 flex flex-col justify-between shrink-0 overflow-y-auto">
        <div>
          <RushLogo variant="sidebar" />

          <h2 className="text-2xl sm:text-[26px] font-bold leading-snug mt-8">
            Join your facility on{' '}
            <span className="text-[#FFE4E6] font-extrabold">RUSH</span>
          </h2>
          <p className="text-xs sm:text-[13px] text-white/90 mt-3 leading-relaxed">
            Accounts are for health workers of registered PHC and receiving facilities. Your
            facility admin approves each new account.
          </p>

          {/* Desktop Vertical Steps */}
          <div className="hidden lg:block space-y-6 mt-10">
            {steps.map((s) => (
              <div key={s.num} className="flex items-start gap-3.5">
                <div className="w-7 h-7 rounded-full bg-white text-[#1C75B4] font-bold text-xs flex items-center justify-center shrink-0 mt-0.5 shadow-2xs">
                  {s.num}
                </div>
                <div>
                  <div className="text-sm font-bold text-white">
                    {s.highlightRush ? (
                      <>
                        Welcome to <span className="text-[#FFE4E6]">RUSH</span>
                      </>
                    ) : (
                      s.title
                    )}
                  </div>
                  <div className="text-xs text-white/85 mt-0.5">{s.sub}</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <DataPrivacyDisclaimer variant="sidebar" className="hidden lg:block mt-12" />
      </div>

      {/* Mobile Steps Strip */}
      <div className="lg:hidden bg-[#EDF3FB] px-6 py-5 space-y-4">
        {steps.map((s) => (
          <div key={s.num} className="flex items-start gap-3">
            <div className="w-6 h-6 rounded-full bg-white text-[#1C75B4] font-bold text-xs flex items-center justify-center shrink-0 shadow-2xs">
              {s.num}
            </div>
            <div>
              <div className="text-xs font-bold text-slate-900">{s.title}</div>
              <div className="text-[11px] text-slate-600">{s.sub}</div>
            </div>
          </div>
        ))}
      </div>

      {/* Right #A6C8FF Registration Form */}
      <div className="flex-1 bg-[#A6C8FF] p-6 sm:p-10 lg:py-10 lg:px-16 overflow-y-auto">
        <div className="max-w-2xl mx-auto">
          <div className="hidden lg:block mb-7">
            <RushLogo variant="register-header" />
          </div>

          {submittedSuccess ? (
            <div className="bg-white rounded-3xl p-8 text-center shadow-sm space-y-4 max-w-lg mx-auto mt-6">
              <div className="w-12 h-12 rounded-full bg-[#DCFCE7] text-[#15803D] flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <h2 className="text-xl font-bold text-slate-900">
                Registration Submitted for Approval
              </h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                Your account for <span className="font-semibold text-slate-900">{email}</span> has
                been queued for verification by your Facility Administrator in{' '}
                <span className="font-semibold text-slate-900">Users &amp; roles</span>. Once
                approved, you can log in with your email and password.
              </p>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={onSwitchToLogin}
                  className="bg-[#CC0000] hover:bg-[#B30000] text-white text-xs font-bold px-8 py-3 rounded-full transition cursor-pointer"
                >
                  Back to Log in
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} noValidate className="space-y-5">
              {/* Account Type */}
              <div>
                <SectionTitle title="Account type" className="mb-2.5" />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setAccountType('phc')}
                    className={`flex items-center gap-3 p-3.5 rounded-2xl border text-left transition cursor-pointer ${
                      accountType === 'phc'
                        ? 'bg-[#E6F0FF] border-[#1C75B4] ring-1 ring-[#1C75B4]'
                        : 'bg-white border-transparent hover:bg-white/90'
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                        accountType === 'phc' ? 'border-[#1C75B4]' : 'border-slate-400'
                      }`}
                    >
                      {accountType === 'phc' && (
                        <span className="w-2 h-2 rounded-full bg-[#1C75B4]" />
                      )}
                    </span>
                    <div>
                      <div className="text-xs font-bold text-slate-900">PHC staff</div>
                      <div className="text-[11px] text-slate-600">Send and track referrals</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setAccountType('specialized')}
                    className={`flex items-center gap-3 p-3.5 rounded-2xl border text-left transition cursor-pointer ${
                      accountType === 'specialized'
                        ? 'bg-[#E6F0FF] border-[#1C75B4] ring-1 ring-[#1C75B4]'
                        : 'bg-white border-transparent hover:bg-white/90'
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                        accountType === 'specialized' ? 'border-[#1C75B4]' : 'border-slate-400'
                      }`}
                    >
                      {accountType === 'specialized' && (
                        <span className="w-2 h-2 rounded-full bg-[#1C75B4]" />
                      )}
                    </span>
                    <div>
                      <div className="text-xs font-bold text-slate-900">
                        Specialized facility staff
                      </div>
                      <div className="text-[11px] text-slate-600">
                        Accept referrals, send back-referrals
                      </div>
                    </div>
                  </button>
                </div>
              </div>

              {/* Personal Details */}
              <div className="space-y-3">
                <SectionTitle title="Personal Details" />
                <div>
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.fullNameMax}
                    placeholder="Full name *"
                    value={fullName}
                    onChange={(e) => {
                      setFullName(e.target.value);
                      setFieldErrors((p) => ({ ...p, fullName: '' }));
                    }}
                    className={`w-full bg-white text-sm text-slate-800 placeholder:text-slate-400 rounded-full px-4 py-3 focus:outline-none focus:ring-2 focus:ring-[#1C75B4] ${
                      fieldErrors.fullName ? 'ring-2 ring-[#CC0000]' : ''
                    }`}
                  />
                  {fieldErrors.fullName && (
                    <p className="text-[11px] font-semibold text-[#B30000] mt-1 px-2">
                      {fieldErrors.fullName}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <div className="relative">
                      <select
                        value={position}
                        onChange={(e) => {
                          setPosition(e.target.value);
                          setFieldErrors((p) => ({ ...p, position: '' }));
                        }}
                        className={`w-full appearance-none bg-white text-sm rounded-full px-4 py-3 pr-10 focus:outline-none focus:ring-2 focus:ring-[#1C75B4] ${
                          position ? 'text-slate-800' : 'text-slate-500'
                        } ${fieldErrors.position ? 'ring-2 ring-[#CC0000]' : ''}`}
                      >
                        <option value="">Select your position *</option>
                        <option value="Physician">Physician</option>
                        <option value="Nurse">Nurse</option>
                        <option value="Midwife">Midwife</option>
                        <option value="Records clerk">Records clerk</option>
                        <option value="Facility admin">Facility admin</option>
                      </select>
                      <ChevronDown className="w-4 h-4 text-slate-400 absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                    </div>
                    {fieldErrors.position && (
                      <p className="text-[11px] font-semibold text-[#B30000] mt-1 px-2">
                        {fieldErrors.position}
                      </p>
                    )}
                  </div>

                  <div>
                    <input
                      type="text"
                      maxLength={FIELD_LIMITS.prcLicenseMax}
                      placeholder="PRC license no. (optional)"
                      value={prcLicense}
                      onChange={(e) => {
                        setPrcLicense(e.target.value.replace(/[^A-Za-z0-9\-\s]/g, ''));
                        setFieldErrors((p) => ({ ...p, prcLicense: '' }));
                      }}
                      className={`w-full bg-white text-sm text-slate-800 placeholder:text-slate-400 rounded-full px-4 py-3 focus:outline-none focus:ring-2 focus:ring-[#1C75B4] ${
                        fieldErrors.prcLicense ? 'ring-2 ring-[#CC0000]' : ''
                      }`}
                    />
                    {fieldErrors.prcLicense && (
                      <p className="text-[11px] font-semibold text-[#B30000] mt-1 px-2">
                        {fieldErrors.prcLicense}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* Facility */}
              <div className="space-y-3">
                <SectionTitle title="Facility" />
                <div>
                  <div className="relative">
                    <select
                      value={facilityId}
                      onChange={(e) => {
                        setFacilityId(e.target.value);
                        setFieldErrors((p) => ({ ...p, facilityId: '' }));
                      }}
                      className={`w-full appearance-none bg-white text-sm rounded-full px-4 py-3 pr-10 focus:outline-none focus:ring-2 focus:ring-[#1C75B4] ${
                        facilityId ? 'text-slate-800' : 'text-slate-500'
                      } ${fieldErrors.facilityId ? 'ring-2 ring-[#CC0000]' : ''}`}
                    >
                      <option value="">
                        {facilitiesLoading ? 'Loading facilities...' : 'Select your facility *'}
                      </option>
                      {facilities.some((f) => f.type === 'PHC') && (
                        <optgroup label="Primary Care (PHC / RHU)">
                          {facilities
                            .filter((f) => f.type === 'PHC')
                            .map((f) => (
                              <option key={f.facilityId} value={String(f.facilityId)}>
                                {f.name} ({f.level})
                              </option>
                            ))}
                        </optgroup>
                      )}
                      {facilities.some((f) => f.type !== 'PHC') && (
                        <optgroup label="Specialized / Receiving Hospitals">
                          {facilities
                            .filter((f) => f.type !== 'PHC')
                            .map((f) => (
                              <option key={f.facilityId} value={String(f.facilityId)}>
                                {f.name} ({f.level})
                              </option>
                            ))}
                        </optgroup>
                      )}
                    </select>
                    <ChevronDown className="w-4 h-4 text-slate-400 absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                  {facilitiesError && (
                    <div className="mt-1.5 px-2 flex items-center justify-between gap-2 text-[11px] font-semibold text-[#B30000]">
                      <span>{facilitiesError}</span>
                      {onRetryFacilities && (
                        <button
                          type="button"
                          onClick={onRetryFacilities}
                          className="underline hover:no-underline shrink-0 cursor-pointer"
                        >
                          Retry
                        </button>
                      )}
                    </div>
                  )}
                  {fieldErrors.facilityId && (
                    <p className="text-[11px] font-semibold text-[#B30000] mt-1 px-2">
                      {fieldErrors.facilityId}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    className={`flex items-center justify-center gap-2 bg-white border-2 border-dashed hover:border-[#1C75B4] rounded-2xl py-5 px-4 text-xs font-medium text-slate-600 cursor-pointer transition ${
                      fieldErrors.idFileName ? 'border-[#CC0000]' : 'border-[#1C75B4]/60'
                    }`}
                  >
                    <Upload className="w-4 h-4 text-[#1C75B4]" />
                    <span>{idFileName ? `Uploaded ID: ${idFileName}` : 'Upload ID *'}</span>
                    <input
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        if (file.size > 10 * 1024 * 1024) {
                          setFieldErrors((p) => ({
                            ...p,
                            idFileName: 'Uploaded ID file must not exceed 10 MB.',
                          }));
                          return;
                        }
                        setIdFileName(file.name.slice(0, 140));
                        setFieldErrors((p) => ({ ...p, idFileName: '' }));
                      }}
                    />
                  </label>
                  {fieldErrors.idFileName && (
                    <p className="text-[11px] font-semibold text-[#B30000] mt-1 px-2">
                      {fieldErrors.idFileName}
                    </p>
                  )}
                </div>
              </div>

              {/* Login Details (2x2 grid matching Registration · Desktop.pdf) */}
              <div className="space-y-3">
                <SectionTitle title="Login Details" />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <input
                      type="email"
                      maxLength={FIELD_LIMITS.emailMax}
                      placeholder="name@facility.gov.ph *"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        setFieldErrors((p) => ({ ...p, email: '' }));
                      }}
                      className={`w-full bg-white text-sm text-slate-800 placeholder:text-slate-400 rounded-full px-4 py-3 focus:outline-none focus:ring-2 focus:ring-[#1C75B4] ${
                        fieldErrors.email ? 'ring-2 ring-[#CC0000]' : ''
                      }`}
                    />
                    {fieldErrors.email && (
                      <p className="text-[11px] font-semibold text-[#B30000] mt-1 px-2">
                        {fieldErrors.email}
                      </p>
                    )}
                  </div>

                  <div>
                    <input
                      type="tel"
                      maxLength={FIELD_LIMITS.phoneMax}
                      placeholder="09XX XXX XXXX *"
                      value={phone}
                      onChange={(e) => {
                        setPhone(sanitizePhoneInput(e.target.value));
                        setFieldErrors((p) => ({ ...p, phone: '' }));
                      }}
                      className={`w-full bg-white text-sm text-slate-800 placeholder:text-slate-400 rounded-full px-4 py-3 focus:outline-none focus:ring-2 focus:ring-[#1C75B4] ${
                        fieldErrors.phone ? 'ring-2 ring-[#CC0000]' : ''
                      }`}
                    />
                    {fieldErrors.phone && (
                      <p className="text-[11px] font-semibold text-[#B30000] mt-1 px-2">
                        {fieldErrors.phone}
                      </p>
                    )}
                  </div>

                  <div>
                    <input
                      type="password"
                      maxLength={FIELD_LIMITS.passwordMax}
                      placeholder="Password *"
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        setFieldErrors((p) => ({ ...p, password: '' }));
                      }}
                      className={`w-full bg-white text-sm text-slate-800 placeholder:text-slate-400 rounded-full px-4 py-3 focus:outline-none focus:ring-2 focus:ring-[#1C75B4] ${
                        fieldErrors.password ? 'ring-2 ring-[#CC0000]' : ''
                      }`}
                    />
                    {fieldErrors.password && (
                      <p className="text-[11px] font-semibold text-[#B30000] mt-1 px-2">
                        {fieldErrors.password}
                      </p>
                    )}
                  </div>

                  <div>
                    <input
                      type="password"
                      maxLength={FIELD_LIMITS.passwordMax}
                      placeholder="Re-enter password *"
                      value={confirmPassword}
                      onChange={(e) => {
                        setConfirmPassword(e.target.value);
                        setFieldErrors((p) => ({ ...p, confirmPassword: '' }));
                      }}
                      className={`w-full bg-white text-sm text-slate-800 placeholder:text-slate-400 rounded-full px-4 py-3 focus:outline-none focus:ring-2 focus:ring-[#1C75B4] ${
                        fieldErrors.confirmPassword ? 'ring-2 ring-[#CC0000]' : ''
                      }`}
                    />
                    {fieldErrors.confirmPassword && (
                      <p className="text-[11px] font-semibold text-[#B30000] mt-1 px-2">
                        {fieldErrors.confirmPassword}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {authError && (
                <div className="bg-white/95 border border-red-300 text-[#CC0000] text-xs font-medium rounded-2xl px-4 py-3">
                  {authError}
                </div>
              )}

              <div className="pt-2 flex flex-col items-center">
                <button
                  type="submit"
                  disabled={authLoading}
                  className="w-full sm:w-80 bg-[#CC0000] hover:bg-[#B30000] disabled:opacity-70 text-white font-bold text-sm py-3.5 px-6 rounded-full shadow-xs transition flex items-center justify-center gap-2 cursor-pointer"
                >
                  {authLoading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Submitting...</span>
                    </>
                  ) : (
                    <span>Submit for approval</span>
                  )}
                </button>

                <button
                  type="button"
                  disabled={authLoading}
                  onClick={handleGoogleSubmit}
                  className="mt-2.5 text-xs font-semibold text-slate-900 hover:underline cursor-pointer"
                >
                  Or continue with Google
                </button>

                <p className="text-xs text-slate-900 mt-3">
                  Already have an account?{' '}
                  <button
                    type="button"
                    onClick={onSwitchToLogin}
                    className="text-[#CC0000] font-semibold hover:underline cursor-pointer"
                  >
                    Log in
                  </button>
                </p>
                <DataPrivacyDisclaimer className="lg:hidden mt-5 text-center max-w-xs" />
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
