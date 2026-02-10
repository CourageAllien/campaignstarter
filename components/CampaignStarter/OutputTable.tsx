'use client';

import { CampaignProspect } from '@/lib/types';
import { CheckCircle, AlertCircle } from 'lucide-react';

interface OutputTableProps {
  prospects: CampaignProspect[];
  variableNames: string[];
}

export default function OutputTable({ prospects, variableNames }: OutputTableProps) {
  const completedCount = prospects.filter(p => p.status === 'completed').length;
  const failedCount = prospects.filter(p => p.status === 'failed').length;

  return (
    <div>
      {/* Summary */}
      <div style={{
        display: 'flex',
        gap: 20,
        marginBottom: 16,
        padding: 14,
        background: 'var(--bg-surface)',
        borderRadius: 10,
        justifyContent: 'center',
        fontSize: 14,
        color: 'var(--text-secondary)',
      }}>
        <span>
          <CheckCircle size={14} style={{ display: 'inline', verticalAlign: 'middle', marginRight: 4 }} color="var(--accent)" />
          <strong>{completedCount}</strong> completed
        </span>
        {failedCount > 0 && (
          <span>
            <AlertCircle size={14} style={{ display: 'inline', verticalAlign: 'middle', marginRight: 4 }} color="var(--error)" />
            <strong>{failedCount}</strong> failed
          </span>
        )}
        <span><strong>{variableNames.length}</strong> variables filled</span>
      </div>

      {/* Scrollable Table */}
      <div style={{
        overflowX: 'auto',
        border: '1px solid var(--border-subtle)',
        borderRadius: 10,
        maxHeight: 400,
        overflowY: 'auto',
      }}>
        <table style={{
          width: '100%',
          borderCollapse: 'collapse',
          fontSize: 13,
          minWidth: (variableNames.length + 2) * 160,
        }}>
          <thead>
            <tr>
              <th style={{
                position: 'sticky',
                top: 0,
                background: 'var(--bg-surface)',
                padding: '10px 14px',
                textAlign: 'left',
                fontWeight: 600,
                color: 'var(--text-secondary)',
                borderBottom: '1px solid var(--border-subtle)',
                whiteSpace: 'nowrap',
                zIndex: 1,
              }}>
                Name
              </th>
              <th style={{
                position: 'sticky',
                top: 0,
                background: 'var(--bg-surface)',
                padding: '10px 14px',
                textAlign: 'left',
                fontWeight: 600,
                color: 'var(--text-secondary)',
                borderBottom: '1px solid var(--border-subtle)',
                whiteSpace: 'nowrap',
                zIndex: 1,
              }}>
                Company
              </th>
              {variableNames.map(varName => (
                <th key={varName} style={{
                  position: 'sticky',
                  top: 0,
                  background: 'rgba(99, 91, 255, 0.08)',
                  padding: '10px 14px',
                  textAlign: 'left',
                  fontWeight: 600,
                  color: 'var(--brand)',
                  borderBottom: '1px solid var(--border-subtle)',
                  whiteSpace: 'nowrap',
                  zIndex: 1,
                }}>
                  {varName}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {prospects.map((prospect, idx) => (
              <tr key={idx} style={{
                borderBottom: idx < prospects.length - 1 ? '1px solid var(--border-subtle)' : 'none',
              }}>
                <td style={{
                  padding: '10px 14px',
                  color: 'var(--text-primary)',
                  whiteSpace: 'nowrap',
                }}>
                  {prospect.firstName} {prospect.lastName}
                </td>
                <td style={{
                  padding: '10px 14px',
                  color: 'var(--text-secondary)',
                  whiteSpace: 'nowrap',
                }}>
                  {prospect.companyName}
                </td>
                {variableNames.map(varName => (
                  <td key={varName} style={{
                    padding: '10px 14px',
                    color: prospect.variableData?.[varName] ? 'var(--text-primary)' : 'var(--text-muted)',
                    background: 'rgba(99, 91, 255, 0.03)',
                    maxWidth: 250,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}>
                    {prospect.status === 'failed' ? (
                      <span style={{ color: 'var(--error)', fontSize: 12 }}>Failed</span>
                    ) : (
                      prospect.variableData?.[varName] || '—'
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

