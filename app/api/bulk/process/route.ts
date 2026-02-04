import { NextResponse } from 'next/server';
import Anthropic from '@anthropic-ai/sdk';
import { supabase } from '@/lib/supabase';
import { scrapeWebsite } from '@/lib/scraper';
import { getStyleBySlug } from '@/lib/styles';
import { validateEmails } from '@/lib/email-validator';
import { BulkProspect, ScrapedData, EmailStyle, CaseStudy } from '@/lib/types';

const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

// Process 10 prospects per chunk to stay within timeout limits
// With parallel processing, this takes ~5-10 seconds per chunk
const CHUNK_SIZE = 10;

// Process prospects in parallel batches of 5 for speed
const PARALLEL_BATCH_SIZE = 5;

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
      return NextResponse.json({ error: 'Job not found' }, { status: 404 });
    }
    
    // Check if already completed or cancelled
    if (job.status === 'completed' || job.status === 'cancelled') {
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
    
    // Parse prospects
    let prospects: BulkProspect[] = [];
    try {
      const rawData = job.prospects_data;
      console.log(`Job ${jobId}: Raw prospects_data type: ${typeof rawData}, length: ${typeof rawData === 'string' ? rawData.length : 'N/A'}`);
      
      prospects = typeof rawData === 'string' 
        ? JSON.parse(rawData) 
        : rawData;
      
      // Ensure prospects is an array
      if (!Array.isArray(prospects)) {
        console.error(`Job ${jobId}: Prospects data is not an array, got:`, typeof prospects);
        throw new Error('Prospects data is not an array');
      }
      
      console.log(`Job ${jobId}: Parsed ${prospects.length} prospects`);
      
      // Ensure all prospects have a status - default to 'pending' if missing
      prospects = prospects.map(p => ({
        ...p,
        status: p.status || 'pending',
      }));
      
    } catch (parseError) {
      console.error('Error parsing prospects:', parseError);
      console.error('Raw data sample:', String(job.prospects_data).slice(0, 500));
      await supabase
        .from('bulk_jobs')
        .update({ status: 'failed', updated_at: new Date().toISOString() })
        .eq('id', jobId);
      return NextResponse.json({ error: `Invalid prospects data: ${parseError instanceof Error ? parseError.message : 'Unknown error'}` }, { status: 500 });
    }
    
    console.log(`Job ${jobId}: Total prospects: ${prospects.length}, Pending: ${prospects.filter(p => p.status === 'pending').length}, Expected: ${job.total_prospects}`);
    
    // Verify we have all prospects (sanity check against data truncation)
    if (prospects.length !== job.total_prospects) {
      console.error(`Job ${jobId}: Prospect count mismatch! Got ${prospects.length}, expected ${job.total_prospects}`);
    }
    
    // Parse pre-processed sender data from metadata stored in sender_what_we_do
    let senderData: ScrapedData;
    let transformedWhatWeDo: string;
    
    try {
      // Try to parse metadata from sender_what_we_do (new format)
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
      // Fallback - scrape sender website if metadata not found (legacy jobs)
      console.log('No cached sender data, scraping...');
      try {
        senderData = await scrapeWebsite(job.sender_url);
      } catch {
        senderData = {
          url: job.sender_url,
          companyName: 'Company',
          description: 'No description available',
          keyPoints: [],
          businessType: 'b2b company',
          caseStudies: [],
          testimonials: [],
        };
      }
      transformedWhatWeDo = job.sender_intent;
    }
    
    // Get the ACTUAL style with all its templates and examples
    const style = await getStyleBySlug(job.style_slug);
    if (!style) {
      console.error(`Style not found: ${job.style_slug}`);
      // Use a fallback but log the error
    }
    
    console.log(`Job ${jobId}: Using style "${style?.name || job.style_slug}"`);
    
    // Update status to processing
    if (job.status === 'pending') {
      await supabase
        .from('bulk_jobs')
        .update({ status: 'processing', updated_at: new Date().toISOString() })
        .eq('id', jobId);
    }
    
    // Find unprocessed prospects
    const unprocessedProspects = prospects.filter(p => p.status === 'pending');
    console.log(`Job ${jobId}: Found ${unprocessedProspects.length} unprocessed prospects out of ${prospects.length} total`);
    
    // If no more to process, mark as complete
    if (unprocessedProspects.length === 0) {
      console.log(`Job ${jobId}: No unprocessed prospects, marking as complete. Status distribution:`, 
        prospects.reduce((acc, p) => { acc[p.status] = (acc[p.status] || 0) + 1; return acc; }, {} as Record<string, number>));
      await supabase
        .from('bulk_jobs')
        .update({
          status: 'completed',
          completed_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', jobId);
      
      return NextResponse.json({
        message: 'Processing complete',
        status: 'completed',
        processedCount: job.processed_count || prospects.length,
        successCount: job.success_count || prospects.filter(p => p.status === 'completed').length,
        failedCount: job.failed_count || prospects.filter(p => p.status === 'failed').length,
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
    
    // Process in parallel batches
    for (let i = 0; i < chunkToProcess.length; i += PARALLEL_BATCH_SIZE) {
      const batch = chunkToProcess.slice(i, i + PARALLEL_BATCH_SIZE);
      
      // Process batch in parallel
      const batchResults = await Promise.allSettled(
        batch.map(prospect => processProspect(
          prospect, 
          style, 
          senderData, 
          transformedWhatWeDo, 
          job.sender_intent,
          job.attached_file_content
        ))
      );
      
      // Update prospects with results
      batchResults.forEach((result, idx) => {
        const prospectIdx = prospects.findIndex(p => p.rowIndex === batch[idx].rowIndex);
        if (prospectIdx === -1) return;
        
        if (result.status === 'fulfilled' && result.value) {
          prospects[prospectIdx] = {
            ...prospects[prospectIdx],
            ...result.value,
            status: 'completed',
          };
          successCount++;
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
        }
        processedCount++;
      });
    }
    
    // Check if all prospects are now processed
    const remainingUnprocessed = prospects.filter(p => p.status === 'pending').length;
    const isComplete = remainingUnprocessed === 0;
    
    console.log(`Job ${jobId}: After processing chunk - Processed: ${processedCount}, Remaining: ${remainingUnprocessed}, IsComplete: ${isComplete}`);
    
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
    console.error('Process error:', error);
    return NextResponse.json(
      { error: 'Processing failed' },
      { status: 500 }
    );
  }
}

async function processProspect(
  prospect: BulkProspect,
  style: EmailStyle | null,
  senderData: ScrapedData,
  transformedWhatWeDo: string,
  intent: string,
  additionalInfo?: string
): Promise<Partial<BulkProspect> | null> {
  try {
    // Scrape target website
    let targetData: ScrapedData;
    try {
      targetData = await scrapeWebsite(prospect.website);
      // Use provided company name if available and scraped name is generic
      if (prospect.companyName && (!targetData.companyName || targetData.companyName === 'Company')) {
        targetData.companyName = prospect.companyName;
      }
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
    
    // Build prompt for 3 emails with 80-100 word rule
    const prompt = buildBulkPrompt({
      prospect,
      targetData,
      senderData,
      style,
      intent,
      transformedWhatWeDo,
      additionalInfo,
    });
    
    // Generate with Claude - increased max_tokens to ensure all 3 emails are generated
    const response = await anthropic.messages.create({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 3000,
      messages: [{ role: 'user', content: prompt }],
    });
    
    const textContent = response.content.find(block => block.type === 'text');
    if (!textContent || textContent.type !== 'text') {
      throw new Error('No text content in response');
    }
    
    // Parse 3 emails
    const emails = parseThreeEmails(textContent.text);
    
    // Check if all 3 emails were generated
    const validEmailCount = emails.filter(e => e && e.length > 50).length;
    if (validEmailCount < 3) {
      console.warn(`[EMAIL WARNING] Prospect ${prospect.email}: Only ${validEmailCount}/3 emails generated`);
    }
    
    // Validate emails for fabricated content
    const verifiedCaseStudies = senderData.caseStudies?.map(cs => `${cs.company}: ${cs.result}`) || [];
    const verifiedTestimonials = senderData.testimonials?.map(t => t.quote) || [];
    
    const validation = validateEmails(emails, verifiedCaseStudies, verifiedTestimonials);
    
    if (!validation.overallValid) {
      console.warn(`[QA WARNING] Prospect ${prospect.email}: ${validation.totalWarnings} potential fabrication(s) detected`);
      validation.results.forEach((result, idx) => {
        if (result.warnings.length > 0) {
          console.warn(`  Email ${idx + 1}: ${result.warnings.join('; ')}`);
        }
      });
    }
    
    return {
      generatedEmail1: emails[0] || '',
      generatedEmail2: emails[1] || '',
      generatedEmail3: emails[2] || '',
    };
    
  } catch (error) {
    console.error(`Error processing prospect ${prospect.email}:`, error);
    throw error;
  }
}

function buildBulkPrompt(input: {
  prospect: BulkProspect;
  targetData: ScrapedData;
  senderData: ScrapedData;
  style: EmailStyle | null;
  intent: string;
  transformedWhatWeDo: string;
  additionalInfo?: string;
}): string {
  const { prospect, targetData, senderData, style, intent, transformedWhatWeDo, additionalInfo } = input;
  
  // Build examples section from style
  const examplesSection = style?.examples?.length ? `
STYLE EXAMPLES (Follow this tone, structure, and approach):
${style.examples.slice(0, 2).map((ex, i) => `
--- EXAMPLE ${i + 1} ---
Context: ${ex.context}
Subject: ${ex.subject}
Body:
${ex.body}
Why it works: ${ex.whyItWorks}
---
`).join('\n')}
` : '';

  // Build guidelines section
  const guidelinesSection = style?.guidelines?.length ? `
STYLE GUIDELINES (MUST FOLLOW):
${style.guidelines.map(g => `- ${g}`).join('\n')}
` : '';

  return `
You are an expert cold email copywriter using the "${style?.name || 'Professional'}" framework.

=== OFFER VS SERVICE (CRITICAL) ===
NEVER write emails that just mention a service ("We do X"). ALWAYS present an OFFER:
- SPECIFIC OUTCOME: What exactly will they get? (5 new clients, 10 qualified calls)
- CLEAR TIMEFRAME: When? (in 30 days, within 60 days)  
- MECHANISM: HOW you deliver it - this makes it believable
- PROOF: Who else you've helped (only if verified above)

THE MECHANISM IS EVERYTHING - Cold traffic does NOT believe the result until they understand the METHOD.
❌ "We book 10 meetings a month" (no mechanism)
✅ "We book meetings by targeting companies hiring SDRs using intent signals" (includes mechanism)

If you can't sell the RESULT, sell the INFORMATION (low friction, high curiosity):
❌ "We'll get you 10 leads" (needs trust)
✅ "Report on 5 things competitors are doing to steal your leads" (high curiosity)

=== EMAIL STYLE FRAMEWORK ===
${style?.promptTemplate || 'Write professional, personalized cold emails.'}

${guidelinesSection}

${examplesSection}

=== CRITICAL FORMAT REQUIREMENTS ===
1. PARAGRAPH COUNT: Follow the style's specific requirements. If not specified, use 2-4 paragraphs. MAXIMUM 4 paragraphs per email.
2. WORD COUNT: 40-100 words per email (shorter styles like "2 Sentence" should be 40-60 words)
3. SUBJECT LINE: 1-3 words only, lowercase, no punctuation
4. Each email must use a DIFFERENT angle/hook
5. End with a soft, interest-based CTA (question format)
6. DO NOT use markdown formatting (no ** or * or # symbols)
7. YOU MUST GENERATE ALL 3 EMAILS - this is critical

=== STYLE RULES ===
- Minimize "I, we, our" language - focus on THEM
- Zero marketing jargon - write conversationally
- Professional but not overly formal
- Use plenty of white space between paragraphs

=== TONE RULES (CRITICAL - NEVER VIOLATE) ===
ABSOLUTELY NEVER write emails that insult, criticize, or assume the prospect is doing something wrong:

BANNED PHRASES AND PATTERNS - DO NOT USE:
❌ "I'd bet your [anything]..." (insulting assumption)
❌ "Seems backwards" or "Seems like..." (condescending)
❌ "Your [X] probably..." (presumptuous)
❌ "You're leaving money on the table" (implies incompetence)
❌ "Most companies like yours struggle with..." (negative assumption)
❌ "Right now: your team is probably..." (presumptuous criticism)
❌ "Your outreach sounds like everyone else's" (criticism)
❌ "But I'd bet..." (condescending assumption)
❌ Any phrase that implies they're doing their job poorly

INSTEAD, be HELPFUL and POSITIVE:
✅ Compliment something specific about their business
✅ Ask curious questions without assuming negatives
✅ If mentioning problems, attribute to COMPETITORS or INDUSTRY, not the prospect:
   - "Competitors in [industry] are starting to [tactic]..."
   - "We've seen other companies in your space..."
   - "The [industry] is shifting toward..."

The tone must be respectful, curious, and helpful - like a peer offering value, NOT a critic pointing out flaws.

=== TARGET PROSPECT ===
- First Name: ${prospect.firstName}
- Last Name: ${prospect.lastName}
${prospect.jobTitle ? `- Job Title: ${prospect.jobTitle}` : ''}
${prospect.companyName ? `- Company: ${prospect.companyName}` : ''}
- Website: ${prospect.website}
${prospect.city ? `- Location: ${prospect.city}${prospect.country ? ', ' + prospect.country : ''}` : ''}

=== TARGET COMPANY RESEARCH ===
- Company: ${targetData.companyName}
- What they do: ${targetData.description}
- Key details: ${targetData.keyPoints.join(', ') || 'None found'}
- Business type: ${targetData.businessType}
${targetData.rawContent ? `\nWebsite excerpt:\n${targetData.rawContent.slice(0, 1000)}` : ''}

=== SENDER INFO ===
- Company: ${senderData.companyName}
- Value Proposition: ${transformedWhatWeDo}
- Intent: ${intent}
${buildCaseStudySection(senderData.caseStudies || [], targetData.businessType)}
${senderData.testimonials && senderData.testimonials.length > 0 ? `
VERIFIED TESTIMONIALS (you may ONLY use these exact quotes):
${senderData.testimonials.map((t, i) => `${i + 1}. "${t.quote}" - ${t.author}`).join('\n')}
` : ''}
${additionalInfo ? `\nAdditional context:\n${additionalInfo.slice(0, 1000)}` : ''}

=== ANTI-FABRICATION RULES (CRITICAL - MUST FOLLOW) ===
DO NOT invent or fabricate ANY of the following:
1. NO fake percentages unless from verified case studies listed above
2. NO fake company names as social proof - ONLY use companies from the case studies section
3. NO fake statistics or data points
4. NO fake testimonials or quotes
5. NO fake dollar amounts or revenue claims
6. NO fake timeframes with results unless from verified case studies
7. NO "studies show" or "research indicates" claims
8. NO specific client counts unless verified

WHEN YOU HAVE CASE STUDIES:
- Use them naturally in 1-2 emails (not all 3)
- Example: "We helped [Company from case studies] go from [X] to [Y]..."
- Match to prospect's industry when possible

WHEN YOU DON'T HAVE CASE STUDIES:
- Focus on the value proposition and deliverables
- Ask curiosity-driven questions
- Don't make up results or client names

=== GENERATE EXACTLY 3 EMAILS ===
CRITICAL: You MUST generate all 3 emails. Do not stop after 2.

All 3 emails MUST follow the "${style?.name || 'Professional'}" framework/style EXACTLY.
- If the style specifies 2 paragraphs, write EXACTLY 2 paragraphs
- If the style specifies a specific structure, follow it precisely
- MAXIMUM 4 paragraphs per email (global limit)

VARIETY RULES:
1. Each email MUST have a completely different opening line
2. DO NOT start multiple emails the same way
3. Vary the offer presentation: personalized metaphor, direct deliverables, or outcome-focused

FORMAT (no markdown, no ** or * symbols):

EMAIL 1:
SUBJECT: [1-3 words, lowercase, no punctuation]
BODY:
[Follow the ${style?.name || 'chosen'} style structure exactly]

EMAIL 2:
SUBJECT: [1-3 words, lowercase, no punctuation]
BODY:
[Different angle, same style structure]

EMAIL 3:
SUBJECT: [1-3 words, lowercase, no punctuation]
BODY:
[Another different angle, same style structure]

REMINDER: Generate ALL 3 emails. This is mandatory.
`.trim();
}

function parseThreeEmails(response: string): string[] {
  const emails: string[] = [];
  
  // Clean up markdown formatting first
  let cleanedResponse = response
    .replace(/\*\*/g, '') // Remove bold markers
    .replace(/\*/g, '')   // Remove italic markers
    .replace(/^#+\s*/gm, '') // Remove header markers
    .trim();
  
  // Try multiple parsing strategies
  
  // Strategy 1: Split by EMAIL N: or EMAIL N - patterns
  let emailSections = cleanedResponse.split(/EMAIL\s*\d+\s*[-:.]?\s*/i).filter(s => s.trim());
  
  // Strategy 2: If that didn't work, try splitting by SUBJECT: patterns
  if (emailSections.length < 3) {
    // Look for patterns like "SUBJECT:" at the start of sections
    const subjectPattern = /(?:^|\n\n)(?=SUBJECT:\s*)/gi;
    const subjectSplits = cleanedResponse.split(subjectPattern).filter(s => s.trim());
    if (subjectSplits.length >= 3) {
      emailSections = subjectSplits;
    }
  }
  
  // Strategy 3: Try splitting by "Subject:" (case insensitive)
  if (emailSections.length < 3) {
    const subjectSplits = cleanedResponse.split(/(?=Subject:\s*[a-z])/i).filter(s => s.trim());
    if (subjectSplits.length >= 3) {
      emailSections = subjectSplits;
    }
  }
  
  console.log(`Parsing response: found ${emailSections.length} email sections`);
  
  for (let i = 0; i < Math.min(emailSections.length, 3); i++) {
    const section = emailSections[i];
    
    // Try to find subject - multiple patterns
    let subjectMatch = section.match(/SUBJECT:\s*(.+?)(?:\n|$)/i);
    if (!subjectMatch) {
      subjectMatch = section.match(/^Subject:\s*(.+?)(?:\n|$)/im);
    }
    if (!subjectMatch) {
      subjectMatch = section.match(/Subject:\s*(.+?)(?:\n|$)/i);
    }
    
    // Try to find body - multiple patterns
    let bodyMatch = section.match(/BODY:\s*\n?([\s\S]+?)(?=EMAIL\s*\d+:|$)/i);
    if (!bodyMatch) {
      // If no BODY: tag, take everything after the subject line
      bodyMatch = section.match(/Subject:\s*.+?\n\n?([\s\S]+?)(?=EMAIL\s*\d+:|$)/i);
    }
    if (!bodyMatch) {
      // Last resort: take everything after subject
      bodyMatch = section.match(/Subject:\s*.+?\n([\s\S]+)/i);
    }
    
    let subject = subjectMatch ? subjectMatch[1].trim() : 'quick question';
    subject = subject.replace(/^["']|["']$/g, '').toLowerCase();
    subject = subject.replace(/\*+/g, '').trim(); // Remove asterisks
    
    // Clean up subject
    const subjectWords = subject.split(/\s+/).filter(w => w);
    if (subjectWords.length > 3) {
      subject = subjectWords.slice(0, 3).join(' ');
    }
    if (!subject || subject.length < 2) {
      subject = 'quick question';
    }
    
    let body = bodyMatch ? bodyMatch[1].trim() : '';
    // Clean up body
    body = body.replace(/^---+\s*$/gm, '');
    body = body.replace(/EMAIL\s*\d+:\s*$/gi, '');
    body = body.replace(/^\[.*?\]\s*/gm, ''); // Remove placeholder brackets
    body = body.replace(/\*\*/g, '').replace(/\*/g, ''); // Remove any remaining markdown
    body = body.trim();
    
    if (body && body.length > 20) {
      // Format as "Subject: X\n\nBody"
      emails.push(`Subject: ${subject}\n\n${body}`);
    } else {
      console.log(`Email ${i + 1} has empty or too short body, length: ${body.length}`);
    }
  }
  
  // Log if we didn't get all 3 emails
  if (emails.length < 3) {
    console.warn(`Only parsed ${emails.length} emails from response. Full response:\n${cleanedResponse}`);
  }
  
  // Ensure we always return 3 emails
  while (emails.length < 3) {
    emails.push('');
  }
  
  return emails;
}

// Helper function to build case study section with industry matching
function buildCaseStudySection(caseStudies: CaseStudy[], prospectIndustry: string): string {
  if (!caseStudies || caseStudies.length === 0) {
    return `
NO CASE STUDIES PROVIDED - Do not reference any client names, results, or statistics.
Focus on the value proposition and ask curiosity-driven questions.`;
  }
  
  // Normalize prospect industry for matching
  const normalizedProspectIndustry = prospectIndustry.toLowerCase();
  
  // Find case studies that match the prospect's industry
  const relevantCaseStudies = caseStudies.filter(cs => {
    if (!cs.industry) return false;
    const csIndustry = cs.industry.toLowerCase();
    // Check for direct match or related industries
    return normalizedProspectIndustry.includes(csIndustry) || 
           csIndustry.includes(normalizedProspectIndustry) ||
           (csIndustry === 'general');
  });
  
  // Get general case studies as fallback
  const generalCaseStudies = caseStudies.filter(cs => 
    !relevantCaseStudies.includes(cs)
  );
  
  let section = `
=== VERIFIED CASE STUDIES (ONLY USE THESE - NO FABRICATION) ===
`;

  if (relevantCaseStudies.length > 0) {
    section += `
INDUSTRY-RELEVANT CASE STUDIES (prefer these for this ${prospectIndustry} prospect):
${relevantCaseStudies.map((cs, i) => `${i + 1}. ${cs.company} (${cs.industry || 'general'}): ${cs.result}`).join('\n')}
`;
  }
  
  if (generalCaseStudies.length > 0) {
    section += `
OTHER CASE STUDIES (can use if no industry-specific match):
${generalCaseStudies.map((cs, i) => `${i + 1}. ${cs.company} (${cs.industry || 'general'}): ${cs.result}`).join('\n')}
`;
  }
  
  section += `
CASE STUDY USAGE INSTRUCTIONS:
- Use a case study in AT LEAST ONE of the 3 emails (not all 3)
- When using a case study, mention it naturally: "We helped [Company] achieve [Result]..."
- Prefer industry-relevant case studies when available
- You may vary: one email with case study, others without
- ONLY use the exact case studies listed above - DO NOT invent new ones
`;

  return section;
}
