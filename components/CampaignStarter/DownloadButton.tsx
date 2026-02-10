'use client';

import { Download } from 'lucide-react';

interface DownloadButtonProps {
  onClick: () => void;
  label: string;
  disabled?: boolean;
}

export default function DownloadButton({ onClick, label, disabled }: DownloadButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        padding: '14px 24px',
        background: 'var(--accent)',
        color: '#000',
        fontWeight: 600,
        fontSize: 14,
        border: 'none',
        borderRadius: 10,
        cursor: disabled ? 'not-allowed' : 'pointer',
        transition: 'all 0.15s ease',
        opacity: disabled ? 0.5 : 1,
        width: '100%',
      }}
    >
      <Download size={18} />
      {label}
    </button>
  );
}

