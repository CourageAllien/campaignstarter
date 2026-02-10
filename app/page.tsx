'use client';

import { useState } from 'react';
import EmailForm from '@/components/EmailForm';
import EmailOutput from '@/components/EmailOutput';
import LoadingState from '@/components/LoadingState';
import BulkUploadForm from '@/components/BulkUploadForm';
import BulkProgress from '@/components/BulkProgress';
import UseExistingCopyForm from '@/components/CampaignStarter/UseExistingCopyForm';
import GenerateCampaignForm from '@/components/CampaignStarter/GenerateCampaignForm';
import VariablePreview from '@/components/CampaignStarter/VariablePreview';
import OutputTable from '@/components/CampaignStarter/OutputTable';
import DownloadButton from '@/components/CampaignStarter/DownloadButton';
import EmailOutputDisplay from '@/components/CampaignStarter/EmailOutputDisplay';
import {
  AlertCircle, Sparkles, RefreshCw, User, Users, Rocket, PenTool, FileText, Loader2,
} from 'lucide-react';
import { CSVValidationResult } from '@/lib/csv-parser';
import {
  CampaignVariable,
  CampaignProspect,
  CampaignAnalysisStep,
  CampaignGenerationStep,
  GeneratedCampaign,
} from '@/lib/types';
import { buildUpdatedCSV } from '@/lib/campaign-utils';

type Mode = 'single' | 'bulk' | 'campaign';
type BulkState = 'form' | 'processing' | 'complete';
type CampaignSubTab = 'generate' | 'existing';

interface Email {
  subject: string;
  body: string;
}

interface GeneratedResult {
  emails: Email[];
  style: string;
  targetCompany: string;
  transformedWhatWeDo?: string;
  originalWhatWeDo?: string;
}

// Mode guide descriptions
const MODE_GUIDES: Record<Mode, { title: string; description: string }> = {
  single: {
    title: 'Single Prospect',
    description: 'Enter one prospect\'s details and get 5 hyper-personalized cold emails. The AI researches their company website, LinkedIn, and your business to craft emails that feel hand-written.',
  },
  bulk: {
    title: 'Bulk Upload',
    description: 'Upload a CSV with up to 5,000 prospects and get 3 personalized emails per prospect. Great for scaling outreach while keeping each email unique and relevant.',
  },
  campaign: {
    title: 'Campaign Starter',
    description: 'Build a full multi-step email campaign. Generate fresh 4-step sequences with AI-researched variables, or upload your existing email copy and let AI fill in the personalization data for each prospect.',
  },
};

