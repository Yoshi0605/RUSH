import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar as CalendarIcon, ChevronDown, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { isValidIsoDate } from '../lib/validation.ts';

interface RushDatePickerProps {
  value: string; // YYYY-MM-DD or ''
  onChange: (isoDate: string) => void;
  placeholder?: string;
  minDate?: string; // YYYY-MM-DD
  maxDate?: string; // YYYY-MM-DD
  yearStart?: number;
  yearEnd?: number;
  presets?: Array<{ label: string; daysFromToday: number }>;
  disabled?: boolean;
  hasError?: boolean;
  id?: string;
  ariaLabel?: string;
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

function toIsoDate(year: number, monthIndex: number, day: number): string {
  const m = String(monthIndex + 1).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${year}-${m}-${d}`;
}

function formatDisplayDate(iso: string): string {
  if (!isValidIsoDate(iso)) return '';
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return date.toLocaleDateString('en-US', {
    month: '2-digit',
    day: '2-digit',
    year: 'numeric',
  });
}

function addDaysIso(days: number): string {
  const dt = new Date();
  dt.setDate(dt.getDate() + days);
  return toIsoDate(dt.getFullYear(), dt.getMonth(), dt.getDate());
}

export const RushDatePicker: React.FC<RushDatePickerProps> = ({
  value,
  onChange,
  placeholder = 'MM/DD/YYYY',
  minDate,
  maxDate,
  yearStart,
  yearEnd,
  presets,
  disabled = false,
  hasError = false,
  id,
  ariaLabel,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [openUpward, setOpenUpward] = useState(false);

  const now = new Date();
  const currentYear = now.getFullYear();
  const minYear = yearStart ?? (minDate ? Number(minDate.slice(0, 4)) : 1900);
  const maxYear = yearEnd ?? (maxDate ? Number(maxDate.slice(0, 4)) : currentYear + 5);

  const initialAnchor = useMemo(() => {
    if (isValidIsoDate(value)) {
      return {
        year: Number(value.slice(0, 4)),
        month: Number(value.slice(5, 7)) - 1,
      };
    }
    if (maxDate && isValidIsoDate(maxDate) && Number(maxDate.slice(0, 4)) < currentYear) {
      return {
        year: Number(maxDate.slice(0, 4)),
        month: Number(maxDate.slice(5, 7)) - 1,
      };
    }
    return { year: currentYear, month: now.getMonth() };
  }, [value, maxDate, currentYear]);

  const [viewYear, setViewYear] = useState(initialAnchor.year);
  const [viewMonth, setViewMonth] = useState(initialAnchor.month);

  useEffect(() => {
    if (open) {
      setViewYear(initialAnchor.year);
      setViewMonth(initialAnchor.month);
    }
  }, [open, initialAnchor.year, initialAnchor.month]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  const toggleOpen = () => {
    if (disabled) return;
    if (!open && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      setOpenUpward(spaceBelow < 340 && rect.top > 340);
    }
    setOpen((o) => !o);
  };

  const todayIso = toIsoDate(now.getFullYear(), now.getMonth(), now.getDate());

  const yearOptions = useMemo(() => {
    const list: number[] = [];
    for (let y = maxYear; y >= minYear; y -= 1) {
      list.push(y);
    }
    return list;
  }, [minYear, maxYear]);

  const calendarCells = useMemo(() => {
    const firstWeekday = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<{ day: number | null; iso: string | null }> = [];
    for (let i = 0; i < firstWeekday; i += 1) {
      cells.push({ day: null, iso: null });
    }
    for (let day = 1; day <= daysInMonth; day += 1) {
      cells.push({ day, iso: toIsoDate(viewYear, viewMonth, day) });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const isDateDisabled = (iso: string): boolean => {
    if (minDate && iso < minDate) return true;
    if (maxDate && iso > maxDate) return true;
    return false;
  };

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      if (viewYear > minYear) {
        setViewYear(viewYear - 1);
        setViewMonth(11);
      }
    } else {
      setViewMonth(viewMonth - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      if (viewYear < maxYear) {
        setViewYear(viewYear + 1);
        setViewMonth(0);
      }
    } else {
      setViewMonth(viewMonth + 1);
    }
  };

  const formattedValue = formatDisplayDate(value);

  return (
    <div ref={containerRef} className="relative">
      <div
        className={`w-full flex items-center justify-between border rounded-full px-3.5 py-2 text-xs transition bg-white ${
          disabled
            ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
            : open
            ? 'border-[#1C75B4] ring-2 ring-[#1C75B4]/25 cursor-pointer'
            : hasError
            ? 'border-[#CC0000] ring-1 ring-[#CC0000] cursor-pointer'
            : 'border-slate-200 hover:border-slate-300 cursor-pointer'
        }`}
      >
        <button
          id={id}
          type="button"
          disabled={disabled}
          onClick={toggleOpen}
          aria-label={ariaLabel || placeholder}
          aria-expanded={open}
          aria-haspopup="dialog"
          className="flex-1 text-left flex items-center justify-between gap-2 focus:outline-none cursor-pointer disabled:cursor-not-allowed"
        >
          <span
            className={`tabular-nums ${
              formattedValue ? 'text-slate-800 font-medium' : 'text-slate-400'
            }`}
          >
            {formattedValue || placeholder}
          </span>
        </button>

        <div className="flex items-center gap-1 shrink-0 ml-1">
          {formattedValue && !disabled && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onChange('');
              }}
              aria-label="Clear selected date"
              className="p-0.5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          )}
          <button
            type="button"
            disabled={disabled}
            onClick={toggleOpen}
            aria-label="Open calendar"
            className="text-[#1C75B4] p-0.5 rounded-full hover:bg-[#EEF5FF] transition cursor-pointer disabled:opacity-50"
          >
            <CalendarIcon className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {open && (
        <div
          role="dialog"
          aria-label="Calendar date selector"
          className={`absolute left-0 z-50 w-[290px] sm:w-[304px] bg-white rounded-2xl shadow-xl border border-slate-200/90 p-3.5 ${
            openUpward ? 'bottom-full mb-2' : 'top-full mt-2'
          }`}
        >
          {/* Header with Month / Year Selectors */}
          <div className="flex items-center justify-between gap-1.5 pb-2.5 border-b border-slate-100">
            <button
              type="button"
              onClick={goPrevMonth}
              aria-label="Previous month"
              className="p-1.5 rounded-lg text-slate-600 hover:bg-[#EDF3FB] hover:text-[#1C75B4] transition cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-1.5">
              <div className="relative">
                <select
                  aria-label="Select month"
                  value={viewMonth}
                  onChange={(e) => setViewMonth(Number(e.target.value))}
                  className="appearance-none bg-[#EDF3FB] hover:bg-[#DCE7F7] text-[#1C75B4] font-bold text-xs rounded-lg pl-2.5 pr-6 py-1 focus:outline-none focus:ring-2 focus:ring-[#1C75B4] cursor-pointer"
                >
                  {MONTH_NAMES.map((name, idx) => (
                    <option key={name} value={idx}>
                      {name}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-3 h-3 text-[#1C75B4] absolute right-1.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>

              <div className="relative">
                <select
                  aria-label="Select year"
                  value={viewYear}
                  onChange={(e) => setViewYear(Number(e.target.value))}
                  className="appearance-none bg-[#EDF3FB] hover:bg-[#DCE7F7] text-[#1C75B4] font-bold text-xs rounded-lg pl-2.5 pr-6 py-1 tabular-nums focus:outline-none focus:ring-2 focus:ring-[#1C75B4] cursor-pointer"
                >
                  {yearOptions.map((yr) => (
                    <option key={yr} value={yr}>
                      {yr}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-3 h-3 text-[#1C75B4] absolute right-1.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>

            <button
              type="button"
              onClick={goNextMonth}
              aria-label="Next month"
              className="p-1.5 rounded-lg text-slate-600 hover:bg-[#EDF3FB] hover:text-[#1C75B4] transition cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Weekday Headers */}
          <div className="grid grid-cols-7 gap-1 mt-2.5 mb-1">
            {WEEKDAYS.map((wd) => (
              <div
                key={wd}
                className="text-center text-[10px] font-bold text-slate-400 py-1"
              >
                {wd}
              </div>
            ))}
          </div>

          {/* Day Grid */}
          <div className="grid grid-cols-7 gap-1">
            {calendarCells.map((cell, idx) => {
              if (!cell.day || !cell.iso) {
                return <div key={`empty-${idx}`} className="h-8" />;
              }
              const disabledDay = isDateDisabled(cell.iso);
              const selectedDay = value === cell.iso;
              const isToday = todayIso === cell.iso;

              return (
                <button
                  key={cell.iso}
                  type="button"
                  disabled={disabledDay}
                  onClick={() => {
                    onChange(cell.iso!);
                    setOpen(false);
                  }}
                  className={`h-8 rounded-lg text-xs font-semibold tabular-nums transition flex items-center justify-center ${
                    disabledDay
                      ? 'text-slate-300 cursor-not-allowed'
                      : selectedDay
                      ? 'bg-[#1C75B4] text-white shadow-xs cursor-pointer'
                      : isToday
                      ? 'bg-[#EDF3FB] text-[#1C75B4] border border-[#1C75B4]/40 hover:bg-[#DCE7F7] cursor-pointer'
                      : 'text-slate-700 hover:bg-[#EEF5FF] hover:text-[#1C75B4] cursor-pointer'
                  }`}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>

          {/* Quick Presets / Footer */}
          <div className="mt-2.5 pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex flex-wrap items-center gap-1">
              {presets && presets.length > 0 ? (
                presets.map((p) => {
                  const targetIso = addDaysIso(p.daysFromToday);
                  if (isDateDisabled(targetIso)) return null;
                  return (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => {
                        onChange(targetIso);
                        setOpen(false);
                      }}
                      className="px-2 py-1 rounded-md bg-[#EDF3FB] hover:bg-[#DCE7F7] text-[#1C75B4] text-[10px] font-semibold transition cursor-pointer"
                    >
                      {p.label}
                    </button>
                  );
                })
              ) : (
                !isDateDisabled(todayIso) && (
                  <button
                    type="button"
                    onClick={() => {
                      onChange(todayIso);
                      setOpen(false);
                    }}
                    className="px-2.5 py-1 rounded-md bg-[#EDF3FB] hover:bg-[#DCE7F7] text-[#1C75B4] text-[10px] font-semibold transition cursor-pointer"
                  >
                    Today
                  </button>
                )
              )}
            </div>

            {value && (
              <button
                type="button"
                onClick={() => {
                  onChange('');
                  setOpen(false);
                }}
                className="px-2 py-1 rounded-md text-[10px] font-semibold text-slate-500 hover:text-[#CC0000] hover:bg-red-50 transition cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
