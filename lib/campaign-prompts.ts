import { CampaignVariable, EmailStyle, ScrapedData } from './types';

/**
 * Prompt for analyzing email copy with/without variables.
 * Used by the analyze-copy API route.
 */
export function buildAnalyzeCopyPrompt(
  emailWithVars: string,
  emailWithoutVars: string,
  processableVariableNames: string[]
): string {
  return `
You are analyzing two versions of an email — one with {{variables}} and one without (filled in).
Your job is to understand what TYPE of data each variable represents by comparing the two versions.

EMAIL COPY WITH VARIABLES:
${emailWithVars}

EMAIL COPY WITHOUT VARIABLES (filled-in example):
${emailWithoutVars}

VARIABLES TO ANALYZE:
${processableVariableNames.map(v => `- {{${v}}}`).join('\n')}

For each variable listed above:
1. Identify what replaced it in the "Without Variables" version
2. Describe the data type and what kind of research is needed to find it
3. Note the tone/style/format of the replacement

OUTPUT FORMAT — respond with ONLY valid JSON, no other text:
{
  "variables": [
    {
      "name": "variablename",
      "exampleValue": "The actual text that replaced {{variablename}} in the without-variables version",
      "dataType": "Short description of what type of data this is",
      "researchMethod": "How to find this data for a given prospect (e.g., check their careers page, LinkedIn, etc.)",
      "format": "Description of the expected format/tone (e.g., comma-separated titles, single industry term, etc.)"
    }
  ]
}
`.trim();
}

/**
 * Prompt for researching variable values for a specific prospect.
 * Used by the generate-variables API route.
 */
export function buildResearchVariablesPrompt(input: {
  prospect: {
    firstName: string;
    lastName: string;
    companyName: string;
    website: string;
    jobTitle: string;
    linkedinUrl?: string;
  };
  targetData: ScrapedData;
  senderData: ScrapedData;
  variableDefinitions: CampaignVariable[];
  whatWeDo: string;
  intent: string;
  emailWithVars: string;
  emailWithoutVars: string;
  additionalInfo?: string;
}): string {
  const {
    prospect,
    targetData,
    senderData,
    variableDefinitions,
    whatWeDo,
    intent,
    emailWithVars,
    emailWithoutVars,
    additionalInfo,
  } = input;

  const variableDefsText = variableDefinitions.map(v => `
- {{${v.name}}}:
  Data type: ${v.dataType}
  Example value: "${v.exampleValue}"
  Research method: ${v.researchMethod}
  Expected format: ${v.format}
`).join('\n');

  return `
You are researching a specific prospect to find personalization data for cold email variables.

CONTEXT ABOUT THE SENDER:
- Sender website: ${senderData.url}
- Sender company: ${senderData.companyName}
- Sender description: ${senderData.description}${whatWeDo ? `\n- Business: ${whatWeDo}` : ''}${intent ? `\n- Pitch/Offer: ${intent}` : ''}

PROSPECT TO RESEARCH:
- Name: ${prospect.firstName} ${prospect.lastName}
- Job Title: ${prospect.jobTitle}
- Company: ${prospect.companyName}
- Website: ${prospect.website}
${prospect.linkedinUrl ? `- LinkedIn: ${prospect.linkedinUrl}` : ''}

PROSPECT COMPANY RESEARCH (scraped from their website):
- Company: ${targetData.companyName}
- Description: ${targetData.description}
- Key Details: ${targetData.keyPoints.join(', ') || 'None found'}
- Business Type: ${targetData.businessType}
${targetData.rawContent ? `\nWebsite Content Excerpt:\n${targetData.rawContent.slice(0, 2000)}` : ''}
${additionalInfo ? `\nAdditional Context:\n${additionalInfo.slice(0, 1000)}` : ''}

ORIGINAL EMAIL TEMPLATE (for context on how variables are used):
${emailWithVars.slice(0, 1000)}

EXAMPLE FILLED EMAIL (for context on tone/format):
${emailWithoutVars.slice(0, 1000)}

VARIABLES TO RESEARCH:
${variableDefsText}

INSTRUCTIONS:
- For each variable, provide ONLY the data that would fill that specific variable placeholder
- Do NOT write the full email — just the variable values
- Keep the tone and format matching the examples provided
- Base your research on the prospect's actual company data scraped above
- If you cannot find specific data, provide a reasonable industry-relevant alternative — never leave blank
- Never use generic filler like "your industry" or "your company" — be specific

OUTPUT FORMAT — respond with ONLY valid JSON, no other text:
{
  "variables": {
    ${variableDefinitions.map(v => `"${v.name}": "researched value here"`).join(',\n    ')}
  }
}
`.trim();
}

/**
 * Prompt for generating a fresh 4-step x 2-variation campaign.
 * Used by the generate-copy API route.
 */
