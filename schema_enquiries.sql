-- ==============================================================================
-- Carryint CRM - Enquiries, Connected Outlook Threading & Representative Signatures
-- ==============================================================================
-- Run this SQL script in your Supabase SQL Editor to enable:
--   1. public.enquiries                  (Website enquiries projected live to CRM)
--   2. public.representative_signatures  (Per-sales-rep Outlook email signatures)
--   3. public.enquiry_automation_settings (Non-secret automation & form settings)
--   4. Supabase Realtime broadcast on public.enquiries (new leads appear on top live)
-- ==============================================================================

-- 1. ENQUIRIES TABLE
CREATE TABLE IF NOT EXISTS public.enquiries (
  id TEXT PRIMARY KEY,
  "enquiryNumber" TEXT NOT NULL,
  "pickupAddress" TEXT NOT NULL,
  "deliveryAddress" TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT DEFAULT '',
  "serviceType" TEXT NOT NULL,
  "approximateWeight" TEXT DEFAULT '',
  "numberOfBoxes" TEXT DEFAULT '',
  "formName" TEXT DEFAULT '',
  "formLayout" TEXT DEFAULT 'vertical',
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

CREATE INDEX IF NOT EXISTS idx_enquiries_created_at_desc
  ON public.enquiries ("createdAt" DESC);

CREATE INDEX IF NOT EXISTS idx_enquiries_status
  ON public.enquiries (status);

CREATE INDEX IF NOT EXISTS idx_enquiries_email
  ON public.enquiries (email);

ALTER TABLE public.enquiries ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow all access to enquiries" ON public.enquiries;
CREATE POLICY "Allow all access to enquiries"
  ON public.enquiries FOR ALL
  USING (true)
  WITH CHECK (true);

-- 2. REPRESENTATIVE EMAIL SIGNATURES TABLE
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
CREATE POLICY "Allow all access to representative_signatures"
  ON public.representative_signatures FOR ALL
  USING (true)
  WITH CHECK (true);

-- 3. ENQUIRY AUTOMATION SETTINGS TABLE (Non-secret config only; Azure secrets live in Supabase Secrets)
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
CREATE POLICY "Allow all access to enquiry_automation_settings"
  ON public.enquiry_automation_settings FOR ALL
  USING (true)
  WITH CHECK (true);

-- 3B. NAMED WEBSITE FORMS (Horizontal & Vertical WordPress Form Generator)
CREATE TABLE IF NOT EXISTS public.website_forms (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  layout TEXT NOT NULL DEFAULT 'horizontal',
  "defaultService" TEXT DEFAULT '',
  "embedFormat" TEXT NOT NULL DEFAULT 'iframe',
  "widthPx" INTEGER DEFAULT 1120,
  "heightPx" INTEGER DEFAULT 230,
  "fullWidth" BOOLEAN DEFAULT false,
  "sizePreset" TEXT DEFAULT 'standard',
  "createdBy" TEXT DEFAULT '',
  "createdAt" TEXT NOT NULL,
  "updatedAt" TEXT
);

CREATE INDEX IF NOT EXISTS idx_website_forms_created_at_desc
  ON public.website_forms ("createdAt" DESC);

ALTER TABLE public.website_forms ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow all access to website_forms" ON public.website_forms;
CREATE POLICY "Allow all access to website_forms"
  ON public.website_forms FOR ALL
  USING (true)
  WITH CHECK (true);

-- 4. ENABLE SUPABASE REALTIME FOR LIVE ENQUIRIES INBOX
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'enquiries'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.enquiries;
  END IF;
END $$;
