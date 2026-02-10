import { NextResponse } from 'next/server';
import Anthropic from '@anthropic-ai/sdk';
import { scrapeWebsite } from '@/lib/scraper';
import { CampaignVariable, CampaignProspect, ScrapedData } from '@/lib/types';
import { buildResearchVariablesPrompt } from '@/lib/campaign-prompts';

const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

// Process prospects in parallel batches
const PARALLEL_BATCH_SIZE = 3;

export async function POST(request: Request) {
  try {
    const body = await request.json();
    
    const {
      prospects,
      variableDefinitions,
      senderUrl,
      whatWeDo,
      intent,
      targetUrl,
      emailWithVars,
      emailWithoutVars,
      additionalInfo,
    } = body as {
      prospects: CampaignProspect[];
      variableDefinitions: CampaignVariable[];
      senderUrl: string;
      whatWeDo: string;
      intent: string;
      targetUrl: string;
      emailWithVars: string;
      emailWithoutVars: string;
      additionalInfo?: string;
    };
    
    // Validate required fields
    if (!prospects || !Array.isArray(prospects) || prospects.length === 0) {
      return NextResponse.json({ error: 'No prospects provided' }, { status: 400 });
    }
    
    if (!variableDefinitions || variableDefinitions.length === 0) {
      return NextResponse.json({ error: 'No variable definitions provided' }, { status: 400 });
    }
    
    if (!senderUrl || !whatWeDo || !intent) {
      return NextResponse.json({ error: 'Missing required sender info' }, { status: 400 });
    }
    
    // Scrape sender website once (shared across all prospects)
    let senderData: ScrapedData;
    try {
      senderData = await scrapeWebsite(senderUrl);
    } catch {
      senderData = {
        url: senderUrl,
        companyName: 'Company',
        description: 'No description available',
        keyPoints: [],
        businessType: 'b2b company',
        caseStudies: [],
        testimonials: [],
      };
    }
    
    // Process prospects in parallel batches
    const results: CampaignProspect[] = [...prospects];
    let processedCount = 0;
    let successCount = 0;
    let failedCount = 0;
    
    for (let i = 0; i < results.length; i += PARALLEL_BATCH_SIZE) {
      const batch = results.slice(i, i + PARALLEL_BATCH_SIZE);
      
      const batchResults = await Promise.allSettled(
        batch.map(prospect => processProspect(
          prospect,
          variableDefinitions,
          senderData,
          whatWeDo,
          intent,
          emailWithVars,
          emailWithoutVars,
          additionalInfo,
        ))
      );
      
      batchResults.forEach((result, idx) => {
        const prospectIdx = i + idx;
        if (prospectIdx >= results.length) return;
        
        if (result.status === 'fulfilled' && result.value) {
          results[prospectIdx] = {
            ...results[prospectIdx],
            variableData: result.value,
            status: 'completed',
          };
          successCount++;
        } else {
          const errorMsg = result.status === 'rejected'
            ? result.reason?.message || 'Processing failed'
            : 'No result';
          results[prospectIdx] = {
            ...results[prospectIdx],
            status: 'failed',
            error: errorMsg,
          };
          failedCount++;
        }
        processedCount++;
      });
    }
    
    return NextResponse.json({
      prospects: results,
      processedCount,
      successCount,
      failedCount,
      totalProspects: prospects.length,
    });
    
  } catch (error) {
    console.error('Generate variables error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to research prospects' },
      { status: 500 }
    );
  }
}

async function processProspect(
  prospect: CampaignProspect,
  variableDefinitions: CampaignVariable[],
  senderData: ScrapedData,
  whatWeDo: string,
  intent: string,
  emailWithVars: string,
  emailWithoutVars: string,
  additionalInfo?: string,
): Promise<Record<string, string>> {
  // Scrape prospect's website
  let targetData: ScrapedData;
  try {
    targetData = await scrapeWebsite(prospect.website);
  } catch {
    targetData = {
      url: prospect.website,
      companyName: prospect.companyName || 'Company',
      description: 'No description available',
      keyPoints: [],
      businessType: 'b2b company',
      caseStudies: [],
      testimonials: [],
    };
  }
  
  // Build prompt
  const prompt = buildResearchVariablesPrompt({
    prospect: {
      firstName: prospect.firstName,
      lastName: prospect.lastName,
      companyName: prospect.companyName,
      website: prospect.website,
      jobTitle: prospect.jobTitle,
      linkedinUrl: prospect.linkedinUrl,
    },
    targetData,
    senderData,
    variableDefinitions,
    whatWeDo,
    intent,
    emailWithVars,
    emailWithoutVars,
    additionalInfo,
  });
  
  // Call Claude
  const response = await anthropic.messages.create({
    model: 'claude-sonnet-4-20250514',
    max_tokens: 1500,
    messages: [{ role: 'user', content: prompt }],
  });
  
  const textContent = response.content.find(block => block.type === 'text');
  if (!textContent || textContent.type !== 'text') {
    throw new Error('No text content in response');
  }
  
  // Parse JSON response
  try {
    const jsonStr = textContent.text.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
    const parsed = JSON.parse(jsonStr);
    
    if (parsed.variables && typeof parsed.variables === 'object') {
      return parsed.variables;
    }
    
    throw new Error('Invalid response format');
  } catch (parseError) {
    console.error('Failed to parse variable research response:', parseError);
    console.error('Raw response:', textContent.text.slice(0, 500));
    
    // Try to extract key-value pairs from text
    const fallback: Record<string, string> = {};
    for (const varDef of variableDefinitions) {
      fallback[varDef.name] = `[Could not research ${varDef.name}]`;
    }
    return fallback;
  }
}

