import { NextResponse } from 'next/server';
import Anthropic from '@anthropic-ai/sdk';
import { supabase } from '@/lib/supabase';
import { BulkProspect, ScrapedData } from '@/lib/types';

const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

// Process exactly 1 prospect per chunk to stay well within Vercel timeout
const CHUNK_SIZE = 1;

// Request 60s timeout on Vercel (Pro plan); Hobby plan caps at 10s
export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const { jobId } = await request.json();
    
    if (!jobId) {
      return NextResponse.json({ error: 'Missing jobId' }, { status: 400 });
    }
    
    // Get job from database
    const { data: job, error: fetchError } = await supabase
      .from('bulk_jobs')
      .select('*')
      .eq('id', jobId)
      .single();
    
    if (fetchError || !job) {
      console.error('Job fetch error:', fetchError);
      return NextResponse.json({ error: 'Job not found' }, { status: 404 });
    }
    
    // Check if already completed or cancelled — but verify it was actually processed
    if (job.status === 'completed' || job.status === 'cancelled') {
      // Safety check: if status is 'completed' but nothing was processed, reset to pending
      if (job.status === 'completed' && job.processed_count === 0 && job.total_prospects > 0) {
        console.warn(`Job ${jobId}: Marked as completed but 0 processed. Resetting to pending.`);
        await supabase
          .from('bulk_jobs')
          .update({ status: 'pending', updated_at: new Date().toISOString() })
          .eq('id', jobId);
        // Fall through to process normally
      } else {
        return NextResponse.json({ 
          message: 'Job already completed',
          status: job.status,
          processedCount: job.processed_count,
          successCount: job.success_count,
          failedCount: job.failed_count,
          totalProspects: job.total_prospects,
          remainingCount: 0,
          isComplete: true,
        });
      }
    }
    
    // Parse prospects
    let prospects: BulkProspect[] = [];
    try {
      const rawData = job.prospects_data;
      prospects = typeof rawData === 'string' 
        ? JSON.parse(rawData) 
        : rawData;
      
      if (!Array.isArray(prospects)) {
        throw new Error('Prospects data is not an array');
      }
      
      prospects = prospects.map(p => ({
        ...p,
        status: p.status || 'pending',
      }));
      
    } catch (parseError) {
      console.error('Error parsing prospects:', parseError);
      await supabase
        .from('bulk_jobs')
        .update({ status: 'failed', updated_at: new Date().toISOString() })
        .eq('id', jobId);
      return NextResponse.json({ error: 'Invalid prospects data' }, { status: 500 });
    }
    
    // Safety: Reset prospects that were pre-failed by CSV validation (missing company name etc.)
    // but have enough data to process (firstName + email + website)
    let resetCount = 0;
    prospects = prospects.map(p => {
      if (p.status === 'failed' && p.firstName && p.email && p.website) {
        // Derive company name from website if missing
        if (!p.companyName) {
          const domain = p.website.replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/^www\./, '');
          const namePart = domain.split('.')[0] || domain;
          p.companyName = namePart.charAt(0).toUpperCase() + namePart.slice(1);
        }
        resetCount++;
        return { ...p, status: 'pending' as const, error: undefined };
      }
      return p;
    });
    
    if (resetCount > 0) {
      console.log(`Backoffice Job ${jobId}: Reset ${resetCount} pre-failed prospects to pending (derived missing fields)`);
    }
    
    console.log(`Backoffice Job ${jobId}: Total: ${prospects.length}, Pending: ${prospects.filter(p => p.status === 'pending').length}`);
    
    // Parse pre-processed sender data from metadata
    let senderData: ScrapedData;
    let transformedWhatWeDo: string;
    
    try {
      const metadata = typeof job.sender_what_we_do === 'string'
        ? JSON.parse(job.sender_what_we_do)
        : job.sender_what_we_do;
      
      if (metadata && metadata.senderData) {
        senderData = metadata.senderData;
        transformedWhatWeDo = metadata.transformedWhatWeDo || job.sender_intent;
      } else {
        throw new Error('No metadata found');
      }
    } catch {
      console.log('No cached sender data, using hardcoded fallback');
      senderData = {
        url: job.sender_url || 'couragealisonai.com',
        companyName: 'Courage Alison AI',
        description: 'Solo AI Back Office Manager who builds and manages custom AI systems that run back office operations.',
        keyPoints: ['AI-powered back office automation'],
        businessType: 'AI back office management',
        caseStudies: [],
        testimonials: [],
      };
      transformedWhatWeDo = job.sender_intent || 'I build and manage custom AI systems that run back office operations for founders and small teams.';
    }
    
    // Update status to processing
    if (job.status === 'pending') {
      await supabase
        .from('bulk_jobs')
        .update({ status: 'processing', updated_at: new Date().toISOString() })
        .eq('id', jobId);
    }
    
    // Find unprocessed prospects
    const unprocessedProspects = prospects.filter(p => p.status === 'pending');
    
    // If no more to process, mark as complete
    if (unprocessedProspects.length === 0) {
      const finalProcessedCount = prospects.filter(p => p.status === 'completed' || p.status === 'failed').length;
      const finalSuccessCount = prospects.filter(p => p.status === 'completed').length;
      const finalFailedCount = prospects.filter(p => p.status === 'failed').length;
      
      await supabase
        .from('bulk_jobs')
        .update({
          status: 'completed',
          processed_count: finalProcessedCount,
          success_count: finalSuccessCount,
          failed_count: finalFailedCount,
          completed_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', jobId);
      
      return NextResponse.json({
        message: 'Processing complete',
        status: 'completed',
        processedCount: finalProcessedCount,
        successCount: finalSuccessCount,
        failedCount: finalFailedCount,
        totalProspects: prospects.length,
        remainingCount: 0,
        isComplete: true,
      });
    }
    
    // Take exactly 1 prospect to process
    const chunkToProcess = unprocessedProspects.slice(0, CHUNK_SIZE);
    
    let processedCount = job.processed_count || 0;
    let successCount = job.success_count || 0;
    let failedCount = job.failed_count || 0;
    let lastError: string | null = null;
    
    console.log(`Backoffice Job ${jobId}: Processing prospect: ${chunkToProcess[0]?.email}`);
    
    // Process one prospect at a time (no parallel batching)
    for (const prospect of chunkToProcess) {
      try {
        const result = await processBackofficeProspect(
          prospect, 
          senderData, 
          transformedWhatWeDo, 
          job.sender_intent,
          job.attached_file_content
        );
        
        if (result) {
          const prospectIdx = prospects.findIndex(p => p.rowIndex === prospect.rowIndex);
          if (prospectIdx !== -1) {
            prospects[prospectIdx] = {
              ...prospects[prospectIdx],
              ...result,
              status: 'completed',
            };
            successCount++;
            console.log(`Backoffice Job ${jobId}: ✅ Prospect ${prospect.email} completed`);
          }
        } else {
          throw new Error('No result returned from processing');
        }
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : 'Processing failed';
        lastError = errorMsg;
        console.error(`Backoffice Job ${jobId}: ❌ Prospect ${prospect.email} failed: ${errorMsg}`);
        
        const prospectIdx = prospects.findIndex(p => p.rowIndex === prospect.rowIndex);
        if (prospectIdx !== -1) {
          prospects[prospectIdx] = {
            ...prospects[prospectIdx],
            status: 'failed',
            error: errorMsg,
          };
        }
        failedCount++;
      }
      processedCount++;
    }
    
    // Check if all prospects are now processed
    const remainingUnprocessed = prospects.filter(p => p.status === 'pending').length;
    const isComplete = remainingUnprocessed === 0;
    
    console.log(`Backoffice Job ${jobId}: After chunk - Processed: ${processedCount}, Success: ${successCount}, Failed: ${failedCount}, Remaining: ${remainingUnprocessed}`);
    
    // Update job in database
    const { error: updateError } = await supabase
      .from('bulk_jobs')
      .update({
        status: isComplete ? 'completed' : 'processing',
        processed_count: processedCount,
        success_count: successCount,
        failed_count: failedCount,
        prospects_data: JSON.stringify(prospects),
        updated_at: new Date().toISOString(),
        ...(isComplete ? { completed_at: new Date().toISOString() } : {}),
      })
      .eq('id', jobId);
    
    if (updateError) {
      console.error('Error updating job:', updateError);
    }
    
    return NextResponse.json({
      message: isComplete ? 'Processing complete' : 'Chunk processed',
      status: isComplete ? 'completed' : 'processing',
      processedCount,
      successCount,
      failedCount,
      totalProspects: prospects.length,
      remainingCount: remainingUnprocessed,
      isComplete,
      lastError, // Include last error for debugging
    });
    
  } catch (error) {
    console.error('Backoffice process error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Processing failed' },
      { status: 500 }
    );
  }
}

