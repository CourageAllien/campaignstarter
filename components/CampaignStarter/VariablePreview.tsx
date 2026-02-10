'use client';

import { Check, X, Loader2, Search } from 'lucide-react';
import { CampaignVariable } from '@/lib/types';

interface VariablePreviewProps {
  analyzedVariables: CampaignVariable[];
  excludedVariableNames: string[];
  processableVariables: CampaignVariable[];
  onConfirm: () => void;
  onBack: () => void;
  isResearching: boolean;
  prospectCount: number;
}

export default function VariablePreview({
  analyzedVariables,
  excludedVariableNames,
  processableVariables,
  onConfirm,
  onBack,
  isResearching,
  prospectCount,
}: VariablePreviewProps) {
  return (
    <div style={{
      background: 'var(--bg-elevated)',
      border: '1px solid var(--border-subtle)',
      borderRadius: 16,
      padding: 32,
    }}>
      <h3 style={{ fontSize: 18, fontWeight: 600, marginBottom: 8, color: 'var(--text-primary)' }}>
        Detected Variables
      </h3>
      <p style={{ fontSize: 14, color: 'var(--text-muted)', marginBottom: 24 }}>
        Review the variables found in your email copy. Green variables will be researched for each prospect.
      </p>

      {/* Variables List */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 24 }}>
        {/* Processable variables */}
        {processableVariables.map((variable) => (
          <div
            key={variable.name}
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: 12,
              padding: 14,
              background: 'rgba(0, 212, 170, 0.06)',
              border: '1px solid rgba(0, 212, 170, 0.2)',
              borderRadius: 10,
            }}
          >
            <div style={{
              width: 24,
              height: 24,
              borderRadius: 6,
              background: 'rgba(0, 212, 170, 0.15)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              marginTop: 2,
            }}>
              <Check size={14} color="var(--accent)" />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                <code style={{
                  fontSize: 13,
                  fontWeight: 600,
                  color: 'var(--accent)',
                  background: 'rgba(0, 212, 170, 0.1)',
                  padding: '2px 8px',
                  borderRadius: 4,
                }}>{`{{${variable.name}}}`}</code>
              </div>
              <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 2 }}>
                {variable.dataType}
              </p>
              <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Example: &quot;{variable.exampleValue}&quot;
              </p>
            </div>
          </div>
        ))}

        {/* Excluded variables */}
        {analyzedVariables
          .filter(v => excludedVariableNames.includes(v.name.toLowerCase()))
          .map((variable) => (
            <div
              key={variable.name}
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 12,
                padding: 14,
                background: 'rgba(255, 90, 90, 0.04)',
                border: '1px solid rgba(255, 90, 90, 0.15)',
                borderRadius: 10,
                opacity: 0.7,
              }}
            >
              <div style={{
                width: 24,
                height: 24,
                borderRadius: 6,
                background: 'rgba(255, 90, 90, 0.12)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                marginTop: 2,
              }}>
                <X size={14} color="var(--error)" />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                  <code style={{
                    fontSize: 13,
                    fontWeight: 600,
                    color: 'var(--text-muted)',
                    background: 'var(--bg-surface)',
                    padding: '2px 8px',
                    borderRadius: 4,
                    textDecoration: 'line-through',
                  }}>{`{{${variable.name}}}`}</code>
                  <span style={{ fontSize: 11, color: 'var(--error)', fontWeight: 500 }}>EXCLUDED</span>
                </div>
                <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                  {variable.dataType}
                </p>
              </div>
            </div>
          ))}

        {/* Auto-excluded that weren't in analysis (firstname, companyname from defaults) */}
        {excludedVariableNames
          .filter(name => !analyzedVariables.find(v => v.name.toLowerCase() === name))
          .map((name) => (
            <div
              key={name}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                padding: 14,
                background: 'var(--bg-surface)',
                border: '1px solid var(--border-subtle)',
                borderRadius: 10,
                opacity: 0.5,
              }}
            >
              <div style={{
                width: 24,
                height: 24,
                borderRadius: 6,
                background: 'var(--bg-hover)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}>
                <X size={14} color="var(--text-muted)" />
              </div>
              <code style={{
                fontSize: 13,
                color: 'var(--text-muted)',
                textDecoration: 'line-through',
              }}>{`{{${name}}}`}</code>
              <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Auto-excluded</span>
            </div>
          ))}
      </div>

      {/* Summary */}
      <div style={{
        padding: 16,
        background: 'var(--bg-surface)',
        borderRadius: 10,
        marginBottom: 24,
        display: 'flex',
        gap: 24,
        justifyContent: 'center',
        fontSize: 14,
        color: 'var(--text-secondary)',
      }}>
        <span><strong style={{ color: 'var(--accent)' }}>{processableVariables.length}</strong> to research</span>
        <span><strong style={{ color: 'var(--text-muted)' }}>{excludedVariableNames.length}</strong> excluded</span>
        <span><strong>{prospectCount}</strong> prospects</span>
      </div>

      {/* Actions */}
      <div style={{ display: 'flex', gap: 12 }}>
        <button
          type="button"
          onClick={onBack}
          className="btn-secondary"
          style={{ flex: 1 }}
          disabled={isResearching}
        >
          Back to Form
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className="btn-primary"
          style={{ flex: 2 }}
          disabled={isResearching || processableVariables.length === 0}
        >
          {isResearching ? (
            <>
              <Loader2 size={18} className="animate-spin" />
              Researching Prospects...
            </>
          ) : (
            <>
              <Search size={18} />
              Confirm &amp; Research {prospectCount} Prospects
            </>
          )}
        </button>
      </div>

      {processableVariables.length === 0 && (
        <p style={{ fontSize: 13, color: 'var(--error)', marginTop: 12, textAlign: 'center' }}>
          All variables have been excluded. Please go back and adjust your exclusions.
        </p>
      )}
    </div>
  );
}

