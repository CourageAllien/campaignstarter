'use client';

import { useState } from 'react';
import { Copy, Check, Download, RefreshCw, ArrowLeft, ChevronDown, ChevronUp } from 'lucide-react';
import { GeneratedCampaign, GeneratedCampaignEmail, CampaignVariable } from '@/lib/types';

interface EmailOutputDisplayProps {
  campaign: GeneratedCampaign;
  onNewCampaign: () => void;
  onRegenerate: () => void;
  isRegenerating: boolean;
}

const STEP_LABELS: Record<number, string> = {
  1: 'Initial Outreach',
  2: 'Follow-up #1 — New Value Angle',
  3: 'Follow-up #2 — Industry Insight',
  4: 'Final — Breakup Email',
};

export default function EmailOutputDisplay({
  campaign,
  onNewCampaign,
  onRegenerate,
  isRegenerating,
}: EmailOutputDisplayProps) {
  const [outputFormat, setOutputFormat] = useState<'withVars' | 'withoutVars'>('withVars');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showVariables, setShowVariables] = useState(false);

  const copyToClipboard = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Fallback
      const textarea = document.createElement('textarea');
      textarea.value = text;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    }
  };

  const getEmailBody = (email: GeneratedCampaignEmail) => {
    return outputFormat === 'withVars' ? email.bodyWithVars : email.bodyWithoutVars;
  };

  const copyAllEmails = () => {
    const allText = campaign.emails.map(email => {
      const stepLabel = STEP_LABELS[email.step] || `Step ${email.step}`;
      return `=== ${stepLabel} — Variation ${email.variation} ===\nSubject: ${email.subject}\n\n${getEmailBody(email)}`;
    }).join('\n\n---\n\n');
    
    copyToClipboard(allText, 'all');
  };

  const downloadAsDoc = () => {
    let content = `CAMPAIGN EMAILS — ${campaign.style}\n`;
    content += `Target Industries: ${campaign.targetIndustries}\n`;
    content += `Target Titles: ${campaign.targetTitles}\n`;
    content += `${'='.repeat(60)}\n\n`;

    // With Variables
    content += `EMAIL COPY WITH VARIABLES\n${'─'.repeat(40)}\n\n`;
    campaign.emails.forEach(email => {
      const stepLabel = STEP_LABELS[email.step] || `Step ${email.step}`;
      content += `[${stepLabel} — Variation ${email.variation}]\n`;
      content += `Subject: ${email.subject}\n\n`;
      content += `${email.bodyWithVars}\n\n---\n\n`;
    });

    // Without Variables
    content += `\nEMAIL COPY WITHOUT VARIABLES (Example Data)\n${'─'.repeat(40)}\n\n`;
    campaign.emails.forEach(email => {
      const stepLabel = STEP_LABELS[email.step] || `Step ${email.step}`;
      content += `[${stepLabel} — Variation ${email.variation}]\n`;
      content += `Subject: ${email.subject}\n\n`;
      content += `${email.bodyWithoutVars}\n\n---\n\n`;
    });

    // Variables Used
    content += `\nVARIABLES USED\n${'─'.repeat(40)}\n\n`;
    campaign.variablesUsed.forEach(v => {
      content += `{{${v.name}}}\n`;
      content += `  Type: ${v.dataType}\n`;
      content += `  Example: "${v.exampleValue}"\n`;
      content += `  Research: ${v.researchMethod}\n\n`;
    });

    const blob = new Blob([content], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'campaign-emails.txt';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // Group emails by step
  const emailsByStep: Record<number, GeneratedCampaignEmail[]> = {};
  campaign.emails.forEach(email => {
    if (!emailsByStep[email.step]) emailsByStep[email.step] = [];
    emailsByStep[email.step].push(email);
  });

  return (
    <div>
      {/* Header Actions */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 24,
        flexWrap: 'wrap',
        gap: 12,
      }}>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            onClick={onNewCampaign}
            className="btn-secondary"
            style={{ fontSize: 13, padding: '8px 14px' }}
          >
            <ArrowLeft size={14} />
            New Campaign
          </button>
          <button
            type="button"
            onClick={onRegenerate}
            className="btn-secondary"
            style={{ fontSize: 13, padding: '8px 14px' }}
            disabled={isRegenerating}
          >
            <RefreshCw size={14} className={isRegenerating ? 'animate-spin' : ''} />
            Regenerate
          </button>
        </div>
        
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            onClick={copyAllEmails}
            className="btn-secondary"
            style={{ fontSize: 13, padding: '8px 14px' }}
          >
            {copiedId === 'all' ? <Check size={14} color="var(--accent)" /> : <Copy size={14} />}
            Copy All
          </button>
          <button
            type="button"
            onClick={downloadAsDoc}
            className="btn-secondary"
            style={{ fontSize: 13, padding: '8px 14px' }}
          >
            <Download size={14} />
            Download
          </button>
        </div>
      </div>

      {/* Format Toggle */}
      <div style={{
        display: 'flex',
        gap: 0,
        marginBottom: 24,
        background: 'var(--bg-surface)',
        borderRadius: 10,
        border: '1px solid var(--border-subtle)',
        overflow: 'hidden',
      }}>
        <button
          type="button"
          onClick={() => setOutputFormat('withVars')}
          style={{
            flex: 1,
            padding: '12px 16px',
            border: 'none',
            cursor: 'pointer',
            fontSize: 14,
            fontWeight: 500,
            background: outputFormat === 'withVars' ? 'var(--accent)' : 'transparent',
            color: outputFormat === 'withVars' ? '#000' : 'var(--text-muted)',
            transition: 'all 0.15s ease',
          }}
        >
          With Variables
        </button>
        <button
          type="button"
          onClick={() => setOutputFormat('withoutVars')}
          style={{
            flex: 1,
            padding: '12px 16px',
            border: 'none',
            cursor: 'pointer',
            fontSize: 14,
            fontWeight: 500,
            background: outputFormat === 'withoutVars' ? 'var(--accent)' : 'transparent',
            color: outputFormat === 'withoutVars' ? '#000' : 'var(--text-muted)',
            transition: 'all 0.15s ease',
          }}
        >
          Without Variables
        </button>
      </div>

      {/* Email Steps */}
      {Object.keys(emailsByStep).sort((a, b) => Number(a) - Number(b)).map(stepStr => {
        const step = Number(stepStr);
        const emails = emailsByStep[step];
        const stepLabel = STEP_LABELS[step] || `Step ${step}`;

        return (
          <div key={step} style={{ marginBottom: 28 }}>
            {/* Step Header */}
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              marginBottom: 14,
            }}>
              <div style={{
                width: 28,
                height: 28,
                borderRadius: 8,
                background: 'var(--brand)',
                color: '#fff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 13,
                fontWeight: 700,
              }}>
                {step}
              </div>
              <span style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-primary)' }}>
                {stepLabel}
              </span>
            </div>

            {/* Variations */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              {emails.map(email => {
                const emailId = `${email.step}-${email.variation}`;
                
                return (
                  <div
                    key={emailId}
                    style={{
                      background: 'var(--bg-elevated)',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: 12,
                      padding: 20,
                      position: 'relative',
                    }}
                  >
                    {/* Variation Label + Copy */}
                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      marginBottom: 10,
                    }}>
                      <span style={{
                        fontSize: 11,
                        fontWeight: 600,
                        color: 'var(--brand)',
                        background: 'rgba(99, 91, 255, 0.1)',
                        padding: '2px 8px',
                        borderRadius: 4,
                        textTransform: 'uppercase',
                        letterSpacing: 0.5,
                      }}>
                        Variation {email.variation}
                      </span>
                      <button
                        type="button"
                        onClick={() => copyToClipboard(
                          `Subject: ${email.subject}\n\n${getEmailBody(email)}`,
                          emailId
                        )}
                        style={{
                          background: 'none',
                          border: 'none',
                          cursor: 'pointer',
                          color: copiedId === emailId ? 'var(--accent)' : 'var(--text-muted)',
                          padding: 4,
                          display: 'flex',
                          transition: 'color 0.15s ease',
                        }}
                        title="Copy email"
                      >
                        {copiedId === emailId ? <Check size={14} /> : <Copy size={14} />}
                      </button>
                    </div>

                    {/* Subject */}
                    <div style={{
                      fontSize: 13,
                      fontWeight: 600,
                      color: 'var(--text-primary)',
                      marginBottom: 12,
                      padding: '8px 10px',
                      background: 'var(--bg-surface)',
                      borderRadius: 6,
                    }}>
                      Subject: {email.subject}
                    </div>

                    {/* Body */}
                    <div style={{
                      fontSize: 13,
                      lineHeight: 1.7,
                      color: 'var(--text-secondary)',
                      whiteSpace: 'pre-wrap',
                    }}>
                      {getEmailBody(email)}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}

      {/* Variables Used Summary */}
      {campaign.variablesUsed.length > 0 && (
        <div style={{
          marginTop: 32,
          background: 'var(--bg-elevated)',
          border: '1px solid var(--border-subtle)',
          borderRadius: 12,
          overflow: 'hidden',
        }}>
          <button
            type="button"
            onClick={() => setShowVariables(!showVariables)}
            style={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '16px 20px',
              border: 'none',
              background: 'none',
              cursor: 'pointer',
              color: 'var(--text-primary)',
              fontSize: 14,
              fontWeight: 600,
            }}
          >
            <span>
              Variables Used ({campaign.variablesUsed.length})
            </span>
            {showVariables ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>
          
          {showVariables && (
            <div style={{ padding: '0 20px 20px', display: 'flex', flexDirection: 'column', gap: 10 }}>
              {campaign.variablesUsed.map((v: CampaignVariable) => (
                <div key={v.name} style={{
                  padding: 12,
                  background: 'var(--bg-surface)',
                  borderRadius: 8,
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 10,
                }}>
                  <code style={{
                    fontSize: 12,
                    fontWeight: 600,
                    color: 'var(--brand)',
                    background: 'rgba(99, 91, 255, 0.1)',
                    padding: '2px 6px',
                    borderRadius: 4,
                    flexShrink: 0,
                  }}>{`{{${v.name}}}`}</code>
                  <div>
                    <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 2 }}>
                      {v.dataType}
                    </p>
                    <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      Research: {v.researchMethod}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

