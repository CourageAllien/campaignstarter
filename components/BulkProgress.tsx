'use client';

import { useState, useEffect, useRef } from 'react';
import { Loader2, CheckCircle, XCircle, RefreshCw, Clock, FileDown, Home, ChevronDown } from 'lucide-react';

interface BulkProgressProps {
  jobId: string;
  initialTotal?: number;
  onComplete: () => void;
  onNewJob: () => void;
}

interface StyleSummary {
  id: string;
  name: string;
  slug: string;
  description: string;
  tone: string;
}

// Estimate ~4 seconds per prospect
const SECONDS_PER_PROSPECT = 4;

export default function BulkProgress({ jobId, initialTotal = 0, onComplete, onNewJob }: BulkProgressProps) {
  const [processedCount, setProcessedCount] = useState(0);
  const [successCount, setSuccessCount] = useState(0);
  const [failedCount, setFailedCount] = useState(0);
  const [totalProspects, setTotalProspects] = useState(initialTotal);
  const [isComplete, setIsComplete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  
  // Regenerate state
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [selectedStyle, setSelectedStyle] = useState<string | null>(null);
  const [styles, setStyles] = useState<StyleSummary[]>([]);
  const [styleDropdownOpen, setStyleDropdownOpen] = useState(false);
  
  const mountedRef = useRef(true);
  const isProcessingRef = useRef(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Fetch styles on mount
  useEffect(() => {
    fetch('/api/styles')
      .then(res => {
        if (!res.ok) throw new Error('Failed to fetch styles');
        return res.json();
      })
      .then(setStyles)
      .catch(console.error);
  }, []);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setStyleDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Process chunks until complete — with automatic retry on transient errors
  useEffect(() => {
    mountedRef.current = true;
    let retryCount = 0;
    const MAX_RETRIES = 5;
    
    const processNextChunk = async () => {
      // Prevent overlapping calls
      if (isProcessingRef.current || !mountedRef.current) return;
      isProcessingRef.current = true;
      
      try {
        console.log('Triggering process chunk...');
        
        const response = await fetch('/api/bulk/process', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ jobId }),
        });
        
        if (!mountedRef.current) return;
        
        let data;
        try {
          data = await response.json();
        } catch {
          // Server returned non-JSON (Vercel timeout, HTML error page, etc.)
          throw new Error('Server returned an invalid response. Retrying...');
        }
        console.log('Process response:', data);
        
        if (!response.ok) {
          throw new Error(data.error || 'Processing failed');
        }
        
        // Success — reset retry counter
        retryCount = 0;
        
        // Update counts
        setProcessedCount(data.processedCount || 0);
        setSuccessCount(data.successCount || 0);
        setFailedCount(data.failedCount || 0);
        if (data.totalProspects) {
          setTotalProspects(data.totalProspects);
        }
        
        // Check if complete
        if (data.isComplete || data.status === 'completed') {
          console.log('Processing complete!');
          setIsComplete(true);
          onComplete();
        } else {
          // Continue processing - schedule next chunk
          console.log(`Processed chunk. Remaining: ${data.remainingCount}. Scheduling next...`);
          isProcessingRef.current = false;
          
          // Small delay then process next chunk
          setTimeout(() => {
            if (mountedRef.current) {
              processNextChunk();
            }
          }, 200);
        }
        
      } catch (err) {
        console.error('Processing error:', err);
        isProcessingRef.current = false;
        
        // Auto-retry on transient errors (timeouts, server glitches)
        if (retryCount < MAX_RETRIES && mountedRef.current) {
          retryCount++;
          const delay = Math.min(2000 * retryCount, 10000); // Exponential backoff, max 10s
          console.log(`Auto-retrying in ${delay}ms (attempt ${retryCount}/${MAX_RETRIES})...`);
          setTimeout(() => {
            if (mountedRef.current) {
              processNextChunk();
            }
          }, delay);
        } else if (mountedRef.current) {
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
  }, [jobId, onComplete]);

  const handleDownload = async () => {
    setIsDownloading(true);
    try {
      const response = await fetch(`/api/bulk/download?jobId=${jobId}`);
      
      if (!response.ok) {
        throw new Error('Failed to download');
      }
      
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `coldlybound-bulk-${jobId.slice(0, 8)}.csv`;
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

  const handleRegenerate = async () => {
    if (!selectedStyle) {
      setError('Please select a style first');
      return;
    }
    
    setIsRegenerating(true);
    setIsComplete(false);
    setProcessedCount(0);
    setSuccessCount(0);
    setFailedCount(0);
    setError(null);
    
    try {
      // Reset job status and re-process with new style
      const response = await fetch('/api/bulk/regenerate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobId, styleSlug: selectedStyle }),
      });
      
      if (!response.ok) {
        let data;
        try {
          data = await response.json();
        } catch {
          throw new Error('Server error during regeneration. Please try again.');
        }
        throw new Error(data.error || 'Failed to start regeneration');
      }
      
      // Reset processing flag and start processing again
      isProcessingRef.current = false;
      setIsRegenerating(false);
      
      // Trigger processing loop again
      const processNextChunk = async () => {
        if (isProcessingRef.current || !mountedRef.current) return;
        isProcessingRef.current = true;
        
        try {
          const res = await fetch('/api/bulk/process', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ jobId }),
          });
          
          if (!mountedRef.current) return;
          
          let data;
          try {
            data = await res.json();
          } catch {
            throw new Error('Server returned an invalid response. Retrying...');
          }
          
          if (!res.ok) {
            throw new Error(data.error || 'Processing failed');
          }
          
          setProcessedCount(data.processedCount || 0);
          setSuccessCount(data.successCount || 0);
          setFailedCount(data.failedCount || 0);
          
          if (data.isComplete || data.status === 'completed') {
            setIsComplete(true);
            onComplete();
          } else {
            isProcessingRef.current = false;
            setTimeout(() => {
              if (mountedRef.current) processNextChunk();
            }, 200);
          }
        } catch (err) {
          if (mountedRef.current) {
            setError(err instanceof Error ? err.message : 'Processing failed');
          }
        } finally {
          isProcessingRef.current = false;
        }
      };
      
      processNextChunk();
      
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Regeneration failed');
      setIsComplete(true);
      setIsRegenerating(false);
    }
  };

  const selectedStyleName = styles.find(s => s.slug === selectedStyle)?.name;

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

  const totalEmails = successCount * 3;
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
              {totalEmails} emails generated for {successCount} prospects
            </p>
          </>
        ) : (
          <>
            <Loader2 size={40} className="animate-spin" style={{ margin: '0 auto 16px', color: 'var(--brand)' }} />
            <h2 style={{ fontSize: 24, fontWeight: 600, marginBottom: 8 }}>
              {isRegenerating ? 'Regenerating Emails...' : 'Generating Emails...'}
            </h2>
            <p style={{ color: 'var(--text-secondary)' }}>
              Processing {totalProspects} prospects × 3 emails each = {totalProspects * 3} emails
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
              {remainingProspects} prospects left • Processing in batches of 10
            </p>
          </div>
          <Loader2 size={16} className="animate-spin" color="var(--brand)" />
        </div>
      )}

      {/* Regenerate Section - only show when complete */}
      {isComplete && (
        <div style={{ 
          background: 'var(--bg-base)', 
          borderRadius: 12, 
          padding: 16, 
          marginBottom: 24
        }}>
          <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 12 }}>
            Want to try a different style? Select one and regenerate:
          </p>
          <div style={{ display: 'flex', gap: 12 }}>
            {/* Style Selector Dropdown */}
            <div ref={dropdownRef} style={{ flex: 1, position: 'relative' }}>
              <button
                type="button"
                onClick={() => setStyleDropdownOpen(!styleDropdownOpen)}
                style={{
                  width: '100%',
                  padding: '12px 16px',
                  background: 'var(--bg-elevated)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 10,
                  color: selectedStyle ? 'var(--text-primary)' : 'var(--text-muted)',
                  fontSize: 14,
                  textAlign: 'left',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <span>{selectedStyleName || 'Select a style...'}</span>
                <ChevronDown size={16} style={{ 
                  color: 'var(--text-muted)', 
                  transform: styleDropdownOpen ? 'rotate(180deg)' : 'none', 
                  transition: 'transform 0.2s' 
                }} />
              </button>
              
              {styleDropdownOpen && (
                <div style={{
                  position: 'absolute',
                  bottom: '100%',
                  left: 0,
                  right: 0,
                  marginBottom: 8,
                  background: 'var(--bg-elevated)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 10,
                  boxShadow: '0 10px 30px rgba(0,0,0,0.3)',
                  maxHeight: 250,
                  overflowY: 'auto',
                  zIndex: 100,
                }}>
                  {styles.map(style => (
                    <button
                      key={style.id}
                      type="button"
                      onClick={() => { 
                        setSelectedStyle(style.slug); 
                        setStyleDropdownOpen(false); 
                      }}
                      style={{
                        width: '100%',
                        padding: '12px 16px',
                        background: selectedStyle === style.slug ? 'var(--brand-muted)' : 'transparent',
                        border: 'none',
                        borderBottom: '1px solid var(--border-subtle)',
                        textAlign: 'left',
                        cursor: 'pointer',
                        fontSize: 14,
                        color: 'var(--text-primary)',
                      }}
                    >
                      <div style={{ fontWeight: 500 }}>{style.name}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                        {style.tone} • {style.description.slice(0, 50)}...
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
            
            {/* Regenerate Button */}
            <button
              onClick={handleRegenerate}
              disabled={!selectedStyle || isRegenerating}
              className="btn-secondary"
              style={{ 
                opacity: !selectedStyle ? 0.5 : 1,
                cursor: !selectedStyle ? 'not-allowed' : 'pointer',
              }}
            >
              <RefreshCw size={16} />
              Regenerate
            </button>
          </div>
          {error && (
            <p style={{ fontSize: 12, color: 'var(--error)', marginTop: 8 }}>{error}</p>
          )}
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
