'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { Loader2, CheckCircle, XCircle, Clock, FileDown, Home } from 'lucide-react';

interface BackofficeProgressProps {
  jobId: string;
  onComplete: () => void;
  onNewJob: () => void;
}

// Estimate ~6 seconds per prospect (5 emails)
const SECONDS_PER_PROSPECT = 6;

export default function BackofficeProgress({ jobId, onComplete, onNewJob }: BackofficeProgressProps) {
  const [processedCount, setProcessedCount] = useState(0);
  const [successCount, setSuccessCount] = useState(0);
  const [failedCount, setFailedCount] = useState(0);
  const [totalProspects, setTotalProspects] = useState(0);
  const [isComplete, setIsComplete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  
  const mountedRef = useRef(true);
  const isProcessingRef = useRef(false);
  // Store onComplete in a ref to avoid it in the dependency array
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  // Process chunks until complete - only depends on jobId
  useEffect(() => {
    mountedRef.current = true;
    isProcessingRef.current = false;
    
    let retryCount = 0;
    const MAX_RETRIES = 3;
    
    const processNextChunk = async () => {
      // Prevent overlapping calls
      if (isProcessingRef.current || !mountedRef.current) return;
      isProcessingRef.current = true;
      
      try {
        console.log('Triggering backoffice process chunk...');
        
        const response = await fetch('/api/backoffice/process', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ jobId }),
        });
        
        if (!mountedRef.current) return;
        
        let data;
        try {
          data = await response.json();
        } catch {
          // Response wasn't JSON (e.g., Vercel timeout page)
          throw new Error('Server error - request may have timed out. Retrying...');
        }
        
        console.log('Backoffice process response:', data);
        
        if (!response.ok) {
          throw new Error(data.error || 'Processing failed');
        }
        
        // Reset retry count on success
        retryCount = 0;
        
        // Update counts
        setProcessedCount(data.processedCount || 0);
        setSuccessCount(data.successCount || 0);
        setFailedCount(data.failedCount || 0);
        if (data.totalProspects) {
          setTotalProspects(data.totalProspects);
        }
        // Track last error for display
        if (data.lastError) {
          setLastError(data.lastError);
        }
        
        // Safety check: if API says complete but nothing was processed, 
        // and there are prospects to process — something went wrong, retry
        if ((data.isComplete || data.status === 'completed') && 
            data.processedCount === 0 && 
            data.totalProspects > 0) {
          console.warn('API says complete but 0 processed — retrying...');
          retryCount++;
          if (retryCount < MAX_RETRIES) {
            isProcessingRef.current = false;
            setTimeout(() => {
              if (mountedRef.current) {
                processNextChunk();
              }
            }, 2000); // Wait 2 seconds before retry
            return;
          } else {
            throw new Error('Processing failed after multiple retries. Please try again.');
          }
        }
        
        // Check if complete
        if (data.isComplete || data.status === 'completed') {
          console.log('Backoffice processing complete!');
          setIsComplete(true);
          onCompleteRef.current();
        } else {
          // Continue processing - schedule next chunk
          console.log(`Processed chunk. Remaining: ${data.remainingCount}. Scheduling next...`);
          isProcessingRef.current = false;
          
          // Small delay then process next chunk
          setTimeout(() => {
            if (mountedRef.current) {
              processNextChunk();
            }
          }, 500);
        }
        
      } catch (err) {
        console.error('Backoffice processing error:', err);
        
        // Retry on transient errors
        retryCount++;
        if (retryCount < MAX_RETRIES && mountedRef.current) {
          console.log(`Retrying... (attempt ${retryCount + 1}/${MAX_RETRIES})`);
          isProcessingRef.current = false;
          setTimeout(() => {
            if (mountedRef.current) {
              processNextChunk();
            }
          }, 3000); // Wait 3 seconds before retry
          return;
        }
        
        if (mountedRef.current) {
          setError(err instanceof Error ? err.message : 'Processing failed');
        }
      } finally {
        isProcessingRef.current = false;
      }
    };
    
    // Start processing
    processNextChunk();
    
    return () => {
      mountedRef.current = false;
    };
  }, [jobId]); // Only depend on jobId, NOT onComplete

  const handleDownload = async () => {
    setIsDownloading(true);
    try {
      const response = await fetch(`/api/backoffice/download?jobId=${jobId}`);
      
      if (!response.ok) {
        throw new Error('Failed to download');
      }
      
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `backoffice-bulk-${jobId.slice(0, 8)}.csv`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Download failed');
    } finally {
      setIsDownloading(false);
    }
  };

  if (error && !isComplete) {
    return (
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
          <XCircle size={28} color="var(--error)" />
        </div>
        <h3 style={{ fontSize: 20, fontWeight: 600, marginBottom: 8 }}>Error</h3>
        <p style={{ color: 'var(--text-muted)', marginBottom: 24 }}>{error}</p>
        <button onClick={onNewJob} className="btn-secondary">
          <Home size={16} />
          Start New
        </button>
      </div>
    );
  }

  const progress = totalProspects > 0 
    ? Math.round((processedCount / totalProspects) * 100) 
    : 0;

  const totalEmails = successCount * 5;
  const remainingProspects = totalProspects - processedCount;
  const estimatedSecondsRemaining = remainingProspects * SECONDS_PER_PROSPECT;

  return (
    <div style={{ 
      background: 'var(--bg-elevated)', 
      border: '1px solid var(--border-subtle)',
      borderRadius: 16, 
      padding: 32
    }}>
      {/* Header */}
      <div style={{ textAlign: 'center', marginBottom: 32 }}>
        {isComplete ? (
          <>
            <div style={{ 
              width: 64, 
              height: 64, 
              borderRadius: 16, 
              background: 'rgba(0, 212, 170, 0.1)', 
              display: 'flex', 
              alignItems: 'center', 
              justifyContent: 'center',
              margin: '0 auto 16px'
            }}>
              <CheckCircle size={32} color="var(--accent)" />
            </div>
            <h2 style={{ fontSize: 24, fontWeight: 600, marginBottom: 8 }}>Generation Complete!</h2>
            <p style={{ color: 'var(--text-secondary)' }}>
              {totalEmails} back office emails generated for {successCount} prospects
            </p>
          </>
        ) : (
          <>
            <Loader2 size={40} className="animate-spin" style={{ margin: '0 auto 16px', color: 'var(--brand)' }} />
            <h2 style={{ fontSize: 24, fontWeight: 600, marginBottom: 8 }}>
              Generating Back Office Emails...
            </h2>
            <p style={{ color: 'var(--text-secondary)' }}>
              Processing {totalProspects} prospects × 5 emails each = {totalProspects * 5} emails
            </p>
          </>
        )}
      </div>

      {/* Progress Bar */}
      <div style={{ marginBottom: 24 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
          <span style={{ fontSize: 14, color: 'var(--text-secondary)' }}>
            {processedCount} of {totalProspects} prospects
          </span>
          <span style={{ fontSize: 14, fontWeight: 600 }}>{progress}%</span>
        </div>
        <div style={{ 
          height: 12, 
          background: 'var(--bg-base)', 
          borderRadius: 6, 
          overflow: 'hidden' 
        }}>
          <div style={{ 
            height: '100%', 
            width: `${progress}%`, 
            background: isComplete 
              ? 'var(--accent)' 
              : 'linear-gradient(90deg, var(--brand), var(--brand-light))',
            borderRadius: 6,
            transition: 'width 0.3s ease'
          }} />
        </div>
      </div>

      {/* Stats */}
      <div style={{ 
        display: 'grid', 
        gridTemplateColumns: 'repeat(3, 1fr)', 
        gap: 16, 
        marginBottom: 24 
      }}>
        <div style={{ 
          background: 'var(--bg-base)', 
          borderRadius: 12, 
          padding: 16, 
          textAlign: 'center' 
        }}>
          <p style={{ fontSize: 24, fontWeight: 700, color: 'var(--text-primary)' }}>
            {processedCount}
          </p>
          <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>Processed</p>
        </div>
        <div style={{ 
          background: 'var(--bg-base)', 
          borderRadius: 12, 
          padding: 16, 
          textAlign: 'center' 
        }}>
          <p style={{ fontSize: 24, fontWeight: 700, color: 'var(--accent)' }}>
            {successCount}
          </p>
          <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>Successful</p>
        </div>
        <div style={{ 
          background: 'var(--bg-base)', 
          borderRadius: 12, 
          padding: 16, 
          textAlign: 'center' 
        }}>
          <p style={{ fontSize: 24, fontWeight: 700, color: failedCount > 0 ? 'var(--error)' : 'var(--text-primary)' }}>
            {failedCount}
          </p>
          <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>Failed</p>
        </div>
      </div>

      {/* Error details - show if there were failures */}
      {failedCount > 0 && lastError && (
        <div style={{ 
          background: 'rgba(255, 90, 90, 0.08)', 
          border: '1px solid rgba(255, 90, 90, 0.2)',
          borderRadius: 12, 
          padding: 16, 
          marginBottom: 24,
        }}>
          <p style={{ fontSize: 13, fontWeight: 600, color: 'var(--error)', marginBottom: 6 }}>
            Last Error ({failedCount} prospect{failedCount > 1 ? 's' : ''} failed):
          </p>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', wordBreak: 'break-word' }}>
            {lastError}
          </p>
        </div>
      )}

      {/* Estimated Time - only show when not complete */}
      {!isComplete && remainingProspects > 0 && (
        <div style={{ 
          background: 'var(--bg-base)', 
          borderRadius: 12, 
          padding: 16, 
          marginBottom: 24,
          display: 'flex',
          alignItems: 'center',
          gap: 12
        }}>
          <Clock size={18} color="var(--brand)" />
          <div style={{ flex: 1 }}>
            <p style={{ fontSize: 14, color: 'var(--text-secondary)', marginBottom: 4 }}>
              <strong>~{formatTimeRemaining(estimatedSecondsRemaining)}</strong> remaining
            </p>
            <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              {remainingProspects} prospects left • 5 emails per prospect • Processing in batches
            </p>
          </div>
          <Loader2 size={16} className="animate-spin" color="var(--brand)" />
        </div>
      )}

      {/* Actions */}
      <div style={{ display: 'flex', gap: 12 }}>
        {isComplete && (
          <button 
            onClick={handleDownload} 
            className="btn-primary" 
            style={{ flex: 1 }}
            disabled={isDownloading}
          >
            {isDownloading ? (
              <>
                <Loader2 size={18} className="animate-spin" />
                Downloading...
              </>
            ) : (
              <>
                <FileDown size={18} />
                Download CSV ({totalEmails} emails)
              </>
            )}
          </button>
        )}
        
        <button onClick={onNewJob} className="btn-secondary" style={{ flex: isComplete ? 'none' : 1 }}>
          <Home size={16} />
          {isComplete ? 'Start New' : 'Cancel'}
        </button>
      </div>
    </div>
  );
}

function formatTimeRemaining(seconds: number): string {
  if (seconds < 60) {
    return 'less than a minute';
  } else if (seconds < 3600) {
    const minutes = Math.ceil(seconds / 60);
    return `${minutes} minute${minutes > 1 ? 's' : ''}`;
  } else {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.ceil((seconds % 3600) / 60);
    return `${hours}h ${minutes}m`;
  }
}
