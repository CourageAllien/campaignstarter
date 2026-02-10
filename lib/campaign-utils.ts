import { CampaignProspect } from './types';

/**
 * Parse an email copy document into "With Variables" and "Without Variables" sections.
 * Expects headers like "Email Copy With Variables" and "Email Copy Without Variables".
 */
export function parseEmailDoc(content: string): { withVars: string; withoutVars: string } {
  const normalizedContent = content.replace(/\r\n/g, '\n');
  
  // Try various header patterns
  const withVarsPatterns = [
    /email\s+copy\s+with\s+variables/i,
    /with\s+variables/i,
    /template\s+version/i,
  ];
  
  const withoutVarsPatterns = [
    /email\s+copy\s+without\s+variables/i,
    /without\s+variables/i,
    /filled[\s-]+in\s+version/i,
    /example\s+version/i,
  ];
  
  let withVarsStart = -1;
  let withoutVarsStart = -1;
  
  // Find section starts
  for (const pattern of withVarsPatterns) {
    const match = normalizedContent.match(pattern);
    if (match && match.index !== undefined) {
      withVarsStart = match.index + match[0].length;
      break;
    }
  }
  
  for (const pattern of withoutVarsPatterns) {
    const match = normalizedContent.match(pattern);
    if (match && match.index !== undefined) {
      withoutVarsStart = match.index + match[0].length;
      break;
    }
  }
  
  let withVars = '';
  let withoutVars = '';
  
  if (withVarsStart !== -1 && withoutVarsStart !== -1) {
    if (withVarsStart < withoutVarsStart) {
      // "With Variables" comes first
      withVars = normalizedContent.substring(withVarsStart, normalizedContent.lastIndexOf('\n', withoutVarsStart - (withoutVarsStart - withVarsStart > 100 ? 100 : 0))).trim();
      // Get the content between the "with vars" header end and the "without vars" header
      const withoutVarsHeaderMatch = normalizedContent.substring(withVarsStart).match(/email\s+copy\s+without\s+variables|without\s+variables|filled[\s-]+in\s+version|example\s+version/i);
      if (withoutVarsHeaderMatch && withoutVarsHeaderMatch.index !== undefined) {
        withVars = normalizedContent.substring(withVarsStart, withVarsStart + withoutVarsHeaderMatch.index).trim();
      }
      withoutVars = normalizedContent.substring(withoutVarsStart).trim();
    } else {
      // "Without Variables" comes first
      const withVarsHeaderMatch = normalizedContent.substring(withoutVarsStart).match(/email\s+copy\s+with\s+variables|with\s+variables|template\s+version/i);
      if (withVarsHeaderMatch && withVarsHeaderMatch.index !== undefined) {
        withoutVars = normalizedContent.substring(withoutVarsStart, withoutVarsStart + withVarsHeaderMatch.index).trim();
      }
      withVars = normalizedContent.substring(withVarsStart).trim();
    }
  } else if (withVarsStart !== -1) {
    withVars = normalizedContent.substring(withVarsStart).trim();
  } else if (withoutVarsStart !== -1) {
    withoutVars = normalizedContent.substring(withoutVarsStart).trim();
  } else {
    // No clear headers — try to split by checking for {{variable}} presence
    // If the content has {{variables}}, treat the whole thing as "with vars"
    if (/\{\{\w+\}\}/.test(normalizedContent)) {
      withVars = normalizedContent.trim();
    } else {
      withoutVars = normalizedContent.trim();
    }
  }
  
  // Clean up: remove leading commas, colons, newlines
  withVars = withVars.replace(/^[\s,:\n]+/, '').trim();
  withoutVars = withoutVars.replace(/^[\s,:\n]+/, '').trim();
  
  return { withVars, withoutVars };
}

/**
 * Extract all {{variableName}} from the email copy with variables.
 * Returns deduplicated array of variable names in lowercase.
 */
