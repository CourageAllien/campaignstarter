import { NextResponse } from 'next/server';
import Anthropic from '@anthropic-ai/sdk';
import { parseEmailDoc, extractVariables, getExcludedVariables, getProcessableVariables, extractFileText } from '@/lib/campaign-utils';
import { buildAnalyzeCopyPrompt } from '@/lib/campaign-prompts';
import { CampaignVariable } from '@/lib/types';

const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    
    const emailCopyFile = formData.get('emailCopyFile') as File | null;
    const excludeVariablesInput = formData.get('excludeVariables') as string || '';
    
    if (!emailCopyFile) {
      return NextResponse.json(
        { error: 'Missing email copy document' },
        { status: 400 }
      );
    }
    
    // 1. Extract text from the email copy document
    let emailCopyText: string;
    try {
      emailCopyText = await extractFileText(emailCopyFile);
    } catch (e) {
      console.error('Error extracting file text:', e);
      return NextResponse.json(
        { error: 'Failed to extract text from email copy document. Please use .txt format for best results.' },
        { status: 400 }
      );
    }
    
    if (!emailCopyText || emailCopyText.length < 20) {
      return NextResponse.json(
        { error: 'Email copy document appears to be empty or too short. Please ensure it contains both versions of the email.' },
        { status: 400 }
      );
    }
    
    // 2. Parse into "With Variables" and "Without Variables" sections
    const { withVars, withoutVars } = parseEmailDoc(emailCopyText);
    
    if (!withVars) {
      return NextResponse.json(
        { error: 'Could not find "Email Copy With Variables" section in the document. Please ensure the document contains a section labeled "Email Copy With Variables".' },
        { status: 400 }
      );
    }
    
    if (!withoutVars) {
      return NextResponse.json(
        { error: 'Could not find "Email Copy Without Variables" section in the document. Please ensure the document contains a section labeled "Email Copy Without Variables".' },
        { status: 400 }
      );
    }
    
    // 3. Extract all variable names from the "With Variables" version
    const allVariableNames = extractVariables(withVars);
    
    if (allVariableNames.length === 0) {
      return NextResponse.json(
        { error: 'No {{variables}} found in the "With Variables" section. Variables should be formatted like {{variablename}}.' },
        { status: 400 }
      );
    }
    
    // 4. Apply exclusions
    const excludedVariableNames = getExcludedVariables(excludeVariablesInput);
    const processableVariableNames = getProcessableVariables(allVariableNames, excludedVariableNames);
    
    // 5. Send to Claude for analysis (compare both versions)
    let analyzedVariables: CampaignVariable[] = [];
    
    if (processableVariableNames.length > 0) {
      const prompt = buildAnalyzeCopyPrompt(withVars, withoutVars, processableVariableNames);
      
      const response = await anthropic.messages.create({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 2000,
        messages: [{ role: 'user', content: prompt }],
      });
      
      const textContent = response.content.find(block => block.type === 'text');
      if (textContent && textContent.type === 'text') {
        try {
          // Try to parse JSON from the response
          const jsonStr = textContent.text.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
          const parsed = JSON.parse(jsonStr);
          
          if (parsed.variables && Array.isArray(parsed.variables)) {
            analyzedVariables = parsed.variables.map((v: Record<string, string>) => ({
              name: v.name || '',
              exampleValue: v.exampleValue || '',
              dataType: v.dataType || '',
              researchMethod: v.researchMethod || '',
              format: v.format || '',
            }));
          }
        } catch (parseError) {
          console.error('Failed to parse Claude response as JSON:', parseError);
          // Fallback: create basic variable definitions
          analyzedVariables = processableVariableNames.map(name => ({
            name,
            exampleValue: '',
            dataType: `Data for {{${name}}}`,
            researchMethod: 'Research from prospect company website and context',
            format: 'Text matching the email context',
          }));
        }
      }
    }
    
    // Also create entries for all variables (including excluded) for the preview
    const allAnalyzedVariables: CampaignVariable[] = allVariableNames.map(name => {
      const analyzed = analyzedVariables.find(v => v.name.toLowerCase() === name.toLowerCase());
      if (analyzed) return analyzed;
      return {
        name,
        exampleValue: '',
        dataType: `Data for {{${name}}}`,
        researchMethod: 'Typically available in prospect data',
        format: 'Standard text',
      };
    });
    
    return NextResponse.json({
      emailWithVars: withVars,
      emailWithoutVars: withoutVars,
      allVariables: allVariableNames,
      analyzedVariables: allAnalyzedVariables,
      excludedVariables: excludedVariableNames,
      processableVariables: analyzedVariables,
      processableVariableNames,
    });
    
  } catch (error) {
    console.error('Analyze copy error:', error);
    
    if (error instanceof Error) {
      if (error.message.includes('API key') || error.message.includes('authentication') || error.message.includes('401')) {
        return NextResponse.json(
          { error: 'API key issue. Please check your Anthropic API key configuration.' },
          { status: 500 }
        );
      }
    }
    
    return NextResponse.json(
      { error: 'Failed to analyze email copy. Please try again.' },
      { status: 500 }
    );
  }
}

