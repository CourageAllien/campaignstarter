'use client';

import { useState } from 'react';
import BackofficeBulkForm from '@/components/BackofficeBulkForm';
import BackofficeProgress from '@/components/BackofficeProgress';
import { AlertCircle, Sparkles, RefreshCw, Building2 } from 'lucide-react';
import { CSVValidationResult } from '@/lib/csv-parser';

type BackofficeState = 'form' | 'processing' | 'complete';

export default function BackofficePage() {
  const [state, setState] = useState<BackofficeState>('form');
  const [jobId, setJobId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (data: {
    prospects: CSVValidationResult['prospects'];
    senderUrl: string;
    whatWeDo: string;
    intent: string;
    attachedFile?: File;
  }) => {
    setIsLoading(true);
    setError(null);
    setState('form');
    
    try {
      const formData = new FormData();
      formData.append('prospects', JSON.stringify(data.prospects));
      formData.append('senderUrl', data.senderUrl);
      formData.append('whatWeDo', data.whatWeDo);
      formData.append('intent', data.intent);
      if (data.attachedFile) {
        formData.append('attachedFile', data.attachedFile);
      }
      
      const response = await fetch('/api/backoffice/start', {
        method: 'POST',
        body: formData,
      });
      
      const result = await response.json();
      
      if (!response.ok) {
        throw new Error(result.error || 'Failed to start back office job');
      }
      
      setJobId(result.jobId);
      
      if (result.status === 'completed') {
        setState('complete');
      } else {
        setState('processing');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start back office job');
    } finally {
      setIsLoading(false);
    }
  };
  
  const handleComplete = () => {
    setState('complete');
  };
  
  const handleReset = () => {
    setState('form');
    setJobId(null);
    setError(null);
  };

  return (
    <div className="min-h-screen" style={{ background: 'var(--bg-base)' }}>
      {/* Header */}
      <header style={{ 
        borderBottom: '1px solid var(--border-subtle)',
        background: 'rgba(12, 12, 15, 0.8)',
        backdropFilter: 'blur(10px)',
        position: 'sticky',
        top: 0,
        zIndex: 50
      }}>
        <div style={{ maxWidth: 1200, margin: '0 auto', padding: '16px 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{ 
              width: 40, 
              height: 40, 
              borderRadius: 12, 
              background: 'linear-gradient(135deg, #00d4aa, #0ea5e9)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 4px 12px rgba(0, 212, 170, 0.3)'
            }}>
              <Building2 size={20} color="white" />
            </div>
            <div>
              <span style={{ fontSize: 20, fontWeight: 700, color: 'var(--text-primary)' }}>Back Office</span>
              <span style={{ fontSize: 14, color: 'var(--text-muted)', marginLeft: 8 }}>by ColdlyBound</span>
            </div>
          </div>
          <div style={{ 
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '8px 16px', 
            borderRadius: 24, 
            background: 'rgba(0, 212, 170, 0.15)', 
            color: 'var(--accent)',
            fontSize: 13,
            fontWeight: 500
          }}>
            <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--accent)' }}></span>
            AI Back Office Emails
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main style={{ maxWidth: 720, margin: '0 auto', padding: '48px 24px' }}>
        
        {/* Hero */}
        <div style={{ textAlign: 'center', marginBottom: 32 }}>
          <h1 style={{ fontSize: 40, fontWeight: 700, marginBottom: 12, lineHeight: 1.2 }}>
            <span style={{ color: 'var(--accent)' }}>Back Office</span>
            <span style={{ color: 'var(--text-primary)' }}> Email Generator</span>
          </h1>
          <p style={{ fontSize: 17, color: 'var(--text-secondary)', maxWidth: 520, margin: '0 auto' }}>
            Generate 5 personalized back office operations emails per prospect. Bulk upload up to 1,000 prospects.
          </p>
        </div>

        {/* Info Badge */}
        <div style={{ 
          display: 'flex', 
          alignItems: 'center', 
          justifyContent: 'center', 
          gap: 12,
          marginBottom: 32,
          padding: '12px 20px',
          background: 'rgba(0, 212, 170, 0.08)',
          border: '1px solid rgba(0, 212, 170, 0.2)',
          borderRadius: 12,
          fontSize: 14,
          color: 'var(--text-secondary)',
        }}>
          <Sparkles size={16} color="var(--accent)" />
          <span>Each prospect gets <strong style={{ color: 'var(--accent)' }}>5 unique emails</strong> covering different back office operations</span>
        </div>

        {/* Content */}
        <div className="animate-fade-up">
          {isLoading ? (
            /* Loading state while starting */
            <div style={{ 
              background: 'var(--bg-elevated)', 
              border: '1px solid var(--border-subtle)',
              borderRadius: 16, 
              padding: 48,
              textAlign: 'center'
            }}>
              <div style={{ 
                width: 64, 
                height: 64, 
                borderRadius: 16, 
                background: 'rgba(0, 212, 170, 0.1)', 
                display: 'flex', 
                alignItems: 'center', 
                justifyContent: 'center',
                margin: '0 auto 20px'
              }}>
                <div className="animate-spin">
                  <Sparkles size={28} color="var(--accent)" />
                </div>
              </div>
              <h3 style={{ fontSize: 20, fontWeight: 600, marginBottom: 8 }}>Starting Back Office Generation...</h3>
              <p style={{ color: 'var(--text-muted)', marginBottom: 8 }}>
                Analyzing your website and preparing the job.
              </p>
              <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>
                This may take a moment.
              </p>
            </div>
          ) : (state === 'complete' || state === 'processing') && jobId ? (
            <BackofficeProgress 
              jobId={jobId} 
              onComplete={handleComplete}
              onNewJob={handleReset}
            />
          ) : error ? (
            <div style={{ 
              background: 'var(--bg-elevated)', 
              border: '1px solid var(--border-subtle)',
              borderRadius: 16, 
              padding: 48,
              textAlign: 'center'
            }}>
              <div style={{ 
                width: 64, 
                height: 64, 
                borderRadius: 16, 
                background: 'rgba(255, 90, 90, 0.1)', 
                display: 'flex', 
                alignItems: 'center', 
                justifyContent: 'center',
                margin: '0 auto 20px'
              }}>
                <AlertCircle size={28} color="var(--error)" />
              </div>
              <h3 style={{ fontSize: 20, fontWeight: 600, marginBottom: 8 }}>Failed to Start Job</h3>
              <p style={{ color: 'var(--text-muted)', marginBottom: 24 }}>{error}</p>
              <button onClick={handleReset} className="btn-secondary">
                <RefreshCw size={16} />
                Try Again
              </button>
            </div>
          ) : (
            <div style={{ 
              background: 'var(--bg-elevated)', 
              border: '1px solid var(--border-subtle)',
              borderRadius: 16, 
              padding: 32
            }}>
              <div style={{ 
                display: 'flex', 
                alignItems: 'center', 
                gap: 8, 
                marginBottom: 24,
                color: 'var(--text-muted)',
                fontSize: 14
              }}>
                <Building2 size={16} />
                Upload a CSV with up to 1,000 prospects · 5 back office emails per prospect
              </div>
              <BackofficeBulkForm onSubmit={handleSubmit} isLoading={isLoading} />
            </div>
          )}
        </div>
      </main>

      {/* Footer */}
      <footer style={{ 
        borderTop: '1px solid var(--border-subtle)', 
        padding: '20px 24px',
        textAlign: 'center',
        color: 'var(--text-muted)',
        fontSize: 13
      }}>
        © 2024 ColdlyBound · Back Office Edition · Built with Claude AI
      </footer>
    </div>
  );
}