async function processBackofficeProspect(
  prospect: BulkProspect,
  senderData: ScrapedData,
  transformedWhatWeDo: string,
  intent: string,
  additionalInfo?: string
): Promise<Partial<BulkProspect> | null> {
  console.log(`[Backoffice] Starting processing for: ${prospect.email} (${prospect.companyName})`);
  
  // Scrape target website with a 5-second timeout
  let targetData: ScrapedData;
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);
    
    targetData = await scrapeWithTimeout(prospect.website, controller.signal);
    clearTimeout(timeoutId);
    console.log(`[Backoffice] Scraped ${prospect.website}: ${targetData.companyName}`);
  } catch (scrapeError) {
    console.warn(`[Backoffice] Scrape failed for ${prospect.website}, using fallback:`, scrapeError instanceof Error ? scrapeError.message : scrapeError);
    targetData = {
      url: prospect.website,
      companyName: prospect.companyName || 'Company',
      description: `${prospect.companyName} - ${prospect.jobTitle ? `where ${prospect.firstName} works as ${prospect.jobTitle}` : 'a company'}`,
      keyPoints: [],
      businessType: 'b2b company',
      caseStudies: [],
      testimonials: [],
    };
  }
  
  // Build the prompt
  const prompt = buildBackofficePrompt({
    prospect,
    targetData,
    senderData,
    intent,
    transformedWhatWeDo,
    additionalInfo,
  });
  
  console.log(`[Backoffice] Prompt built for ${prospect.email}, calling Claude API...`);
  console.log(`[Backoffice] Prompt length: ${prompt.length} chars`);
  
  // Call Claude API with explicit timeout
  let response;
  try {
    response = await anthropic.messages.create({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 1500,
      messages: [{ role: 'user', content: prompt }],
    });
    console.log(`[Backoffice] Claude API responded for ${prospect.email}, stop_reason: ${response.stop_reason}`);
  } catch (apiError) {
    const errMsg = apiError instanceof Error ? apiError.message : String(apiError);
    console.error(`[Backoffice] Claude API error for ${prospect.email}:`, errMsg);
    // Log the full error object for debugging
    if (apiError && typeof apiError === 'object' && 'status' in apiError) {
      console.error(`[Backoffice] API status:`, (apiError as { status: number }).status);
    }
    throw new Error(`Claude API error: ${errMsg}`);
  }
  
  const textContent = response.content.find(block => block.type === 'text');
  if (!textContent || textContent.type !== 'text') {
    throw new Error('No text content in Claude response');
  }
  
  console.log(`[Backoffice] Response text length: ${textContent.text.length} chars`);
  
  // Parse 3 emails (body only) and 3 subject lines
  const parsed = parseThreeEmails(textContent.text);
  
  const nonEmptyCount = parsed.bodies.filter(e => e.length > 0).length;
  console.log(`[Backoffice] Parsed ${nonEmptyCount} emails for ${prospect.email}`);
  
  if (nonEmptyCount === 0) {
    console.error(`[Backoffice] Failed to parse any emails. Raw response:\n${textContent.text.slice(0, 500)}`);
    throw new Error('Failed to parse emails from Claude response');
  }
  
  return {
    generatedEmail1: parsed.bodies[0] || '',
    generatedEmail2: parsed.bodies[1] || '',
    generatedEmail3: parsed.bodies[2] || '',
    generatedSubject1: parsed.subjects[0] || '',
    generatedSubject2: parsed.subjects[1] || '',
    generatedSubject3: parsed.subjects[2] || '',
  };
}

