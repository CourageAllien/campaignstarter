'use client';

import { useState } from 'react';
import { AlertCircle, Loader2, Sparkles, HelpCircle } from 'lucide-react';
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

function FieldTip({ children }: { children: React.ReactNode }) {
  return (
    <div style={{
      display: 'flex',
      alignItems: 'flex-start',
      gap: 6,
      marginTop: 6,
      fontSize: 12,
      color: 'var(--text-muted)',
      lineHeight: 1.5,
    }}>
      <HelpCircle size={12} style={{ flexShrink: 0, marginTop: 2 }} />
      <span>{children}</span>
    </div>
  );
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
          <FieldTip>The industries your ideal customers are in. Emails will reference industry-specific pain points and trends.</FieldTip>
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
          <FieldTip>The job titles you&apos;re targeting. The AI tailors language, CTAs, and pain points for these roles.</FieldTip>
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
          <FieldTip>Pick any company that matches your ideal customer. The AI studies it to understand the type of people you&apos;d be emailing — the emails won&apos;t be for this specific company.</FieldTip>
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
          <FieldTip>We scrape your site to find case studies, testimonials, and details — so the AI only references real things about your business.</FieldTip>
        </div>
      </div>

      {/* Email Style */}
      <div style={{ marginBottom: 20 }}>
        <StyleSelector
          selectedStyle={styleSlug}
          onStyleSelect={(slug) => { setStyleSlug(slug); setErrors(p => ({...p, style: ''})); }}
          error={errors.style}
        />
        <FieldTip>Each style has a unique structure, tone, and strategy. The generated emails will follow the style&apos;s framework exactly.</FieldTip>
      </div>

      {/* What Do We Do */}
      <div style={{ marginBottom: 20 }}>
        <label style={labelStyle}>
          What Do We Do? <span style={{ color: 'var(--error)' }}>*</span>
        </label>
        <textarea
          value={whatWeDo}
          onChange={(e) => { setWhatWeDo(e.target.value); setErrors(p => ({...p, whatWeDo: ''})); }}
          placeholder="e.g., We help B2B SaaS companies generate qualified leads through AI-powered outbound campaigns"
          rows={2}
          style={{ resize: 'none', ...(errors.whatWeDo ? { borderColor: 'var(--error)' } : {}) }}
        />
        {errors.whatWeDo && <div style={errorStyle}><AlertCircle size={12} /> {errors.whatWeDo}</div>}
        <FieldTip>Describe your core business in plain language. The AI transforms this into an outcome-focused value proposition for the emails.</FieldTip>
      </div>

      {/* Intent */}
      <div style={{ marginBottom: 20 }}>
        <label style={labelStyle}>
          What are you pitching? <span style={{ color: 'var(--error)' }}>*</span>
        </label>
        <textarea
          value={intent}
          onChange={(e) => { setIntent(e.target.value); setErrors(p => ({...p, intent: ''})); }}
          placeholder="e.g., I want to offer a free audit of their current outbound campaigns to show how AI can increase reply rates by 3x"
          rows={2}
          style={{ resize: 'none', ...(errors.intent ? { borderColor: 'var(--error)' } : {}) }}
        />
        {errors.intent && <div style={errorStyle}><AlertCircle size={12} /> {errors.intent}</div>}
        <FieldTip>Be specific about your offer. &quot;Book a call&quot; is vague — &quot;Free 10-min audit of their pipeline&quot; gives the AI something concrete to build CTAs around.</FieldTip>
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
        <FieldTip>Upload case studies, pitch decks, one-pagers, or any extra context. This gives the AI more material to reference in the emails.</FieldTip>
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
            Generate 4-Step Campaign (8 Emails)
          </>
        )}
      </button>
    </form>
  );
}