export function buildGenerateCampaignPrompt(input: {
  senderData: ScrapedData;
  targetData: ScrapedData;
  style: EmailStyle;
  whatWeDo: string;
  intent: string;
  targetIndustries: string;
  targetTitles: string;
  additionalInfo?: string;
}): string {
  const {
    senderData,
    targetData,
    style,
    whatWeDo,
    intent,
    targetIndustries,
    targetTitles,
    additionalInfo,
  } = input;

  const guidelinesSection = style.guidelines?.length
    ? `STYLE GUIDELINES:\n${style.guidelines.map(g => `- ${g}`).join('\n')}`
    : '';

  const examplesSection = style.examples?.length
    ? `STYLE EXAMPLES (for tone/structure reference):\n${style.examples.slice(0, 2).map((ex, i) => `
--- EXAMPLE ${i + 1} ---
Context: ${ex.context}
Subject: ${ex.subject}
Body:
${ex.body}
---`).join('\n')}`
    : '';

  return `
You are generating a 4-step cold email campaign with 2 variations per step (8 emails total).

=== SENDER CONTEXT ===
- Company: ${senderData.companyName}
- Website: ${senderData.url}
- What they do: ${whatWeDo}
- What they're pitching: ${intent}
- Description: ${senderData.description}
${senderData.caseStudies?.length ? `
VERIFIED CASE STUDIES (you may ONLY reference these):
${senderData.caseStudies.map((cs, i) => `${i + 1}. ${cs.company}: ${cs.result}`).join('\n')}` : `
NO CASE STUDIES PROVIDED — DO NOT fabricate any.`}
${additionalInfo ? `\nAdditional Context:\n${additionalInfo.slice(0, 1500)}` : ''}

=== TARGET AUDIENCE ===
- Target Industries: ${targetIndustries}
- Target Titles: ${targetTitles}
- Reference Prospect Website (for context, NOT the recipient): ${targetData.url}
- Reference Company: ${targetData.companyName}
- Reference Company Description: ${targetData.description}
${targetData.rawContent ? `\nReference Website Excerpt:\n${targetData.rawContent.slice(0, 1500)}` : ''}

IMPORTANT: The reference prospect website is just for understanding the TYPE of companies/people
the user will be emailing. The generated emails are NOT for that specific person. Emails must be
written to work broadly for people matching the target industries and titles.

=== EMAIL STYLE: ${style.name} ===
${style.promptTemplate}

${guidelinesSection}

${examplesSection}

=== CAMPAIGN STRUCTURE ===
Generate 4 steps with 2 variations each:
- Step 1: Initial outreach — hook + value prop
- Step 2: Follow-up #1 — New value angle or social proof (NOT "following up" or "circling back")
- Step 3: Follow-up #2 — Industry insight or competitive angle (NOT "checking in")
- Step 4: Final — Breakup email with final value push (NOT guilt-trip)

=== FOLLOW-UP RULES (CRITICAL — MUST FOLLOW) ===
BANNED PHRASES — Do NOT use any of these in follow-ups:
"circling back", "following up", "just checking in", "touching base", "bumping this",
"per my last email", "did you get a chance", "wanted to follow up", "reaching out again",
"haven't heard back", "just wanted to check", "any thoughts on", "did you see my last"

Instead, each follow-up MUST:
1. Introduce a genuinely NEW datapoint, insight, or angle
2. Stand alone as a valuable email even if they never saw the previous ones
3. Each variation within a step must use a DIFFERENT datapoint than its sibling

=== VARIABLE QUALITY REQUIREMENTS ===
Variables must be RESEARCH-HEAVY, not simple mail-merge.

BAD variables (do NOT use as primary personalization):
{{firstname}}, {{companyname}}, {{title}}, {{city}}

GOOD variables (require genuine AI research):
{{recenthire}} — "just brought on a VP of Revenue"
{{techstackinsight}} — "running Salesforce + HubSpot dual CRM"
{{painpointspecific}} — "manual lead qualification eating 15hrs/week"
{{industrytrend}} — "with 40% of SaaS companies moving to PLG"
{{recentnews}} — "saw the expansion into APAC markets"
{{competitorgap}} — "unlike ZoomInfo which only gives you static data"
{{hiringinsight}} — "noticed 3 open SDR roles on your careers page"

You MAY include {{firstname}} and {{companyname}} for basic addressing, but each email
MUST also contain at least 1-2 research-heavy variables as the core personalization.

=== EMAIL FORMAT REQUIREMENTS ===
1. Subject line: 1-3 words, lowercase, no punctuation
2. Body: 80-100 words max, 3-5 short paragraphs
3. First line: max 12 words, personalized
4. CTA: soft, interest-based (e.g., "Open to learning more?" — don't ask for time)
5. Minimize "I, we, our" — focus on THEM
6. Zero marketing jargon — conversational tone
7. Match the ${style.name} style exactly

=== OUTPUT FORMAT ===
For EACH of the 8 emails, provide BOTH a "With Variables" version and a "Without Variables" version.
The "Without Variables" version fills in all {{variables}} with realistic example data based on
the reference prospect website, showing the AI what kind of data to research.

Respond with ONLY valid JSON, no other text:
{
  "emails": [
    {
      "step": 1,
      "variation": "A",
      "subject": "subject line here",
      "bodyWithVars": "Email body with {{variable}} placeholders...",
      "bodyWithoutVars": "Email body with variables filled in with realistic example data..."
    },
    {
      "step": 1,
      "variation": "B",
      "subject": "different subject",
      "bodyWithVars": "Different angle with {{different_variable}}...",
      "bodyWithoutVars": "Different angle with filled-in data..."
    },
    {
      "step": 2,
      "variation": "A",
      "subject": "subject here",
      "bodyWithVars": "Follow-up with NEW datapoint...",
      "bodyWithoutVars": "Follow-up with filled-in NEW datapoint..."
    }
  ],
  "variablesUsed": [
    {
      "name": "variablename",
      "exampleValue": "example from without-vars version",
      "dataType": "what type of data this is",
      "researchMethod": "how to find this for a real prospect",
      "format": "expected format"
    }
  ]
}

Generate all 8 emails (4 steps x 2 variations) now.
`.trim();
}

