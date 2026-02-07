import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { BulkProspect } from '@/lib/types';

// Estimated time per prospect in seconds (scrape + 5 email generation)
const SECONDS_PER_PROSPECT = 6;

// Hardcoded sender info for Courage Alison
const HARDCODED_SENDER = {
  url: 'couragealisonai.com',
  companyName: 'Courage Alison AI',
  description: 'Solo AI Back Office Manager who embeds part-time with founders and small teams. Builds and manages custom AI systems that run back office operations — so the team can focus on their actual work.',
  keyPoints: [
    'AI-powered back office automation',
    'Client onboarding workflows',
    'Invoicing and billing automation',
    'Internal reporting dashboards',
    'Document generation systems',
    'Compliance and regulatory workflows',
    'Knowledge management systems',
  ],
  businessType: 'AI back office management',
  caseStudies: [],
  testimonials: [],
};

const HARDCODED_WHAT_WE_DO = 'I build and manage custom AI systems that run back office operations for founders and small teams — from client onboarding and invoicing to reporting, compliance docs, and knowledge management — so you can focus on your actual work instead of admin.';

const HARDCODED_INTENT = 'Pitch AI-powered back office automation to help them eliminate manual operational work (onboarding, invoicing, reporting, compliance, coordination) so their team can focus on delivering their core service.';

export async function POST(request: Request) {
  try {
    // Check if Supabase is configured
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
      return NextResponse.json(
        { error: 'Supabase environment variables not configured. Please add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.' },
        { status: 500 }
      );
    }
    
    const formData = await request.formData();
    
    const prospectsJson = formData.get('prospects') as string;
    const attachedFile = formData.get('attachedFile') as File | null;
    
    // Validate required fields (only prospects needed)
    if (!prospectsJson) {
      return NextResponse.json(
        { error: 'Missing prospects data' },
        { status: 400 }
      );
    }
    
    // Parse prospects
    let prospects: BulkProspect[];
    try {
      prospects = JSON.parse(prospectsJson);
    } catch {
      return NextResponse.json(
        { error: 'Invalid prospects data' },
        { status: 400 }
      );
    }
    
    // Validate prospect count (max 1000 for backoffice)
    if (prospects.length === 0) {
      return NextResponse.json(
        { error: 'No prospects provided' },
        { status: 400 }
      );
    }
    
    if (prospects.length > 1000) {
      return NextResponse.json(
        { error: 'Maximum 1,000 prospects allowed for back office bulk upload' },
        { status: 400 }
      );
    }
    
    // Extract attached file content if provided
    let attachedFileContent = '';
    if (attachedFile) {
      try {
        const fileBuffer = await attachedFile.arrayBuffer();
        const fileName = attachedFile.name.toLowerCase();
        
        if (fileName.endsWith('.txt') || fileName.endsWith('.md') || fileName.endsWith('.csv')) {
          attachedFileContent = new TextDecoder().decode(fileBuffer);
        } else if (fileName.endsWith('.pdf')) {
          attachedFileContent = extractTextFromPDF(fileBuffer);
        } else if (fileName.endsWith('.doc') || fileName.endsWith('.docx')) {
          attachedFileContent = extractTextFromDoc(fileBuffer);
        } else {
          attachedFileContent = new TextDecoder().decode(fileBuffer);
        }
      } catch (e) {
        console.error('Error extracting file content:', e);
      }
    }
    
    // Calculate estimated time
    const estimatedSeconds = prospects.length * SECONDS_PER_PROSPECT;
    const estimatedMinutes = Math.ceil(estimatedSeconds / 60);
    
    // Prepare job data with hardcoded sender info
    const jobMetadata = {
      senderData: HARDCODED_SENDER,
      transformedWhatWeDo: HARDCODED_WHAT_WE_DO,
      estimatedSeconds,
      isBackoffice: true,
    };
    
    // Create job in Supabase with status 'pending'
    const { data: job, error: dbError } = await supabase
      .from('bulk_jobs')
      .insert({
        status: 'pending',
        total_prospects: prospects.length,
        processed_count: 0,
        success_count: 0,
        failed_count: 0,
        sender_url: HARDCODED_SENDER.url,
        sender_what_we_do: JSON.stringify(jobMetadata),
        sender_intent: HARDCODED_INTENT,
        style_slug: 'backoffice-courage',
        attached_file_content: attachedFileContent.slice(0, 10000),
        prospects_data: JSON.stringify(prospects),
      })
      .select()
      .single();
    
    if (dbError) {
      console.error('Database error:', dbError);
      return NextResponse.json(
        { error: `Database error: ${dbError.message || dbError.code || 'Unknown error'}. Hint: ${dbError.hint || 'Check if bulk_jobs table exists.'}` },
        { status: 500 }
      );
    }
    
    return NextResponse.json({
      jobId: job.id,
      status: 'pending',
      totalProspects: prospects.length,
      estimatedMinutes,
      estimatedSeconds,
      message: `Job created. Estimated time: ${formatTime(estimatedSeconds)}`,
    });
    
  } catch (error) {
    console.error('Start backoffice bulk job error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to start backoffice bulk job' },
      { status: 500 }
    );
  }
}

function formatTime(seconds: number): string {
  if (seconds < 60) {
    return `${seconds} seconds`;
  } else if (seconds < 3600) {
    const mins = Math.ceil(seconds / 60);
    return `${mins} minute${mins > 1 ? 's' : ''}`;
  } else {
    const hours = Math.floor(seconds / 3600);
    const mins = Math.ceil((seconds % 3600) / 60);
    return `${hours} hour${hours > 1 ? 's' : ''} ${mins} minute${mins > 1 ? 's' : ''}`;
  }
}

// Simple text extraction helpers
function extractTextFromPDF(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  
  const textMatches = text.match(/\(([^)]+)\)/g) || [];
  const extractedText = textMatches
    .map(m => m.slice(1, -1))
    .filter(t => t.length > 2 && !/^[\\\/\d\s]+$/.test(t))
    .join(' ');
  
  return extractedText.length > 50 ? extractedText.slice(0, 5000) : '';
}

function extractTextFromDoc(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  
  const textMatches = text.match(/<w:t[^>]*>([^<]+)<\/w:t>/g) || [];
  const extractedText = textMatches
    .map(m => m.replace(/<[^>]+>/g, ''))
    .join(' ');
  
  return extractedText.length > 50 ? extractedText.slice(0, 5000) : '';
}
