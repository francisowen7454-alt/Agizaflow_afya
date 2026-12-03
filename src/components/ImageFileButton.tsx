import { useRef, type ReactNode } from 'react';

interface ImageFileButtonProps {
  onFileSelect: (file: File) => void;
  disabled?: boolean;
  accept?: string;
  className?: string;
  children: ReactNode;
}

export function ImageFileButton({
  onFileSelect,
  disabled = false,
  accept = 'image/*',
  className = '',
  children,
}: ImageFileButtonProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        disabled={disabled}
        className="hidden"
        onChange={(e) => {
          const picked = e.target.files?.[0] || null;
          e.currentTarget.value = '';
          if (picked) {
            onFileSelect(picked);
          }
        }}
      />
      <button
        type="button"
        disabled={disabled}
        onClick={() => inputRef.current?.click()}
        className={className}
      >
        {children}
      </button>
    </>
  );
}
