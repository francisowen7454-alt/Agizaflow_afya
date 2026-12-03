import { useLayoutEffect, useRef, useState, type ChangeEvent } from 'react';

interface CurrencyInputProps {
  value: number | '';
  onChange: (value: number | '') => void;
  allowEmpty?: boolean;
  required?: boolean;
  placeholder?: string;
  className?: string;
  currencyLabel?: string;
  ariaLabel?: string;
}

function formatDigitsWithCommas(digits: string): string {
  if (!digits) return '';
  const cleaned = digits.replace(/^0+(?=\d)/, '');
  const num = Number(cleaned);
  if (!Number.isFinite(num)) return '';
  return Math.round(num).toLocaleString('en-US');
}

export function CurrencyInput({
  value,
  onChange,
  allowEmpty = false,
  required = false,
  placeholder = '0',
  className = '',
  currencyLabel = 'TZS',
  ariaLabel,
}: CurrencyInputProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const pendingCursorDigitsRef = useRef<number | null>(null);
  const [isFocused, setIsFocused] = useState(false);
  const [clearedWhileFocused, setClearedWhileFocused] = useState(false);

  const displayValue = (() => {
    if (value === '' || value === null || value === undefined || Number.isNaN(value)) {
      return '';
    }
    if (isFocused && clearedWhileFocused && Number(value) === 0) {
      return '';
    }
    return Math.max(0, Math.round(Number(value))).toLocaleString('en-US');
  })();

  useLayoutEffect(() => {
    const targetDigits = pendingCursorDigitsRef.current;
    const el = inputRef.current;
    if (targetDigits === null || !el) return;
    pendingCursorDigitsRef.current = null;

    if (targetDigits <= 0) {
      el.setSelectionRange(0, 0);
      return;
    }

    let seenDigits = 0;
    let nextPos = el.value.length;
    for (let i = 0; i < el.value.length; i += 1) {
      if (/\d/.test(el.value[i])) {
        seenDigits += 1;
        if (seenDigits >= targetDigits) {
          nextPos = i + 1;
          break;
        }
      }
    }
    el.setSelectionRange(nextPos, nextPos);
  }, [displayValue]);

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    const selStart = e.target.selectionStart ?? raw.length;
    const digitsBeforeCursor = raw.slice(0, selStart).replace(/[^\d]/g, '').length;
    const allDigits = raw.replace(/[^\d]/g, '');

    if (!allDigits) {
      pendingCursorDigitsRef.current = 0;
      if (allowEmpty) {
        setClearedWhileFocused(false);
        onChange('');
      } else {
        setClearedWhileFocused(true);
        onChange(0);
      }
      return;
    }

    setClearedWhileFocused(false);
    const formatted = formatDigitsWithCommas(allDigits);
    const numericVal = Math.max(0, Math.round(Number(allDigits)));

    // Adjust cursor digit count if leading zeros were stripped
    const strippedCount = allDigits.length - formatted.replace(/[^\d]/g, '').length;
    pendingCursorDigitsRef.current = Math.max(0, digitsBeforeCursor - strippedCount);

    onChange(numericVal);
  };

  return (
    <div
      className={`flex items-stretch overflow-hidden rounded-lg border border-slate-300 bg-white focus-within:border-emerald-700 focus-within:ring-1 focus-within:ring-emerald-700 ${className}`}
    >
      <span className="inline-flex items-center border-r border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold font-mono-num text-slate-600 select-none shrink-0">
        {currencyLabel}
      </span>
      <input
        ref={inputRef}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        required={required}
        aria-label={ariaLabel}
        value={displayValue}
        placeholder={placeholder}
        onFocus={() => {
          setIsFocused(true);
          setClearedWhileFocused(false);
        }}
        onBlur={() => {
          setIsFocused(false);
          setClearedWhileFocused(false);
        }}
        onChange={handleChange}
        className="w-full min-w-0 bg-transparent px-3 py-2 text-sm font-mono-num font-semibold text-slate-900 placeholder:font-normal placeholder:text-slate-400 focus:outline-none"
      />
    </div>
  );
}