// Scrape with abort signal for timeout
async function scrapeWithTimeout(url: string, signal: AbortSignal): Promise<ScrapedData> {
  let normalizedUrl = url.trim();
  if (!normalizedUrl.startsWith('http://') && !normalizedUrl.startsWith('https://')) {
    normalizedUrl = 'https://' + normalizedUrl;
  }
  
  const response = await fetch(`https://r.jina.ai/${normalizedUrl}`, {
    headers: { 'Accept': 'text/plain' },
    signal,
  });
  
  if (!response.ok) {
    throw new Error(`Scrape failed: ${response.status}`);
  }
  
  const content = await response.text();
  
  // Quick parse
  const lines = content.split('\n').filter(line => line.trim() && !line.startsWith('#'));
  const titleMatch = content.match(/^#\s*(.+?)(?:\n|$)/m);
  const companyName = titleMatch 
    ? titleMatch[1].trim().replace(/\s*[-|–|—]\s*.+$/, '').replace(/\s*Home\s*$/i, '').trim()
    : extractCompanyNameFromUrl(normalizedUrl);
  
  const description = lines.slice(0, 3).join(' ').substring(0, 300).trim() || 'No description available';
  
  const keyPoints: string[] = [];
  const headers = content.match(/^##?\s+(.+)$/gm) || [];
  headers.slice(0, 3).forEach(h => {
    const cleaned = h.replace(/^#+\s*/, '').trim();
    if (cleaned.length > 3 && cleaned.length < 80) {
      keyPoints.push(cleaned);
    }
  });
  
  // Detect business type
  const lowerContent = content.toLowerCase();
  let businessType = 'b2b company';
  const types: Record<string, string[]> = {
    'saas': ['saas', 'software as a service', 'cloud platform'],
    'agency': ['agency', 'studio', 'creative services'],
    'consulting': ['consulting', 'consultancy', 'advisory'],
    'ecommerce': ['shop', 'store', 'add to cart'],
    'professional services': ['law firm', 'accounting', 'legal'],
    'startup': ['startup', 'early stage'],
  };
  for (const [type, indicators] of Object.entries(types)) {
    if (indicators.some(ind => lowerContent.includes(ind))) {
      businessType = type;
      break;
    }
  }
  
  return {
    url: normalizedUrl,
    companyName: companyName || extractCompanyNameFromUrl(normalizedUrl),
    description,
    keyPoints,
    businessType,
    rawContent: content.substring(0, 800), // Reduced from 3000 to 800
    caseStudies: [],
    testimonials: [],
  };
}

function extractCompanyNameFromUrl(url: string): string {
  try {
    const hostname = new URL(url).hostname;
    const parts = hostname.replace(/^www\./, '').split('.');
    return parts[0].charAt(0).toUpperCase() + parts[0].slice(1);
  } catch {
    return 'Company';
  }
}

function buildBackofficePrompt(input: {
  prospect: BulkProspect;
  targetData: ScrapedData;
  senderData: ScrapedData;
  intent: string;
  transformedWhatWeDo: string;
  additionalInfo?: string;
}): string {
  const { prospect, targetData, intent, transformedWhatWeDo, additionalInfo } = input;

  return `You are Courage Alison, AI Back Office Manager. Generate 3 standalone cold emails for this prospect. Each email focuses on a DIFFERENT back office operation that AI can handle.

RULES:
- Each email: under 80 words, first line/paragraph MUST be under 12 words and MUST be personal
- The first line MUST reference something specific about the prospect as a PERSON — their role, their background, something they built, a project they led, their career path, their expertise. If you truly cannot find anything personal about them, then reference something specific about their company — a product, a client segment, a recent initiative, their niche. NEVER use generic openers.
- No bullet points, no fluff ("leverage", "streamline", "synergy", "excited to", "I hope this finds you well")
- Use first name only
- Do NOT include any signature or sign-off at the end (no "Courage", no "Best", no name at the end)
- Subject: max 6 words, lowercase, casual
- Focus on BACK OFFICE operations only (NOT sales/outbound tools)

Back office areas to choose from (pick 3 different ones):
- Client/project onboarding workflows
- Invoicing, billing, payment tracking
- Internal reporting and dashboards
- Document generation (proposals, SOWs, contracts)
- Financial tracking (P&L, cash flow, expenses)
- Meeting notes and action item tracking
- Knowledge management and file organization
- Compliance and regulatory documentation
- Vendor/subscription management
- Team coordination and task routing
- Client health monitoring and retention
- Scheduling and logistics

WHAT COURAGE DOES:
Solo AI Back Office Manager who embeds part-time with founders/small teams. Builds custom AI systems (using Clay, n8n, Claude, integrations with CRMs, PM tools, invoicing platforms) to run back office operations so teams focus on their actual work.

3 EMAIL PATTERNS (use one of each):

PATTERN A — "I Built Something for You"
Hey {name}, [PERSONAL observation under 12 words]. So I built [specific AI system for their operations]. I also [second deliverable]. Mind if I send it over?

PATTERN B — "Custom System Play"  
{name}, [PERSONAL observation or operational challenge under 12 words]. [Describe exact AI system: what it automates, tracks, generates]. Your competitors can't run this play. Worth exploring for {company}?

PATTERN C — "Problem-Agitate-Solve"
Hey {name}, [PERSONAL observation or operational problem under 12 words]. [What it costs them]. [The AI system that fixes it]. Happy to show you how it'd work for {company}.

PROSPECT:
- Name: ${prospect.firstName} ${prospect.lastName}
- Title: ${prospect.jobTitle}
- Company: ${prospect.companyName}
- Website: ${prospect.website}
${prospect.city ? `- Location: ${prospect.city}${prospect.country ? ', ' + prospect.country : ''}` : ''}

COMPANY RESEARCH:
- Company: ${targetData.companyName}
- Description: ${targetData.description}
- Key details: ${targetData.keyPoints.join(', ') || 'None found'}
- Type: ${targetData.businessType}
${targetData.rawContent ? `- Website excerpt: ${targetData.rawContent.slice(0, 500)}` : ''}

SENDER: ${transformedWhatWeDo}
INTENT: ${intent}
${additionalInfo ? `CONTEXT: ${additionalInfo.slice(0, 500)}` : ''}

Generate exactly 3 emails. REMEMBER: No signature/sign-off at the end of each email. The email body ends with the last sentence of the pitch — NOT with "Courage" or any name.

Format EXACTLY like this:

EMAIL 1:
SUBJECT: [subject]
BODY:
[email body — no signature at the end]

EMAIL 2:
SUBJECT: [subject]
BODY:
[email body — no signature at the end]

EMAIL 3:
SUBJECT: [subject]
BODY:
[email body — no signature at the end]`.trim();
}

function parseThreeEmails(response: string): { subjects: string[]; bodies: string[] } {
  const subjects: string[] = [];
  const bodies: string[] = [];
  
  // Split by EMAIL N: pattern
  const emailSections = response.split(/EMAIL\s*\d+:/i).filter(s => s.trim());
  
  for (const section of emailSections.slice(0, 3)) {
    const subjectMatch = section.match(/SUBJECT:\s*(.+?)(?:\n|$)/i);
    const bodyMatch = section.match(/BODY:\s*\n?([\s\S]+?)(?=EMAIL\s*\d+:|$)/i);
    
    let subject = subjectMatch ? subjectMatch[1].trim() : 'back office systems';
    subject = subject.replace(/^["']|["']$/g, '').toLowerCase();
    
    // Limit subject to 6 words
    const subjectWords = subject.split(/\s+/);
    if (subjectWords.length > 6) {
      subject = subjectWords.slice(0, 6).join(' ');
    }
    
    let body = bodyMatch ? bodyMatch[1].trim() : '';
    body = body.replace(/^---+\s*$/gm, '').replace(/EMAIL\s*\d+:\s*$/i, '').trim();
    
    // Remove any trailing signature like "Courage", "Best,\nCourage", etc.
    body = body
      .replace(/\n\s*Courage\s*$/i, '')
      .replace(/\n\s*Best,?\s*\n\s*Courage\s*$/i, '')
      .replace(/\n\s*Cheers,?\s*\n\s*Courage\s*$/i, '')
      .replace(/\n\s*Thanks,?\s*\n\s*Courage\s*$/i, '')
      .replace(/\n\s*—\s*Courage\s*$/i, '')
      .replace(/\n\s*-\s*Courage\s*$/i, '')
      .trim();
    
    subjects.push(subject);
    bodies.push(body);
  }
  
  // Ensure we always return 3 entries
  while (subjects.length < 3) {
    subjects.push('');
    bodies.push('');
  }
  
  return { subjects, bodies };
}
