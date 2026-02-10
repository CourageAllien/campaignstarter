'use client';

import { useState } from 'react';
import { AlertCircle, Loader2, Sparkles } from 'lucide-react';
import StyleSelector from '../StyleSelector';
import FileUpload from '../FileUpload';

interface GenerateCampaignFormProps {
  onSubmit: (data: {
    targetUrl: string;
    senderUrl: string;
    styleSlug: string;
    whatWeDo: string;
    intent: string;
    targetIndustries: string;
    targetTitles: string;
    additionalFile?: File;
  }) => void;
  isLoading: boolean;
}

export default function GenerateCampaignForm({ onSubmit, isLoading }: GenerateCampaignFormProps) {
  const [targetUrl, setTargetUrl] = useState('');
  const [senderUrl, setSenderUrl] = useState('');
  const [styleSlug, setStyleSlug] = useState<string | null>(null);
  const [whatWeDo, setWhatWeDo] = useState('');
  const [intent, setIntent] = useState('');
  const [targetIndustries, setTargetIndustries] = useState('');
  const [targetTitles, setTargetTitles] = useState('');
  const [additionalFile, setAdditionalFile] = useState<File | null>(null);
  
  const [errors, setErrors] = useState<Record<string, string>>({});

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    
    const newErrors: Record<string, string> = {};
    if (!targetUrl.trim()) newErrors.targetUrl = 'Required — helps AI understand your target audience';
    if (!senderUrl.trim()) newErrors.senderUrl = 'Required';
    if (!styleSlug) newErrors.style = 'Required';
    if (!whatWeDo.trim()) newErrors.whatWeDo = 'Required';
    if (!intent.trim()) newErrors.intent = 'Required';
    if (!targetIndustries.trim()) newErrors.targetIndustries = 'Required';
    if (!targetTitles.trim()) newErrors.targetTitles = 'Required';
    
    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      return;
    }
    
    setErrors({});
    
    onSubmit({
      targetUrl: targetUrl.trim(),
      senderUrl: senderUrl.trim(),
      styleSlug: styleSlug!,
      whatWeDo: whatWeDo.trim(),
      intent: intent.trim(),
      targetIndustries: targetIndustries.trim(),
      targetTitles: targetTitles.trim(),
      additionalFile: additionalFile || undefined,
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
      {/* Target Industries + Target Titles */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 20 }}>
        <div>
          <label style={labelStyle}>
            Target Industries <span style={{ color: 'var(--error)' }}>*</span>
          </label>
          <input
            type="text"
            value={targetIndustries}
            onChange={(e) => { setTargetIndustries(e.target.value); setErrors(p => ({...p, targetIndustries: ''})); }}
            placeholder="Healthcare, SaaS, FinTech"
            style={errors.targetIndustries ? { borderColor: 'var(--error)' } : {}}
          />
          {errors.targetIndustries && <div style={errorStyle}><AlertCircle size={12} /> {errors.targetIndustries}</div>}
          <p style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>Comma-separated industries</p>
        </div>
        <div>
          <label style={labelStyle}>
            Target Titles <span style={{ color: 'var(--error)' }}>*</span>
          </label>
          <input
            type="text"
            value={targetTitles}
            onChange={(e) => { setTargetTitles(e.target.value); setErrors(p => ({...p, targetTitles: ''})); }}
            placeholder="VP of Sales, CRO, Head of Growth"
            style={errors.targetTitles ? { borderColor: 'var(--error)' } : {}}
          />
          {errors.targetTitles && <div style={errorStyle}><AlertCircle size={12} /> {errors.targetTitles}</div>}
          <p style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>Comma-separated titles</p>
        </div>
      </div>

      {/* Target Website + Your Website */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 20 }}>
        <div>
          <label style={labelStyle}>
            Reference Prospect Website <span style={{ color: 'var(--error)' }}>*</span>
          </label>
          <input
            type="text"
            value={targetUrl}
            onChange={(e) => { setTargetUrl(e.target.value); setErrors(p => ({...p, targetUrl: ''})); }}
            placeholder="exampleclient.com"
            style={errors.targetUrl ? { borderColor: 'var(--error)' } : {}}
          />
          {errors.targetUrl && <div style={errorStyle}><AlertCircle size={12} /> {errors.targetUrl}</div>}
          <p style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>Helps AI understand your target audience</p>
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
          Upload case studies, pitch decks, or other context to improve the campaign
        </p>
      </div>

      {/* Submit */}
      <button
        type="submit"
        className="btn-primary"
        style={{ width: '100%' }}
        disabled={isLoading}
      >
        {isLoading ? (
          <>
            <Loader2 size={18} className="animate-spin" />
            Generating Campaign...
          </>
        ) : (
          <>
            <Sparkles size={18} />
            Generate 4-Step Campaign
          </>
        )}
      </button>
    </form>
  );
}

