'use client';

import { useState, useRef } from 'react';
import { AlertCircle, Loader2, Upload, FileSpreadsheet, FileText, X, CheckCircle, AlertTriangle, Search as SearchIcon } from 'lucide-react';
import StyleSelector from '../StyleSelector';
import FileUpload from '../FileUpload';
import { validateAndParseCSV, CSVValidationResult } from '@/lib/csv-parser';

interface UseExistingCopyFormProps {
  onSubmit: (data: {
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
  }) => void;
  isLoading: boolean;
}

export default function UseExistingCopyForm({ onSubmit, isLoading }: UseExistingCopyFormProps) {
  // Shared fields (same as single selection)
  const [targetFirstName, setTargetFirstName] = useState('');
  const [targetLinkedInUrl, setTargetLinkedInUrl] = useState('');
  const [targetUrl, setTargetUrl] = useState('');
  const [senderUrl, setSenderUrl] = useState('');
  const [styleSlug, setStyleSlug] = useState<string | null>(null);
  const [whatWeDo, setWhatWeDo] = useState('');
  const [intent, setIntent] = useState('');
  
  // Campaign-specific fields
  const [emailCopyFile, setEmailCopyFile] = useState<File | null>(null);
  const [prospectFile, setProspectFile] = useState<File | null>(null);
  const [csvValidation, setCsvValidation] = useState<CSVValidationResult | null>(null);
  const [isValidating, setIsValidating] = useState(false);
  const [excludeVariables, setExcludeVariables] = useState('');
  const [additionalFile, setAdditionalFile] = useState<File | null>(null);
  
  const [errors, setErrors] = useState<Record<string, string>>({});
  const prospectFileRef = useRef<HTMLInputElement>(null);
  const emailCopyFileRef = useRef<HTMLInputElement>(null);

  const handleProspectSelect = async (file: File) => {
    setProspectFile(file);
    setIsValidating(true);
    setCsvValidation(null);
    
    try {
      const content = await file.text();
      const validation = validateAndParseCSV(content);
      setCsvValidation(validation);
      
      if (validation.isValid) {
        setErrors(prev => ({ ...prev, prospectFile: '' }));
      } else {
        setErrors(prev => ({ ...prev, prospectFile: validation.errors.join('. ') }));
      }
    } catch {
      setErrors(prev => ({ ...prev, prospectFile: 'Failed to read CSV file' }));
    } finally {
      setIsValidating(false);
    }
  };

  const handleProspectDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file && (file.type === 'text/csv' || file.name.endsWith('.csv'))) {
      handleProspectSelect(file);
    } else {
      setErrors(prev => ({ ...prev, prospectFile: 'Please upload a CSV file' }));
    }
  };

  const handleEmailCopySelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 10 * 1024 * 1024) {
        setErrors(prev => ({ ...prev, emailCopyFile: 'File too large. Maximum size is 10MB.' }));
        return;
      }
      setEmailCopyFile(file);
      setErrors(prev => ({ ...prev, emailCopyFile: '' }));
    }
  };

  const handleEmailCopyDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file) {
      if (file.size > 10 * 1024 * 1024) {
        setErrors(prev => ({ ...prev, emailCopyFile: 'File too large. Maximum size is 10MB.' }));
        return;
      }
      setEmailCopyFile(file);
      setErrors(prev => ({ ...prev, emailCopyFile: '' }));
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    
    const newErrors: Record<string, string> = {};
    if (!targetFirstName.trim()) newErrors.targetFirstName = 'Required';
    if (!targetUrl.trim()) newErrors.targetUrl = 'Required';
    if (!senderUrl.trim()) newErrors.senderUrl = 'Required';
    if (!styleSlug) newErrors.style = 'Required';
    if (!whatWeDo.trim()) newErrors.whatWeDo = 'Required';
    if (!intent.trim()) newErrors.intent = 'Required';
    if (!emailCopyFile) newErrors.emailCopyFile = 'Please upload your email copy document';
    if (!prospectFile || !csvValidation?.isValid) newErrors.prospectFile = 'Please upload a valid CSV prospect list';
    
    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      return;
    }
    
    setErrors({});
    
    onSubmit({
      targetFirstName: targetFirstName.trim(),
      targetLinkedInUrl: targetLinkedInUrl.trim(),
      targetUrl: targetUrl.trim(),
      senderUrl: senderUrl.trim(),
      styleSlug: styleSlug!,
      whatWeDo: whatWeDo.trim(),
      intent: intent.trim(),
      emailCopyFile: emailCopyFile!,
      prospectFile: prospectFile!,
      excludeVariables: excludeVariables.trim(),
      additionalFile: additionalFile || undefined,
      prospects: csvValidation!.prospects,
    });
  };

  const labelStyle = {
    display: 'block',
    fontSize: 13,
    fontWeight: 500 as const,
    color: 'var(--text-secondary)',
    marginBottom: 8,
  };

  const errorStyle = {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    fontSize: 12,
    color: 'var(--error)',
    marginTop: 6,
  };

  return (
    <form onSubmit={handleSubmit}>
      {/* Row 1: Name + Company URL */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 20 }}>
        <div>
          <label style={labelStyle}>
            Target First Name <span style={{ color: 'var(--error)' }}>*</span>
          </label>
          <input
            type="text"
            value={targetFirstName}
            onChange={(e) => { setTargetFirstName(e.target.value); setErrors(p => ({...p, targetFirstName: ''})); }}
            placeholder="Jennifer"
            style={errors.targetFirstName ? { borderColor: 'var(--error)' } : {}}
          />
          {errors.targetFirstName && <div style={errorStyle}><AlertCircle size={12} /> {errors.targetFirstName}</div>}
        </div>
        <div>
          <label style={labelStyle}>
            Target Company Website <span style={{ color: 'var(--error)' }}>*</span>
          </label>
          <input
            type="text"
            value={targetUrl}
            onChange={(e) => { setTargetUrl(e.target.value); setErrors(p => ({...p, targetUrl: ''})); }}
            placeholder="techflow.com"
            style={errors.targetUrl ? { borderColor: 'var(--error)' } : {}}
          />
          {errors.targetUrl && <div style={errorStyle}><AlertCircle size={12} /> {errors.targetUrl}</div>}
        </div>
      </div>

      {/* Row 2: LinkedIn + Your URL */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 20 }}>
        <div>
          <label style={labelStyle}>
            Target LinkedIn <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>(optional)</span>
          </label>
          <input
            type="text"
            value={targetLinkedInUrl}
            onChange={(e) => setTargetLinkedInUrl(e.target.value)}
            placeholder="linkedin.com/in/jennifer"
          />
        </div>
        <div>
          <label style={labelStyle}>
            Your Website <span style={{ color: 'var(--error)' }}>*</span>
          </label>
          <input
            type="text"
            value={senderUrl}
            onChange={(e) => { setSenderUrl(e.target.value); setErrors(p => ({...p, senderUrl: ''})); }}
            placeholder="yourcompany.com"
            style={errors.senderUrl ? { borderColor: 'var(--error)' } : {}}
          />
          {errors.senderUrl && <div style={errorStyle}><AlertCircle size={12} /> {errors.senderUrl}</div>}
        </div>
      </div>

      {/* Email Style */}
      <div style={{ marginBottom: 20 }}>
        <StyleSelector
          selectedStyle={styleSlug}
          onStyleSelect={(slug) => { setStyleSlug(slug); setErrors(p => ({...p, style: ''})); }}
          error={errors.style}
        />
      </div>

      {/* What Do We Do */}
      <div style={{ marginBottom: 20 }}>
        <label style={labelStyle}>
          What Do We Do? <span style={{ color: 'var(--error)' }}>*</span>
        </label>
        <textarea
          value={whatWeDo}
          onChange={(e) => { setWhatWeDo(e.target.value); setErrors(p => ({...p, whatWeDo: ''})); }}
          placeholder="e.g., We do SEO, We run paid ads, We do lead generation..."
          rows={2}
          style={{ resize: 'none', ...(errors.whatWeDo ? { borderColor: 'var(--error)' } : {}) }}
        />
        {errors.whatWeDo && <div style={errorStyle}><AlertCircle size={12} /> {errors.whatWeDo}</div>}
      </div>

      {/* Intent */}
      <div style={{ marginBottom: 20 }}>
        <label style={labelStyle}>
          What are you pitching? <span style={{ color: 'var(--error)' }}>*</span>
        </label>
        <textarea
          value={intent}
          onChange={(e) => { setIntent(e.target.value); setErrors(p => ({...p, intent: ''})); }}
          placeholder="e.g., I want to pitch our AI-powered lead generation service to help them book more meetings"
          rows={2}
          style={{ resize: 'none', ...(errors.intent ? { borderColor: 'var(--error)' } : {}) }}
        />
        {errors.intent && <div style={errorStyle}><AlertCircle size={12} /> {errors.intent}</div>}
      </div>

      {/* Email Copy Doc Upload */}
      <div style={{ marginBottom: 20 }}>
        <label style={labelStyle}>
          Upload Email Copy Document <span style={{ color: 'var(--error)' }}>*</span>
        </label>
        <div
          onDrop={handleEmailCopyDrop}
          onDragOver={(e) => e.preventDefault()}
          onClick={() => emailCopyFileRef.current?.click()}
          style={{
            border: `2px dashed ${errors.emailCopyFile ? 'var(--error)' : emailCopyFile ? 'var(--accent)' : 'var(--border-subtle)'}`,
            borderRadius: 12,
            padding: emailCopyFile ? 16 : 32,
            textAlign: 'center',
            cursor: 'pointer',
            background: emailCopyFile ? 'rgba(0, 212, 170, 0.05)' : 'var(--bg-base)',
            transition: 'all 0.2s ease',
          }}
        >
          <input
            ref={emailCopyFileRef}
            type="file"
            accept=".txt,.docx,.doc,.pdf"
            onChange={handleEmailCopySelect}
            style={{ display: 'none' }}
          />
          
          {emailCopyFile ? (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12 }}>
              <CheckCircle size={20} color="var(--accent)" />
              <FileText size={20} color="var(--text-muted)" />
              <span style={{ fontWeight: 500, fontSize: 14 }}>{emailCopyFile.name}</span>
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); setEmailCopyFile(null); }}
                style={{ background: 'var(--bg-surface)', border: 'none', borderRadius: 6, padding: 4, cursor: 'pointer', display: 'flex' }}
              >
                <X size={16} color="var(--text-muted)" />
              </button>
            </div>
          ) : (
            <div style={{ color: 'var(--text-muted)' }}>
              <FileText size={32} style={{ margin: '0 auto 12px' }} />
              <p style={{ marginBottom: 8 }}>
                <span style={{ color: 'var(--brand)', fontWeight: 500 }}>Click to upload</span> or drag and drop
              </p>
              <p style={{ fontSize: 13 }}>Must contain &quot;Email Copy With Variables&quot; and &quot;Email Copy Without Variables&quot;</p>
            </div>
          )}
        </div>
        {errors.emailCopyFile && <div style={errorStyle}><AlertCircle size={12} /> {errors.emailCopyFile}</div>}
        <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 8 }}>
          .txt, .docx, or .pdf — Document must have both email versions with and without variables
        </p>
      </div>

      {/* Prospect List Upload */}
      <div style={{ marginBottom: 20 }}>
        <label style={labelStyle}>
          Upload Prospect List (CSV) <span style={{ color: 'var(--error)' }}>*</span>
        </label>
        <div
          onDrop={handleProspectDrop}
          onDragOver={(e) => e.preventDefault()}
          onClick={() => prospectFileRef.current?.click()}
          style={{
            border: `2px dashed ${errors.prospectFile ? 'var(--error)' : csvValidation?.isValid ? 'var(--accent)' : 'var(--border-subtle)'}`,
            borderRadius: 12,
            padding: prospectFile ? 16 : 32,
            textAlign: 'center',
            cursor: 'pointer',
            background: csvValidation?.isValid ? 'rgba(0, 212, 170, 0.05)' : 'var(--bg-base)',
            transition: 'all 0.2s ease',
          }}
        >
          <input
            ref={prospectFileRef}
            type="file"
            accept=".csv"
            onChange={(e) => e.target.files?.[0] && handleProspectSelect(e.target.files[0])}
            style={{ display: 'none' }}
          />
          
          {isValidating ? (
            <div style={{ color: 'var(--text-muted)' }}>
              <Loader2 size={32} className="animate-spin" style={{ margin: '0 auto 12px' }} />
              <p>Validating CSV...</p>
            </div>
          ) : prospectFile && csvValidation ? (
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12, marginBottom: 8 }}>
                {csvValidation.isValid ? (
                  <CheckCircle size={20} color="var(--accent)" />
                ) : (
                  <AlertCircle size={20} color="var(--error)" />
                )}
                <FileSpreadsheet size={20} color="var(--text-muted)" />
                <span style={{ fontWeight: 500, fontSize: 14 }}>{prospectFile.name}</span>
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); setProspectFile(null); setCsvValidation(null); }}
                  style={{ background: 'var(--bg-surface)', border: 'none', borderRadius: 6, padding: 4, cursor: 'pointer', display: 'flex' }}
                >
                  <X size={16} color="var(--text-muted)" />
                </button>
              </div>
              {csvValidation.isValid && (
                <div style={{ fontSize: 14, color: 'var(--text-secondary)' }}>
                  <strong>{csvValidation.rowCount}</strong> prospects loaded
                </div>
              )}
              {csvValidation.warnings.length > 0 && (
                <div style={{ marginTop: 8, padding: 8, background: 'rgba(255, 178, 36, 0.1)', borderRadius: 8, textAlign: 'left' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4, color: 'var(--warning)' }}>
                    <AlertTriangle size={12} />
                    <span style={{ fontSize: 12, fontWeight: 500 }}>Warnings</span>
                  </div>
                  <ul style={{ fontSize: 11, color: 'var(--text-muted)', paddingLeft: 16, margin: 0 }}>
                    {csvValidation.warnings.slice(0, 3).map((w, i) => <li key={i}>{w}</li>)}
                  </ul>
                </div>
              )}
            </div>
          ) : (
            <div style={{ color: 'var(--text-muted)' }}>
              <Upload size={32} style={{ margin: '0 auto 12px' }} />
              <p style={{ marginBottom: 8 }}>
                <span style={{ color: 'var(--brand)', fontWeight: 500 }}>Click to upload</span> or drag and drop
              </p>
              <p style={{ fontSize: 13 }}>CSV file with prospect data</p>
            </div>
          )}
        </div>
        {errors.prospectFile && <div style={errorStyle}><AlertCircle size={12} /> {errors.prospectFile}</div>}
        <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 8 }}>
          Required columns: First Name, Last Name, Email, Job Title, Company Name, Website
        </p>
      </div>

      {/* Exclude Variables */}
      <div style={{ marginBottom: 20 }}>
        <label style={labelStyle}>
          Exclude Variables <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>(optional)</span>
        </label>
        <input
          type="text"
          value={excludeVariables}
          onChange={(e) => setExcludeVariables(e.target.value)}
          placeholder="firstname, companyname, targetprospect"
        />
        <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6 }}>
          Comma-separated variable names. These will NOT be researched. <code style={{ background: 'var(--bg-surface)', padding: '1px 4px', borderRadius: 4 }}>firstname</code> and <code style={{ background: 'var(--bg-surface)', padding: '1px 4px', borderRadius: 4 }}>companyname</code> are auto-excluded.
        </p>
      </div>

      {/* Additional Doc */}
      <div style={{ marginBottom: 28 }}>
        <label style={labelStyle}>
          Additional Info <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>(optional)</span>
        </label>
        <FileUpload
          file={additionalFile}
          onFileSelect={setAdditionalFile}
        />
        <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 8 }}>
          Upload case studies, pitch decks, or other context to improve personalization
        </p>
      </div>

      {/* Submit */}
      <button
        type="submit"
        className="btn-primary"
        style={{ width: '100%' }}
        disabled={isLoading || isValidating || !csvValidation?.isValid}
      >
        {isLoading ? (
          <>
            <Loader2 size={18} className="animate-spin" />
            Analyzing Email Copy...
          </>
        ) : (
          <>
            <SearchIcon size={18} />
            Analyze &amp; Generate Variables
          </>
        )}
      </button>
    </form>
  );
}