export default function Home() {
  // Mode state
  const [mode, setMode] = useState<Mode>('single');
  
  // Single mode state
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [generatedResult, setGeneratedResult] = useState<GeneratedResult | null>(null);
  const [lastFormData, setLastFormData] = useState<FormData | null>(null);
  
  // Bulk mode state
  const [bulkState, setBulkState] = useState<BulkState>('form');
  const [bulkJobId, setBulkJobId] = useState<string | null>(null);
  const [bulkIsLoading, setBulkIsLoading] = useState(false);
  const [bulkError, setBulkError] = useState<string | null>(null);

  // Campaign mode state
  const [campaignSubTab, setCampaignSubTab] = useState<CampaignSubTab>('generate');

  // Campaign — Use Existing Copy state
  const [analysisStep, setAnalysisStep] = useState<CampaignAnalysisStep>('idle');
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [allAnalyzedVariables, setAllAnalyzedVariables] = useState<CampaignVariable[]>([]);
  const [processableVariables, setProcessableVariables] = useState<CampaignVariable[]>([]);
  const [excludedVariableNames, setExcludedVariableNames] = useState<string[]>([]);
  const [emailWithVars, setEmailWithVars] = useState('');
  const [emailWithoutVars, setEmailWithoutVars] = useState('');
  const [enrichedProspects, setEnrichedProspects] = useState<CampaignProspect[]>([]);
  const [processableVariableNames, setProcessableVariableNames] = useState<string[]>([]);
  const [researchProgress, setResearchProgress] = useState<{ processed: number; total: number } | null>(null);
  const [existingFormData, setExistingFormData] = useState<{
    targetFirstName: string;
    targetLinkedInUrl: string;
    targetUrl: string;
    senderUrl: string;
    styleSlug: string;
    whatWeDo: string;
    intent: string;
    excludeVariables: string;
    additionalFile?: File;
    prospects: CSVValidationResult['prospects'];
  } | null>(null);

  // Campaign — Generate Copy state
  const [generationStep, setGenerationStep] = useState<CampaignGenerationStep>('idle');
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [generatedCampaign, setGeneratedCampaign] = useState<GeneratedCampaign | null>(null);
  const [lastGenerateFormData, setLastGenerateFormData] = useState<FormData | null>(null);

  // ==========================================
  // Single mode handlers
  // ==========================================
  const handleSubmit = async (formData: FormData) => {
    setIsLoading(true);
    setError(null);
    setLastFormData(formData);

    try {
      const response = await fetch('/api/generate', {
        method: 'POST',
        body: formData,
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || 'Failed to generate emails');
      }

      setGeneratedResult({
        emails: result.emails,
        style: result.style,
        targetCompany: result.targetCompany,
        transformedWhatWeDo: result.transformedWhatWeDo,
        originalWhatWeDo: result.originalWhatWeDo,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setIsLoading(false);
    }
  };

  const handleRegenerate = () => {
    if (lastFormData) handleSubmit(lastFormData);
  };

  const handleReset = () => {
    setGeneratedResult(null);
    setError(null);
  };
  
  // ==========================================
  // Bulk mode handlers
  // ==========================================
  const handleBulkSubmit = async (data: {
    prospects: CSVValidationResult['prospects'];
    senderUrl: string;
    whatWeDo: string;
    intent: string;
    styleSlug: string;
    attachedFile?: File;
  }) => {
    setBulkIsLoading(true);
    setBulkError(null);
    setBulkState('form');
    
    try {
      const formData = new FormData();
      formData.append('prospects', JSON.stringify(data.prospects));
      formData.append('senderUrl', data.senderUrl);
      formData.append('whatWeDo', data.whatWeDo);
      formData.append('intent', data.intent);
      formData.append('styleSlug', data.styleSlug);
      if (data.attachedFile) {
        formData.append('attachedFile', data.attachedFile);
      }
      
      const response = await fetch('/api/bulk/start', {
        method: 'POST',
        body: formData,
      });
      
      const result = await response.json();
      
      if (!response.ok) {
        throw new Error(result.error || 'Failed to start bulk job');
      }
      
      setBulkJobId(result.jobId);
      
      if (result.status === 'completed') {
        setBulkState('complete');
      } else {
        setBulkState('processing');
      }
    } catch (err) {
      setBulkError(err instanceof Error ? err.message : 'Failed to start bulk job');
    } finally {
      setBulkIsLoading(false);
    }
  };
  
  const handleBulkComplete = () => {
    setBulkState('complete');
  };
  
  const handleBulkReset = () => {
    setBulkState('form');
    setBulkJobId(null);
    setBulkError(null);
  };

  // ==========================================
  // Campaign — Use Existing Copy handlers
  // ==========================================
  const handleExistingSubmit = async (data: {
    targetFirstName: string;
    targetLinkedInUrl: string;
    targetUrl: string;
    senderUrl: string;
    styleSlug: string;
    whatWeDo: string;
    intent: string;
    emailCopyFile: File;
    prospectFile: File;
    excludeVariables: string;
    additionalFile?: File;
    prospects: CSVValidationResult['prospects'];
  }) => {
    setAnalysisStep('parsing');
    setAnalysisError(null);
    setExistingFormData(data);
    
    try {
      const formData = new FormData();
      formData.append('emailCopyFile', data.emailCopyFile);
      formData.append('excludeVariables', data.excludeVariables);
      
      const response = await fetch('/api/campaign-starter/analyze-copy', {
        method: 'POST',
        body: formData,
      });
      
      const result = await response.json();
      
      if (!response.ok) {
        throw new Error(result.error || 'Failed to analyze email copy');
      }
      
      setAllAnalyzedVariables(result.analyzedVariables || []);
      setProcessableVariables(result.processableVariables || []);
      setExcludedVariableNames(result.excludedVariables || []);
      setProcessableVariableNames(result.processableVariableNames || []);
      setEmailWithVars(result.emailWithVars || '');
      setEmailWithoutVars(result.emailWithoutVars || '');
      setAnalysisStep('preview');
    } catch (err) {
      setAnalysisError(err instanceof Error ? err.message : 'Analysis failed');
      setAnalysisStep('idle');
    }
  };

  const handleConfirmResearch = async () => {
    if (!existingFormData || processableVariables.length === 0) return;
    
    setAnalysisStep('researching');
    setAnalysisError(null);
    
    const prospects: CampaignProspect[] = existingFormData.prospects.map((p, idx) => ({
      rowIndex: idx,
      firstName: p.firstName,
      lastName: p.lastName,
      email: p.email,
      jobTitle: p.jobTitle,
      companyName: p.companyName,
      website: p.website,
      linkedinUrl: p.linkedinUrl,
      companyLinkedinUrl: p.companyLinkedinUrl,
      city: p.city,
      country: p.country,
      variableData: {},
      status: 'pending' as const,
    }));
    
    setEnrichedProspects(prospects);
    setResearchProgress({ processed: 0, total: prospects.length });
    
    const CHUNK_SIZE = 10;
    const allResults: CampaignProspect[] = [...prospects];
    
    let additionalInfo: string | undefined;
    if (existingFormData.additionalFile) {
      try {
        additionalInfo = await existingFormData.additionalFile.text();
        additionalInfo = additionalInfo.slice(0, 5000);
      } catch {
        // Non-critical
      }
    }
    
    try {
      for (let i = 0; i < allResults.length; i += CHUNK_SIZE) {
        const chunk = allResults.slice(i, i + CHUNK_SIZE).map(p => ({
          ...p,
          status: 'pending' as const,
        }));
        
        const response = await fetch('/api/campaign-starter/generate-variables', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prospects: chunk,
            variableDefinitions: processableVariables,
            senderUrl: existingFormData.senderUrl,
            whatWeDo: existingFormData.whatWeDo,
            intent: existingFormData.intent,
            targetUrl: existingFormData.targetUrl,
            emailWithVars,
            emailWithoutVars,
            additionalInfo,
          }),
        });
        
        const result = await response.json();
        
        if (!response.ok) {
          throw new Error(result.error || 'Research failed');
        }
        
        if (result.prospects) {
          result.prospects.forEach((researchedProspect: CampaignProspect, idx: number) => {
            const globalIdx = i + idx;
            if (globalIdx < allResults.length) {
              allResults[globalIdx] = {
                ...allResults[globalIdx],
                variableData: researchedProspect.variableData || {},
                status: researchedProspect.status,
                error: researchedProspect.error,
              };
            }
          });
        }
        
        setEnrichedProspects([...allResults]);
        setResearchProgress({ processed: Math.min(i + CHUNK_SIZE, allResults.length), total: allResults.length });
      }
      
      setAnalysisStep('complete');
    } catch (err) {
      setAnalysisError(err instanceof Error ? err.message : 'Research failed');
      setEnrichedProspects([...allResults]);
      setAnalysisStep('complete');
    }
  };

  const handleBackToForm = () => {
    setAnalysisStep('idle');
    setAnalysisError(null);
  };

  const handleDownloadCSV = () => {
    if (enrichedProspects.length === 0) return;
    
    const csv = buildUpdatedCSV(enrichedProspects, processableVariableNames);
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'enriched-prospects.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleExistingReset = () => {
    setAnalysisStep('idle');
    setAnalysisError(null);
    setAllAnalyzedVariables([]);
    setProcessableVariables([]);
    setExcludedVariableNames([]);
    setEmailWithVars('');
    setEmailWithoutVars('');
    setEnrichedProspects([]);
    setProcessableVariableNames([]);
    setResearchProgress(null);
    setExistingFormData(null);
  };

  // ==========================================
  // Campaign — Generate Copy handlers
  // ==========================================
  const handleGenerateSubmit = async (data: {
    targetUrl: string;
    senderUrl: string;
    styleSlug: string;
    whatWeDo: string;
    intent: string;
    targetIndustries: string;
    targetTitles: string;
    additionalFile?: File;
  }) => {
    setGenerationStep('generating');
    setGenerationError(null);
    
    const formData = new FormData();
    formData.append('targetUrl', data.targetUrl);
    formData.append('senderUrl', data.senderUrl);
    formData.append('styleSlug', data.styleSlug);
    formData.append('whatWeDo', data.whatWeDo);
    formData.append('intent', data.intent);
    formData.append('targetIndustries', data.targetIndustries);
    formData.append('targetTitles', data.targetTitles);
    if (data.additionalFile) {
      formData.append('additionalFile', data.additionalFile);
    }
    
    setLastGenerateFormData(formData);
    
    try {
      const response = await fetch('/api/campaign-starter/generate-copy', {
        method: 'POST',
        body: formData,
      });
      
      const result = await response.json();
      
      if (!response.ok) {
        throw new Error(result.error || 'Failed to generate campaign');
      }
      
      setGeneratedCampaign(result);
      setGenerationStep('complete');
    } catch (err) {
      setGenerationError(err instanceof Error ? err.message : 'Generation failed');
      setGenerationStep('idle');
    }
  };

  const handleRegenerateCampaign = () => {
    if (!lastGenerateFormData) return;
    
    setGenerationStep('generating');
    setGenerationError(null);
    
    fetch('/api/campaign-starter/generate-copy', {
      method: 'POST',
      body: lastGenerateFormData,
    })
      .then(res => res.json().then(data => ({ ok: res.ok, data })))
      .then(({ ok, data }) => {
        if (!ok) throw new Error(data.error || 'Failed to generate campaign');
        setGeneratedCampaign(data);
        setGenerationStep('complete');
      })
      .catch(err => {
        setGenerationError(err instanceof Error ? err.message : 'Generation failed');
        setGenerationStep('idle');
      });
  };

  const handleGenerateReset = () => {
    setGenerationStep('idle');
    setGenerationError(null);
    setGeneratedCampaign(null);
    setLastGenerateFormData(null);
  };

  // ==========================================
  // Mode switching
  // ==========================================
  const handleModeChange = (newMode: Mode) => {
    setMode(newMode);
    if (newMode !== 'single') handleReset();
    if (newMode !== 'bulk') handleBulkReset();
    if (newMode !== 'campaign') {
      handleExistingReset();
      handleGenerateReset();
    }
  };

  const handleCampaignSubTabChange = (tab: CampaignSubTab) => {
    setCampaignSubTab(tab);
  };

  const currentGuide = MODE_GUIDES[mode];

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
              background: 'linear-gradient(135deg, var(--brand), #8b5cf6)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 4px 12px rgba(99, 91, 255, 0.3)'
            }}>
              <Sparkles size={20} color="white" />
            </div>
            <div>
              <span style={{ fontSize: 20, fontWeight: 700, color: 'var(--text-primary)' }}>ColdlyBound</span>
            </div>
          </div>
          <div style={{ 
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '8px 16px', 
            borderRadius: 24, 
            background: 'var(--accent-muted)', 
            color: 'var(--accent)',
            fontSize: 13,
            fontWeight: 500
          }}>
            <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--accent)' }}></span>
            29 Styles Available
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main style={{ maxWidth: mode === 'campaign' ? 900 : 720, margin: '0 auto', padding: '48px 24px', transition: 'max-width 0.3s ease' }}>
        
        {/* Hero */}
        <div style={{ textAlign: 'center', marginBottom: 32 }}>
          <h1 style={{ fontSize: 40, fontWeight: 700, marginBottom: 12, lineHeight: 1.2 }}>
            <span style={{ color: 'var(--brand)' }}>Cold emails</span>
            <span style={{ color: 'var(--text-primary)' }}> that convert</span>
          </h1>
          <p style={{ fontSize: 17, color: 'var(--text-secondary)', maxWidth: 500, margin: '0 auto' }}>
            Generate hyper-personalized emails using 30 proven frameworks from top sales experts.
          </p>
        </div>
        
        {/* Mode Toggle */}
        <div style={{ 
          display: 'flex', 
          justifyContent: 'center', 
          marginBottom: 16,
          gap: 8,
          flexWrap: 'wrap',
        }}>
          <button
            onClick={() => handleModeChange('single')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '12px 24px',
              background: mode === 'single' ? 'var(--brand)' : 'var(--bg-elevated)',
              color: mode === 'single' ? 'white' : 'var(--text-secondary)',
              border: `1px solid ${mode === 'single' ? 'var(--brand)' : 'var(--border-subtle)'}`,
              borderRadius: 10,
              fontSize: 14,
              fontWeight: 500,
              cursor: 'pointer',
              transition: 'all 0.2s ease',
            }}
          >
            <User size={16} />
            Single Prospect
          </button>
          <button
            onClick={() => handleModeChange('bulk')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '12px 24px',
              background: mode === 'bulk' ? 'var(--brand)' : 'var(--bg-elevated)',
              color: mode === 'bulk' ? 'white' : 'var(--text-secondary)',
              border: `1px solid ${mode === 'bulk' ? 'var(--brand)' : 'var(--border-subtle)'}`,
              borderRadius: 10,
              fontSize: 14,
              fontWeight: 500,
              cursor: 'pointer',
              transition: 'all 0.2s ease',
            }}
          >
            <Users size={16} />
            Bulk Upload
          </button>
          <button
            onClick={() => handleModeChange('campaign')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '12px 24px',
              background: mode === 'campaign' ? 'var(--accent)' : 'var(--bg-elevated)',
              color: mode === 'campaign' ? '#000' : 'var(--text-secondary)',
              border: `1px solid ${mode === 'campaign' ? 'var(--accent)' : 'var(--border-subtle)'}`,
              borderRadius: 10,
              fontSize: 14,
              fontWeight: 500,
              cursor: 'pointer',
              transition: 'all 0.2s ease',
            }}
          >
            <Rocket size={16} />
            Campaign Starter
          </button>
        </div>

        {/* Mode Guide */}
        <div style={{
          textAlign: 'center',
          marginBottom: 32,
          padding: '14px 20px',
          background: 'var(--bg-elevated)',
          border: '1px solid var(--border-subtle)',
          borderRadius: 10,
          maxWidth: 560,
          margin: '0 auto 32px',
        }}>
          <p style={{ fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.6 }}>
            {currentGuide.description}
          </p>
        </div>

        {/* ================================ */}
        {/* Single Mode Content */}
        {/* ================================ */}
        {mode === 'single' && (
          <>
            {generatedResult && generatedResult.emails.length > 0 ? (
              <div className="animate-fade-up">
                <EmailOutput
                  emails={generatedResult.emails}
                  style={generatedResult.style}
                  targetCompany={generatedResult.targetCompany}
                  onRegenerate={handleRegenerate}
                  onNewEmail={handleReset}
                  isRegenerating={isLoading}
                  transformedWhatWeDo={generatedResult.transformedWhatWeDo}
                  originalWhatWeDo={generatedResult.originalWhatWeDo}
                />
              </div>
            ) : isLoading ? (
              <LoadingState />
            ) : error ? (
              <div className="animate-fade-up" style={{ 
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
                <h3 style={{ fontSize: 20, fontWeight: 600, marginBottom: 8 }}>Generation Failed</h3>
                <p style={{ color: 'var(--text-muted)', marginBottom: 24 }}>{error}</p>
                <button onClick={handleReset} className="btn-secondary">
                  <RefreshCw size={16} />
                  Try Again
                </button>
              </div>
            ) : (
              <div className="animate-fade-up">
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
                    <User size={16} />
                    Generate 5 personalized emails for a single prospect
                  </div>
                  <EmailForm onSubmit={handleSubmit} isLoading={isLoading} />
                </div>
              </div>
            )}
          </>
        )}

        {/* ================================ */}
        {/* Bulk Mode Content */}
        {/* ================================ */}
        {mode === 'bulk' && (
          <div className="animate-fade-up">
            {bulkIsLoading ? (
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
                  background: 'var(--brand-muted)', 
                  display: 'flex', 
                  alignItems: 'center', 
                  justifyContent: 'center',
                  margin: '0 auto 20px'
                }}>
                  <div className="animate-spin">
                    <Sparkles size={28} color="var(--brand)" />
                  </div>
                </div>
                <h3 style={{ fontSize: 20, fontWeight: 600, marginBottom: 8 }}>Generating Emails...</h3>
                <p style={{ color: 'var(--text-muted)', marginBottom: 8 }}>
                  Researching prospects and crafting personalized emails.
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>
                  This may take 20-30 seconds per prospect.
                </p>
              </div>
            ) : (bulkState === 'complete' || bulkState === 'processing') && bulkJobId ? (
              <BulkProgress 
                jobId={bulkJobId} 
                onComplete={handleBulkComplete}
                onNewJob={handleBulkReset}
              />
            ) : bulkError ? (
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
                <p style={{ color: 'var(--text-muted)', marginBottom: 24 }}>{bulkError}</p>
                <button onClick={handleBulkReset} className="btn-secondary">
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
                  <Users size={16} />
                  Upload a CSV with up to 5,000 prospects · 3 emails per prospect
                </div>
                <BulkUploadForm onSubmit={handleBulkSubmit} isLoading={bulkIsLoading} />
              </div>
            )}
          </div>
        )}

        {/* ================================ */}
        {/* Campaign Mode Content */}
        {/* ================================ */}
        {mode === 'campaign' && (
          <div className="animate-fade-up">
            {/* Campaign Sub-tabs */}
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
                onClick={() => handleCampaignSubTabChange('generate')}
                style={{
                  flex: 1,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  padding: '14px 16px',
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: 14,
                  fontWeight: 500,
                  background: campaignSubTab === 'generate' ? 'var(--accent)' : 'transparent',
                  color: campaignSubTab === 'generate' ? '#000' : 'var(--text-muted)',
                  transition: 'all 0.15s ease',
                }}
              >
                <PenTool size={15} />
                Generate Campaign Copy
              </button>
              <button
                type="button"
                onClick={() => handleCampaignSubTabChange('existing')}
                style={{
                  flex: 1,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  padding: '14px 16px',
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: 14,
                  fontWeight: 500,
                  background: campaignSubTab === 'existing' ? 'var(--accent)' : 'transparent',
                  color: campaignSubTab === 'existing' ? '#000' : 'var(--text-muted)',
                  transition: 'all 0.15s ease',
                }}
              >
                <FileText size={15} />
                Use Existing Copy
              </button>
            </div>

            {/* Sub-tab Guide */}
            <div style={{
              padding: '12px 16px',
              background: 'rgba(0, 212, 170, 0.06)',
              border: '1px solid rgba(0, 212, 170, 0.15)',
              borderRadius: 10,
              marginBottom: 24,
              fontSize: 13,
              color: 'var(--text-muted)',
              lineHeight: 1.6,
            }}>
              {campaignSubTab === 'generate' ? (
                <>
                  <strong style={{ color: 'var(--accent)' }}>Generate Campaign Copy</strong> — Creates a full 4-step email sequence (initial + 3 follow-ups) with 2 variations per step. Each email uses research-heavy variables like {'{{'}<em>recenthire</em>{'}}'}  or {'{{'}<em>techstackinsight</em>{'}}'}  that require genuine AI research — not basic mail-merge. You get both &quot;With Variables&quot; and &quot;Without Variables&quot; versions.
                </>
              ) : (
                <>
                  <strong style={{ color: 'var(--accent)' }}>Use Existing Copy</strong> — Already have email copy with {'{{'}<em>variables</em>{'}}'}? Upload it along with a prospect list. The AI will detect your variables, understand what data each one needs, then research every prospect to fill in the right values. You download an enriched CSV with new columns for each variable.
                </>
              )}
            </div>

            {/* ============================== */}
            {/* Generate Campaign Copy Sub-tab */}
            {/* ============================== */}
            {campaignSubTab === 'generate' && (
              <>
                {generationStep === 'generating' ? (
                  <div style={{
                    background: 'var(--bg-elevated)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 16,
                    padding: 64,
                    textAlign: 'center',
                  }}>
                    <div style={{
                      width: 64,
                      height: 64,
                      borderRadius: 16,
                      background: 'rgba(0, 212, 170, 0.1)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      margin: '0 auto 24px',
                    }}>
                      <Loader2 size={28} color="var(--accent)" className="animate-spin" />
                    </div>
                    <h3 style={{ fontSize: 20, fontWeight: 600, marginBottom: 8, color: 'var(--text-primary)' }}>
                      Generating 4-Step Campaign...
                    </h3>
                    <p style={{ color: 'var(--text-muted)', maxWidth: 360, margin: '0 auto' }}>
                      Researching your target audience, crafting 8 unique emails (4 steps × 2 variations) with research-heavy personalization variables.
                    </p>
                  </div>
                ) : generationStep === 'complete' && generatedCampaign ? (
                  <EmailOutputDisplay
                    campaign={generatedCampaign}
                    onNewCampaign={handleGenerateReset}
                    onRegenerate={handleRegenerateCampaign}
                    isRegenerating={false}
                  />
                ) : generationError ? (
                  <div style={{
                    background: 'var(--bg-elevated)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 16,
                    padding: 48,
                    textAlign: 'center',
                  }}>
                    <div style={{
                      width: 64,
                      height: 64,
                      borderRadius: 16,
                      background: 'rgba(255, 90, 90, 0.1)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      margin: '0 auto 20px',
                    }}>
                      <AlertCircle size={28} color="var(--error)" />
                    </div>
                    <h3 style={{ fontSize: 20, fontWeight: 600, marginBottom: 8 }}>Generation Failed</h3>
                    <p style={{ color: 'var(--text-muted)', marginBottom: 24 }}>{generationError}</p>
                    <button onClick={handleGenerateReset} className="btn-secondary">
                      <RefreshCw size={16} />
                      Try Again
                    </button>
                  </div>
                ) : (
                  <div style={{
                    background: 'var(--bg-elevated)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 16,
                    padding: 32,
                  }}>
                    <GenerateCampaignForm
                      onSubmit={handleGenerateSubmit}
                      isLoading={false}
                    />
                  </div>
                )}
              </>
            )}

            {/* ============================== */}
            {/* Use Existing Copy Sub-tab */}
            {/* ============================== */}
            {campaignSubTab === 'existing' && (
              <>
                {analysisStep === 'idle' && !analysisError ? (
                  <div style={{
                    background: 'var(--bg-elevated)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 16,
                    padding: 32,
                  }}>
                    <UseExistingCopyForm
                      onSubmit={handleExistingSubmit}
                      isLoading={false}
                    />
                  </div>
                ) : analysisStep === 'parsing' ? (
                  <div style={{
                    background: 'var(--bg-elevated)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 16,
                    padding: 64,
                    textAlign: 'center',
                  }}>
                    <div style={{
                      width: 64,
                      height: 64,
                      borderRadius: 16,
                      background: 'rgba(0, 212, 170, 0.1)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      margin: '0 auto 24px',
                    }}>
                      <Loader2 size={28} color="var(--accent)" className="animate-spin" />
                    </div>
                    <h3 style={{ fontSize: 20, fontWeight: 600, marginBottom: 8, color: 'var(--text-primary)' }}>
                      Analyzing Email Copy...
                    </h3>
                    <p style={{ color: 'var(--text-muted)', maxWidth: 360, margin: '0 auto' }}>
                      Parsing your document, detecting variables, and analyzing what data each one requires.
                    </p>
                  </div>
                ) : analysisStep === 'preview' ? (
                  <VariablePreview
                    analyzedVariables={allAnalyzedVariables}
                    excludedVariableNames={excludedVariableNames}
                    processableVariables={processableVariables}
                    onConfirm={handleConfirmResearch}
                    onBack={handleBackToForm}
                    isResearching={false}
                    prospectCount={existingFormData?.prospects.length || 0}
                  />
                ) : analysisStep === 'researching' ? (
                  <div style={{
                    background: 'var(--bg-elevated)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 16,
                    padding: 48,
                    textAlign: 'center',
                  }}>
                    <div style={{
                      width: 64,
                      height: 64,
                      borderRadius: 16,
                      background: 'rgba(0, 212, 170, 0.1)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      margin: '0 auto 24px',
                    }}>
                      <Loader2 size={28} color="var(--accent)" className="animate-spin" />
                    </div>
                    <h3 style={{ fontSize: 20, fontWeight: 600, marginBottom: 8, color: 'var(--text-primary)' }}>
                      Researching Prospects...
                    </h3>
                    {researchProgress && (
                      <>
                        <p style={{ color: 'var(--text-muted)', marginBottom: 16 }}>
                          Processing prospect {Math.min(researchProgress.processed, researchProgress.total)} of {researchProgress.total}
                        </p>
                        <div style={{
                          width: '100%',
                          maxWidth: 400,
                          margin: '0 auto',
                          height: 6,
                          borderRadius: 3,
                          background: 'var(--bg-surface)',
                          overflow: 'hidden',
                        }}>
                          <div style={{
                            width: `${Math.round((researchProgress.processed / researchProgress.total) * 100)}%`,
                            height: '100%',
                            borderRadius: 3,
                            background: 'var(--accent)',
                            transition: 'width 0.3s ease',
                          }} />
                        </div>
                        <p style={{ color: 'var(--text-muted)', fontSize: 13, marginTop: 12 }}>
                          Scraping websites and researching {processableVariableNames.length} variable{processableVariableNames.length !== 1 ? 's' : ''} per prospect
                        </p>
                      </>
                    )}
                  </div>
                ) : analysisStep === 'complete' ? (
                  <div>
                    {analysisError && (
                      <div style={{
                        background: 'rgba(255, 90, 90, 0.08)',
                        border: '1px solid rgba(255, 90, 90, 0.2)',
                        borderRadius: 10,
                        padding: 16,
                        marginBottom: 20,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                        color: 'var(--error)',
                        fontSize: 14,
                      }}>
                        <AlertCircle size={18} />
                        <span>Some prospects may have failed: {analysisError}</span>
                      </div>
                    )}
                    
                    <div style={{
                      background: 'var(--bg-elevated)',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: 16,
                      padding: 32,
                    }}>
                      <h3 style={{ fontSize: 18, fontWeight: 600, marginBottom: 20, color: 'var(--text-primary)' }}>
                        Research Complete
                      </h3>
                      
                      <OutputTable
                        prospects={enrichedProspects}
                        variableNames={processableVariableNames}
                      />
                      
                      <div style={{ marginTop: 24, display: 'flex', gap: 12 }}>
                        <div style={{ flex: 1 }}>
                          <DownloadButton
                            onClick={handleDownloadCSV}
                            label="Download Enriched CSV"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={handleExistingReset}
                          className="btn-secondary"
                          style={{ padding: '14px 24px' }}
                        >
                          <RefreshCw size={16} />
                          Start Over
                        </button>
                      </div>
                    </div>
                  </div>
                ) : analysisError ? (
                  <div style={{
                    background: 'var(--bg-elevated)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 16,
                    padding: 48,
                    textAlign: 'center',
                  }}>
                    <div style={{
                      width: 64,
                      height: 64,
                      borderRadius: 16,
                      background: 'rgba(255, 90, 90, 0.1)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      margin: '0 auto 20px',
                    }}>
                      <AlertCircle size={28} color="var(--error)" />
                    </div>
                    <h3 style={{ fontSize: 20, fontWeight: 600, marginBottom: 8 }}>Analysis Failed</h3>
                    <p style={{ color: 'var(--text-muted)', marginBottom: 24 }}>{analysisError}</p>
                    <button onClick={handleExistingReset} className="btn-secondary">
                      <RefreshCw size={16} />
                      Try Again
                    </button>
                  </div>
                ) : null}
              </>
            )}
          </div>
        )}
      </main>

      {/* Footer */}
      <footer style={{ 
        borderTop: '1px solid var(--border-subtle)', 
        padding: '20px 24px',
        textAlign: 'center',
        color: 'var(--text-muted)',
        fontSize: 13
      }}>
        © 2024 ColdlyBound · Built with Claude AI
      </footer>
    </div>
  );
}
