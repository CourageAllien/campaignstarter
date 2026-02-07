import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { BulkProspect, BULK_CSV_COLUMNS } from '@/lib/types';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const jobId = searchParams.get('jobId');
    
    if (!jobId) {
      return NextResponse.json(
        { error: 'Missing jobId parameter' },
        { status: 400 }
      );
    }
    
    const { data: job, error: fetchError } = await supabase
      .from('bulk_jobs')
      .select('prospects_data, status')
      .eq('id', jobId)
      .single();
    
    if (fetchError || !job) {
      return NextResponse.json(
        { error: 'Job not found' },
        { status: 404 }
      );
    }
    
    // Parse prospects
    let prospects: BulkProspect[];
    try {
      prospects = typeof job.prospects_data === 'string' 
        ? JSON.parse(job.prospects_data) 
        : job.prospects_data;
    } catch {
      return NextResponse.json(
        { error: 'Invalid job data' },
        { status: 500 }
      );
    }
    
    // Generate CSV with 3 email body columns + 3 subject line columns
    const csvContent = generateBackofficeCSV(prospects);
    
    // Return as downloadable file
    return new NextResponse(csvContent, {
      headers: {
        'Content-Type': 'text/csv',
        'Content-Disposition': `attachment; filename="backoffice-bulk-${jobId.slice(0, 8)}.csv"`,
      },
    });
    
  } catch (error) {
    console.error('Backoffice download error:', error);
    return NextResponse.json(
      { error: 'Failed to generate download' },
      { status: 500 }
    );
  }
}

function generateBackofficeCSV(prospects: BulkProspect[]): string {
  const headers = [
    ...BULK_CSV_COLUMNS.required,
    ...BULK_CSV_COLUMNS.optional,
    'Target Prospect Generated Email Copy 1',
    'Target Prospect Generated Email Copy 2',
    'Target Prospect Generated Email Copy 3',
    'Target Prospect Generated Subject Line 1',
    'Target Prospect Generated Subject Line 2',
    'Target Prospect Generated Subject Line 3',
  ];
  
  const escapeCSV = (value: string | undefined): string => {
    if (!value) return '';
    if (value.includes(',') || value.includes('"') || value.includes('\n')) {
      return `"${value.replace(/"/g, '""')}"`;
    }
    return value;
  };
  
  const headerRow = headers.map(escapeCSV).join(',');
  
  const dataRows = prospects.map(prospect => {
    const values = [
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
      prospect.generatedEmail1 || '',
      prospect.generatedEmail2 || '',
      prospect.generatedEmail3 || '',
      prospect.generatedSubject1 || '',
      prospect.generatedSubject2 || '',
      prospect.generatedSubject3 || '',
    ];
    return values.map(escapeCSV).join(',');
  });
  
  return [headerRow, ...dataRows].join('\n');
}