export function extractVariables(emailWithVars: string): string[] {
  const regex = /\{\{(\w+)\}\}/g;
  const variables = new Set<string>();
  let match;
  while ((match = regex.exec(emailWithVars)) !== null) {
    variables.add(match[1].toLowerCase());
  }
  return Array.from(variables);
}

/**
 * Get the list of excluded variables.
 * Auto-excludes firstname and companyname, plus user-provided exclusions.
 */
export function getExcludedVariables(userExclusions: string): string[] {
  const autoExclude = ['firstname', 'companyname'];
  const userList = userExclusions
    .split(',')
    .map(v => v.trim().toLowerCase())
    .filter(v => v.length > 0);
  return [...new Set([...autoExclude, ...userList])];
}

/**
 * Filter out excluded variables from the full list.
 */
export function getProcessableVariables(allVars: string[], excluded: string[]): string[] {
  return allVars.filter(v => !excluded.includes(v.toLowerCase()));
}

/**
 * Build an enriched CSV from original prospects + researched variable data.
 */
export function buildUpdatedCSV(
  prospects: CampaignProspect[],
  variableNames: string[]
): string {
  const escapeCSV = (value: string | undefined): string => {
    if (!value) return '';
    if (value.includes(',') || value.includes('"') || value.includes('\n')) {
      return `"${value.replace(/"/g, '""')}"`;
    }
    return value;
  };

  // Build headers: original prospect columns + variable columns
  const baseHeaders = [
    'First Name',
    'Last Name',
    'Email',
    'Job Title',
    'Company Name',
    'Website',
    'LinkedIn URL',
    'Company LinkedIn URL',
    'City',
    'Country',
  ];
  
  const allHeaders = [...baseHeaders, ...variableNames];
  const headerRow = allHeaders.map(escapeCSV).join(',');
  
  const dataRows = prospects.map(prospect => {
    const baseValues = [
      prospect.firstName,
      prospect.lastName,
      prospect.email,
      prospect.jobTitle,
      prospect.companyName,
      prospect.website,
      prospect.linkedinUrl || '',
      prospect.companyLinkedinUrl || '',
      prospect.city || '',
      prospect.country || '',
    ];
    
    const variableValues = variableNames.map(varName => 
      prospect.variableData?.[varName] || ''
    );
    
    return [...baseValues, ...variableValues].map(escapeCSV).join(',');
  });
  
  return [headerRow, ...dataRows].join('\n');
}

/**
 * Extract text from uploaded file based on its type.
 */
export async function extractFileText(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const fileName = file.name.toLowerCase();
  
  if (fileName.endsWith('.txt') || fileName.endsWith('.md') || fileName.endsWith('.csv')) {
    return new TextDecoder().decode(buffer);
  }
  
  if (fileName.endsWith('.pdf')) {
    return extractTextFromPDF(buffer);
  }
  
  if (fileName.endsWith('.doc') || fileName.endsWith('.docx')) {
    return extractTextFromDoc(buffer);
  }
  
  // Fallback: try to read as text
  return new TextDecoder().decode(buffer);
}

function extractTextFromPDF(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  
  const textMatches = text.match(/\(([^)]+)\)/g) || [];
  const extractedText = textMatches
    .map(m => m.slice(1, -1))
    .filter(t => t.length > 2 && !/^[\\\/\d\s]+$/.test(t))
    .join(' ');
  
  if (extractedText.length > 50) {
    return extractedText.slice(0, 10000);
  }
  
  return 'PDF content could not be fully extracted. Please use .txt format for best results.';
}

function extractTextFromDoc(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  
  const textMatches = text.match(/<w:t[^>]*>([^<]+)<\/w:t>/g) || [];
  const extractedText = textMatches
    .map(m => m.replace(/<[^>]+>/g, ''))
    .join(' ');
  
  if (extractedText.length > 50) {
    return extractedText.slice(0, 10000);
  }
  
  return 'Document content could not be fully extracted. Please use .txt format for best results.';
}

