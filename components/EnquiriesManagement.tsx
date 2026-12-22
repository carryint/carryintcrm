import React, { useState, useMemo } from 'react';
import {
  Inbox,
  Sparkles,
  PenTool,
  Send,
  Copy,
  Check,
  Download,
  ExternalLink,
  Mail,
  Phone,
  MapPin,
  Package,
  Clock,
  ShieldCheck,
  RefreshCw,
  Plus,
  Trash2,
  X,
  FileCheck,
  AlertCircle,
  CheckCircle2,
  Code2,
  Eye,
  Link2,
  User as UserIcon,
  Save,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import {
  CompanyInfo,
  Enquiry,
  EnquiryAutomationConfig,
  EnquiryEmailLog,
  EnquiryServiceType,
  EnquiryStatus,
  Quotation,
  RepresentativeSignature,
  User,
  WebsiteFormConfig,
  WebsiteFormLayout,
  WebsiteFormSizePreset,
} from '../types';
import {
  AddressSuggestion,
  BackendHealthStatus,
  DEFAULT_COMPANY_INBOX,
  DEFAULT_TERMS_URL,
  ENQUIRY_SERVICE_OPTIONS,
  buildDefaultSignature,
  buildHostedQuoteFormUrl,
  buildQuoteEmailHtml,
  buildThreadSubject,
  checkEnquiryBackendHealth,
  generateEnquiryNumber,
  generateWordPressEnquiryFormHtml,
  generateWordPressIframeEmbedHtml,
  getRecommendedFormDimensions,
  renderSignatureHtml,
  searchAddressSuggestionsFree,
  sendThreadedOutlookReply,
  sortEnquiriesNewestFirst,
} from '../enquiryService';
import { formatCurrency, generateId } from '../utils';

interface EnquiriesManagementProps {
  enquiries: Enquiry[];
  quotations: Quotation[];
  users: User[];
  currentUser: User | null;
  companyInfo: CompanyInfo;
  signatures: RepresentativeSignature[];
  automationConfig: EnquiryAutomationConfig;
  searchQuery?: string;
  onAddEnquiry: (enquiry: Enquiry) => void;
  onUpdateEnquiry: (enquiry: Enquiry) => void;
  onDeleteEnquiry: (id: string) => void;
  onSaveSignature: (sig: RepresentativeSignature) => void;
  onSaveAutomationConfig: (cfg: EnquiryAutomationConfig) => void;
  websiteForms?: WebsiteFormConfig[];
  onSaveWebsiteForm?: (formCfg: WebsiteFormConfig) => void;
  onDeleteWebsiteForm?: (id: string) => void;
  onCreateQuotationFromEnquiry: (enquiry: Enquiry) => void;
  onRefreshEnquiries?: () => void;
}

type EnquiriesSubTab = 'inbox' | 'automation' | 'signatures';

const STATUS_BADGES: Record<EnquiryStatus, string> = {
  NEW: 'bg-orange-100 text-orange-800 border-orange-300',
  IN_PROGRESS: 'bg-blue-100 text-blue-800 border-blue-300',
  QUOTED: 'bg-purple-100 text-purple-800 border-purple-300',
  WON: 'bg-emerald-100 text-emerald-800 border-emerald-300',
  CLOSED: 'bg-gray-100 text-gray-700 border-gray-300',
};

const SERVICE_BADGES: Record<EnquiryServiceType, string> = {
  'Air Cargo': 'bg-sky-50 text-sky-700 border-sky-200',
  'Sea Cargo': 'bg-indigo-50 text-indigo-700 border-indigo-200',
  'Home Moving': 'bg-amber-50 text-amber-800 border-amber-200',
  'Baggage Shipping': 'bg-teal-50 text-teal-700 border-teal-200',
};

const EnquiriesManagement: React.FC<EnquiriesManagementProps> = ({
  enquiries,
  quotations,
  users,
  currentUser,
  companyInfo,
  signatures,
  automationConfig,
  searchQuery = '',
  onAddEnquiry,
  onUpdateEnquiry,
  onDeleteEnquiry,
  onSaveSignature,
  onSaveAutomationConfig,
  websiteForms = [],
  onSaveWebsiteForm,
  onDeleteWebsiteForm,
  onCreateQuotationFromEnquiry,
  onRefreshEnquiries,
}) => {
  const [subTab, setSubTab] = useState<EnquiriesSubTab>('inbox');
  const [statusFilter, setStatusFilter] = useState<'ALL' | EnquiryStatus>('ALL');
  const [serviceFilter, setServiceFilter] = useState<'ALL' | EnquiryServiceType>('ALL');
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Manual / Test Enquiry modal state
  const [showAddModal, setShowAddModal] = useState(false);
  const [testForm, setTestForm] = useState({
    pickupAddress: '',
    deliveryAddress: '',
    email: '',
    phone: '',
    serviceType: 'Air Cargo' as EnquiryServiceType,
    approximateWeight: '',
    numberOfBoxes: '',
    termsAccepted: true,
    useLiveWebhook: false,
  });
  const [isSubmittingTest, setIsSubmittingTest] = useState(false);
  const [testFeedback, setTestFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  // Threaded Outlook Quote Reply Composer state
  const [activeReplyEnquiry, setActiveReplyEnquiry] = useState<Enquiry | null>(null);
  const [selectedSenderUserId, setSelectedSenderUserId] = useState<string>(
    currentUser?.id || users[0]?.id || ''
  );
  const [customFromEmail, setCustomFromEmail] = useState<string>('');
  const [extraCc, setExtraCc] = useState<string>('');
  const [replySubject, setReplySubject] = useState<string>('');
  const [replyMessage, setReplyMessage] = useState<string>('');
  const [selectedQuotationId, setSelectedQuotationId] = useState<string>('');
  const [isSendingReply, setIsSendingReply] = useState(false);
  const [replyResult, setReplyResult] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
    needsSetup?: boolean;
  } | null>(null);

  // Automation tab state
  const [configDraft, setConfigDraft] = useState<EnquiryAutomationConfig>(automationConfig);
  const [configSavedNotice, setConfigSavedNotice] = useState(false);
  const [wpViewMode, setWpViewMode] = useState<'code' | 'preview'>('code');
  const [embedFormat, setEmbedFormat] = useState<'iframe' | 'inline'>('iframe');
  const [copiedHtml, setCopiedHtml] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);
  const [showSetupSteps, setShowSetupSteps] = useState(false);
  const [healthStatus, setHealthStatus] = useState<BackendHealthStatus | null>(null);
  const [isCheckingHealth, setIsCheckingHealth] = useState(false);

  // Custom Page Form Generator (Horizontal & Vertical Named Forms + Custom Size Controls)
  const [genFormName, setGenFormName] = useState('');
  const [genFormLayout, setGenFormLayout] = useState<WebsiteFormLayout>('horizontal');
  const [genDefaultService, setGenDefaultService] = useState<'' | EnquiryServiceType>('');
  const [genEmbedFormat, setGenEmbedFormat] = useState<'iframe' | 'inline'>('iframe');
  const [genSizePreset, setGenSizePreset] = useState<WebsiteFormSizePreset>('standard');
  const [genWidthPx, setGenWidthPx] = useState<number>(1120);
  const [genHeightPx, setGenHeightPx] = useState<number>(230);
  const [genFullWidth, setGenFullWidth] = useState<boolean>(false);
  const [genError, setGenError] = useState('');
  const [activeGeneratedForm, setActiveGeneratedForm] = useState<WebsiteFormConfig | null>(null);
  const [genOutputTab, setGenOutputTab] = useState<'code' | 'preview'>('code');
  const [copiedGenHtml, setCopiedGenHtml] = useState(false);

  const handleChangeGenLayout = (nextLayout: WebsiteFormLayout) => {
    setGenFormLayout(nextLayout);
    const rec = getRecommendedFormDimensions(nextLayout, genSizePreset);
    setGenWidthPx(rec.widthPx);
    setGenHeightPx(rec.heightPx);
  };

  const handleChangeGenScale = (nextScale: WebsiteFormSizePreset) => {
    setGenSizePreset(nextScale);
    const rec = getRecommendedFormDimensions(genFormLayout, nextScale);
    setGenWidthPx(rec.widthPx);
    setGenHeightPx(rec.heightPx);
  };

  const handleResetGenDimensions = () => {
    const rec = getRecommendedFormDimensions(genFormLayout, genSizePreset);
    setGenWidthPx(rec.widthPx);
    setGenHeightPx(rec.heightPx);
    setGenFullWidth(false);
  };

  const generatedCustomFormHtml = useMemo(() => {
    if (!activeGeneratedForm) return '';
    const opts = {
      layout: activeGeneratedForm.layout,
      formName: activeGeneratedForm.name,
      defaultService: (activeGeneratedForm.defaultService || '') as '' | EnquiryServiceType,
      widthPx: activeGeneratedForm.widthPx,
      heightPx: activeGeneratedForm.heightPx,
      fullWidth: activeGeneratedForm.fullWidth,
      sizePreset: activeGeneratedForm.sizePreset || 'standard',
    };
    return activeGeneratedForm.embedFormat === 'iframe'
      ? generateWordPressIframeEmbedHtml(opts)
      : generateWordPressEnquiryFormHtml(configDraft, opts);
  }, [activeGeneratedForm, configDraft]);

  const handleGenerateNamedForm = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = genFormName.trim();
    if (!trimmedName) {
      setGenError('Please enter a Form Name (e.g., Home Page Hero Banner, Air Cargo Page, Contact Page).');
      return;
    }
    setGenError('');
    const nowIso = new Date().toISOString();
    const existing = websiteForms.find(
      (f) => f.name.toLowerCase() === trimmedName.toLowerCase() && f.layout === genFormLayout
    );
    const formRecord: WebsiteFormConfig = {
      id: existing ? existing.id : generateId(),
      name: trimmedName,
      layout: genFormLayout,
      defaultService: genDefaultService,
      embedFormat: genEmbedFormat,
      widthPx: Math.max(320, Math.min(1800, Math.round(genWidthPx || 1120))),
      heightPx: Math.max(160, Math.min(900, Math.round(genHeightPx || 230))),
      fullWidth: genFullWidth,
      sizePreset: genSizePreset,
      createdBy: currentUser?.name || 'Admin',
      createdAt: existing ? existing.createdAt : nowIso,
      updatedAt: nowIso,
    };
    if (onSaveWebsiteForm) {
      onSaveWebsiteForm(formRecord);
    }
    setActiveGeneratedForm(formRecord);
    setGenOutputTab('code');
    setCopiedGenHtml(false);
  };

  const handleCopyGeneratedFormHtml = async () => {
    if (!generatedCustomFormHtml) return;
    try {
      await navigator.clipboard.writeText(generatedCustomFormHtml);
      setCopiedGenHtml(true);
      setTimeout(() => setCopiedGenHtml(false), 2500);
    } catch {
      alert('Copy failed — please select and copy the HTML snippet manually.');
    }
  };

  const handleDownloadGeneratedFormHtml = () => {
    if (!generatedCustomFormHtml || !activeGeneratedForm) return;
    const slug = activeGeneratedForm.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'quote-form';
    const blob = new Blob([generatedCustomFormHtml], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `carryint-${slug}-${activeGeneratedForm.layout}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleCopyEnquiriesSql = async () => {
    const sql = `-- Run in Supabase SQL Editor (creates Enquiries, Signatures & Automation tables)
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
END $$;`;
    try {
      await navigator.clipboard.writeText(sql);
      setCopiedSql(true);
      setTimeout(() => setCopiedSql(false), 3000);
    } catch {
      alert('Copy failed — open schema_enquiries.sql from the repository.');
    }
  };

  // Interactive visual preview state (for testing live postal code recommendations inside CRM)
  const [previewPickup, setPreviewPickup] = useState('');
  const [previewDelivery, setPreviewDelivery] = useState('');
  const [previewPickupResults, setPreviewPickupResults] = useState<AddressSuggestion[]>([]);
  const [previewDeliveryResults, setPreviewDeliveryResults] = useState<AddressSuggestion[]>([]);
  const previewTimerRef = React.useRef<number | null>(null);

  const runHealthCheck = React.useCallback(async () => {
    setIsCheckingHealth(true);
    const status = await checkEnquiryBackendHealth(configDraft);
    setHealthStatus(status);
    setIsCheckingHealth(false);
  }, [configDraft]);

  React.useEffect(() => {
    if (subTab === 'automation' && !healthStatus && !isCheckingHealth) {
      runHealthCheck();
    }
  }, [subTab, healthStatus, isCheckingHealth, runHealthCheck]);

  const handlePreviewAddressInput = (field: 'pickup' | 'delivery', value: string) => {
    if (field === 'pickup') setPreviewPickup(value);
    else setPreviewDelivery(value);

    if (previewTimerRef.current) window.clearTimeout(previewTimerRef.current);
    if (value.trim().length < 3 || configDraft.addressAutocompleteMode === 'OFF') {
      if (field === 'pickup') setPreviewPickupResults([]);
      else setPreviewDeliveryResults([]);
      return;
    }

    previewTimerRef.current = window.setTimeout(async () => {
      const results = await searchAddressSuggestionsFree(value);
      if (field === 'pickup') setPreviewPickupResults(results);
      else setPreviewDeliveryResults(results);
    }, 320);
  };

  // Signatures tab state
  const canManageAllSignatures =
    currentUser?.role === 'ADMIN' || currentUser?.role === 'MANAGER';
  const editableUsers = useMemo(() => {
    if (canManageAllSignatures) return users;
    return currentUser ? users.filter((u) => u.id === currentUser.id) : [];
  }, [canManageAllSignatures, users, currentUser]);

  const [selectedSigUserId, setSelectedSigUserId] = useState<string>(
    currentUser?.id || users[0]?.id || ''
  );

  const getSignatureForUser = (userId: string): RepresentativeSignature => {
    const existing = signatures.find((s) => s.userId === userId);
    if (existing) return existing;
    const foundUser = users.find((u) => u.id === userId) || currentUser;
    if (foundUser) return buildDefaultSignature(foundUser, companyInfo);
    return {
      userId,
      userName: 'Carryint Representative',
      outlookEmail: DEFAULT_COMPANY_INBOX,
      jobTitle: 'Logistics Consultant',
      department: 'Sales & Logistics',
      phone: companyInfo?.contact || '',
      whatsapp: '',
      website: companyInfo?.website || 'https://carryint.com',
      customNote: '',
      customHtml: '',
      includeCompanyLogo: true,
      enabled: true,
      updatedAt: new Date().toISOString(),
    };
  };

  const [sigDraft, setSigDraft] = useState<RepresentativeSignature>(() =>
    getSignatureForUser(currentUser?.id || users[0]?.id || '')
  );
  const [sigSavedNotice, setSigSavedNotice] = useState(false);

  const handleSelectSigUser = (uid: string) => {
    setSelectedSigUserId(uid);
    setSigDraft(getSignatureForUser(uid));
    setSigSavedNotice(false);
  };

  // Keep configDraft synced when prop updates
  React.useEffect(() => {
    setConfigDraft(automationConfig);
  }, [automationConfig]);

  // Sorted enquiries: ALWAYS newest on top
  const sortedEnquiries = useMemo(() => sortEnquiriesNewestFirst(enquiries), [enquiries]);

  const filteredEnquiries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sortedEnquiries.filter((e) => {
      if (statusFilter !== 'ALL' && e.status !== statusFilter) return false;
      if (serviceFilter !== 'ALL' && e.serviceType !== serviceFilter) return false;
      if (!q) return true;
      return (
        e.enquiryNumber.toLowerCase().includes(q) ||
        e.email.toLowerCase().includes(q) ||
        (e.phone || '').toLowerCase().includes(q) ||
        e.pickupAddress.toLowerCase().includes(q) ||
        e.deliveryAddress.toLowerCase().includes(q) ||
        e.serviceType.toLowerCase().includes(q)
      );
    });
  }, [sortedEnquiries, statusFilter, serviceFilter, searchQuery]);

  // KPI metrics
  const stats = useMemo(() => {
    const total = enquiries.length;
    const newCount = enquiries.filter((e) => e.status === 'NEW').length;
    const quotedCount = enquiries.filter((e) => e.status === 'QUOTED').length;
    const wonCount = enquiries.filter((e) => e.status === 'WON').length;
    return { total, newCount, quotedCount, wonCount };
  }, [enquiries]);

  // Generated WordPress HTML (Iframe recommended for WordPress.com & Elementor; Inline for self-hosted WP)
  const wordPressHtml = useMemo(
    () =>
      embedFormat === 'iframe'
        ? generateWordPressIframeEmbedHtml()
        : generateWordPressEnquiryFormHtml(configDraft),
    [embedFormat, configDraft]
  );

  // Open Threaded Outlook Quote Composer for an enquiry
  const openReplyComposer = (enquiry: Enquiry) => {
    const defaultRepId = currentUser?.id || users[0]?.id || '';
    const repSig = getSignatureForUser(defaultRepId);

    setActiveReplyEnquiry(enquiry);
    setSelectedSenderUserId(defaultRepId);
    setCustomFromEmail(repSig.outlookEmail || currentUser?.email || DEFAULT_COMPANY_INBOX);
    setExtraCc('');

    const baseSubject =
      enquiry.threadSubject ||
      buildThreadSubject(
        enquiry.enquiryNumber,
        enquiry.serviceType,
        automationConfig.confirmationSubjectTemplate
      );
    setReplySubject(/^re:/i.test(baseSubject) ? baseSubject : `Re: ${baseSubject}`);

    // Pre-select matching quotation if one exists
    const matchingQuote =
      quotations.find((q) => q.id === enquiry.linkedQuotationId) ||
      quotations.find(
        (q) =>
          q.customerEmail &&
          q.customerEmail.toLowerCase().trim() === enquiry.email.toLowerCase().trim()
      );
    setSelectedQuotationId(matchingQuote?.id || '');

    const cargoDetailParts = [
      enquiry.approximateWeight ? `Approx. Weight: ${enquiry.approximateWeight}` : '',
      enquiry.numberOfBoxes ? `No. of Boxes: ${enquiry.numberOfBoxes}` : '',
    ].filter(Boolean);
    const cargoLine = cargoDetailParts.length > 0 ? ` (${cargoDetailParts.join(', ')})` : '';

    setReplyMessage(
      `Dear Customer,\n\nThank you for your ${enquiry.serviceType} enquiry (${enquiry.enquiryNumber}) from ${enquiry.pickupAddress} to ${enquiry.deliveryAddress}${cargoLine}.\n\nPlease find our shipping quotation details below. Kindly let us know your preferred pickup date and any additional cargo details if you would like to confirm the booking.\n\nWe look forward to assisting you!`
    );
    setReplyResult(null);
  };

  const handleSenderRepChange = (uid: string) => {
    setSelectedSenderUserId(uid);
    const sig = getSignatureForUser(uid);
    setCustomFromEmail(sig.outlookEmail);
  };

  const activeSenderSignature = useMemo(() => {
    const base = getSignatureForUser(selectedSenderUserId);
    return {
      ...base,
      outlookEmail: customFromEmail || base.outlookEmail,
    };
  }, [selectedSenderUserId, customFromEmail, signatures, users, companyInfo]);

  const selectedQuotationObj = useMemo(
    () => quotations.find((q) => q.id === selectedQuotationId) || null,
    [quotations, selectedQuotationId]
  );

  const computedCcList = useMemo(() => {
    const companyInbox = (
      automationConfig.companyInboxEmail || DEFAULT_COMPANY_INBOX
    ).toLowerCase();
    const list = new Set<string>([companyInbox]);
    extraCc
      .split(/[,;\s]+/)
      .map((s) => s.trim().toLowerCase())
      .filter((s) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s))
      .forEach((s) => list.add(s));
    return Array.from(list);
  }, [automationConfig.companyInboxEmail, extraCc]);

  // Send threaded quote via Outlook Graph Edge Function
  const handleSendOutlookQuote = async () => {
    if (!activeReplyEnquiry) return;
    if (!customFromEmail.trim() || !replyMessage.trim()) {
      setReplyResult({
        type: 'error',
        text: 'Please verify the Representative Outlook Email and Quote Message before sending.',
      });
      return;
    }

    setIsSendingReply(true);
    setReplyResult(null);

    const htmlBody = buildQuoteEmailHtml({
      enquiry: activeReplyEnquiry,
      messageText: replyMessage,
      quotation: selectedQuotationObj,
      signature: activeSenderSignature,
      companyInfo,
      termsUrl: automationConfig.termsUrl,
    });

    const senderUser = users.find((u) => u.id === selectedSenderUserId) || currentUser;

    const result = await sendThreadedOutlookReply({
      replyEdgeFunctionUrl: automationConfig.replyEdgeFunctionUrl,
      enquiryId: activeReplyEnquiry.id,
      enquiryNumber: activeReplyEnquiry.enquiryNumber,
      fromEmail: customFromEmail.trim(),
      fromName: activeSenderSignature.userName || senderUser?.name || 'Carryint Sales',
      toEmail: activeReplyEnquiry.email,
      ccEmails: computedCcList,
      subject: replySubject,
      bodyHtml: htmlBody,
      bodyText: replyMessage,
      inReplyTo:
        activeReplyEnquiry.threadLastMessageId || activeReplyEnquiry.threadRootMessageId,
      references:
        activeReplyEnquiry.threadReferences && activeReplyEnquiry.threadReferences.length > 0
          ? activeReplyEnquiry.threadReferences
          : activeReplyEnquiry.threadRootMessageId
          ? [activeReplyEnquiry.threadRootMessageId]
          : [],
      conversationId: activeReplyEnquiry.threadConversationId,
      sentByUserId: senderUser?.id || currentUser?.id || 'system',
      sentByUserName: senderUser?.name || currentUser?.name || 'Sales Rep',
      quotationId: selectedQuotationObj?.id,
      quotationNumber: selectedQuotationObj?.quotationNumber,
    });

    setIsSendingReply(false);

    if (result.ok) {
      const newLog: EnquiryEmailLog = {
        id: generateId(),
        direction: 'OUTBOUND_QUOTE',
        fromEmail: customFromEmail.trim(),
        fromName: activeSenderSignature.userName,
        toEmail: activeReplyEnquiry.email,
        ccEmails: computedCcList,
        subject: replySubject,
        bodyPreview: replyMessage.slice(0, 220),
        messageId: result.messageId,
        inReplyTo:
          activeReplyEnquiry.threadLastMessageId || activeReplyEnquiry.threadRootMessageId,
        references: [
          ...(activeReplyEnquiry.threadReferences || []),
          ...(result.messageId ? [result.messageId] : []),
        ],
        conversationId: result.conversationId || activeReplyEnquiry.threadConversationId,
        sentAt: new Date().toISOString(),
        sentByUserId: senderUser?.id || currentUser?.id,
        sentByUserName: senderUser?.name || currentUser?.name,
        quotationNumber: selectedQuotationObj?.quotationNumber,
        deliveryStatus: 'SENT',
      };

      const updatedEnquiry: Enquiry = {
        ...activeReplyEnquiry,
        status: 'QUOTED',
        assignedToUserId: senderUser?.id || activeReplyEnquiry.assignedToUserId,
        assignedToName: senderUser?.name || activeReplyEnquiry.assignedToName,
        linkedQuotationId: selectedQuotationObj?.id || activeReplyEnquiry.linkedQuotationId,
        linkedQuotationNumber:
          selectedQuotationObj?.quotationNumber || activeReplyEnquiry.linkedQuotationNumber,
        threadLastMessageId: result.messageId || activeReplyEnquiry.threadLastMessageId,
        threadReferences: newLog.references,
        emailLogs: [...(activeReplyEnquiry.emailLogs || []), newLog],
        updatedAt: new Date().toISOString(),
      };

      onUpdateEnquiry(updatedEnquiry);
      setActiveReplyEnquiry(updatedEnquiry);
      setReplyResult({
        type: 'success',
        text: `Threaded quote sent via Outlook from ${customFromEmail.trim()} to ${activeReplyEnquiry.email} with ${computedCcList.join(', ')} in CC!`,
      });
    } else {
      setReplyResult({
        type: 'error',
        text: result.error || 'Could not send through Outlook Edge Function.',
        needsSetup: result.needsSetup,
      });
    }
  };

  // Fallback: Copy formatted quote + signature and open Outlook Web / Desktop compose with CC info@carryint.com
  const handleOpenInOutlookFallback = async (mode: 'desktop' | 'web') => {
    if (!activeReplyEnquiry) return;
    const htmlBody = buildQuoteEmailHtml({
      enquiry: activeReplyEnquiry,
      messageText: replyMessage,
      quotation: selectedQuotationObj,
      signature: activeSenderSignature,
      companyInfo,
      termsUrl: automationConfig.termsUrl,
    });

    const plainSignature = activeSenderSignature.enabled
      ? `\n\n--\n${activeSenderSignature.userName}\n${[
          activeSenderSignature.jobTitle,
          activeSenderSignature.department,
        ]
          .filter(Boolean)
          .join(' | ')}\n${companyInfo.name}\nEmail: ${activeSenderSignature.outlookEmail}${
          activeSenderSignature.phone ? ` | Tel: ${activeSenderSignature.phone}` : ''
        }\n${activeSenderSignature.website || 'https://carryint.com'}`
      : '';

    const quoteSummaryPlain = selectedQuotationObj
      ? `\n\nQuotation Ref: ${selectedQuotationObj.quotationNumber}\nTotal Quoted Price: ${formatCurrency(
          selectedQuotationObj.totalAmount
        )}\nValid Until: ${new Date(selectedQuotationObj.validityDate).toLocaleDateString()}`
      : '';

    const plainBody = `${replyMessage}${quoteSummaryPlain}${plainSignature}`;

    // Copy rich HTML + plain text to clipboard so rep can paste seamlessly into Outlook
    try {
      if (navigator.clipboard && typeof ClipboardItem !== 'undefined') {
        const htmlBlob = new Blob([htmlBody], { type: 'text/html' });
        const textBlob = new Blob([plainBody], { type: 'text/plain' });
        await navigator.clipboard.write([
          new ClipboardItem({ 'text/html': htmlBlob, 'text/plain': textBlob }),
        ]);
      } else {
        await navigator.clipboard.writeText(plainBody);
      }
    } catch {
      // Clipboard blocked in some contexts; mailto body still carries full text
    }

    const ccParam = computedCcList.join(',');
    if (mode === 'web') {
      const webUrl = `https://outlook.office.com/mail/deeplink/compose?to=${encodeURIComponent(
        activeReplyEnquiry.email
      )}&cc=${encodeURIComponent(ccParam)}&subject=${encodeURIComponent(
        replySubject
      )}&body=${encodeURIComponent(plainBody)}`;
      window.open(webUrl, '_blank', 'noopener,noreferrer');
    } else {
      const mailtoUrl = `mailto:${encodeURIComponent(
        activeReplyEnquiry.email
      )}?cc=${encodeURIComponent(ccParam)}&subject=${encodeURIComponent(
        replySubject
      )}&body=${encodeURIComponent(plainBody)}`;
      window.location.href = mailtoUrl;
    }

    // Record draft log in CRM thread
    const senderUser = users.find((u) => u.id === selectedSenderUserId) || currentUser;
    const draftLog: EnquiryEmailLog = {
      id: generateId(),
      direction: 'OUTBOUND_QUOTE',
      fromEmail: customFromEmail.trim(),
      fromName: activeSenderSignature.userName,
      toEmail: activeReplyEnquiry.email,
      ccEmails: computedCcList,
      subject: replySubject,
      bodyPreview: replyMessage.slice(0, 220),
      sentAt: new Date().toISOString(),
      sentByUserId: senderUser?.id || currentUser?.id,
      sentByUserName: senderUser?.name || currentUser?.name,
      quotationNumber: selectedQuotationObj?.quotationNumber,
      deliveryStatus: 'OUTLOOK_DRAFT',
    };

    const updatedEnquiry: Enquiry = {
      ...activeReplyEnquiry,
      status: 'QUOTED',
      assignedToUserId: senderUser?.id || activeReplyEnquiry.assignedToUserId,
      assignedToName: senderUser?.name || activeReplyEnquiry.assignedToName,
      linkedQuotationId: selectedQuotationObj?.id || activeReplyEnquiry.linkedQuotationId,
      linkedQuotationNumber:
        selectedQuotationObj?.quotationNumber || activeReplyEnquiry.linkedQuotationNumber,
      emailLogs: [...(activeReplyEnquiry.emailLogs || []), draftLog],
      updatedAt: new Date().toISOString(),
    };

    onUpdateEnquiry(updatedEnquiry);
    setActiveReplyEnquiry(updatedEnquiry);
    setReplyResult({
      type: 'info',
      text: `Opened Outlook compose with CC: ${ccParam} and copied your formatted HTML quote + signature to clipboard (Ctrl+V in Outlook body if you want the rich signature table).`,
    });
  };

  // Manual / Test Enquiry submit
  const handleAddTestEnquiry = async (e: React.FormEvent) => {
    e.preventDefault();
    setTestFeedback(null);

    if (
      !testForm.pickupAddress.trim() ||
      !testForm.deliveryAddress.trim() ||
      !testForm.email.trim() ||
      !testForm.termsAccepted
    ) {
      setTestFeedback({
        type: 'err',
        text: 'Please fill Pickup Address, Delivery Address, Email, and accept Terms & Conditions.',
      });
      return;
    }

    setIsSubmittingTest(true);

    if (testForm.useLiveWebhook) {
      try {
        const res = await fetch(automationConfig.supabaseEdgeFunctionUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            pickupAddress: testForm.pickupAddress.trim(),
            deliveryAddress: testForm.deliveryAddress.trim(),
            email: testForm.email.trim(),
            phone: testForm.phone.trim(),
            serviceType: testForm.serviceType,
            approximateWeight: testForm.approximateWeight.trim(),
            numberOfBoxes: testForm.numberOfBoxes.trim(),
            termsAccepted: true,
            termsAcceptedAt: new Date().toISOString(),
            termsUrl: automationConfig.termsUrl,
            source: 'CRM_TEST',
            elapsedMs: 5000,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || `HTTP ${res.status}`);
        }
        setTestFeedback({
          type: 'ok',
          text: `Live webhook succeeded (${data.enquiryNumber || 'Saved'}). ${
            data.emailSent
              ? 'Customer confirmation + info@carryint.com Outlook email sent!'
              : data.emailNotice || 'Saved to Enquiries table.'
          }`,
        });
        if (onRefreshEnquiries) onRefreshEnquiries();
        setTestForm({
          pickupAddress: '',
          deliveryAddress: '',
          email: '',
          phone: '',
          serviceType: 'Air Cargo',
          approximateWeight: '',
          numberOfBoxes: '',
          termsAccepted: true,
          useLiveWebhook: false,
        });
      } catch (err: any) {
        setTestFeedback({
          type: 'err',
          text: `Live webhook error: ${err?.message || 'Edge function not deployed yet'}. Uncheck "Send via Live Webhook" to test locally in CRM.`,
        });
      } finally {
        setIsSubmittingTest(false);
      }
      return;
    }

    const nowIso = new Date().toISOString();
    const enquiryNumber = generateEnquiryNumber(enquiries);
    const threadSubject = buildThreadSubject(
      enquiryNumber,
      testForm.serviceType,
      automationConfig.confirmationSubjectTemplate
    );
    const id = generateId();
    const companyInbox = automationConfig.companyInboxEmail || DEFAULT_COMPANY_INBOX;
    const simulatedMsgId = `<enq-${id}@carryint.com>`;

    const newEnquiry: Enquiry = {
      id,
      enquiryNumber,
      pickupAddress: testForm.pickupAddress.trim(),
      deliveryAddress: testForm.deliveryAddress.trim(),
      email: testForm.email.trim().toLowerCase(),
      phone: testForm.phone.trim(),
      serviceType: testForm.serviceType,
      approximateWeight: testForm.approximateWeight.trim(),
      numberOfBoxes: testForm.numberOfBoxes.trim(),
      termsAccepted: true,
      termsAcceptedAt: nowIso,
      termsUrl: automationConfig.termsUrl || DEFAULT_TERMS_URL,
      source: 'CRM_MANUAL',
      status: 'NEW',
      threadSubject,
      threadRootMessageId: simulatedMsgId,
      threadLastMessageId: simulatedMsgId,
      threadReferences: [simulatedMsgId],
      emailLogs: [
        {
          id: generateId(),
          direction: 'OUTBOUND_AUTO',
          fromEmail: companyInbox,
          fromName: 'Carryint Quotes Desk',
          toEmail: testForm.email.trim().toLowerCase(),
          ccEmails: [companyInbox],
          subject: threadSubject,
          bodyPreview: `Initial enquiry confirmation thread created for ${testForm.serviceType}.`,
          messageId: simulatedMsgId,
          references: [simulatedMsgId],
          sentAt: nowIso,
          deliveryStatus: 'QUEUED',
        },
      ],
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    onAddEnquiry(newEnquiry);
    setIsSubmittingTest(false);
    setShowAddModal(false);
    setTestForm({
      pickupAddress: '',
      deliveryAddress: '',
      email: '',
      phone: '',
      serviceType: 'Air Cargo',
      approximateWeight: '',
      numberOfBoxes: '',
      termsAccepted: true,
      useLiveWebhook: false,
    });
  };

  const handleCopyWordPressHtml = async () => {
    try {
      await navigator.clipboard.writeText(wordPressHtml);
      setCopiedHtml(true);
      setTimeout(() => setCopiedHtml(false), 2500);
    } catch {
      alert('Copy failed — please select and copy the HTML snippet manually.');
    }
  };

  const handleDownloadWordPressHtml = () => {
    const blob = new Blob([wordPressHtml], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'carryint-wordpress-quote-form.html';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleSaveConfig = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveAutomationConfig({ ...configDraft, updatedAt: new Date().toISOString() });
    setConfigSavedNotice(true);
    setTimeout(() => setConfigSavedNotice(false), 3000);
  };

  const handleSaveSignatureSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveSignature({
      ...sigDraft,
      userId: selectedSigUserId,
      updatedAt: new Date().toISOString(),
    });
    setSigSavedNotice(true);
    setTimeout(() => setSigSavedNotice(false), 3000);
  };

  const handleManualRefresh = async () => {
    if (!onRefreshEnquiries) return;
    setIsRefreshing(true);
    await onRefreshEnquiries();
    setTimeout(() => setIsRefreshing(false), 500);
  };

  return (
    <div className="space-y-6">
      {/* ── Top Header & Sub-Navigation ── */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-gray-100 shadow-sm">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-orange-500 to-amber-500 text-white flex items-center justify-center shadow-md shadow-orange-500/25">
              <Inbox size={20} />
            </div>
            <div>
              <h2 className="text-xl sm:text-2xl font-black text-gray-900 tracking-tight flex items-center gap-2">
                Website Enquiries &amp; Outlook Automation
                {stats.newCount > 0 && (
                  <span className="text-xs font-black px-2.5 py-0.5 rounded-full bg-orange-600 text-white animate-pulse">
                    {stats.newCount} NEW
                  </span>
                )}
              </h2>
              <p className="text-xs text-gray-500 font-medium">
                Live WordPress quote leads (newest on top), connected Outlook threads &amp; sales rep signatures
              </p>
            </div>
          </div>
        </div>

        {/* Sub-Tabs */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSubTab('inbox')}
            className={`px-4 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 transition-all cursor-pointer ${
              subTab === 'inbox'
                ? 'bg-slate-900 text-white shadow-md'
                : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
            }`}
          >
            <Inbox size={15} />
            Enquiries Inbox
            <span className="px-1.5 py-0.5 rounded-md bg-orange-500 text-white text-[10px]">
              {stats.total}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSubTab('automation')}
            className={`px-4 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 transition-all cursor-pointer ${
              subTab === 'automation'
                ? 'bg-orange-600 text-white shadow-md'
                : 'bg-orange-50 text-orange-700 border border-orange-200 hover:bg-orange-100'
            }`}
          >
            <Sparkles size={15} />
            Automation &amp; WordPress Form
          </button>

          <button
            type="button"
            onClick={() => {
              setSubTab('signatures');
              setSigDraft(getSignatureForUser(selectedSigUserId));
            }}
            className={`px-4 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 transition-all cursor-pointer ${
              subTab === 'signatures'
                ? 'bg-purple-700 text-white shadow-md'
                : 'bg-purple-50 text-purple-700 border border-purple-200 hover:bg-purple-100'
            }`}
          >
            <PenTool size={15} />
            Rep Signatures
          </button>
        </div>
      </div>

      {/* =====================================================================
          TAB 1: ENQUIRIES INBOX (NEWEST ALWAYS ON TOP)
          ===================================================================== */}
      {subTab === 'inbox' && (
        <div className="space-y-5">
          {/* KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="bg-white rounded-xl p-4 border border-gray-100 shadow-sm">
              <p className="text-[10px] font-black uppercase tracking-widest text-gray-400">
                Total Enquiries
              </p>
              <p className="text-2xl font-black text-slate-900 mt-1">{stats.total}</p>
              <p className="text-[11px] text-gray-400 mt-0.5">Sorted newest on top</p>
            </div>
            <div className="bg-white rounded-xl p-4 border border-orange-200 shadow-sm">
              <p className="text-[10px] font-black uppercase tracking-widest text-orange-600">
                New / Unquoted
              </p>
              <p className="text-2xl font-black text-orange-600 mt-1">{stats.newCount}</p>
              <p className="text-[11px] text-gray-500 mt-0.5">Awaiting sales quote</p>
            </div>
            <div className="bg-white rounded-xl p-4 border border-purple-200 shadow-sm">
              <p className="text-[10px] font-black uppercase tracking-widest text-purple-600">
                Quoted via Outlook
              </p>
              <p className="text-2xl font-black text-purple-700 mt-1">{stats.quotedCount}</p>
              <p className="text-[11px] text-gray-500 mt-0.5">Connected email thread</p>
            </div>
            <div className="bg-white rounded-xl p-4 border border-emerald-200 shadow-sm">
              <p className="text-[10px] font-black uppercase tracking-widest text-emerald-600">
                Won / Converted
              </p>
              <p className="text-2xl font-black text-emerald-700 mt-1">{stats.wonCount}</p>
              <p className="text-[11px] text-gray-500 mt-0.5">Confirmed shipments</p>
            </div>
          </div>

          {/* Filter & Action Toolbar */}
          <div className="bg-white p-4 rounded-2xl border border-gray-100 shadow-sm flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(['ALL', 'NEW', 'IN_PROGRESS', 'QUOTED', 'WON', 'CLOSED'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1.5 rounded-full text-[11px] font-black transition-all cursor-pointer ${
                    statusFilter === st
                      ? 'bg-slate-900 text-white shadow-sm'
                      : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
                >
                  {st.replace('_', ' ')}
                </button>
              ))}

              <select
                value={serviceFilter}
                onChange={(e) => setServiceFilter(e.target.value as any)}
                className="ml-1 px-3 py-1.5 rounded-lg border border-gray-200 bg-gray-50 text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-orange-500"
              >
                <option value="ALL">All Services</option>
                {ENQUIRY_SERVICE_OPTIONS.map((svc) => (
                  <option key={svc} value={svc}>
                    {svc}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              {onRefreshEnquiries && (
                <button
                  type="button"
                  onClick={handleManualRefresh}
                  className="px-3 py-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer"
                  title="Sync latest website enquiries from Supabase"
                >
                  <RefreshCw size={14} className={isRefreshing ? 'animate-spin' : ''} />
                  Refresh
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setTestFeedback(null);
                  setShowAddModal(true);
                }}
                className="px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-black flex items-center gap-1.5 shadow-sm transition-all cursor-pointer"
              >
                <Plus size={15} />
                Add / Test Enquiry
              </button>
            </div>
          </div>

          {/* Enquiries Cards List */}
          {filteredEnquiries.length === 0 ? (
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-12 text-center">
              <div className="w-14 h-14 rounded-2xl bg-orange-50 text-orange-500 flex items-center justify-center mx-auto mb-3">
                <Inbox size={28} />
              </div>
              <h3 className="text-base font-black text-gray-900">No Enquiries Yet</h3>
              <p className="text-xs text-gray-500 max-w-md mx-auto mt-1">
                Paste the generated WordPress HTML form from the{' '}
                <button
                  type="button"
                  onClick={() => setSubTab('automation')}
                  className="text-orange-600 font-bold underline"
                >
                  Automation &amp; WordPress Form
                </button>{' '}
                tab onto your website, or click <strong>Add / Test Enquiry</strong> to test the workflow immediately.
              </p>
            </div>
          ) : (
            <div className="space-y-3.5">
              {filteredEnquiries.map((enquiry, idx) => {
                const threadCount = enquiry.emailLogs?.length || 0;
                const isNewest = idx === 0 && enquiry.status === 'NEW';
                return (
                  <div
                    key={enquiry.id}
                    className={`bg-white rounded-2xl p-4 sm:p-5 border transition-all shadow-sm hover:shadow-md ${
                      isNewest
                        ? 'border-orange-400 ring-2 ring-orange-100'
                        : 'border-gray-100 hover:border-orange-200'
                    }`}
                  >
                    <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                      {/* Left Content */}
                      <div className="space-y-2.5 flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-black text-sm text-slate-900">
                            {enquiry.enquiryNumber}
                          </span>
                          <span
                            className={`text-[10px] font-black px-2.5 py-0.5 rounded-full border uppercase ${
                              STATUS_BADGES[enquiry.status]
                            }`}
                          >
                            {enquiry.status.replace('_', ' ')}
                          </span>
                          <span
                            className={`text-[10px] font-black px-2.5 py-0.5 rounded-full border inline-flex items-center gap-1 ${
                              SERVICE_BADGES[enquiry.serviceType] ||
                              'bg-gray-50 text-gray-700 border-gray-200'
                            }`}
                          >
                            <Package size={11} />
                            {enquiry.serviceType}
                          </span>
                          {enquiry.approximateWeight && (
                            <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                              Wt: {enquiry.approximateWeight}
                            </span>
                          )}
                          {enquiry.numberOfBoxes && (
                            <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-blue-50 text-blue-800 border border-blue-200">
                              Boxes: {enquiry.numberOfBoxes}
                            </span>
                          )}
                          {enquiry.formName && (
                            <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-purple-50 text-purple-800 border border-purple-200">
                              Form: {enquiry.formName}
                            </span>
                          )}
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 inline-flex items-center gap-1">
                            <Link2 size={10} />
                            {threadCount} {threadCount === 1 ? 'email' : 'emails'} in thread
                          </span>
                          {enquiry.linkedQuotationNumber && (
                            <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                              Quote: {enquiry.linkedQuotationNumber}
                            </span>
                          )}
                        </div>

                        {/* Route Grid */}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 bg-slate-50 p-3 rounded-xl border border-slate-100">
                          <div className="flex items-start gap-2">
                            <MapPin size={15} className="text-emerald-600 shrink-0 mt-0.5" />
                            <div className="min-w-0">
                              <p className="text-[10px] font-black uppercase tracking-wider text-emerald-700">
                                Pickup (City, Postal, Country)
                              </p>
                              <p className="text-xs font-bold text-slate-900 break-words">
                                {enquiry.pickupAddress}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-start gap-2">
                            <MapPin size={15} className="text-orange-600 shrink-0 mt-0.5" />
                            <div className="min-w-0">
                              <p className="text-[10px] font-black uppercase tracking-wider text-orange-700">
                                Delivery (City, Postal, Country)
                              </p>
                              <p className="text-xs font-bold text-slate-900 break-words">
                                {enquiry.deliveryAddress}
                              </p>
                            </div>
                          </div>
                        </div>

                        {/* Contact & Meta */}
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-gray-600">
                          <span className="inline-flex items-center gap-1.5 font-bold text-slate-900">
                            <Mail size={13} className="text-orange-500" />
                            {enquiry.email}
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <Phone size={13} className="text-gray-400" />
                            {enquiry.phone ? enquiry.phone : 'No phone provided'}
                          </span>
                          <span className="inline-flex items-center gap-1 text-[11px] text-gray-400">
                            <Clock size={12} />
                            {new Date(enquiry.createdAt).toLocaleString()}
                          </span>
                          {enquiry.termsAccepted && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                              <ShieldCheck size={11} />
                              T&amp;C Accepted
                            </span>
                          )}
                          {enquiry.assignedToName && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-purple-700">
                              <UserIcon size={12} />
                              Handled by: {enquiry.assignedToName}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Right Actions */}
                      <div className="flex flex-row lg:flex-col items-stretch gap-2 shrink-0 lg:w-52">
                        <button
                          type="button"
                          onClick={() => openReplyComposer(enquiry)}
                          className="flex-1 bg-orange-600 hover:bg-orange-700 text-white px-3.5 py-2.5 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 shadow-sm transition-all cursor-pointer"
                        >
                          <Send size={14} />
                          Quote &amp; Reply (Outlook)
                        </button>

                        <button
                          type="button"
                          onClick={() => onCreateQuotationFromEnquiry(enquiry)}
                          className="flex-1 bg-slate-900 hover:bg-slate-800 text-white px-3.5 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                        >
                          <FileCheck size={14} className="text-orange-400" />
                          Create CRM Quote
                        </button>

                        <div className="flex items-center gap-1.5">
                          <select
                            value={enquiry.status}
                            onChange={(e) =>
                              onUpdateEnquiry({
                                ...enquiry,
                                status: e.target.value as EnquiryStatus,
                                updatedAt: new Date().toISOString(),
                              })
                            }
                            className="flex-1 px-2.5 py-1.5 rounded-lg border border-gray-200 bg-gray-50 text-[11px] font-bold text-slate-800 outline-none focus:ring-2 focus:ring-orange-500"
                          >
                            <option value="NEW">Status: New</option>
                            <option value="IN_PROGRESS">In Progress</option>
                            <option value="QUOTED">Quoted</option>
                            <option value="WON">Won</option>
                            <option value="CLOSED">Closed</option>
                          </select>

                          {(currentUser?.role === 'ADMIN' || currentUser?.role === 'MANAGER') && (
                            <button
                              type="button"
                              onClick={() => {
                                if (window.confirm(`Delete enquiry ${enquiry.enquiryNumber}?`)) {
                                  onDeleteEnquiry(enquiry.id);
                                }
                              }}
                              className="p-2 rounded-lg bg-red-50 text-red-600 hover:bg-red-600 hover:text-white transition-colors cursor-pointer"
                              title="Delete Enquiry"
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
          TAB 2: AUTOMATION & WORDPRESS EMBED HTML SECTION
          ===================================================================== */}
      {subTab === 'automation' && (
        <div className="space-y-6">
          {/* Live Backend & Webhook Setup Health Check */}
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck size={18} className="text-orange-600" />
                <div>
                  <h3 className="text-sm font-black text-gray-900">
                    Live WordPress &amp; Outlook Backend Health Check
                  </h3>
                  <p className="text-[11px] text-gray-500">
                    Verifies whether your Supabase database table and Outlook Edge Functions are live (fixes &quot;Failed to fetch&quot;).
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={runHealthCheck}
                disabled={isCheckingHealth}
                className="px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <RefreshCw size={13} className={isCheckingHealth ? 'animate-spin' : ''} />
                {isCheckingHealth ? 'Checking...' : 'Re-check Status'}
              </button>
            </div>

            {healthStatus && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div
                  className={`p-3 rounded-xl border text-xs ${
                    healthStatus.enquiriesTableOk
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-red-50 border-red-200 text-red-900'
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-black">
                    {healthStatus.enquiriesTableOk ? (
                      <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
                    ) : (
                      <AlertCircle size={14} className="text-red-600 shrink-0" />
                    )}
                    1. Supabase Enquiries Table
                  </div>
                  <p className="text-[11px] mt-1 opacity-90">{healthStatus.enquiriesTableMsg}</p>
                  {!healthStatus.enquiriesTableOk && (
                    <div className="flex flex-wrap items-center gap-1.5 mt-2">
                      <button
                        type="button"
                        onClick={handleCopyEnquiriesSql}
                        className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[10px] font-black flex items-center gap-1 cursor-pointer"
                      >
                        {copiedSql ? <Check size={11} /> : <Copy size={11} />}
                        {copiedSql ? 'SQL Copied!' : 'Copy SQL Script'}
                      </button>
                      <a
                        href="https://supabase.com/dashboard/project/beqyvmcizjlcmkpqdkio/sql/new"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1 rounded-lg bg-white border border-red-300 text-red-800 hover:bg-red-100 text-[10px] font-bold inline-flex items-center gap-1"
                      >
                        Open SQL Editor <ExternalLink size={10} />
                      </a>
                    </div>
                  )}
                </div>

                <div
                  className={`p-3 rounded-xl border text-xs ${
                    healthStatus.intakeFunctionOk
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-amber-50 border-amber-200 text-amber-950'
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-black">
                    {healthStatus.intakeFunctionOk ? (
                      <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
                    ) : (
                      <AlertCircle size={14} className="text-amber-600 shrink-0" />
                    )}
                    2. WordPress Intake + Auto-Email
                  </div>
                  <p className="text-[11px] mt-1 opacity-90">{healthStatus.intakeFunctionMsg}</p>
                  {!healthStatus.intakeFunctionOk && (
                    <a
                      href="https://supabase.com/dashboard/project/beqyvmcizjlcmkpqdkio/functions"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-2 px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[10px] font-black inline-flex items-center gap-1"
                    >
                      Open Edge Functions <ExternalLink size={10} />
                    </a>
                  )}
                </div>

                <div
                  className={`p-3 rounded-xl border text-xs ${
                    healthStatus.replyFunctionOk
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-amber-50 border-amber-200 text-amber-950'
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-black">
                    {healthStatus.replyFunctionOk ? (
                      <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
                    ) : (
                      <AlertCircle size={14} className="text-amber-600 shrink-0" />
                    )}
                    3. Outlook Threaded Quote Reply
                  </div>
                  <p className="text-[11px] mt-1 opacity-90">{healthStatus.replyFunctionMsg}</p>
                </div>
              </div>
            )}
          </div>

          {/* Connected Workflow Architecture Banner */}
          <div className="bg-slate-900 text-white p-5 sm:p-6 rounded-2xl shadow-lg border border-orange-500/30">
            <div className="flex items-center gap-2 text-orange-400 text-xs font-black uppercase tracking-widest mb-2">
              <Sparkles size={15} />
              Connected 3-Action + Outlook Email Threading Pipeline
            </div>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 mt-3">
              <div className="bg-white/5 border border-white/10 rounded-xl p-3.5">
                <span className="text-[10px] font-black text-orange-400 uppercase">Step 1 • Customer</span>
                <p className="text-xs font-bold text-white mt-1">Auto-Confirmation Email</p>
                <p className="text-[11px] text-zinc-300 mt-1">
                  Sent automatically via Outlook from <strong>{configDraft.companyInboxEmail}</strong> to the customer&apos;s submitted email.
                </p>
              </div>
              <div className="bg-white/5 border border-white/10 rounded-xl p-3.5">
                <span className="text-[10px] font-black text-emerald-400 uppercase">Step 2 • CRM Inbox</span>
                <p className="text-xs font-bold text-white mt-1">Projects Live on Top</p>
                <p className="text-[11px] text-zinc-300 mt-1">
                  Enquiry details are stored in Supabase and appear instantaneously at the top of CRM Enquiries.
                </p>
              </div>
              <div className="bg-white/5 border border-white/10 rounded-xl p-3.5">
                <span className="text-[10px] font-black text-sky-400 uppercase">Step 3 • Company Alert</span>
                <p className="text-xs font-bold text-white mt-1">Quote Received in {configDraft.companyInboxEmail}</p>
                <p className="text-[11px] text-zinc-300 mt-1">
                  Same connected email notifies <strong>{configDraft.companyInboxEmail}</strong> (CC on root thread) simultaneously.
                </p>
              </div>
              <div className="bg-white/5 border border-white/10 rounded-xl p-3.5">
                <span className="text-[10px] font-black text-purple-300 uppercase">Step 4 • Sales Quote</span>
                <p className="text-xs font-bold text-white mt-1">Threaded Follow-Up + Rep Signature</p>
                <p className="text-[11px] text-zinc-300 mt-1">
                  Sales rep sends from <strong>their own Outlook email</strong> with <strong>{configDraft.companyInboxEmail} in CC</strong>, chained to Email #1.
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            {/* WordPress Embed HTML Panel */}
            <div className="xl:col-span-7 bg-white rounded-2xl border border-gray-100 shadow-sm p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-black text-gray-900 flex items-center gap-2">
                    <Code2 size={18} className="text-orange-600" />
                    WordPress Embed HTML Form Code
                  </h3>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Paste inside a WordPress <strong>Custom HTML</strong> block or Elementor <strong>HTML</strong> widget.
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setWpViewMode('code')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer ${
                      wpViewMode === 'code'
                        ? 'bg-slate-900 text-white'
                        : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                    }`}
                  >
                    <Code2 size={13} /> HTML Code
                  </button>
                  <button
                    type="button"
                    onClick={() => setWpViewMode('preview')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer ${
                      wpViewMode === 'preview'
                        ? 'bg-slate-900 text-white'
                        : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                    }`}
                  >
                    <Eye size={13} /> Visual Preview
                  </button>
                </div>
              </div>

              {/* Security & Privacy Standards Badges */}
              <div className="flex flex-wrap gap-1.5">
                {[
                  'Google Maps + Postal Code Finder',
                  'HTTPS-Only CORS',
                  'Resilient CRM Fallback',
                  'Anti-Bot Honeypot',
                  'Rate-Limited',
                  'XSS-Safe Validation',
                  'GDPR T&C Consent Timestamp',
                ].map((badge) => (
                  <span
                    key={badge}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-black"
                  >
                    <ShieldCheck size={11} />
                    {badge}
                  </span>
                ))}
              </div>

              {wpViewMode === 'code' ? (
                <div className="space-y-3">
                  {/* Embed Type Switcher */}
                  <div className="flex flex-wrap items-center gap-2 p-1.5 rounded-xl bg-slate-100 border border-slate-200">
                    <button
                      type="button"
                      onClick={() => setEmbedFormat('iframe')}
                      className={`flex-1 px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
                        embedFormat === 'iframe'
                          ? 'bg-orange-600 text-white shadow-sm'
                          : 'text-slate-700 hover:bg-white'
                      }`}
                    >
                      WordPress.com / Elementor Safe Embed (Recommended)
                    </button>
                    <button
                      type="button"
                      onClick={() => setEmbedFormat('inline')}
                      className={`flex-1 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        embedFormat === 'inline'
                          ? 'bg-slate-900 text-white shadow-sm'
                          : 'text-slate-700 hover:bg-white'
                      }`}
                    >
                      Self-Hosted Full Inline HTML
                    </button>
                  </div>

                  {embedFormat === 'iframe' && (
                    <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-900 font-medium">
                      <strong>Why Recommended:</strong> WordPress.com &amp; Jetpack strip inline <code>&lt;script&gt;</code> tags. This clean 1-tag <code>&lt;iframe&gt;</code> embed never gets stripped, never reloads your tab, and auto-syncs any CRM settings you save here!
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCopyWordPressHtml}
                      className="px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-black flex items-center gap-1.5 shadow-sm cursor-pointer"
                    >
                      {copiedHtml ? <Check size={14} /> : <Copy size={14} />}
                      {copiedHtml ? 'Copied WordPress Embed Code!' : 'Copy WordPress Embed Code'}
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadWordPressHtml}
                      className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Download size={14} />
                      Download .html
                    </button>
                    <a
                      href="https://carryint.github.io/carryintcrm/quote-form.html"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      Open Live Form <ExternalLink size={13} />
                    </a>
                  </div>

                  <textarea
                    readOnly
                    value={wordPressHtml}
                    rows={embedFormat === 'iframe' ? 9 : 18}
                    className="w-full font-mono text-[11px] leading-relaxed bg-slate-950 text-amber-100 p-4 rounded-xl border border-slate-800 outline-none resize-y"
                  />
                </div>
              ) : (
                /* Compact Interactive Visual Preview of the WordPress Form */
                <div className="bg-slate-100 p-4 rounded-xl border border-gray-200">
                  <div className="max-w-[700px] mx-auto bg-white rounded-xl border border-gray-200 border-t-4 border-t-orange-600 p-4 shadow-md space-y-2.5">
                    <div className="flex items-center justify-between border-b border-gray-100 pb-2">
                      <h4 className="text-base font-black text-slate-900">
                        Get Your Free Shipping Quote
                      </h4>
                      <span className="bg-orange-50 text-orange-700 border border-orange-200 text-[10px] font-black uppercase px-2 py-0.5 rounded-full">
                        24h Response
                      </span>
                    </div>
                    <div className="space-y-1 relative">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-bold text-slate-800">
                          Pickup Address <span className="text-red-600">*</span>
                        </label>
                        <span className="text-[10px] font-bold text-orange-600 bg-orange-50 px-2 py-0.5 rounded-full border border-orange-200">
                          Auto Postal Code
                        </span>
                      </div>
                      <input
                        value={previewPickup}
                        onChange={(e) => handlePreviewAddressInput('pickup', e.target.value)}
                        placeholder="City, Postal Code, Country (type city or street)"
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50 focus:bg-white focus:border-orange-500 text-xs text-slate-900 outline-none"
                      />
                      {previewPickupResults.length > 0 && (
                        <div className="absolute left-0 right-0 top-full mt-1 z-30 bg-white border border-orange-300 rounded-xl shadow-xl max-h-44 overflow-y-auto p-1">
                          {previewPickupResults.map((item, i) => (
                            <button
                              key={i}
                              type="button"
                              onClick={() => {
                                setPreviewPickup(item.singleLine);
                                setPreviewPickupResults([]);
                              }}
                              className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-orange-50 flex items-center justify-between gap-2 text-xs"
                            >
                              <span className="font-semibold text-slate-900">{item.singleLine}</span>
                              {item.postalCode && (
                                <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-orange-100 text-orange-700 shrink-0">
                                  Postal: {item.postalCode}
                                </span>
                              )}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="space-y-1 relative">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-bold text-slate-800">
                          Delivery Address <span className="text-red-600">*</span>
                        </label>
                        <span className="text-[10px] font-bold text-orange-600 bg-orange-50 px-2 py-0.5 rounded-full border border-orange-200">
                          Auto Postal Code
                        </span>
                      </div>
                      <input
                        value={previewDelivery}
                        onChange={(e) => handlePreviewAddressInput('delivery', e.target.value)}
                        placeholder="City, Postal Code, Country (type city or street)"
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50 focus:bg-white focus:border-orange-500 text-xs text-slate-900 outline-none"
                      />
                      {previewDeliveryResults.length > 0 && (
                        <div className="absolute left-0 right-0 top-full mt-1 z-30 bg-white border border-orange-300 rounded-xl shadow-xl max-h-44 overflow-y-auto p-1">
                          {previewDeliveryResults.map((item, i) => (
                            <button
                              key={i}
                              type="button"
                              onClick={() => {
                                setPreviewDelivery(item.singleLine);
                                setPreviewDeliveryResults([]);
                              }}
                              className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-orange-50 flex items-center justify-between gap-2 text-xs"
                            >
                              <span className="font-semibold text-slate-900">{item.singleLine}</span>
                              {item.postalCode && (
                                <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-orange-100 text-orange-700 shrink-0">
                                  Postal: {item.postalCode}
                                </span>
                              )}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="space-y-1">
                        <label className="text-xs font-bold text-slate-800">
                          Email <span className="text-red-600">*</span>
                        </label>
                        <input
                          disabled
                          placeholder="you@example.com"
                          className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50 text-xs"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-xs font-bold text-slate-800">
                          Contact <span className="text-gray-400 font-normal">(Optional)</span>
                        </label>
                        <input
                          disabled
                          placeholder="+971 50 000 0000"
                          className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50 text-xs"
                        />
                      </div>
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-bold text-slate-800">
                        Choose Service <span className="text-red-600">*</span>
                      </label>
                      <select
                        disabled
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50 text-xs"
                      >
                        <option>Air Cargo</option>
                        <option>Sea Cargo</option>
                        <option>Home Moving</option>
                        <option>Baggage Shipping</option>
                      </select>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="space-y-1">
                        <label className="text-xs font-bold text-slate-800">
                          Approximate Weight <span className="text-gray-400 font-normal">(Optional)</span>
                        </label>
                        <input
                          disabled
                          placeholder="e.g. 25 kg"
                          className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50 text-xs"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-xs font-bold text-slate-800">
                          No. Of Boxes <span className="text-gray-400 font-normal">(Optional)</span>
                        </label>
                        <input
                          disabled
                          placeholder="e.g. 3"
                          className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50 text-xs"
                        />
                      </div>
                    </div>
                    <div className="flex items-start gap-2 p-2 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-700">
                      <input type="checkbox" checked readOnly className="mt-0.5 accent-orange-600" />
                      <span>
                        I accept Carryint&apos;s{' '}
                        <a
                          href={configDraft.termsUrl || DEFAULT_TERMS_URL}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-orange-600 font-bold underline"
                        >
                          Terms &amp; Conditions
                        </a>
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled
                      className="w-full py-2 rounded-lg bg-gradient-to-r from-orange-600 to-orange-500 text-white font-black text-xs shadow"
                    >
                      Get Free Quote
                    </button>
                    {/* Sample Bottom Success Message Preview */}
                    <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-300 border-l-4 border-l-emerald-600 text-[11px] text-emerald-900">
                      <p className="font-black">✓ Enquiry Submitted Successfully! (Ref: ENQ-2026-0001)</p>
                      <p className="mt-0.5">
                        We have successfully received your shipping enquiry. A confirmation email has been sent and our team will contact you within 24 hours (next working hours).
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Outlook & Automation Configuration Panel */}
            <div className="xl:col-span-5 space-y-5">
              <form
                onSubmit={handleSaveConfig}
                className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 sm:p-6 space-y-4"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-black text-gray-900">
                    Outlook &amp; Automation Settings
                  </h3>
                  {configSavedNotice && (
                    <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full flex items-center gap-1">
                      <CheckCircle2 size={13} /> Saved
                    </span>
                  )}
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-black uppercase text-gray-500">
                    Company Outlook Inbox (Root Sender &amp; Auto-CC)
                  </label>
                  <input
                    type="email"
                    required
                    value={configDraft.companyInboxEmail}
                    onChange={(e) =>
                      setConfigDraft({ ...configDraft, companyInboxEmail: e.target.value })
                    }
                    className="w-full px-3.5 py-2 rounded-lg border border-amber-200 bg-amber-50 text-sm font-semibold text-slate-900 outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-black uppercase text-gray-500">
                    Terms &amp; Conditions URL
                  </label>
                  <input
                    type="url"
                    required
                    value={configDraft.termsUrl}
                    onChange={(e) =>
                      setConfigDraft({ ...configDraft, termsUrl: e.target.value })
                    }
                    className="w-full px-3.5 py-2 rounded-lg border border-gray-200 bg-gray-50 text-xs font-medium text-slate-900 outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-black uppercase text-gray-500">
                    Confirmation Email Subject Template
                  </label>
                  <input
                    type="text"
                    value={configDraft.confirmationSubjectTemplate}
                    onChange={(e) =>
                      setConfigDraft({
                        ...configDraft,
                        confirmationSubjectTemplate: e.target.value,
                      })
                    }
                    className="w-full px-3.5 py-2 rounded-lg border border-gray-200 bg-gray-50 text-xs font-semibold text-slate-900 outline-none focus:ring-2 focus:ring-orange-500"
                  />
                  <p className="text-[10px] text-gray-400">
                    Placeholders: <code>{'{{enquiryNumber}}'}</code>, <code>{'{{serviceType}}'}</code>
                  </p>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-black uppercase text-gray-500">
                    Auto-Confirmation Intro Text
                  </label>
                  <textarea
                    rows={3}
                    value={configDraft.confirmationMessageIntro}
                    onChange={(e) =>
                      setConfigDraft({
                        ...configDraft,
                        confirmationMessageIntro: e.target.value,
                      })
                    }
                    className="w-full px-3.5 py-2 rounded-lg border border-gray-200 bg-gray-50 text-xs text-slate-900 outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-black uppercase text-gray-500">
                    WordPress Intake Webhook (Supabase Edge Function)
                  </label>
                  <input
                    type="url"
                    value={configDraft.supabaseEdgeFunctionUrl}
                    onChange={(e) =>
                      setConfigDraft({
                        ...configDraft,
                        supabaseEdgeFunctionUrl: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50 font-mono text-[11px] text-slate-800 outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-black uppercase text-gray-500">
                    Outlook Threaded Reply Endpoint
                  </label>
                  <input
                    type="url"
                    value={configDraft.replyEdgeFunctionUrl}
                    onChange={(e) =>
                      setConfigDraft({
                        ...configDraft,
                        replyEdgeFunctionUrl: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50 font-mono text-[11px] text-slate-800 outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>

                {/* Google Maps Places & Postal Code Autocomplete Config */}
                <div className="pt-2 border-t border-gray-100 space-y-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-black uppercase text-orange-700 flex items-center gap-1">
                      <MapPin size={12} />
                      Address &amp; Postal Code Autocomplete
                    </label>
                    <select
                      value={configDraft.addressAutocompleteMode || 'GOOGLE_WITH_FALLBACK'}
                      onChange={(e) =>
                        setConfigDraft({
                          ...configDraft,
                          addressAutocompleteMode: e.target.value as any,
                        })
                      }
                      className="w-full px-3 py-2 rounded-lg border border-amber-200 bg-amber-50 text-xs font-bold text-slate-900 outline-none focus:ring-2 focus:ring-orange-500"
                    >
                      <option value="GOOGLE_WITH_FALLBACK">
                        Google Maps Places API (with Automatic Free Fallback)
                      </option>
                      <option value="FREE_ONLY">
                        Free Instant Postal Code Finder (No API Key Required)
                      </option>
                      <option value="OFF">Disabled (Manual Typing Only)</option>
                    </select>
                  </div>

                  {(configDraft.addressAutocompleteMode || 'GOOGLE_WITH_FALLBACK') ===
                    'GOOGLE_WITH_FALLBACK' && (
                    <div className="space-y-1">
                      <label className="text-[11px] font-black uppercase text-gray-500">
                        Google Maps Places API Key (Optional)
                      </label>
                      <input
                        type="text"
                        value={configDraft.googleMapsApiKey || ''}
                        onChange={(e) =>
                          setConfigDraft({
                            ...configDraft,
                            googleMapsApiKey: e.target.value,
                          })
                        }
                        placeholder="AIzaSy... (Leave blank to use built-in free postal code lookup)"
                        className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50 font-mono text-[11px] text-slate-900 outline-none focus:ring-2 focus:ring-orange-500"
                      />
                      <p className="text-[10px] text-gray-500 leading-snug">
                        Enable <strong>Maps JavaScript API</strong>, <strong>Places API</strong> &amp; <strong>Geocoding API</strong> in Google Cloud, and restrict the key to <code>https://carryint.com/*</code>. When left blank, the form automatically uses free live postal-code suggestions.
                      </p>
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  className="w-full py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-black text-xs flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <Save size={14} />
                  Save Automation Settings
                </button>
              </form>

              {/* Expandable Microsoft 365 / Outlook Setup Guide */}
              <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-2.5">
                <button
                  type="button"
                  onClick={() => setShowSetupSteps((p) => !p)}
                  className="w-full flex items-center justify-between text-left cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    <ShieldCheck size={17} className="text-amber-700" />
                    <span className="text-xs font-black text-amber-950">
                      Microsoft 365 / Outlook Graph API Activation Steps
                    </span>
                  </div>
                  {showSetupSteps ? (
                    <ChevronUp size={16} className="text-amber-800" />
                  ) : (
                    <ChevronDown size={16} className="text-amber-800" />
                  )}
                </button>
                <p className="text-[11px] text-amber-900">
                  For security, Microsoft 365 credentials are stored only in Supabase Edge Function Secrets (never in WordPress HTML or the browser).
                </p>

                {showSetupSteps && (
                  <div className="pt-2 border-t border-amber-200/80 space-y-2 text-[11px] text-amber-950">
                    <p>
                      <strong>1. Run SQL Schema:</strong> Execute <code>schema_enquiries.sql</code> in Supabase SQL Editor.
                    </p>
                    <p>
                      <strong>2. Azure Entra ID App:</strong> Create an App Registration with Microsoft Graph Application Permissions: <code>Mail.ReadWrite</code> + <code>Mail.Send</code> and grant Admin Consent.
                    </p>
                    <p>
                      <strong>3. Deploy Edge Functions &amp; Secrets:</strong>
                    </p>
                    <pre className="bg-slate-900 text-amber-200 p-3 rounded-lg text-[10px] overflow-x-auto leading-relaxed">
{`supabase secrets set \\
  AZURE_TENANT_ID="..." \\
  AZURE_CLIENT_ID="..." \\
  AZURE_CLIENT_SECRET="..." \\
  COMPANY_INBOX_EMAIL="info@carryint.com" \\
  ALLOWED_ORIGINS="https://carryint.com,https://www.carryint.com"

supabase functions deploy enquiry-intake --no-verify-jwt
supabase functions deploy enquiry-outlook-reply --no-verify-jwt`}
                    </pre>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* =================================================================
              SEPARATE SECTION: CUSTOM PAGE FORM GENERATOR (HORIZONTAL / VERTICAL)
              ================================================================= */}
          <div className="bg-white rounded-2xl border-2 border-orange-200 shadow-sm p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-100 pb-4">
              <div>
                <h3 className="text-lg font-black text-gray-900 flex items-center gap-2">
                  <Sparkles size={19} className="text-orange-600" />
                  Custom Page Form Generator (Horizontal &amp; Vertical Models)
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  Create named WordPress forms for different website pages (e.g., Home Page Banner, Air Cargo Page, Contact Page) in either Horizontal Banner or Vertical Card view — with all fields, Auto Postal Code, CRM tracking, WhatsApp button &amp; email automation included.
                </p>
              </div>
              <span className="text-[11px] font-black px-3 py-1 rounded-full bg-orange-50 text-orange-700 border border-orange-200 self-start sm:self-center shrink-0">
                {websiteForms.length} Saved {websiteForms.length === 1 ? 'Form' : 'Forms'}
              </span>
            </div>

            {/* Form Builder Controls */}
            <form onSubmit={handleGenerateNamedForm} className="space-y-4">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                {/* Form Name */}
                <div className="lg:col-span-5 space-y-1.5">
                  <label className="text-[11px] font-black uppercase text-gray-600">
                    Form Name (Website Page / Placement) <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="text"
                    value={genFormName}
                    onChange={(e) => {
                      setGenFormName(e.target.value);
                      if (genError) setGenError('');
                    }}
                    placeholder="e.g. Home Page Hero Banner, Air Cargo Page, Contact Page"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-amber-300 bg-amber-50/70 text-sm font-bold text-slate-900 outline-none focus:ring-2 focus:ring-orange-500 focus:bg-white"
                  />
                  <p className="text-[11px] text-gray-500">
                    Leads submitted from this form will be tagged with this name inside CRM Enquiries.
                  </p>
                </div>

                {/* Default Service (Optional) */}
                <div className="lg:col-span-3 space-y-1.5">
                  <label className="text-[11px] font-black uppercase text-gray-600">
                    Pre-select Service (Optional)
                  </label>
                  <select
                    value={genDefaultService}
                    onChange={(e) => setGenDefaultService(e.target.value as any)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-xs font-bold text-slate-900 outline-none focus:ring-2 focus:ring-orange-500"
                  >
                    <option value="">Customer Chooses (Default)</option>
                    {ENQUIRY_SERVICE_OPTIONS.map((svc) => (
                      <option key={svc} value={svc}>
                        Pre-select: {svc}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Embed Type */}
                <div className="lg:col-span-4 space-y-1.5">
                  <label className="text-[11px] font-black uppercase text-gray-600">
                    WordPress Embed Format
                  </label>
                  <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 border border-slate-200">
                    <button
                      type="button"
                      onClick={() => setGenEmbedFormat('iframe')}
                      className={`px-2.5 py-2 rounded-lg text-[11px] font-black transition-all cursor-pointer ${
                        genEmbedFormat === 'iframe'
                          ? 'bg-orange-600 text-white shadow-sm'
                          : 'text-slate-700 hover:bg-white'
                      }`}
                    >
                      WP.com Safe (Iframe)
                    </button>
                    <button
                      type="button"
                      onClick={() => setGenEmbedFormat('inline')}
                      className={`px-2.5 py-2 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                        genEmbedFormat === 'inline'
                          ? 'bg-slate-900 text-white shadow-sm'
                          : 'text-slate-700 hover:bg-white'
                      }`}
                    >
                      Self-Hosted Inline
                    </button>
                  </div>
                </div>
              </div>

              {/* Layout Model Selector Cards */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-black uppercase text-gray-600">
                  Choose Form View / Layout Model <span className="text-red-600">*</span>
                </label>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  <button
                    type="button"
                    onClick={() => handleChangeGenLayout('horizontal')}
                    className={`p-4 rounded-xl border-2 text-left transition-all cursor-pointer ${
                      genFormLayout === 'horizontal'
                        ? 'border-orange-600 bg-orange-50/60 ring-2 ring-orange-200'
                        : 'border-gray-200 bg-white hover:border-orange-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-sm font-black text-slate-900">
                        Horizontal Banner View
                      </span>
                      <span
                        className={`text-[10px] font-black px-2 py-0.5 rounded-full uppercase ${
                          genFormLayout === 'horizontal'
                            ? 'bg-orange-600 text-white'
                            : 'bg-gray-100 text-gray-600'
                        }`}
                      >
                        {genFormLayout === 'horizontal' ? 'Selected' : 'Wide Bar'}
                      </span>
                    </div>
                    {/* Mini visual mockup matching aligned 4-column orange-gold banner */}
                    <div className="rounded-lg p-2.5 bg-gradient-to-r from-[#ff5e00] via-[#ff7a14] to-[#ffd257] space-y-1.5 mb-2">
                      <div className="grid grid-cols-4 gap-1.5">
                        <div className="h-4 rounded bg-white/95" />
                        <div className="h-4 rounded bg-white/95" />
                        <div className="h-4 rounded bg-white/95" />
                        <div className="h-4 rounded bg-white/95" />
                      </div>
                      <div className="grid grid-cols-4 gap-1.5">
                        <div className="h-4 rounded bg-white/95" />
                        <div className="grid grid-cols-2 gap-1">
                          <div className="h-4 rounded bg-white/95" />
                          <div className="h-4 rounded bg-white/95" />
                        </div>
                        <div className="h-4 rounded bg-white/30 border border-white/50" />
                        <div className="h-4 rounded bg-[#ffd859] border border-slate-900" />
                      </div>
                    </div>
                    <p className="text-[11px] text-gray-600">
                      Vibrant orange-gold 4-column aligned horizontal quote bar (2 crisp rows). Best for Home Page hero sections &amp; wide banners.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleChangeGenLayout('vertical')}
                    className={`p-4 rounded-xl border-2 text-left transition-all cursor-pointer ${
                      genFormLayout === 'vertical'
                        ? 'border-orange-600 bg-orange-50/60 ring-2 ring-orange-200'
                        : 'border-gray-200 bg-white hover:border-orange-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-sm font-black text-slate-900">
                        Vertical Card View
                      </span>
                      <span
                        className={`text-[10px] font-black px-2 py-0.5 rounded-full uppercase ${
                          genFormLayout === 'vertical'
                            ? 'bg-orange-600 text-white'
                            : 'bg-gray-100 text-gray-600'
                        }`}
                      >
                        {genFormLayout === 'vertical' ? 'Selected' : 'Classic Card'}
                      </span>
                    </div>
                    {/* Mini visual mockup of vertical white card */}
                    <div className="rounded-lg p-2.5 bg-slate-50 border border-slate-200 border-t-4 border-t-orange-600 space-y-1.5 mb-2 max-w-[200px]">
                      <div className="h-3 rounded bg-slate-200 w-full" />
                      <div className="grid grid-cols-2 gap-1">
                        <div className="h-3 rounded bg-slate-200" />
                        <div className="h-3 rounded bg-slate-200" />
                      </div>
                      <div className="h-3.5 rounded bg-orange-500 w-full" />
                    </div>
                    <p className="text-[11px] text-gray-600">
                      Clean white card with orange header accent. Best for Contact Us pages, sidebars, and service detail columns.
                    </p>
                  </button>
                </div>
              </div>

              {/* Form Size & Dimensions Arrangement Panel */}
              <div className="rounded-xl border border-orange-200 bg-orange-50/40 p-4 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-black uppercase tracking-wider text-orange-900">
                      Arrange Form Size &amp; Dimensions
                    </p>
                    <p className="text-[11px] text-gray-600">
                      Adjust scale, width, and height to fit your exact WordPress / Elementor section.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleResetGenDimensions}
                    className="px-2.5 py-1 rounded-lg bg-white hover:bg-gray-100 border border-orange-200 text-[11px] font-bold text-orange-800 cursor-pointer"
                  >
                    Reset Auto Size
                  </button>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
                  {/* Scale Preset */}
                  <div className="lg:col-span-4 space-y-1.5">
                    <label className="text-[11px] font-black uppercase text-gray-600">
                      Form Size Scale
                    </label>
                    <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-white border border-orange-200">
                      {(['compact', 'standard', 'large'] as const).map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => handleChangeGenScale(preset)}
                          className={`py-1.5 rounded-lg text-[11px] font-black capitalize transition-all cursor-pointer ${
                            genSizePreset === preset
                              ? 'bg-orange-600 text-white shadow-sm'
                              : 'text-slate-700 hover:bg-orange-50'
                          }`}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Width Slider & Number */}
                  <div className="lg:col-span-4 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[11px] font-black uppercase text-gray-600">
                        Width {genFullWidth ? '(100% Full)' : `(${genWidthPx}px)`}
                      </label>
                      <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-orange-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={genFullWidth}
                          onChange={(e) => setGenFullWidth(e.target.checked)}
                          className="accent-orange-600"
                        />
                        Full Width 100%
                      </label>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="range"
                        min={genFormLayout === 'horizontal' ? 680 : 360}
                        max={genFormLayout === 'horizontal' ? 1500 : 1000}
                        step={10}
                        disabled={genFullWidth}
                        value={genWidthPx}
                        onChange={(e) => setGenWidthPx(Number(e.target.value))}
                        className="flex-1 accent-orange-600 disabled:opacity-40"
                      />
                      <input
                        type="number"
                        min={320}
                        max={1800}
                        step={10}
                        disabled={genFullWidth}
                        value={genWidthPx}
                        onChange={(e) => setGenWidthPx(Number(e.target.value) || 720)}
                        className="w-20 px-2 py-1.5 rounded-lg border border-gray-300 bg-white text-xs font-bold text-slate-900 text-center disabled:opacity-50"
                      />
                    </div>
                  </div>

                  {/* Height Slider & Number */}
                  <div className="lg:col-span-4 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[11px] font-black uppercase text-gray-600">
                        Iframe Height ({genHeightPx}px)
                      </label>
                      <span className="text-[10px] text-gray-500 font-semibold">
                        Includes success bar
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="range"
                        min={genFormLayout === 'horizontal' ? 170 : 440}
                        max={genFormLayout === 'horizontal' ? 380 : 760}
                        step={5}
                        value={genHeightPx}
                        onChange={(e) => setGenHeightPx(Number(e.target.value))}
                        className="flex-1 accent-orange-600"
                      />
                      <input
                        type="number"
                        min={160}
                        max={900}
                        step={5}
                        value={genHeightPx}
                        onChange={(e) => setGenHeightPx(Number(e.target.value) || 230)}
                        className="w-20 px-2 py-1.5 rounded-lg border border-gray-300 bg-white text-xs font-bold text-slate-900 text-center"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {genError && (
                <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-xs font-bold text-red-700 flex items-center gap-2">
                  <AlertCircle size={15} />
                  {genError}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-black flex items-center gap-2 shadow-md shadow-orange-500/20 cursor-pointer"
                >
                  <Code2 size={15} />
                  Generate HTML Code
                </button>
                <span className="text-[11px] text-gray-500">
                  Saves this named form and generates ready-to-paste WordPress HTML immediately.
                </span>
              </div>
            </form>

            {/* Generated Output Area (Code + Visual Preview) */}
            {activeGeneratedForm && (
              <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-black text-slate-900">
                      Generated Form: {activeGeneratedForm.name}
                    </span>
                    <span
                      className={`text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full ${
                        activeGeneratedForm.layout === 'horizontal'
                          ? 'bg-orange-600 text-white'
                          : 'bg-slate-900 text-white'
                      }`}
                    >
                      {activeGeneratedForm.layout === 'horizontal'
                        ? 'Horizontal Banner'
                        : 'Vertical Card'}
                    </span>
                    {activeGeneratedForm.defaultService && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 border border-sky-200">
                        Default: {activeGeneratedForm.defaultService}
                      </span>
                    )}
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-200">
                      Size: {activeGeneratedForm.fullWidth ? 'Full Width 100%' : `${activeGeneratedForm.widthPx || 1120}px`} &times; {activeGeneratedForm.heightPx || 230}px ({activeGeneratedForm.sizePreset || 'standard'})
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 bg-white p-1 rounded-xl border border-gray-200">
                    <button
                      type="button"
                      onClick={() => setGenOutputTab('code')}
                      className={`px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer ${
                        genOutputTab === 'code'
                          ? 'bg-slate-900 text-white'
                          : 'text-gray-600 hover:bg-gray-100'
                      }`}
                    >
                      <Code2 size={13} />
                      HTML Code
                    </button>
                    <button
                      type="button"
                      onClick={() => setGenOutputTab('preview')}
                      className={`px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer ${
                        genOutputTab === 'preview'
                          ? 'bg-orange-600 text-white'
                          : 'text-gray-600 hover:bg-gray-100'
                      }`}
                    >
                      <Eye size={13} />
                      Visual Preview
                    </button>
                  </div>
                </div>

                {genOutputTab === 'code' ? (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleCopyGeneratedFormHtml}
                        className="px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-black flex items-center gap-1.5 shadow-sm cursor-pointer"
                      >
                        {copiedGenHtml ? <Check size={14} /> : <Copy size={14} />}
                        {copiedGenHtml ? 'Copied HTML Code!' : 'Copy HTML Code'}
                      </button>
                      <button
                        type="button"
                        onClick={handleDownloadGeneratedFormHtml}
                        className="px-4 py-2 rounded-xl bg-white hover:bg-gray-100 border border-gray-200 text-slate-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Download size={14} />
                        Download .html
                      </button>
                      <a
                        href={buildHostedQuoteFormUrl({
                          layout: activeGeneratedForm.layout,
                          formName: activeGeneratedForm.name,
                          defaultService: activeGeneratedForm.defaultService || '',
                          widthPx: activeGeneratedForm.widthPx,
                          heightPx: activeGeneratedForm.heightPx,
                          fullWidth: activeGeneratedForm.fullWidth,
                          sizePreset: activeGeneratedForm.sizePreset || 'standard',
                        })}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5"
                      >
                        Open Live Form <ExternalLink size={13} />
                      </a>
                    </div>
                    <textarea
                      readOnly
                      value={generatedCustomFormHtml}
                      rows={activeGeneratedForm.embedFormat === 'iframe' ? 9 : 16}
                      className="w-full font-mono text-[11px] leading-relaxed bg-slate-950 text-amber-100 p-4 rounded-xl border border-slate-800 outline-none resize-y"
                    />
                  </div>
                ) : activeGeneratedForm.layout === 'horizontal' ? (
                  /* Aligned 4-Column Horizontal Orange-Gradient Banner Preview */
                  <div
                    style={{
                      maxWidth: activeGeneratedForm.fullWidth
                        ? '100%'
                        : `${activeGeneratedForm.widthPx || 1120}px`,
                    }}
                    className={`mx-auto rounded-2xl bg-gradient-to-r from-[#ff5e00] via-[#ff7a14] to-[#ffd257] shadow-lg ${
                      activeGeneratedForm.sizePreset === 'compact'
                        ? 'p-3.5 space-y-2'
                        : activeGeneratedForm.sizePreset === 'large'
                        ? 'p-6 space-y-3.5'
                        : 'p-4 sm:p-5 space-y-3'
                    }`}
                  >
                    {/* Row 1: Exact 4 equal columns */}
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-3.5 items-end">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between h-[18px]">
                          <label className="text-[11.5px] font-bold text-white truncate">
                            Pickup Address <span className="text-yellow-200">*</span>
                          </label>
                          <span className="text-[9px] font-bold text-white bg-white/20 px-1.5 py-0.5 rounded-full shrink-0">
                            Auto Postal
                          </span>
                        </div>
                        <input
                          disabled
                          placeholder="City, Postal Code, Country"
                          className="w-full h-9 px-3 rounded-lg bg-white text-xs text-slate-800 border border-white shadow-sm"
                        />
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center justify-between h-[18px]">
                          <label className="text-[11.5px] font-bold text-white truncate">
                            Delivery Address <span className="text-yellow-200">*</span>
                          </label>
                          <span className="text-[9px] font-bold text-white bg-white/20 px-1.5 py-0.5 rounded-full shrink-0">
                            Auto Postal
                          </span>
                        </div>
                        <input
                          disabled
                          placeholder="City, Postal Code, Country"
                          className="w-full h-9 px-3 rounded-lg bg-white text-xs text-slate-800 border border-white shadow-sm"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[11.5px] font-bold text-white block h-[18px] leading-[18px]">
                          Email <span className="text-yellow-200">*</span>
                        </label>
                        <input
                          disabled
                          placeholder="you@example.com"
                          className="w-full h-9 px-3 rounded-lg bg-white text-xs text-slate-800 border border-white shadow-sm"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[11.5px] font-bold text-white block h-[18px] leading-[18px]">
                          Contact <span className="text-white/80 font-normal">(Optional)</span>
                        </label>
                        <input
                          disabled
                          placeholder="+971 50 000 0000"
                          className="w-full h-9 px-3 rounded-lg bg-white text-xs text-slate-800 border border-white shadow-sm"
                        />
                      </div>
                    </div>

                    {/* Row 2: Exact same 4 vertical column lines */}
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-3.5 items-end">
                      <div className="space-y-1">
                        <label className="text-[11.5px] font-bold text-white block h-[18px] leading-[18px]">
                          Choose Service <span className="text-yellow-200">*</span>
                        </label>
                        <select
                          disabled
                          value={activeGeneratedForm.defaultService || ''}
                          className="w-full h-9 px-3 rounded-lg bg-white text-xs text-slate-800 border border-white shadow-sm"
                        >
                          <option value="">-- Select service --</option>
                          {ENQUIRY_SERVICE_OPTIONS.map((svc) => (
                            <option key={svc} value={svc}>
                              {svc}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="grid grid-cols-2 gap-2 items-end">
                        <div className="space-y-1 min-w-0">
                          <label className="text-[11px] font-bold text-white block h-[18px] leading-[18px] truncate">
                            Approx. Wt <span className="text-white/80 font-normal">(Opt.)</span>
                          </label>
                          <input
                            disabled
                            placeholder="e.g. 25 kg"
                            className="w-full h-9 px-2.5 rounded-lg bg-white text-xs text-slate-800 border border-white shadow-sm"
                          />
                        </div>
                        <div className="space-y-1 min-w-0">
                          <label className="text-[11px] font-bold text-white block h-[18px] leading-[18px] truncate">
                            No. Of Boxes <span className="text-white/80 font-normal">(Opt.)</span>
                          </label>
                          <input
                            disabled
                            placeholder="e.g. 3"
                            className="w-full h-9 px-2.5 rounded-lg bg-white text-xs text-slate-800 border border-white shadow-sm"
                          />
                        </div>
                      </div>
                      <div className="space-y-1">
                        <span className="text-[11.5px] font-bold text-white block h-[18px] leading-[18px]">
                          Terms &amp; Conditions <span className="text-yellow-200">*</span>
                        </span>
                        <div className="h-9 px-2.5 rounded-lg bg-white/20 border border-white/40 flex items-center gap-2 text-[11px] text-white">
                          <input type="checkbox" checked readOnly className="accent-slate-900" />
                          <span className="truncate">
                            Accept <span className="underline font-bold text-yellow-200">Terms &amp; Conditions</span>
                          </span>
                        </div>
                      </div>
                      <div>
                        <button
                          type="button"
                          disabled
                          className="w-full h-9 rounded-lg bg-[#ffd859] border border-slate-900 text-slate-900 font-black text-xs shadow"
                        >
                          Get Free Quote
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  /* Vertical Card Preview */
                  <div
                    style={{
                      maxWidth: activeGeneratedForm.fullWidth
                        ? '100%'
                        : `${activeGeneratedForm.widthPx || 720}px`,
                    }}
                    className="mx-auto bg-white rounded-xl border border-gray-200 border-t-4 border-t-orange-600 p-4 shadow-md space-y-2.5"
                  >
                    <div className="flex items-center justify-between border-b border-gray-100 pb-2">
                      <h4 className="text-sm font-black text-slate-900">
                        Get Your Free Shipping Quote ({activeGeneratedForm.name})
                      </h4>
                      <span className="bg-orange-50 text-orange-700 border border-orange-200 text-[10px] font-black uppercase px-2 py-0.5 rounded-full">
                        24h Response
                      </span>
                    </div>
                    <div className="grid grid-cols-1 gap-2 text-xs text-slate-600">
                      <input disabled placeholder="Pickup Address * (City, Postal Code, Country)" className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50" />
                      <input disabled placeholder="Delivery Address * (City, Postal Code, Country)" className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50" />
                      <div className="grid grid-cols-2 gap-2">
                        <input disabled placeholder="Email *" className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50" />
                        <input disabled placeholder="Contact (Optional)" className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50" />
                      </div>
                      <select disabled value={activeGeneratedForm.defaultService || ''} className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50">
                        <option value="">Choose Service *</option>
                        {ENQUIRY_SERVICE_OPTIONS.map((svc) => (
                          <option key={svc} value={svc}>{svc}</option>
                        ))}
                      </select>
                      <div className="grid grid-cols-2 gap-2">
                        <input disabled placeholder="Approximate Weight (Optional)" className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50" />
                        <input disabled placeholder="No. Of Boxes (Optional)" className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50" />
                      </div>
                      <button type="button" disabled className="w-full py-2 rounded-lg bg-gradient-to-r from-orange-600 to-orange-500 text-white font-black text-xs">
                        Get Free Quote
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Saved Named Website Forms List */}
            {websiteForms.length > 0 && (
              <div className="space-y-2.5 pt-2 border-t border-gray-100">
                <h4 className="text-xs font-black uppercase tracking-wider text-gray-500">
                  Saved Website Page Forms
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                  {websiteForms.map((wf) => {
                    const isSelected = activeGeneratedForm?.id === wf.id;
                    return (
                      <div
                        key={wf.id}
                        className={`rounded-xl border p-3.5 flex flex-col justify-between gap-3 transition-all ${
                          isSelected
                            ? 'border-orange-500 bg-orange-50/50 ring-1 ring-orange-200'
                            : 'border-gray-200 bg-white hover:border-orange-300'
                        }`}
                      >
                        <div className="space-y-1">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-sm font-black text-slate-900 leading-snug">
                              {wf.name}
                            </p>
                            <span
                              className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full shrink-0 ${
                                wf.layout === 'horizontal'
                                  ? 'bg-orange-100 text-orange-800 border border-orange-300'
                                  : 'bg-slate-100 text-slate-700 border border-slate-300'
                              }`}
                            >
                              {wf.layout}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] text-gray-500">
                            <span>{wf.embedFormat === 'iframe' ? 'WP.com Safe Iframe' : 'Inline HTML'}</span>
                            <span>&bull;</span>
                            <span>
                              {wf.fullWidth ? '100%' : `${wf.widthPx || (wf.layout === 'horizontal' ? 1120 : 720)}px`} &times;{' '}
                              {wf.heightPx || (wf.layout === 'horizontal' ? 230 : 550)}px
                            </span>
                            {wf.defaultService && (
                              <>
                                <span>&bull;</span>
                                <span className="font-bold text-sky-700">{wf.defaultService}</span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              const rec = getRecommendedFormDimensions(
                                wf.layout,
                                wf.sizePreset || 'standard'
                              );
                              setActiveGeneratedForm(wf);
                              setGenFormName(wf.name);
                              setGenFormLayout(wf.layout);
                              setGenDefaultService((wf.defaultService as any) || '');
                              setGenEmbedFormat(wf.embedFormat);
                              setGenSizePreset(wf.sizePreset || 'standard');
                              setGenWidthPx(wf.widthPx || rec.widthPx);
                              setGenHeightPx(wf.heightPx || rec.heightPx);
                              setGenFullWidth(Boolean(wf.fullWidth));
                              setGenOutputTab('code');
                              setCopiedGenHtml(false);
                            }}
                            className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                          >
                            <Code2 size={12} />
                            View / Copy HTML
                          </button>
                          <a
                            href={buildHostedQuoteFormUrl({
                              layout: wf.layout,
                              formName: wf.name,
                              defaultService: wf.defaultService || '',
                              widthPx: wf.widthPx,
                              heightPx: wf.heightPx,
                              fullWidth: wf.fullWidth,
                              sizePreset: wf.sizePreset || 'standard',
                            })}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-1.5 rounded-lg bg-orange-50 hover:bg-orange-100 text-orange-700 border border-orange-200"
                            title="Open Live Form"
                          >
                            <ExternalLink size={13} />
                          </a>
                          {onDeleteWebsiteForm && (
                            <button
                              type="button"
                              onClick={() => {
                                if (window.confirm(`Delete saved form "${wf.name}"?`)) {
                                  onDeleteWebsiteForm(wf.id);
                                  if (activeGeneratedForm?.id === wf.id) {
                                    setActiveGeneratedForm(null);
                                  }
                                }
                              }}
                              className="p-1.5 rounded-lg bg-red-50 hover:bg-red-600 text-red-600 hover:text-white transition-colors cursor-pointer"
                              title="Delete Form"
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB 3: REPRESENTATIVE EMAIL SIGNATURES MANAGER
          ===================================================================== */}
      {subTab === 'signatures' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <div className="xl:col-span-7 bg-white rounded-2xl border border-gray-100 shadow-sm p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-black text-gray-900 flex items-center gap-2">
                  <PenTool size={18} className="text-purple-600" />
                  Representative Outlook Email &amp; Signature
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  Microsoft Graph does not auto-attach desktop Outlook signatures — configure each representative&apos;s CRM signature here so every quoted email looks official.
                </p>
              </div>
              {sigSavedNotice && (
                <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-3 py-1 rounded-full flex items-center gap-1">
                  <CheckCircle2 size={14} /> Signature Saved
                </span>
              )}
            </div>

            {/* Representative Selector */}
            <div className="space-y-1">
              <label className="text-[11px] font-black uppercase text-gray-500">
                Select Sales Representative
              </label>
              <select
                value={selectedSigUserId}
                onChange={(e) => handleSelectSigUser(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-purple-200 bg-purple-50/60 text-sm font-bold text-slate-900 outline-none focus:ring-2 focus:ring-purple-500"
              >
                {editableUsers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({u.email}) — {u.role}
                  </option>
                ))}
              </select>
            </div>

            <form onSubmit={handleSaveSignatureSubmit} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1">
                  <label className="text-[11px] font-black uppercase text-gray-500">
                    Display Name in Signature
                  </label>
                  <input
                    required
                    value={sigDraft.userName}
                    onChange={(e) => setSigDraft({ ...sigDraft, userName: e.target.value })}
                    className="w-full px-3.5 py-2 rounded-lg border border-amber-200 bg-amber-50 text-sm font-semibold text-slate-900 outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-black uppercase text-gray-500">
                    Representative Outlook Email (From Address)
                  </label>
                  <input
                    type="email"
                    required
                    value={sigDraft.outlookEmail}
                    onChange={(e) => setSigDraft({ ...sigDraft, outlookEmail: e.target.value })}
                    placeholder="repname@carryint.com"
                    className="w-full px-3.5 py-2 rounded-lg border border-amber-200 bg-amber-50 text-sm font-semibold text-slate-900 outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1">
                  <label className="text-[11px] font-black uppercase text-gray-500">
                    Job Title / Designation
                  </label>
                  <input
                    value={sigDraft.jobTitle}
                    onChange={(e) => setSigDraft({ ...sigDraft, jobTitle: e.target.value })}
                    placeholder="e.g. Senior Logistics Consultant"
                    className="w-full px-3.5 py-2 rounded-lg border border-gray-200 bg-gray-50 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-black uppercase text-gray-500">
                    Department
                  </label>
                  <input
                    value={sigDraft.department || ''}
                    onChange={(e) => setSigDraft({ ...sigDraft, department: e.target.value })}
                    placeholder="e.g. Air & Sea Freight Division"
                    className="w-full px-3.5 py-2 rounded-lg border border-gray-200 bg-gray-50 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div className="space-y-1">
                  <label className="text-[11px] font-black uppercase text-gray-500">
                    Direct Phone
                  </label>
                  <input
                    value={sigDraft.phone || ''}
                    onChange={(e) => setSigDraft({ ...sigDraft, phone: e.target.value })}
                    placeholder="+971 4 000 0000"
                    className="w-full px-3.5 py-2 rounded-lg border border-gray-200 bg-gray-50 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-black uppercase text-gray-500">
                    WhatsApp
                  </label>
                  <input
                    value={sigDraft.whatsapp || ''}
                    onChange={(e) => setSigDraft({ ...sigDraft, whatsapp: e.target.value })}
                    placeholder="+971 50 000 0000"
                    className="w-full px-3.5 py-2 rounded-lg border border-gray-200 bg-gray-50 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-black uppercase text-gray-500">
                    Website
                  </label>
                  <input
                    value={sigDraft.website || ''}
                    onChange={(e) => setSigDraft({ ...sigDraft, website: e.target.value })}
                    placeholder="https://carryint.com"
                    className="w-full px-3.5 py-2 rounded-lg border border-gray-200 bg-gray-50 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-black uppercase text-gray-500">
                  Signature Tagline / Footer Note
                </label>
                <input
                  value={sigDraft.customNote || ''}
                  onChange={(e) => setSigDraft({ ...sigDraft, customNote: e.target.value })}
                  placeholder="Air Cargo • Sea Cargo • Home Moving • Baggage Shipping"
                  className="w-full px-3.5 py-2 rounded-lg border border-gray-200 bg-gray-50 text-xs text-slate-900 outline-none focus:ring-2 focus:ring-orange-500"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-black uppercase text-gray-500">
                  Custom HTML Signature Override (Optional)
                </label>
                <textarea
                  rows={3}
                  value={sigDraft.customHtml || ''}
                  onChange={(e) => setSigDraft({ ...sigDraft, customHtml: e.target.value })}
                  placeholder="Leave blank to use the clean auto-formatted Carryint Outlook signature above, or paste custom HTML signature here."
                  className="w-full px-3.5 py-2 rounded-lg border border-gray-200 bg-gray-50 font-mono text-[11px] text-slate-900 outline-none focus:ring-2 focus:ring-orange-500"
                />
              </div>

              <div className="flex flex-wrap items-center gap-5 pt-1">
                <label className="flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sigDraft.enabled}
                    onChange={(e) => setSigDraft({ ...sigDraft, enabled: e.target.checked })}
                    className="w-4 h-4 accent-orange-600"
                  />
                  Auto-attach signature to outgoing quote emails
                </label>
                <label className="flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sigDraft.includeCompanyLogo}
                    onChange={(e) =>
                      setSigDraft({ ...sigDraft, includeCompanyLogo: e.target.checked })
                    }
                    className="w-4 h-4 accent-orange-600"
                  />
                  Include company logo
                </label>
              </div>

              <button
                type="submit"
                className="w-full py-3 rounded-xl bg-purple-700 hover:bg-purple-800 text-white font-black text-xs flex items-center justify-center gap-1.5 shadow-md cursor-pointer"
              >
                <Save size={15} />
                Save Representative Signature
              </button>
            </form>
          </div>

          {/* Live Signature Preview */}
          <div className="xl:col-span-5 bg-white rounded-2xl border border-gray-100 shadow-sm p-5 sm:p-6 space-y-4">
            <h4 className="text-sm font-black text-gray-900 uppercase tracking-wider">
              Live Outlook Signature Preview
            </h4>
            <p className="text-xs text-gray-500">
              This exact signature block will be appended at the bottom of every threaded Outlook quote sent by <strong>{sigDraft.userName}</strong>.
            </p>
            <div className="p-4 rounded-xl bg-gray-50 border border-gray-200 overflow-x-auto">
              <p className="text-xs text-slate-600 mb-3">
                Best regards,
              </p>
              {sigDraft.enabled ? (
                <div
                  dangerouslySetInnerHTML={{
                    __html: renderSignatureHtml(sigDraft, companyInfo),
                  }}
                />
              ) : (
                <p className="text-xs italic text-gray-400">Signature disabled for this representative.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL: THREADED OUTLOOK QUOTE & REPLY COMPOSER
          ===================================================================== */}
      {activeReplyEnquiry && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto no-print">
          <div className="bg-white rounded-2xl shadow-2xl border border-gray-200 max-w-3xl w-full max-h-[92vh] overflow-y-auto">
            {/* Modal Header */}
            <div className="sticky top-0 z-10 bg-slate-900 text-white px-5 py-4 flex items-center justify-between rounded-t-2xl">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-black px-2 py-0.5 rounded bg-orange-500 text-white">
                    {activeReplyEnquiry.enquiryNumber}
                  </span>
                  <span className="text-xs font-bold text-orange-300">
                    {activeReplyEnquiry.serviceType}
                  </span>
                </div>
                <h3 className="text-base font-black mt-1">
                  Send Threaded Quote via Outlook
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveReplyEnquiry(null)}
                className="p-2 rounded-xl text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            <div className="p-5 sm:p-6 space-y-5">
              {/* Connected Email Thread History */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-black uppercase tracking-widest text-slate-500 flex items-center gap-1.5">
                    <Link2 size={12} className="text-orange-500" />
                    Connected Outlook Thread ({activeReplyEnquiry.emailLogs?.length || 0} messages)
                  </span>
                  {activeReplyEnquiry.threadRootMessageId && (
                    <span className="text-[10px] font-mono text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                      Thread Linked
                    </span>
                  )}
                </div>

                {(activeReplyEnquiry.emailLogs || []).map((log, index) => (
                  <div
                    key={log.id}
                    className="bg-white p-2.5 rounded-lg border border-gray-200 text-[11px] flex flex-col sm:flex-row sm:items-center justify-between gap-1.5"
                  >
                    <div className="min-w-0">
                      <span className="font-black text-slate-900">
                        #{index + 1}{' '}
                        {log.direction === 'OUTBOUND_AUTO'
                          ? 'Auto-Confirmation'
                          : 'Sales Quote Reply'}
                      </span>{' '}
                      <span className="text-gray-500">
                        From <strong>{log.fromEmail}</strong> → {log.toEmail}
                        {log.ccEmails && log.ccEmails.length > 0
                          ? ` (CC: ${log.ccEmails.join(', ')})`
                          : ''}
                      </span>
                    </div>
                    <span
                      className={`text-[10px] font-black px-2 py-0.5 rounded-full shrink-0 self-start sm:self-center ${
                        log.deliveryStatus === 'SENT'
                          ? 'bg-emerald-100 text-emerald-800'
                          : log.deliveryStatus === 'OUTLOOK_DRAFT'
                          ? 'bg-blue-100 text-blue-800'
                          : log.deliveryStatus === 'FAILED'
                          ? 'bg-red-100 text-red-700'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {log.deliveryStatus}
                    </span>
                  </div>
                ))}
              </div>

              {/* From / To / CC / Subject */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1">
                  <label className="text-[11px] font-black uppercase text-gray-500">
                    Sending Representative Account
                  </label>
                  {canManageAllSignatures ? (
                    <select
                      value={selectedSenderUserId}
                      onChange={(e) => handleSenderRepChange(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-amber-200 bg-amber-50 text-xs font-bold text-slate-900 outline-none focus:ring-2 focus:ring-orange-500"
                    >
                      {users.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name} ({getSignatureForUser(u.id).outlookEmail})
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div className="px-3 py-2 rounded-lg border border-amber-200 bg-amber-50 text-xs font-bold text-slate-900">
                      {currentUser?.name}
                    </div>
                  )}
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-black uppercase text-gray-500">
                    From (Representative Outlook Email)
                  </label>
                  <input
                    type="email"
                    value={customFromEmail}
                    onChange={(e) => setCustomFromEmail(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-amber-200 bg-amber-50 text-xs font-bold text-slate-900 outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1">
                  <label className="text-[11px] font-black uppercase text-gray-500">
                    To (Customer Email)
                  </label>
                  <input
                    readOnly
                    value={activeReplyEnquiry.email}
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-100 text-xs font-bold text-slate-700"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-black uppercase text-gray-500">
                    CC (Auto-includes {automationConfig.companyInboxEmail || DEFAULT_COMPANY_INBOX})
                  </label>
                  <div className="flex items-center gap-1.5 flex-wrap px-2.5 py-1.5 rounded-lg border border-orange-200 bg-orange-50/50">
                    <span className="text-[11px] font-black px-2 py-0.5 rounded bg-orange-600 text-white">
                      {automationConfig.companyInboxEmail || DEFAULT_COMPANY_INBOX}
                    </span>
                    <input
                      type="text"
                      value={extraCc}
                      onChange={(e) => setExtraCc(e.target.value)}
                      placeholder="+ optional extra CC..."
                      className="flex-1 min-w-[120px] bg-transparent text-xs outline-none text-slate-900"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-black uppercase text-gray-500">
                  Subject (Threaded Follow-Up)
                </label>
                <input
                  type="text"
                  value={replySubject}
                  onChange={(e) => setReplySubject(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-lg border border-gray-200 bg-gray-50 text-xs font-bold text-slate-900 outline-none focus:ring-2 focus:ring-orange-500"
                />
              </div>

              {/* Optional Linked CRM Quotation */}
              <div className="space-y-1">
                <label className="text-[11px] font-black uppercase text-gray-500">
                  Embed CRM Quotation Breakdown (Optional)
                </label>
                <select
                  value={selectedQuotationId}
                  onChange={(e) => setSelectedQuotationId(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-lg border border-gray-200 bg-gray-50 text-xs font-semibold text-slate-900 outline-none focus:ring-2 focus:ring-orange-500"
                >
                  <option value="">-- Send message without embedded quotation table --</option>
                  {quotations.map((q) => (
                    <option key={q.id} value={q.id}>
                      {q.quotationNumber} — {q.customerName} ({formatCurrency(q.totalAmount)})
                    </option>
                  ))}
                </select>
              </div>

              {/* Message Textarea */}
              <div className="space-y-1">
                <label className="text-[11px] font-black uppercase text-gray-500">
                  Quote Message
                </label>
                <textarea
                  rows={6}
                  value={replyMessage}
                  onChange={(e) => setReplyMessage(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-amber-200 bg-amber-50/40 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-orange-500"
                />
              </div>

              {/* Signature Preview Strip */}
              <div className="bg-gray-50 border border-gray-200 rounded-xl p-3">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-gray-500">
                    Attached Representative Signature ({activeSenderSignature.userName})
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveReplyEnquiry(null);
                      setSubTab('signatures');
                      handleSelectSigUser(selectedSenderUserId);
                    }}
                    className="text-[11px] font-bold text-purple-700 hover:underline cursor-pointer"
                  >
                    Customize Signature
                  </button>
                </div>
                {activeSenderSignature.enabled ? (
                  <div
                    className="scale-[0.95] origin-top-left"
                    dangerouslySetInnerHTML={{
                      __html: renderSignatureHtml(activeSenderSignature, companyInfo),
                    }}
                  />
                ) : (
                  <p className="text-xs text-gray-400 italic">Signature is currently disabled for this rep.</p>
                )}
              </div>

              {/* Feedback banner */}
              {replyResult && (
                <div
                  className={`p-3.5 rounded-xl border text-xs font-bold flex items-start gap-2 ${
                    replyResult.type === 'success'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : replyResult.type === 'info'
                      ? 'bg-blue-50 border-blue-200 text-blue-800'
                      : 'bg-red-50 border-red-200 text-red-800'
                  }`}
                >
                  {replyResult.type === 'success' ? (
                    <CheckCircle2 size={16} className="shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle size={16} className="shrink-0 mt-0.5" />
                  )}
                  <div className="space-y-1">
                    <p>{replyResult.text}</p>
                    {replyResult.needsSetup && (
                      <p className="font-normal text-[11px]">
                        Configure Azure Entra ID secrets in Supabase (see{' '}
                        <strong>Automation &amp; WordPress Form → Outlook Graph API Setup</strong>), or use the{' '}
                        <strong>Open in Outlook Web / Desktop</strong> buttons below right now.
                      </p>
                    )}
                  </div>
                </div>
              )}

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-gray-100">
                <button
                  type="button"
                  disabled={isSendingReply}
                  onClick={handleSendOutlookQuote}
                  className="flex-1 min-w-[210px] bg-orange-600 hover:bg-orange-700 disabled:opacity-60 text-white py-3 px-4 rounded-xl text-xs font-black flex items-center justify-center gap-2 shadow-md cursor-pointer"
                >
                  <Send size={15} />
                  {isSendingReply ? 'Sending via Outlook...' : 'Send Threaded Quote via Outlook'}
                </button>

                <button
                  type="button"
                  onClick={() => handleOpenInOutlookFallback('web')}
                  className="px-3.5 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  title="Open Outlook Web compose with To, CC info@carryint.com, Subject & copy signature"
                >
                  <ExternalLink size={14} />
                  Outlook Web
                </button>

                <button
                  type="button"
                  onClick={() => handleOpenInOutlookFallback('desktop')}
                  className="px-3.5 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  title="Open Outlook Desktop app with To, CC info@carryint.com & copy signature"
                >
                  <Mail size={14} />
                  Outlook App
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL: ADD / TEST WEBSITE ENQUIRY
          ===================================================================== */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto no-print">
          <div className="bg-white rounded-2xl shadow-2xl border border-gray-200 max-w-lg w-full overflow-hidden">
            <div className="bg-slate-900 text-white px-5 py-4 flex items-center justify-between">
              <h3 className="text-base font-black">Add / Test Quote Enquiry</h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleAddTestEnquiry} className="p-5 space-y-3.5">
              <div className="space-y-1">
                <label className="text-[11px] font-black uppercase text-gray-500">
                  Pickup Address (City, Postal, Country) *
                </label>
                <input
                  required
                  value={testForm.pickupAddress}
                  onChange={(e) => setTestForm({ ...testForm, pickupAddress: e.target.value })}
                  placeholder="Dubai, 00000, United Arab Emirates"
                  className="w-full px-3.5 py-2 rounded-lg border border-amber-200 bg-amber-50 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-orange-500"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-black uppercase text-gray-500">
                  Delivery Address (City, Postal, Country) *
                </label>
                <input
                  required
                  value={testForm.deliveryAddress}
                  onChange={(e) => setTestForm({ ...testForm, deliveryAddress: e.target.value })}
                  placeholder="London, SW1A 1AA, United Kingdom"
                  className="w-full px-3.5 py-2 rounded-lg border border-amber-200 bg-amber-50 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-orange-500"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-black uppercase text-gray-500">
                    Customer Email *
                  </label>
                  <input
                    type="email"
                    required
                    value={testForm.email}
                    onChange={(e) => setTestForm({ ...testForm, email: e.target.value })}
                    placeholder="customer@example.com"
                    className="w-full px-3.5 py-2 rounded-lg border border-amber-200 bg-amber-50 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-black uppercase text-gray-500">
                    Contact Phone (Optional)
                  </label>
                  <input
                    type="tel"
                    value={testForm.phone}
                    onChange={(e) => setTestForm({ ...testForm, phone: e.target.value })}
                    placeholder="+971 50 000 0000"
                    className="w-full px-3.5 py-2 rounded-lg border border-gray-200 bg-gray-50 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-black uppercase text-gray-500">
                  Choose Service *
                </label>
                <select
                  value={testForm.serviceType}
                  onChange={(e) =>
                    setTestForm({ ...testForm, serviceType: e.target.value as EnquiryServiceType })
                  }
                  className="w-full px-3.5 py-2 rounded-lg border border-amber-200 bg-amber-50 text-sm font-bold text-slate-900 outline-none focus:ring-2 focus:ring-orange-500"
                >
                  {ENQUIRY_SERVICE_OPTIONS.map((svc) => (
                    <option key={svc} value={svc}>
                      {svc}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-black uppercase text-gray-500">
                    Approximate Weight (Optional)
                  </label>
                  <input
                    type="text"
                    value={testForm.approximateWeight}
                    onChange={(e) =>
                      setTestForm({ ...testForm, approximateWeight: e.target.value })
                    }
                    placeholder="e.g. 25 kg"
                    className="w-full px-3.5 py-2 rounded-lg border border-gray-200 bg-gray-50 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-black uppercase text-gray-500">
                    No. Of Boxes (Optional)
                  </label>
                  <input
                    type="text"
                    value={testForm.numberOfBoxes}
                    onChange={(e) => setTestForm({ ...testForm, numberOfBoxes: e.target.value })}
                    placeholder="e.g. 3"
                    className="w-full px-3.5 py-2 rounded-lg border border-gray-200 bg-gray-50 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>
              </div>

              <label className="flex items-start gap-2 p-2.5 rounded-lg bg-gray-50 border border-gray-200 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={testForm.termsAccepted}
                  onChange={(e) => setTestForm({ ...testForm, termsAccepted: e.target.checked })}
                  className="mt-0.5 accent-orange-600"
                />
                <span>
                  Terms &amp; Conditions accepted (
                  <a
                    href={automationConfig.termsUrl || DEFAULT_TERMS_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-orange-600 font-bold underline"
                  >
                    {automationConfig.termsUrl || DEFAULT_TERMS_URL}
                  </a>
                  )
                </span>
              </label>

              <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={testForm.useLiveWebhook}
                  onChange={(e) => setTestForm({ ...testForm, useLiveWebhook: e.target.checked })}
                  className="w-4 h-4 accent-orange-600"
                />
                Test via Live Supabase Edge Function (also sends real Outlook confirmation email)
              </label>

              {testFeedback && (
                <div
                  className={`p-3 rounded-xl text-xs font-bold ${
                    testFeedback.type === 'ok'
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : 'bg-red-50 text-red-700 border border-red-200'
                  }`}
                >
                  {testFeedback.text}
                </div>
              )}

              <div className="flex gap-2 pt-2">
                <button
                  type="submit"
                  disabled={isSubmittingTest}
                  className="flex-1 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-black text-xs shadow-sm cursor-pointer disabled:opacity-60"
                >
                  {isSubmittingTest ? 'Submitting...' : 'Get Free Quote (Add Enquiry)'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold text-xs cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default EnquiriesManagement;
