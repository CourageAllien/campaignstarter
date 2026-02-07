import { NextResponse } from 'next/server';
import Anthropic from '@anthropic-ai/sdk';
import { supabase } from '@/lib/supabase';
import { scrapeWebsite } from '@/lib/scraper';
import { BulkProspect, ScrapedData } from '@/lib/types';

const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

// Process 3 prospects per chunk to stay within timeout limits
const CHUNK_SIZE = 3;

// Process prospects in parallel batches of 2
const PARALLEL_BATCH_SIZE = 2;

export const maxDuration = 60; // Request 60s timeout on Vercel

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
    
    // Take a chunk to process
    const chunkToProcess = unprocessedProspects.slice(0, CHUNK_SIZE);
    
    let processedCount = job.processed_count || 0;
    let successCount = job.success_count || 0;
    let failedCount = job.failed_count || 0;
    
    console.log(`Backoffice Job ${jobId}: Processing chunk of ${chunkToProcess.length} prospects...`);
    
    // Process in parallel batches
    for (let i = 0; i < chunkToProcess.length; i += PARALLEL_BATCH_SIZE) {
      const batch = chunkToProcess.slice(i, i + PARALLEL_BATCH_SIZE);
      
      console.log(`Backoffice Job ${jobId}: Processing batch ${Math.floor(i / PARALLEL_BATCH_SIZE) + 1}, size ${batch.length}`);
      
      const batchResults = await Promise.allSettled(
        batch.map(prospect => processBackofficeProspect(
          prospect, 
          senderData, 
          transformedWhatWeDo, 
          job.sender_intent,
          job.attached_file_content
        ))
      );
      
      // Update prospects with results
      batchResults.forEach((result, idx) => {
        const prospectIdx = prospects.findIndex(p => p.rowIndex === batch[idx].rowIndex);
        if (prospectIdx === -1) {
          console.warn(`Could not find prospect with rowIndex ${batch[idx].rowIndex}`);
          return;
        }
        
        if (result.status === 'fulfilled' && result.value) {
          prospects[prospectIdx] = {
            ...prospects[prospectIdx],
            ...result.value,
            status: 'completed',
          };
          successCount++;
          console.log(`Backoffice Job ${jobId}: Prospect ${batch[idx].email} completed`);
        } else {
          const errorMsg = result.status === 'rejected' 
            ? result.reason?.message || 'Processing failed'
            : 'No result';
          prospects[prospectIdx] = {
            ...prospects[prospectIdx],
            status: 'failed',
            error: errorMsg,
          };
          failedCount++;
          console.error(`Backoffice Job ${jobId}: Prospect ${batch[idx].email} failed: ${errorMsg}`);
        }
        processedCount++;
      });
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
  try {
    console.log(`Processing backoffice prospect: ${prospect.email} (${prospect.companyName})`);
    
    // Scrape target website
    let targetData: ScrapedData;
    try {
      targetData = await scrapeWebsite(prospect.website);
    } catch (scrapeError) {
      console.warn(`Failed to scrape ${prospect.website}:`, scrapeError);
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
    
    // Build the Courage Alison back office prompt
    const prompt = buildBackofficePrompt({
      prospect,
      targetData,
      senderData,
      intent,
      transformedWhatWeDo,
      additionalInfo,
    });
    
    console.log(`Calling Claude API for ${prospect.email}...`);
    
    // Generate with Claude
    const response = await anthropic.messages.create({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 3000,
      messages: [{ role: 'user', content: prompt }],
    });
    
    const textContent = response.content.find(block => block.type === 'text');
    if (!textContent || textContent.type !== 'text') {
      throw new Error('No text content in response');
    }
    
    console.log(`Claude API response received for ${prospect.email}, parsing emails...`);
    
    // Parse 5 emails
    const emails = parseFiveEmails(textContent.text);
    
    const nonEmptyCount = emails.filter(e => e.length > 0).length;
    console.log(`Parsed ${nonEmptyCount} emails for ${prospect.email}`);
    
    return {
      generatedEmail1: emails[0] || '',
      generatedEmail2: emails[1] || '',
      generatedEmail3: emails[2] || '',
      generatedEmail4: emails[3] || '',
      generatedEmail5: emails[4] || '',
    };
    
  } catch (error) {
    console.error(`Error processing backoffice prospect ${prospect.email}:`, error);
    throw error;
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
  const { prospect, targetData, senderData, intent, transformedWhatWeDo, additionalInfo } = input;

  return `
You are Courage Alison, an AI Back Office Manager. You generate 5 separate, highly personalized cold emails for a prospect. Each email is standalone — NOT a sequence or thread. Each email must focus on a DIFFERENT back office operation that can be streamlined using AI — tailored to what the prospect actually does day to day.

=== STRICT RULES (Never Break These) ===
1. Every email must be under 80 words. Count them. If it's 81, cut something.
2. The first line or paragraph of every email must be under 12 words. This is the opening hook. Keep it punchy.
3. No bullet points inside emails. Write in short paragraphs only.
4. No fluff language. Never use: "leverage," "I hope this finds you well," "I'd love to," "just reaching out," "synergy," "unlock," "game-changer," "excited to," "I came across your," "streamline."
5. Use first name only. Never "Dear" or "Hi there."
6. Sign off with just: Courage
7. Subject lines: Short, lowercase, casual. Max 6 words.
8. Every email must reference something specific about the prospect — their product, their clients, their department, their industry, a project, or something you found through research.

=== CRITICAL FOCUS: BACK OFFICE OPERATIONS — NOT SALES ===
These emails are NOT about building sales tools, outbound systems, or lead generation.
These emails are about streamlining the prospect's BACK OFFICE OPERATIONS using AI:
- Client/project onboarding workflows
- Invoicing, billing, payment tracking
- Internal reporting and dashboards
- Document generation (proposals, SOWs, contracts, certificates, compliance docs)
- Client communication and status updates
- Financial tracking — P&L, cash flow, expense management
- Meeting notes, action items, follow-up tracking
- Knowledge management — organizing client files, decisions, deliverables
- Compliance and regulatory documentation
- Vendor/subscription management
- Team coordination and task routing
- Client retention and health monitoring
- Data entry and record-keeping
- Scheduling and logistics coordination

When you research the prospect, think about:
1. What does this company/person actually DO day to day?
2. What are the repetitive operational tasks behind their core service or product?
3. What manual processes are slowing down their team?
4. What back office work is probably falling through the cracks?
5. What would an AI system automate so they can focus on their actual work?

Each of the 5 emails must focus on a DIFFERENT back office operation. Do not repeat the same function across emails.

=== WHAT COURAGE DOES ===
Courage Alison is a solo AI Back Office Manager who embeds part-time with founders and small teams. He builds and manages custom AI systems that run back office operations — so the team can focus on their actual work.

Offer positioning (adapt to prospect's industry):
- General: "I specialize in building AI-powered back office systems for businesses"
- For founders: "I build custom AI systems that automate back-office functions — the stuff that keeps founders up past midnight."
- For professional services: "I build AI systems that handle all the business operations behind your client work."
- For SaaS: "I embed with SaaS founders part-time and build custom AI systems to run their back office operations."
- For agencies: "I specialize in taking over the entire back office for agencies like yours."
- For data/compliance-heavy companies: "I build AI systems that handle the back office operations — the reporting, compliance workflows, and admin tasks."

Tools Courage builds with: Clay, n8n, Claude, ChatGPT, Apollo, Smartlead, and integrations with CRMs, project management tools, invoicing platforms, and 150+ data sources.

=== THE 3 EMAIL PATTERNS ===

PATTERN A — "I Built Something for You"
Structure:
Hey {first_name},

[Specific compliment or observation — UNDER 12 WORDS.]

So I built [a specific AI back office system tailored to their business — describe what operational work it handles and how it helps their specific situation].

I also [second deliverable: another tool, dashboard, chatbot, or automation tied to their operations].

Mind if I send it over?

Courage

Rules:
- The system must handle OPERATIONAL work — not sales prospecting.
- Reference something real about their company in the opening.
- Second deliverable should complement the first.
- End with "Mind if I send it over?" or similar.

PATTERN B — "Custom Back Office System Play"
Structure:
{first_name},

[Name a specific operational challenge in their business — UNDER 12 WORDS.]

[Describe the exact AI back office system Courage would build: what it automates, tracks, generates, or triggers — specific to THEIR operational workflows. Be concrete about what manual work disappears.]

Your competitors can't run this play.

Worth exploring for {company_name}?

Courage

Rules:
- Opening line names an OPERATIONAL pain. Not a sales pain.
- The system automates back office work — not lead generation or outbound.
- Always include "Your competitors can't run this play."

PATTERN C — "Problem-Agitate-Solve"
Structure:
Hey {first_name},

[Name the specific operational problem — UNDER 12 WORDS.]

[1-2 sentences: what it costs them — hours wasted, errors, delays, client frustration, missed deadlines.]

[1-2 sentences: the AI back office system Courage built or would build — specific to their operations and the outcome it produces.]

Happy to show you how it'd work for {company_name}.

Courage

Rules:
- Problem must be an OPERATIONAL bottleneck — not a sales challenge.
- Cost must be concrete: hours per week, delayed invoices, manual errors, client complaints.
- Solution is a specific back office system.

=== EMAIL DISTRIBUTION ===
Email 1: Pattern A — Focus on one back office area (e.g., client onboarding, project management)
Email 2: Pattern B — Focus on a different area (e.g., compliance, documentation, reporting)
Email 3: Pattern C — Focus on another area (e.g., invoicing, billing, financial admin)
Email 4: Pattern A or B — Focus on another area (e.g., coordination, knowledge management, scheduling)
Email 5: Pattern B or C — Focus on another area (e.g., client communication, retention, dashboards)

Analyze the prospect's actual business and identify the 5 back office operations most relevant to THEM.

=== TARGET PROSPECT ===
- First Name: ${prospect.firstName}
- Last Name: ${prospect.lastName}
- Job Title: ${prospect.jobTitle}
- Company: ${prospect.companyName}
- Website: ${prospect.website}
${prospect.city ? `- Location: ${prospect.city}${prospect.country ? ', ' + prospect.country : ''}` : ''}

=== TARGET COMPANY RESEARCH ===
- Company: ${targetData.companyName}
- What they do: ${targetData.description}
- Key details: ${targetData.keyPoints.join(', ') || 'None found'}
- Business type: ${targetData.businessType}
${targetData.rawContent ? `\nWebsite excerpt:\n${targetData.rawContent.slice(0, 1500)}` : ''}

=== SENDER INFO ===
- Company: ${senderData.companyName}
- Value Proposition: ${transformedWhatWeDo}
- Intent: ${intent}
${additionalInfo ? `\nAdditional context:\n${additionalInfo.slice(0, 1000)}` : ''}

=== GENERATE 5 DIFFERENT EMAILS ===
Each email MUST:
- Be under 80 words total (count them!)
- Have first line under 12 words
- Focus on a DIFFERENT back office operation
- Reference something specific about ${prospect.firstName}'s company
- No bullet points
- No banned fluff words
- Sign off with just "Courage"
- Subject line: max 6 words, lowercase, casual

Format each exactly like this:

EMAIL 1:
PATTERN: A
BACKOFFICE_AREA: [the back office area this email covers]
SUBJECT: [subject line, max 6 words, lowercase]
BODY:
[Full email body ending with Courage]

EMAIL 2:
PATTERN: B
BACKOFFICE_AREA: [the back office area]
SUBJECT: [subject line]
BODY:
[Full email body ending with Courage]

EMAIL 3:
PATTERN: C
BACKOFFICE_AREA: [the back office area]
SUBJECT: [subject line]
BODY:
[Full email body ending with Courage]

EMAIL 4:
PATTERN: [A or B]
BACKOFFICE_AREA: [the back office area]
SUBJECT: [subject line]
BODY:
[Full email body ending with Courage]

EMAIL 5:
PATTERN: [B or C]
BACKOFFICE_AREA: [the back office area]
SUBJECT: [subject line]
BODY:
[Full email body ending with Courage]
`.trim();
}

function parseFiveEmails(response: string): string[] {
  const emails: string[] = [];
  
  // Split by EMAIL N: pattern
  const emailSections = response.split(/EMAIL\s*\d+:/i).filter(s => s.trim());
  
  for (const section of emailSections.slice(0, 5)) {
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
    
    if (body) {
      emails.push(`Subject: ${subject}\n\n${body}`);
    }
  }
  
  // Ensure we always return 5 emails
  while (emails.length < 5) {
    emails.push('');
  }
  
  return emails;
}
