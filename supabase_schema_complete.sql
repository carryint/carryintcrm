-- ==============================================================================
-- Carryint CRM & Invoicing System - Complete Unified Database & Storage Schema
-- ==============================================================================
-- This SQL script creates all required tables, security policies (RLS), and 
-- Supabase Cloud Storage bucket configuration for all latest features:
--  1. quotations (Quotations Management & Proposals)
--  2. monthly_closings (Monthly Sales Closing & Attribution Audit)
--  3. ledgers, journal_entries, fixed_assets (Accountant Ledgers & Journal Entries)
--  4. carryint_storage (Supabase Storage Bucket for Company Seal, Logo & PDFs)
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. QUOTATIONS TABLE
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.quotations (
  id TEXT PRIMARY KEY,
  "quotationNumber" TEXT NOT NULL,
  date TEXT NOT NULL,
  "validityDate" TEXT NOT NULL,
  "customerCategory" TEXT NOT NULL DEFAULT 'COMMERCIAL',
  "customerId" TEXT,
  "customerName" TEXT NOT NULL,
  "customerAddress" TEXT,
  "customerContact" TEXT,
  "customerEmail" TEXT,
  "customerVat" TEXT,
  "pickupAddress" TEXT,
  "deliveryAddress" TEXT,
  "originCountry" TEXT,
  "destinationCountry" TEXT,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  subtotal NUMERIC NOT NULL DEFAULT 0,
  "vatAmount" NUMERIC NOT NULL DEFAULT 0,
  "totalAmount" NUMERIC NOT NULL DEFAULT 0,
  "notesAndTerms" TEXT,
  "includeSeal" BOOLEAN DEFAULT false,
  status TEXT NOT NULL DEFAULT 'DRAFT',
  "createdBy" TEXT,
  "createdByName" TEXT,
  "createdAt" TEXT,
  "updatedAt" TEXT,
  "updatedBy" TEXT,
  "updatedByName" TEXT,
  "auditLogs" JSONB DEFAULT '[]'::jsonb
);

ALTER TABLE public.quotations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow all access to quotations" ON public.quotations;
CREATE POLICY "Allow all access to quotations" ON public.quotations FOR ALL USING (true) WITH CHECK (true);

-- ------------------------------------------------------------------------------
-- 2. MONTHLY SALES CLOSINGS TABLE
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.monthly_closings (
  id TEXT PRIMARY KEY,
  month TEXT NOT NULL UNIQUE,
  "monthName" TEXT NOT NULL,
  "startDate" TEXT NOT NULL,
  "cutoffDate" TEXT NOT NULL,
  "closedAt" TEXT NOT NULL,
  "closedBy" TEXT,
  "closedByName" TEXT,
  "updatedAt" TEXT,
  "updatedBy" TEXT,
  "updatedByName" TEXT,
  "totalRevenue" NUMERIC NOT NULL DEFAULT 0,
  "grossProfit" NUMERIC NOT NULL DEFAULT 0,
  "vendorPayments" NUMERIC NOT NULL DEFAULT 0,
  "commissionPayments" NUMERIC NOT NULL DEFAULT 0,
  "companyExpenses" NUMERIC NOT NULL DEFAULT 0,
  "netProfit" NUMERIC NOT NULL DEFAULT 0,
  "closingBalance" NUMERIC NOT NULL DEFAULT 0,
  notes TEXT DEFAULT '',
  "isClosed" BOOLEAN DEFAULT true,
  "includedInvoiceIds" JSONB DEFAULT '[]'::jsonb
);

ALTER TABLE public.monthly_closings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow all access to monthly_closings" ON public.monthly_closings;
CREATE POLICY "Allow all access to monthly_closings" ON public.monthly_closings FOR ALL USING (true) WITH CHECK (true);

-- ------------------------------------------------------------------------------
-- 3. ACCOUNTING LEDGERS, JOURNAL ENTRIES & FIXED ASSETS
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ledgers (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  type TEXT NOT NULL,
  "openingBalance" NUMERIC NOT NULL DEFAULT 0,
  "currentBalance" NUMERIC NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'AED',
  description TEXT,
  "createdAt" TEXT NOT NULL
);

ALTER TABLE public.ledgers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow all access to ledgers" ON public.ledgers;
CREATE POLICY "Allow all access to ledgers" ON public.ledgers FOR ALL USING (true) WITH CHECK (true);

