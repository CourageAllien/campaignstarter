import { NextResponse } from 'next/server';
import Anthropic from '@anthropic-ai/sdk';
import { scrapeWebsite } from '@/lib/scraper';
import { getStyleBySlug } from '@/lib/styles';
import { buildGenerateCampaignPrompt } from '@/lib/campaign-prompts';
import { GeneratedCampaign, GeneratedCampaignEmail, CampaignVariable } from '@/lib/types';

const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

// Phrases that MUST NOT appear in follow-up emails
const BANNED_FOLLOW_UP_PHRASES = [
  'circling back',
  'following up',
  'just checking in',
  'touching base',
  'bumping this',
  'per my last email',
  'did you get a chance',
  'wanted to follow up',
  'reaching out again',
  "haven't heard back",
  'just wanted to check',
  'any thoughts on',
  'did you see my last',
];

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    
    const targetUrl = formData.get('targetUrl') as string;
    const senderUrl = formData.get('senderUrl') as string;
    const styleSlug = formData.get('styleSlug') as string;
    const whatWeDo = formData.get('whatWeDo') as string;
    const intent = formData.get('intent') as string;
    const targetIndustries = formData.get('targetIndustries') as string;
    const targetTitles = formData.get('targetTitles') as string;
    const additionalFile = formData.get('additionalFile') as File | null;
    
    // Validate required fields
    if (!targetUrl || !senderUrl || !styleSlug || !whatWeDo || !intent || !targetIndustries || !targetTitles) {
      return NextResponse.json(
        { error: 'Missing required fields' },
        { status: 400 }
      );
    }
    
    // Load style
    const style = await getStyleBySlug(styleSlug);
    if (!style) {
      return NextResponse.json(
        { error: `Style "${styleSlug}" not found` },
        { status: 400 }
      );
    }
    
    // Extract additional file content
    let additionalInfo: string | undefined;
    if (additionalFile) {
      try {
        const buffer = await additionalFile.arrayBuffer();
        const fileName = additionalFile.name.toLowerCase();
        if (fileName.endsWith('.txt') || fileName.endsWith('.md') || fileName.endsWith('.csv')) {
          additionalInfo = new TextDecoder().decode(buffer).slice(0, 5000);
        } else {
          additionalInfo = new TextDecoder('utf-8', { fatal: false }).decode(buffer).slice(0, 5000);
        }
      } catch {
        // Non-critical; continue without additional info
      }
    }
    
    // Scrape target and sender websites in parallel
    const [targetData, senderData] = await Promise.all([
      scrapeWebsite(targetUrl).catch(() => ({
        url: targetUrl,
        companyName: 'Target Company',
        description: 'No description available',
        keyPoints: [] as string[],
        businessType: 'b2b company',
        caseStudies: [],
        testimonials: [],
      })),
      scrapeWebsite(senderUrl).catch(() => ({
        url: senderUrl,
        companyName: 'Your Company',
        description: 'No description available',
        keyPoints: [] as string[],
        businessType: 'b2b company',
        caseStudies: [],
        testimonials: [],
      })),
    ]);
    
    // Build the prompt
    const prompt = buildGenerateCampaignPrompt({
      senderData,
      targetData,
      style,
      whatWeDo,
      intent,
      targetIndustries,
      targetTitles,
      additionalInfo,
    });
    
    // Call Claude
    const response = await anthropic.messages.create({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 6000,
      messages: [{ role: 'user', content: prompt }],
    });
    
    const textContent = response.content.find(block => block.type === 'text');
    if (!textContent || textContent.type !== 'text') {
      return NextResponse.json(
        { error: 'No response from AI. Please try again.' },
        { status: 500 }
      );
    }
    
    // Parse JSON response
    let parsedResponse: {
      emails: GeneratedCampaignEmail[];
      variablesUsed: CampaignVariable[];
    };
    
    try {
      const jsonStr = textContent.text
        .replace(/```json\n?/g, '')
        .replace(/```\n?/g, '')
        .trim();
      parsedResponse = JSON.parse(jsonStr);
    } catch (parseError) {
      console.error('Failed to parse campaign response:', parseError);
      console.error('Raw text:', textContent.text.slice(0, 1000));
      return NextResponse.json(
        { error: 'Failed to parse generated campaign. Please try again.' },
        { status: 500 }
      );
    }
    
    // Validate we got 8 emails
    if (!parsedResponse.emails || parsedResponse.emails.length < 4) {
      return NextResponse.json(
        { error: `Only ${parsedResponse.emails?.length || 0} emails generated, expected 8. Please try again.` },
        { status: 500 }
      );
    }
    
    // Validate and clean follow-up emails (steps 2-4) for banned phrases
    const cleanedEmails = parsedResponse.emails.map(email => {
      if (email.step > 1) {
        let bodyWithVars = email.bodyWithVars;
        let bodyWithoutVars = email.bodyWithoutVars;
        
        for (const phrase of BANNED_FOLLOW_UP_PHRASES) {
          const regex = new RegExp(phrase, 'gi');
          bodyWithVars = bodyWithVars.replace(regex, '');
          bodyWithoutVars = bodyWithoutVars.replace(regex, '');
        }
        
        return {
          ...email,
          bodyWithVars: bodyWithVars.replace(/\s{2,}/g, ' ').trim(),
          bodyWithoutVars: bodyWithoutVars.replace(/\s{2,}/g, ' ').trim(),
        };
      }
      return email;
    });
    
    const campaign: GeneratedCampaign = {
      emails: cleanedEmails,
      variablesUsed: parsedResponse.variablesUsed || [],
      style: style.name,
      targetIndustries,
      targetTitles,
    };
    
    return NextResponse.json(campaign);
    
  } catch (error) {
    console.error('Generate copy error:', error);
    
    if (error instanceof Error) {
      if (error.message.includes('API key') || error.message.includes('authentication') || error.message.includes('401')) {
        return NextResponse.json(
          { error: 'API key issue. Please check your Anthropic API key configuration.' },
          { status: 500 }
        );
      }
      if (error.message.includes('rate limit') || error.message.includes('429')) {
        return NextResponse.json(
          { error: 'Rate limited. Please wait a moment and try again.' },
          { status: 429 }
        );
      }
    }
    
    return NextResponse.json(
      { error: 'Failed to generate campaign. Please try again.' },
      { status: 500 }
    );
  }
}

