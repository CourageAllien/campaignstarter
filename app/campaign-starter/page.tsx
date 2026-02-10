'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  Sparkles,
  RefreshCw,
  FileText,
  PenTool,
  Loader2,
} from 'lucide-react';
import UseExistingCopyForm from '@/components/CampaignStarter/UseExistingCopyForm';
import GenerateCampaignForm from '@/components/CampaignStarter/GenerateCampaignForm';
import VariablePreview from '@/components/CampaignStarter/VariablePreview';
import OutputTable from '@/components/CampaignStarter/OutputTable';
import DownloadButton from '@/components/CampaignStarter/DownloadButton';
import EmailOutputDisplay from '@/components/CampaignStarter/EmailOutputDisplay';
import {
  CampaignVariable,
  CampaignProspect,
  CampaignAnalysisStep,
  CampaignGenerationStep,
  GeneratedCampaign,
} from '@/lib/types';
import { buildUpdatedCSV } from '@/lib/campaign-utils';
import { CSVValidationResult } from '@/lib/csv-parser';

type CampaignTab = 'existing' | 'generate';

export default function CampaignStarterPage() {
  // Tab
  const [activeTab, setActiveTab] = useState<CampaignTab>('generate');

  // === Use Existing Copy State ===
  const [analysisStep, setAnalysisStep] = useState<CampaignAnalysisStep>('idle');
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  
  // Phase 1 results
  const [allAnalyzedVariables, setAllAnalyzedVariables] = useState<CampaignVariable[]>([]);
  const [processableVariables, setProcessableVariables] = useState<CampaignVariable[]>([]);
  const [excludedVariableNames, setExcludedVariableNames] = useState<string[]>([]);
  const [emailWithVars, setEmailWithVars] = useState('');
  const [emailWithoutVars, setEmailWithoutVars] = useState('');
  
  // Phase 2 state
  const [enrichedProspects, setEnrichedProspects] = useState<CampaignProspect[]>([]);
  const [processableVariableNames, setProcessableVariableNames] = useState<string[]>([]);
  const [researchProgress, setResearchProgress] = useState<{ processed: number; total: number } | null>(null);
  
  // Hold form data for phase 2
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

  // === Generate Copy State ===
  const [generationStep, setGenerationStep] = useState<CampaignGenerationStep>('idle');
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [generatedCampaign, setGeneratedCampaign] = useState<GeneratedCampaign | null>(null);
  const [lastGenerateFormData, setLastGenerateFormData] = useState<FormData | null>(null);

  // === Use Existing Copy Handlers ===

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
    
    // Convert CSV prospects to CampaignProspect format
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
    
    // Process in chunks to show progress
    const CHUNK_SIZE = 10;
    const allResults: CampaignProspect[] = [...prospects];
    
    // Prepare additional info if file was uploaded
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
        
        // Update results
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
      // Still show partial results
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

  // === Generate Copy Handlers ===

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

  const handleTabChange = (tab: CampaignTab) => {
    setActiveTab(tab);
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
        zIndex: 50,
      }}>
        <div style={{ maxWidth: 1200, margin: '0 auto', padding: '16px 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <Link href="/" style={{ display: 'flex', alignItems: 'center', gap: 12, textDecoration: 'none' }}>
              <div style={{
                width: 40,
                height: 40,
                borderRadius: 12,
                background: 'linear-gradient(135deg, var(--brand), #8b5cf6)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 4px 12px rgba(99, 91, 255, 0.3)',
              }}>
                <Sparkles size={20} color="white" />
              </div>
              <div>
                <span style={{ fontSize: 20, fontWeight: 700, color: 'var(--text-primary)' }}>ColdlyBound</span>
              </div>
            </Link>
          </div>
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '8px 16px',
            borderRadius: 24,
            background: 'rgba(0, 212, 170, 0.1)',
            color: 'var(--accent)',
            fontSize: 13,
            fontWeight: 500,
          }}>
            <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--accent)' }}></span>
            Campaign Starter
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main style={{ maxWidth: 900, margin: '0 auto', padding: '48px 24px' }}>
        {/* Hero */}
        <div style={{ textAlign: 'center', marginBottom: 32 }}>
          <h1 style={{ fontSize: 40, fontWeight: 700, marginBottom: 12, lineHeight: 1.2 }}>
            <span style={{ color: 'var(--accent)' }}>Campaign</span>
            <span style={{ color: 'var(--text-primary)' }}> Starter</span>
          </h1>
          <p style={{ fontSize: 17, color: 'var(--text-secondary)', maxWidth: 560, margin: '0 auto' }}>
            Generate full campaign sequences or enrich existing copy with AI-researched personalization variables.
          </p>
        </div>

        {/* Tab Toggle */}
        <div style={{
          display: 'flex',
          justifyContent: 'center',
          marginBottom: 32,
          gap: 8,
        }}>
          <button
            onClick={() => handleTabChange('generate')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '12px 24px',
              background: activeTab === 'generate' ? 'var(--accent)' : 'var(--bg-elevated)',
              color: activeTab === 'generate' ? '#000' : 'var(--text-secondary)',
              border: `1px solid ${activeTab === 'generate' ? 'var(--accent)' : 'var(--border-subtle)'}`,
              borderRadius: 10,
              fontSize: 14,
              fontWeight: 500,
              cursor: 'pointer',
              transition: 'all 0.2s ease',
            }}
          >
            <PenTool size={16} />
            Generate Campaign Copy
          </button>
          <button
            onClick={() => handleTabChange('existing')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '12px 24px',
              background: activeTab === 'existing' ? 'var(--accent)' : 'var(--bg-elevated)',
              color: activeTab === 'existing' ? '#000' : 'var(--text-secondary)',
              border: `1px solid ${activeTab === 'existing' ? 'var(--accent)' : 'var(--border-subtle)'}`,
              borderRadius: 10,
              fontSize: 14,
              fontWeight: 500,
              cursor: 'pointer',
              transition: 'all 0.2s ease',
            }}
          >
            <FileText size={16} />
            Use Existing Copy
          </button>
        </div>

        {/* ============================== */}
        {/* Generate Campaign Copy Tab */}
        {/* ============================== */}
        {activeTab === 'generate' && (
          <div className="animate-fade-up">
            {generationStep === 'generating' ? (
              /* Loading */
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
              /* Output */
              <EmailOutputDisplay
                campaign={generatedCampaign}
                onNewCampaign={handleGenerateReset}
                onRegenerate={handleRegenerateCampaign}
                isRegenerating={false}
              />
            ) : generationError ? (
              /* Error */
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
              /* Form */
              <div style={{
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border-subtle)',
                borderRadius: 16,
                padding: 32,
              }}>
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  marginBottom: 24,
                  color: 'var(--text-muted)',
                  fontSize: 14,
                }}>
                  <PenTool size={16} />
                  Generate a 4-step campaign with 2 variations per step · Research-heavy variables
                </div>
                <GenerateCampaignForm
                  onSubmit={handleGenerateSubmit}
                  isLoading={false}
                />
              </div>
            )}
          </div>
        )}

        {/* ============================== */}
        {/* Use Existing Copy Tab */}
        {/* ============================== */}
        {activeTab === 'existing' && (
          <div className="animate-fade-up">
            {analysisStep === 'idle' && !analysisError ? (
              /* Form */
              <div style={{
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border-subtle)',
                borderRadius: 16,
                padding: 32,
              }}>
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  marginBottom: 24,
                  color: 'var(--text-muted)',
                  fontSize: 14,
                }}>
                  <FileText size={16} />
                  Upload your email copy with variables + prospect list for AI research
                </div>
                <UseExistingCopyForm
                  onSubmit={handleExistingSubmit}
                  isLoading={false}
                />
              </div>
            ) : analysisStep === 'parsing' ? (
              /* Parsing / Analyzing */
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
              /* Variable Preview */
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
              /* Researching Progress */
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
                    {/* Progress Bar */}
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
              /* Results */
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
              /* Error fallback */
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
          </div>
        )}
      </main>

      {/* Footer */}
      <footer style={{
        borderTop: '1px solid var(--border-subtle)',
        padding: '20px 24px',
        textAlign: 'center',
        color: 'var(--text-muted)',
        fontSize: 13,
      }}>
        <Link href="/" style={{ color: 'var(--brand)', textDecoration: 'none' }}>← Back to ColdlyBound</Link>
        {' · '}
        © 2024 ColdlyBound · Built with Claude AI
      </footer>
    </div>
  );
}