CREATE TABLE IF NOT EXISTS public.journal_entries (
  id TEXT PRIMARY KEY,
  "entryNumber" TEXT NOT NULL,
  date TEXT NOT NULL,
  reference TEXT,
  memo TEXT,
  lines JSONB NOT NULL DEFAULT '[]'::jsonb,
  "totalDebit" NUMERIC NOT NULL DEFAULT 0,
  "totalCredit" NUMERIC NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'POSTED',
  "createdBy" TEXT,
  "createdByName" TEXT,
  "approvedBy" TEXT,
  "createdAt" TEXT NOT NULL
);

ALTER TABLE public.journal_entries ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow all access to journal_entries" ON public.journal_entries;
CREATE POLICY "Allow all access to journal_entries" ON public.journal_entries FOR ALL USING (true) WITH CHECK (true);

CREATE TABLE IF NOT EXISTS public.fixed_assets (
  id TEXT PRIMARY KEY,
  "assetCode" TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  "purchaseDate" TEXT NOT NULL,
  "purchasePrice" NUMERIC NOT NULL DEFAULT 0,
  "salvageValue" NUMERIC NOT NULL DEFAULT 0,
  "usefulLifeYears" NUMERIC NOT NULL DEFAULT 3,
  "depreciationMethod" TEXT NOT NULL DEFAULT 'STRAIGHT_LINE',
  "accumulatedDepreciation" NUMERIC NOT NULL DEFAULT 0,
  "netBookValue" NUMERIC NOT NULL DEFAULT 0,
  location TEXT,
  "assignedTo" TEXT
);

ALTER TABLE public.fixed_assets ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow all access to fixed_assets" ON public.fixed_assets;
CREATE POLICY "Allow all access to fixed_assets" ON public.fixed_assets FOR ALL USING (true) WITH CHECK (true);

-- ------------------------------------------------------------------------------
-- 4. SUPABASE STORAGE BUCKET FOR ASSETS (SEAL, LOGO, STATEMENTS & DOCUMENTS)
-- ------------------------------------------------------------------------------
-- Create public storage bucket carryint_storage if it does not already exist
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'carryint_storage',
  'carryint_storage',
  true,
  20971520, -- 20 MB limit
  ARRAY['image/png', 'image/jpeg', 'image/svg+xml', 'image/webp', 'application/pdf']
)
ON CONFLICT (id) DO UPDATE SET public = true;

-- Public Storage Access Policies
DROP POLICY IF EXISTS "Allow public read access on carryint_storage" ON storage.objects;
CREATE POLICY "Allow public read access on carryint_storage"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'carryint_storage');

DROP POLICY IF EXISTS "Allow public insert on carryint_storage" ON storage.objects;
CREATE POLICY "Allow public insert on carryint_storage"
  ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'carryint_storage');

DROP POLICY IF EXISTS "Allow public update on carryint_storage" ON storage.objects;
CREATE POLICY "Allow public update on carryint_storage"
  ON storage.objects FOR UPDATE
  USING (bucket_id = 'carryint_storage');

DROP POLICY IF EXISTS "Allow public delete on carryint_storage" ON storage.objects;
CREATE POLICY "Allow public delete on carryint_storage"
  ON storage.objects FOR DELETE
  USING (bucket_id = 'carryint_storage');

-- ------------------------------------------------------------------------------
-- 5. ENQUIRIES, OUTLOOK THREADING & REPRESENTATIVE SIGNATURES
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.enquiries (
  id TEXT PRIMARY KEY,
  "enquiryNumber" TEXT NOT NULL,
  "pickupAddress" TEXT NOT NULL,
  "deliveryAddress" TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT DEFAULT '',
  "serviceType" TEXT NOT NULL,
  "termsAccepted" BOOLEAN NOT NULL DEFAULT true,
  "termsAcceptedAt" TEXT NOT NULL,
  "termsUrl" TEXT DEFAULT 'https://carryint.com/terms-of-use/',
  source TEXT NOT NULL DEFAULT 'WORDPRESS_WEB_FORM',
  status TEXT NOT NULL DEFAULT 'NEW',
  "assignedToUserId" TEXT,
  "assignedToName" TEXT,
  "linkedQuotationId" TEXT,
  "linkedQuotationNumber" TEXT,
  notes TEXT DEFAULT '',
  "threadSubject" TEXT NOT NULL,
  "threadRootMessageId" TEXT,
  "threadLastMessageId" TEXT,
  "threadConversationId" TEXT,
  "threadReferences" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "emailLogs" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "createdAt" TEXT NOT NULL,
  "updatedAt" TEXT
);

CREATE INDEX IF NOT EXISTS idx_enquiries_created_at_desc ON public.enquiries ("createdAt" DESC);
ALTER TABLE public.enquiries ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow all access to enquiries" ON public.enquiries;
CREATE POLICY "Allow all access to enquiries" ON public.enquiries FOR ALL USING (true) WITH CHECK (true);

CREATE TABLE IF NOT EXISTS public.representative_signatures (
  "userId" TEXT PRIMARY KEY,
  "userName" TEXT NOT NULL,
  "outlookEmail" TEXT NOT NULL,
  "jobTitle" TEXT DEFAULT '',
  department TEXT DEFAULT 'Sales & Logistics',
  phone TEXT DEFAULT '',
  whatsapp TEXT DEFAULT '',
  website TEXT DEFAULT 'https://carryint.com',
  "customNote" TEXT DEFAULT '',
  "customHtml" TEXT DEFAULT '',
  "includeCompanyLogo" BOOLEAN NOT NULL DEFAULT true,
  enabled BOOLEAN NOT NULL DEFAULT true,
  "updatedAt" TEXT NOT NULL
);

ALTER TABLE public.representative_signatures ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow all access to representative_signatures" ON public.representative_signatures;
CREATE POLICY "Allow all access to representative_signatures" ON public.representative_signatures FOR ALL USING (true) WITH CHECK (true);

CREATE TABLE IF NOT EXISTS public.enquiry_automation_settings (
  id TEXT PRIMARY KEY DEFAULT 'default',
  "companyInboxEmail" TEXT NOT NULL DEFAULT 'info@carryint.com',
  "termsUrl" TEXT NOT NULL DEFAULT 'https://carryint.com/terms-of-use/',
  "supabaseEdgeFunctionUrl" TEXT NOT NULL DEFAULT 'https://beqyvmcizjlcmkpqdkio.supabase.co/functions/v1/enquiry-intake',
  "replyEdgeFunctionUrl" TEXT NOT NULL DEFAULT 'https://beqyvmcizjlcmkpqdkio.supabase.co/functions/v1/enquiry-outlook-reply',
  "autoConfirmCustomer" BOOLEAN NOT NULL DEFAULT true,
  "autoNotifyCompany" BOOLEAN NOT NULL DEFAULT true,
  "connectedThreadMode" TEXT NOT NULL DEFAULT 'SINGLE_CC_THREAD',
  "allowedOrigins" TEXT NOT NULL DEFAULT 'https://carryint.com, https://www.carryint.com',
  "confirmationSubjectTemplate" TEXT NOT NULL DEFAULT 'Quote Enquiry Received [{{enquiryNumber}}] - {{serviceType}}',
  "confirmationMessageIntro" TEXT NOT NULL DEFAULT 'We have successfully received your shipping enquiry! Our logistics team will review your route details and contact you within 24 hours (during the next working hours) on this same email thread with your personalized quotation.',
  "addressAutocompleteMode" TEXT NOT NULL DEFAULT 'GOOGLE_WITH_FALLBACK',
  "googleMapsApiKey" TEXT DEFAULT '',
  "updatedAt" TEXT
);

ALTER TABLE public.enquiry_automation_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow all access to enquiry_automation_settings" ON public.enquiry_automation_settings;
CREATE POLICY "Allow all access to enquiry_automation_settings" ON public.enquiry_automation_settings FOR ALL USING (true) WITH CHECK (true);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'enquiries'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.enquiries;
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 6. VERIFICATION QUERY (Run this to verify all tables and storage)
-- ------------------------------------------------------------------------------
SELECT 'quotations' AS entity, count(*) FROM public.quotations
UNION ALL
SELECT 'enquiries', count(*) FROM public.enquiries
UNION ALL
SELECT 'representative_signatures', count(*) FROM public.representative_signatures
UNION ALL
SELECT 'monthly_closings', count(*) FROM public.monthly_closings
UNION ALL
SELECT 'ledgers', count(*) FROM public.ledgers
UNION ALL
SELECT 'journal_entries', count(*) FROM public.journal_entries
UNION ALL
SELECT 'fixed_assets', count(*) FROM public.fixed_assets
UNION ALL
SELECT 'invoices', count(*) FROM public.invoices
UNION ALL
SELECT 'customers', count(*) FROM public.customers;
