import {
  CompanyInfo,
  Enquiry,
  EnquiryAutomationConfig,
  EnquiryServiceType,
  Quotation,
  RepresentativeSignature,
  User,
  WebsiteFormLayout,
  WebsiteFormSizePreset,
} from './types';
import { formatCurrency } from './utils';

export const SUPABASE_PROJECT_URL = 'https://beqyvmcizjlcmkpqdkio.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_Oco4p6m_Ap_trLAcNev_gQ_XfEW1-ys';
export const DEFAULT_COMPANY_INBOX = 'info@carryint.com';
export const DEFAULT_TERMS_URL = 'https://carryint.com/terms-of-use/';

export const ENQUIRY_SERVICE_OPTIONS: EnquiryServiceType[] = [
  'Air Cargo',
  'Sea Cargo',
  'Home Moving',
  'Baggage Shipping',
];

export const DEFAULT_ENQUIRY_AUTOMATION_CONFIG: EnquiryAutomationConfig = {
  id: 'default',
  companyInboxEmail: DEFAULT_COMPANY_INBOX,
  termsUrl: DEFAULT_TERMS_URL,
  supabaseEdgeFunctionUrl: `${SUPABASE_PROJECT_URL}/functions/v1/enquiry-intake`,
  replyEdgeFunctionUrl: `${SUPABASE_PROJECT_URL}/functions/v1/enquiry-outlook-reply`,
  autoConfirmCustomer: true,
  autoNotifyCompany: true,
  connectedThreadMode: 'SINGLE_CC_THREAD',
  allowedOrigins: 'https://carryint.com, https://www.carryint.com',
  confirmationSubjectTemplate: 'Quote Enquiry Received [{{enquiryNumber}}] - {{serviceType}}',
  confirmationMessageIntro:
    'We have successfully received your shipping enquiry! Our logistics team will review your route details and contact you within 24 hours (during the next working hours) on this same email thread with your personalized quotation.',
  addressAutocompleteMode: 'GOOGLE_WITH_FALLBACK',
  googleMapsApiKey: '',
  updatedAt: new Date().toISOString(),
};

export const escapeHtml = (input: string = ''): string =>
  String(input)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

export const sortEnquiriesNewestFirst = (list: Enquiry[]): Enquiry[] =>
  [...list].sort((a, b) => {
    const tA = new Date(a.createdAt || 0).getTime();
    const tB = new Date(b.createdAt || 0).getTime();
    if (tB !== tA) return tB - tA;
    return (b.enquiryNumber || '').localeCompare(a.enquiryNumber || '');
  });

export const generateEnquiryNumber = (existing: Enquiry[]): string => {
  const year = new Date().getFullYear();
  const prefix = `ENQ-${year}-`;
  let maxNum = 0;
  for (const e of existing) {
    if (e.enquiryNumber?.startsWith(prefix)) {
      const n = parseInt(e.enquiryNumber.slice(prefix.length), 10);
      if (!Number.isNaN(n) && n > maxNum) maxNum = n;
    }
  }
  return `${prefix}${String(maxNum + 1).padStart(4, '0')}`;
};

export const buildThreadSubject = (
  enquiryNumber: string,
  serviceType: string,
  template?: string
): string => {
  const tpl = template || DEFAULT_ENQUIRY_AUTOMATION_CONFIG.confirmationSubjectTemplate;
  return tpl
    .replace(/\{\{enquiryNumber\}\}/g, enquiryNumber)
    .replace(/\{\{serviceType\}\}/g, serviceType);
};

export const buildDefaultSignature = (
  user: User,
  companyInfo?: CompanyInfo
): RepresentativeSignature => ({
  userId: user.id,
  userName: user.name,
  outlookEmail: user.email,
  jobTitle:
    user.role === 'ADMIN'
      ? 'Managing Director'
      : user.role === 'MANAGER'
      ? 'Operations & Sales Manager'
      : user.role === 'ACCOUNTANT'
      ? 'Accounts Executive'
      : 'Logistics & Sales Consultant',
  department: user.department || 'International Freight & Logistics',
  phone: user.phone || companyInfo?.contact || '',
  whatsapp: user.phone || '',
  website: companyInfo?.website || 'https://carryint.com',
  customNote: 'Air Cargo • Sea Cargo • Home Moving • Baggage Shipping',
  customHtml: '',
  includeCompanyLogo: true,
  enabled: true,
  updatedAt: new Date().toISOString(),
});

/**
 * Generates an Outlook-compatible (table-based, inline-CSS) HTML email signature
 * for a sales representative.
 */
export const renderSignatureHtml = (
  signature: RepresentativeSignature | null | undefined,
  companyInfo?: CompanyInfo
): string => {
  if (!signature || !signature.enabled) return '';

  if (signature.customHtml && signature.customHtml.trim()) {
    return `<div style="margin-top:20px;padding-top:14px;border-top:1px solid #e5e7eb;">${signature.customHtml}</div>`;
  }

  const companyName = escapeHtml(companyInfo?.name || 'Carryint Shipping Services L.L.C');
  const companyAddress = escapeHtml(companyInfo?.address || '');
  const logoUrl =
    signature.includeCompanyLogo && companyInfo?.logoUrl && /^https?:\/\//i.test(companyInfo.logoUrl)
      ? companyInfo.logoUrl
      : '';
  const safeWebsite = signature.website
    ? /^https?:\/\//i.test(signature.website)
      ? signature.website
      : `https://${signature.website}`
    : 'https://carryint.com';

  return `
<table cellpadding="0" cellspacing="0" border="0" style="margin-top:22px;padding-top:16px;border-top:2px solid #f97316;font-family:Arial,Helvetica,sans-serif;color:#1e293b;max-width:560px;width:100%;">
  <tr>
    ${
      logoUrl
        ? `<td style="vertical-align:top;padding-right:14px;width:72px;">
             <img src="${escapeHtml(logoUrl)}" alt="${companyName}" width="64" style="display:block;max-width:64px;height:auto;border:0;" />
           </td>`
        : ''
    }
    <td style="vertical-align:top;line-height:1.45;">
      <div style="font-size:15px;font-weight:700;color:#0f172a;">${escapeHtml(signature.userName)}</div>
      ${
        signature.jobTitle || signature.department
          ? `<div style="font-size:12px;font-weight:600;color:#ea580c;margin-top:1px;">${escapeHtml(
              [signature.jobTitle, signature.department].filter(Boolean).join(' | ')
            )}</div>`
          : ''
      }
      <div style="font-size:12px;font-weight:700;color:#334155;margin-top:4px;">${companyName}</div>
      <div style="font-size:12px;color:#475569;margin-top:4px;">
        <span>Email: <a href="mailto:${escapeHtml(signature.outlookEmail)}" style="color:#ea580c;text-decoration:none;">${escapeHtml(signature.outlookEmail)}</a></span>
        ${signature.phone ? ` &nbsp;|&nbsp; <span>Tel: ${escapeHtml(signature.phone)}</span>` : ''}
        ${signature.whatsapp ? ` &nbsp;|&nbsp; <span>WhatsApp: ${escapeHtml(signature.whatsapp)}</span>` : ''}
      </div>
      <div style="font-size:11px;color:#64748b;margin-top:2px;">
        <a href="${escapeHtml(safeWebsite)}" target="_blank" rel="noopener noreferrer" style="color:#0f172a;font-weight:600;text-decoration:none;">${escapeHtml(
          signature.website || 'https://carryint.com'
        )}</a>
        ${companyAddress ? ` &nbsp;•&nbsp; ${companyAddress}` : ''}
      </div>
      ${
        signature.customNote
          ? `<div style="font-size:11px;color:#94a3b8;margin-top:6px;font-style:italic;">${escapeHtml(
              signature.customNote
            )}</div>`
          : ''
      }
    </td>
  </tr>
</table>`.trim();
};

/**
 * Generates the Outlook-ready HTML body for a threaded Sales Quote reply.
 */
export const buildQuoteEmailHtml = (params: {
  enquiry: Enquiry;
  messageText: string;
  quotation?: Quotation | null;
  signature?: RepresentativeSignature | null;
  companyInfo?: CompanyInfo;
  termsUrl?: string;
}): string => {
  const { enquiry, messageText, quotation, signature, companyInfo, termsUrl } = params;
  const formattedMessage = escapeHtml(messageText).replace(/\r?\n/g, '<br />');

  const quotationBlock = quotation
    ? `
<table cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;margin:18px 0;border:1px solid #fed7aa;border-radius:8px;border-collapse:separate;overflow:hidden;font-family:Arial,Helvetica,sans-serif;">
  <tr>
    <td style="background:#0f172a;color:#ffffff;padding:12px 16px;">
      <div style="font-size:11px;text-transform:uppercase;letter-spacing:1px;color:#fb923c;font-weight:700;">Official Price Quotation</div>
      <div style="font-size:16px;font-weight:700;margin-top:2px;">${escapeHtml(quotation.quotationNumber)} &nbsp;•&nbsp; Total: ${escapeHtml(
        formatCurrency(quotation.totalAmount)
      )}</div>
      <div style="font-size:11px;color:#cbd5e1;margin-top:2px;">Valid Until: ${escapeHtml(
        new Date(quotation.validityDate).toLocaleDateString()
      )}</div>
    </td>
  </tr>
  <tr>
    <td style="padding:14px 16px;background:#fff7ed;font-size:12px;color:#334155;">
      <div style="margin-bottom:6px;"><strong>Pickup:</strong> ${escapeHtml(
        quotation.pickupAddress || enquiry.pickupAddress
      )}</div>
      <div style="margin-bottom:10px;"><strong>Delivery:</strong> ${escapeHtml(
        quotation.deliveryAddress || enquiry.deliveryAddress
      )}</div>
      <table cellpadding="6" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;background:#ffffff;border:1px solid #e2e8f0;font-size:12px;">
        <thead>
          <tr style="background:#f8fafc;color:#475569;text-align:left;">
            <th style="border-bottom:1px solid #e2e8f0;">Service / Commodity</th>
            <th style="border-bottom:1px solid #e2e8f0;text-align:center;">Qty / Wt</th>
            <th style="border-bottom:1px solid #e2e8f0;text-align:right;">Amount (AED)</th>
          </tr>
        </thead>
        <tbody>
          ${quotation.items
            .map((it) => {
              const lineTotal = it.price + it.price * ((it.vatPercent || 0) / 100);
              return `<tr>
                <td style="border-bottom:1px solid #f1f5f9;"><strong>${escapeHtml(
                  it.commodityType
                )}</strong>${it.description ? `<br/><span style="color:#64748b;font-size:11px;">${escapeHtml(it.description)}</span>` : ''}</td>
                <td style="border-bottom:1px solid #f1f5f9;text-align:center;">${it.quantity || 1} pcs${
                it.weight ? ` / ${it.weight} kg` : ''
              }</td>
                <td style="border-bottom:1px solid #f1f5f9;text-align:right;font-weight:700;">${lineTotal.toFixed(2)}</td>
              </tr>`;
            })
            .join('')}
        </tbody>
        <tfoot>
          <tr style="background:#fff7ed;">
            <td colspan="2" style="font-weight:700;text-align:right;color:#0f172a;">Total Quoted Price:</td>
            <td style="font-weight:700;text-align:right;color:#ea580c;font-size:14px;">${escapeHtml(
              formatCurrency(quotation.totalAmount)
            )}</td>
          </tr>
        </tfoot>
      </table>
    </td>
  </tr>
</table>`
    : '';

  const enquiryRefCard = `
<table cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;margin-top:16px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#475569;">
  <tr>
    <td style="padding:10px 14px;">
      <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.8px;color:#64748b;margin-bottom:6px;">
        Reference Enquiry #${escapeHtml(enquiry.enquiryNumber)} (${escapeHtml(enquiry.serviceType)})
      </div>
      <div><strong>Pickup:</strong> ${escapeHtml(enquiry.pickupAddress)}</div>
      <div style="margin-top:3px;"><strong>Delivery:</strong> ${escapeHtml(enquiry.deliveryAddress)}</div>
      ${
        enquiry.phone
          ? `<div style="margin-top:3px;"><strong>Contact:</strong> ${escapeHtml(enquiry.phone)}</div>`
          : ''
      }
      ${
        enquiry.approximateWeight || enquiry.numberOfBoxes
          ? `<div style="margin-top:3px;"><strong>Cargo Estimate:</strong> ${escapeHtml(
              [
                enquiry.approximateWeight ? `Approx. Weight: ${enquiry.approximateWeight}` : '',
                enquiry.numberOfBoxes ? `No. of Boxes: ${enquiry.numberOfBoxes}` : '',
              ]
                .filter(Boolean)
                .join(' • ')
            )}</div>`
          : ''
      }
    </td>
  </tr>
</table>`;

  const sigHtml = renderSignatureHtml(signature, companyInfo);
  const termsLink = escapeHtml(termsUrl || DEFAULT_TERMS_URL);

  return `<!DOCTYPE html>
<html>
<body style="margin:0;padding:12px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.6;color:#1e293b;background:#ffffff;">
  <div style="max-width:620px;">
    <div style="margin-bottom:14px;">${formattedMessage}</div>
    ${quotationBlock}
    ${enquiryRefCard}
    ${sigHtml}
    <p style="margin-top:18px;font-size:11px;color:#94a3b8;">
      All shipments and quotations are subject to our <a href="${termsLink}" target="_blank" rel="noopener noreferrer" style="color:#ea580c;">Terms &amp; Conditions</a>.
    </p>
  </div>
</body>
</html>`;
};

/**
 * Sends a threaded Sales Quote reply through the Supabase Edge Function -> Microsoft Graph Outlook API.
 */
export const sendThreadedOutlookReply = async (payload: {
  replyEdgeFunctionUrl: string;
  enquiryId: string;
  enquiryNumber: string;
  fromEmail: string;
  fromName: string;
  toEmail: string;
  ccEmails: string[];
  subject: string;
  bodyHtml: string;
  bodyText: string;
  inReplyTo?: string;
  references?: string[];
  conversationId?: string;
  sentByUserId: string;
  sentByUserName: string;
  quotationId?: string;
  quotationNumber?: string;
}): Promise<{
  ok: boolean;
  messageId?: string;
  conversationId?: string;
  error?: string;
  needsSetup?: boolean;
}> => {
  try {
    const res = await fetch(payload.replyEdgeFunctionUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        error: data?.error || `Outlook automation returned HTTP ${res.status}`,
        needsSetup: res.status === 404 || res.status === 503 || Boolean(data?.needsSetup),
      };
    }

    return {
      ok: true,
      messageId: data?.messageId,
      conversationId: data?.conversationId,
    };
  } catch (err: any) {
    return {
      ok: false,
      error:
        err?.message ||
        'Unable to reach the Outlook Reply Edge Function. Verify it is deployed in Supabase.',
      needsSetup: true,
    };
  }
};

export interface BackendHealthStatus {
  enquiriesTableOk: boolean;
  enquiriesTableMsg: string;
  intakeFunctionOk: boolean;
  intakeFunctionMsg: string;
  replyFunctionOk: boolean;
  replyFunctionMsg: string;
  checkedAt: string;
}

/**
 * Checks whether the Supabase enquiries table and both Edge Functions are live.
 */
export const checkEnquiryBackendHealth = async (
  config: EnquiryAutomationConfig
): Promise<BackendHealthStatus> => {
  const result: BackendHealthStatus = {
    enquiriesTableOk: false,
    enquiriesTableMsg: 'Not checked',
    intakeFunctionOk: false,
    intakeFunctionMsg: 'Not checked',
    replyFunctionOk: false,
    replyFunctionMsg: 'Not checked',
    checkedAt: new Date().toISOString(),
  };

  // 1. Check public.enquiries table via REST
  try {
    const res = await fetch(`${SUPABASE_PROJECT_URL}/rest/v1/enquiries?select=id&limit=1`, {
      method: 'GET',
      headers: {
        apikey: SUPABASE_PUBLISHABLE_KEY,
        Accept: 'application/json',
      },
    });
    if (res.ok) {
      result.enquiriesTableOk = true;
      result.enquiriesTableMsg = 'Connected (public.enquiries table is live)';
    } else if (res.status === 404) {
      result.enquiriesTableMsg = 'Missing table — run schema_enquiries.sql in Supabase SQL Editor';
    } else {
      result.enquiriesTableMsg = `HTTP ${res.status} — check RLS policy in schema_enquiries.sql`;
    }
  } catch (e: any) {
    result.enquiriesTableMsg = e?.message || 'Unable to reach Supabase database';
  }

  // 2. Check enquiry-intake Edge Function
  try {
    const res = await fetch(
      config.supabaseEdgeFunctionUrl || DEFAULT_ENQUIRY_AUTOMATION_CONFIG.supabaseEdgeFunctionUrl,
      {
        method: 'OPTIONS',
      }
    );
    if (res.ok || res.status === 204) {
      result.intakeFunctionOk = true;
      result.intakeFunctionMsg = 'Deployed & CORS ready';
    } else {
      result.intakeFunctionMsg = `Not deployed (HTTP ${res.status}) — deploy enquiry-intake Edge Function`;
    }
  } catch {
    result.intakeFunctionMsg = 'Not deployed yet (CORS/404) — deploy enquiry-intake in Supabase';
  }

  // 3. Check enquiry-outlook-reply Edge Function
  try {
    const res = await fetch(
      config.replyEdgeFunctionUrl || DEFAULT_ENQUIRY_AUTOMATION_CONFIG.replyEdgeFunctionUrl,
      {
        method: 'OPTIONS',
      }
    );
    if (res.ok || res.status === 204) {
      result.replyFunctionOk = true;
      result.replyFunctionMsg = 'Deployed & CORS ready';
    } else {
      result.replyFunctionMsg = `Not deployed (HTTP ${res.status}) — deploy enquiry-outlook-reply Edge Function`;
    }
  } catch {
    result.replyFunctionMsg = 'Not deployed yet (CORS/404) — deploy enquiry-outlook-reply in Supabase';
  }

  return result;
};

/**
 * Free geocoding lookup for live CRM preview (City / Street -> Postal Code + Country).
 */
export interface AddressSuggestion {
  singleLine: string;
  primary: string;
  postalCode: string;
  country: string;
  source: 'google' | 'osm';
}

export const searchAddressSuggestionsFree = async (
  query: string
): Promise<AddressSuggestion[]> => {
  const q = query.trim();
  if (q.length < 3) return [];
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=6&q=${encodeURIComponent(
      q
    )}`;
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return [];
    const rows = await res.json();
    if (!Array.isArray(rows)) return [];

    const seen = new Set<string>();
    const results: AddressSuggestion[] = [];
    for (const item of rows) {
      const addr = item.address || {};
      const street = [addr.house_number, addr.road].filter(Boolean).join(' ');
      const area = addr.suburb || addr.neighbourhood || addr.quarter || '';
      const city =
        addr.city || addr.town || addr.village || addr.municipality || addr.state_district || addr.state || '';
      const postalCode = addr.postcode || '';
      const country = addr.country || '';

      const primaryParts = [street, area, city].filter(Boolean);
      const uniquePrimary: string[] = [];
      for (const p of primaryParts) {
        if (!uniquePrimary.some((u) => u.toLowerCase() === p.toLowerCase())) {
          uniquePrimary.push(p);
        }
      }
      const primary = uniquePrimary.join(', ') || (item.display_name || '').split(',').slice(0, 2).join(', ').trim();
      const singleLineParts = [primary, postalCode, country].filter(Boolean);
      const singleLine = singleLineParts.join(', ');

      if (singleLine && !seen.has(singleLine.toLowerCase())) {
        seen.add(singleLine.toLowerCase());
        results.push({
          singleLine,
          primary,
          postalCode,
          country,
          source: 'osm',
        });
      }
    }
    return results;
  } catch {
    return [];
  }
};

/**
 * Generates a complete, standalone, privacy- & security-hardened WordPress HTML snippet
 * with Google Maps Places + Postal Code single-line autocomplete (plus automatic free
 * fallback) and resilient submission (Edge Function primary + direct Supabase fallback).
 */
export const HOSTED_QUOTE_FORM_URL = 'https://carryint.github.io/carryintcrm/quote-form.html';

export interface WordPressFormRenderOptions {
  layout?: WebsiteFormLayout;
  formName?: string;
  defaultService?: EnquiryServiceType | '';
  widthPx?: number;
  heightPx?: number;
  fullWidth?: boolean;
  sizePreset?: WebsiteFormSizePreset;
}

export const getRecommendedFormDimensions = (
  layout: WebsiteFormLayout,
  sizePreset: WebsiteFormSizePreset = 'standard'
): { widthPx: number; heightPx: number } => {
  if (layout === 'horizontal') {
    if (sizePreset === 'compact') return { widthPx: 980, heightPx: 195 };
    if (sizePreset === 'large') return { widthPx: 1240, heightPx: 265 };
    return { widthPx: 1120, heightPx: 230 };
  }
  if (sizePreset === 'compact') return { widthPx: 620, heightPx: 500 };
  if (sizePreset === 'large') return { widthPx: 780, heightPx: 615 };
  return { widthPx: 720, heightPx: 550 };
};

export const buildHostedQuoteFormUrl = (options?: WordPressFormRenderOptions): string => {
  const params = new URLSearchParams();
  if (options?.layout === 'horizontal') {
    params.set('layout', 'horizontal');
  } else if (options?.layout === 'vertical') {
    params.set('layout', 'vertical');
  }
  if (options?.formName && options.formName.trim()) {
    params.set('formName', options.formName.trim());
  }
  if (options?.defaultService && options.defaultService.trim()) {
    params.set('service', options.defaultService.trim());
  }
  if (options?.sizePreset && options.sizePreset !== 'standard') {
    params.set('scale', options.sizePreset);
  }
  if (options?.fullWidth) {
    params.set('width', 'full');
  } else if (options?.widthPx && options.widthPx >= 320 && options.widthPx <= 1800) {
    params.set('width', String(Math.round(options.widthPx)));
  }
  const qs = params.toString();
  return qs ? `${HOSTED_QUOTE_FORM_URL}?${qs}` : HOSTED_QUOTE_FORM_URL;
};

/**
 * Generates the recommended 1-tag WordPress.com / Elementor-safe iframe embed snippet.
 * Supports Vertical Card & Horizontal Orange-Gradient Banner layouts, custom width/height/scale,
 * and named page tracking so CRM shows which website page generated each lead.
 */
export const generateWordPressIframeEmbedHtml = (
  options?: WordPressFormRenderOptions
): string => {
  const layout: WebsiteFormLayout = options?.layout === 'horizontal' ? 'horizontal' : 'vertical';
  const sizePreset: WebsiteFormSizePreset = options?.sizePreset || 'standard';
  const recommended = getRecommendedFormDimensions(layout, sizePreset);
  const widthPx = Math.max(320, Math.min(1800, Math.round(options?.widthPx || recommended.widthPx)));
  const heightPx = Math.max(160, Math.min(900, Math.round(options?.heightPx || recommended.heightPx)));
  const maxWidthCss = options?.fullWidth ? '100%' : `${widthPx}px`;
  const borderRadius = layout === 'horizontal' ? '16px' : '12px';

  const cleanName = (options?.formName || '').trim();
  const safeNameAttr = escapeHtml(cleanName || 'Carryint Free Shipping Quote Form');
  const sizeLabel = options?.fullWidth ? `Full Width × ${heightPx}px` : `${widthPx}px × ${heightPx}px`;
  const commentLabel = cleanName
    ? `CARRYINT QUOTE FORM: ${cleanName.replace(/-->/g, '')} (${
        layout === 'horizontal' ? 'Horizontal Banner' : 'Vertical Card'
      } • ${sizeLabel})`
    : `CARRYINT FREE SHIPPING QUOTE FORM (WordPress.com & Elementor Safe — ${sizeLabel})`;
  const srcUrl = escapeHtml(buildHostedQuoteFormUrl(options));
  const iframeStyle = `width:100%;max-width:${maxWidthCss};height:${heightPx}px;border:0;border-radius:${borderRadius};display:block;margin:0 auto;overflow:hidden;background:transparent;`;

  return `<!-- ${commentLabel} -->
<iframe
  src="${srcUrl}"
  title="${safeNameAttr}"
  scrolling="no"
  style="${iframeStyle}"
  loading="lazy"
  referrerpolicy="strict-origin-when-cross-origin"
></iframe>`;
};

export const generateWordPressEnquiryFormHtml = (
  config: EnquiryAutomationConfig,
  options?: WordPressFormRenderOptions
): string => {
  const layout: WebsiteFormLayout = options?.layout === 'horizontal' ? 'horizontal' : 'vertical';
  const isHorizontal = layout === 'horizontal';
  const sizePreset: WebsiteFormSizePreset = options?.sizePreset || 'standard';
  const recommended = getRecommendedFormDimensions(layout, sizePreset);
  const inlineMaxWidth = options?.fullWidth
    ? '100%'
    : `${Math.max(320, Math.min(1800, Math.round(options?.widthPx || recommended.widthPx)))}px`;
  const inlineCtrlH =
    sizePreset === 'compact'
      ? isHorizontal
        ? '34px'
        : '31px'
      : sizePreset === 'large'
      ? isHorizontal
        ? '44px'
        : '40px'
      : isHorizontal
      ? '38px'
      : '35px';
  const inlinePad =
    sizePreset === 'compact'
      ? '12px 16px'
      : sizePreset === 'large'
      ? '20px 26px'
      : '16px 20px';
  const formName = escapeHtml((options?.formName || '').trim());
  const defaultService = (options?.defaultService || '').trim();
  const endpoint = escapeHtml(
    config.supabaseEdgeFunctionUrl || DEFAULT_ENQUIRY_AUTOMATION_CONFIG.supabaseEdgeFunctionUrl
  );
  const termsUrl = escapeHtml(config.termsUrl || DEFAULT_TERMS_URL);
  const companyInbox = escapeHtml(config.companyInboxEmail || DEFAULT_COMPANY_INBOX);
  const autocompleteMode = config.addressAutocompleteMode || 'GOOGLE_WITH_FALLBACK';
  const googleKey = escapeHtml((config.googleMapsApiKey || '').trim());
  const supabaseRestUrl = escapeHtml(`${SUPABASE_PROJECT_URL}/rest/v1/enquiries`);
  const supabaseAnonKey = escapeHtml(SUPABASE_PUBLISHABLE_KEY);
  const subjectTpl = escapeHtml(
    config.confirmationSubjectTemplate ||
      DEFAULT_ENQUIRY_AUTOMATION_CONFIG.confirmationSubjectTemplate
  );

  /* Compact, WordPress-safe CSS (zero blank lines so wpautop never injects <p>/<br>) */
  const cssBlock = [
    isHorizontal
      ? `.cint-qf-wrap{box-sizing:border-box;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Inter,Arial,sans-serif;width:100%;max-width:${inlineMaxWidth};margin:0 auto;background:linear-gradient(100deg,#ff5e00 0%,#ff7b14 55%,#ffd257 100%);border:none;border-radius:16px;padding:${inlinePad};box-shadow:0 12px 28px rgba(234,88,12,.22);color:#fff;}`
      : `.cint-qf-wrap{box-sizing:border-box;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Inter,Arial,sans-serif;width:100%;max-width:${inlineMaxWidth};margin:0 auto;background:#fff;border:1px solid #e2e8f0;border-top:4px solid #ea580c;border-radius:14px;padding:${inlinePad};box-shadow:0 10px 28px rgba(15,23,42,.08);color:#0f172a;}`,
    '.cint-qf-wrap *,.cint-qf-wrap *::before,.cint-qf-wrap *::after{box-sizing:border-box;}',
    '.cint-qf-header{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px;margin-bottom:12px;padding-bottom:10px;border-bottom:1px solid #f1f5f9;}',
    '.cint-qf-badge{display:inline-block;background:#fff7ed;color:#c2410c;border:1px solid #fed7aa;font-size:10px;font-weight:800;letter-spacing:.05em;text-transform:uppercase;padding:3px 8px;border-radius:999px;}',
    '.cint-qf-title{margin:0;font-size:17px;line-height:1.25;font-weight:800;color:#0f172a;}',
    '.cint-qf-grid{display:grid;grid-template-columns:minmax(0,1fr);gap:11px;}',
    '.cint-qf-row-2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;align-items:end;}',
    isHorizontal
      ? '.cint-qf-hrow{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px;align-items:end;}'
      : '',
    isHorizontal
      ? '.cint-qf-hpair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;align-items:end;min-width:0;width:100%;}'
      : '',
    isHorizontal
      ? '@media(max-width:820px){.cint-qf-hrow{grid-template-columns:repeat(2,minmax(0,1fr));}}'
      : '',
    isHorizontal
      ? '@media(max-width:520px){.cint-qf-hrow{grid-template-columns:1fr;}}'
      : '',
    '.cint-qf-field{display:flex;flex-direction:column;gap:4px;position:relative;min-width:0;width:100%;}',
    '.cint-qf-label-row{display:flex;align-items:center;justify-content:space-between;gap:6px;height:18px;}',
    isHorizontal
      ? '.cint-qf-label{font-size:11.5px;font-weight:700;height:18px;line-height:18px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#fff;display:flex;align-items:center;gap:3px;text-shadow:0 1px 2px rgba(0,0,0,.14);}'
      : '.cint-qf-label{font-size:12px;font-weight:700;color:#1e293b;display:flex;align-items:center;gap:3px;}',
    isHorizontal ? '.cint-qf-req{color:#fef08a;font-weight:800;}' : '.cint-qf-req{color:#dc2626;font-weight:800;}',
    isHorizontal
      ? '.cint-qf-opt{color:rgba(255,255,255,.85);font-weight:500;font-size:10px;}'
      : '.cint-qf-opt{color:#64748b;font-weight:500;font-size:11px;}',
    isHorizontal
      ? '.cint-qf-geo-tag{font-size:9px;font-weight:700;color:#fff;background:rgba(255,255,255,.2);border:1px solid rgba(255,255,255,.35);padding:1px 5px;border-radius:999px;white-space:nowrap;}'
      : '.cint-qf-geo-tag{font-size:10px;font-weight:700;color:#ea580c;background:#fff7ed;border:1px solid #fed7aa;padding:1px 6px;border-radius:999px;white-space:nowrap;}',
    '.cint-qf-input-wrap{position:relative;}',
    isHorizontal
      ? `.cint-qf-input,.cint-qf-select{display:block;width:100%;height:${inlineCtrlH};padding:0 11px;font-family:inherit;font-size:13px;line-height:1.3;color:#0f172a;background:#fff;border:1.5px solid rgba(255,255,255,.92);border-radius:9px;outline:none;margin:0;box-shadow:0 2px 6px rgba(0,0,0,.06);transition:border-color .16s ease,box-shadow .16s ease;}`
      : `.cint-qf-input,.cint-qf-select{display:block;width:100%;height:${inlineCtrlH};padding:0 11px;font-family:inherit;font-size:13px;line-height:1.3;color:#0f172a;background:#f8fafc;border:1.5px solid #cbd5e1;border-radius:8px;outline:none;margin:0;transition:border-color .16s ease,box-shadow .16s ease,background-color .16s ease;}`,
    isHorizontal
      ? '.cint-qf-input:focus,.cint-qf-select:focus{background:#fff;border-color:#111827;box-shadow:0 0 0 3px rgba(17,24,39,.15);}'
      : '.cint-qf-input:focus,.cint-qf-select:focus{background:#fff;border-color:#ea580c;box-shadow:0 0 0 3px rgba(234,88,12,.15);}',
    '.cint-qf-ac-list{display:none;position:absolute;left:0;right:0;top:calc(100% + 3px);z-index:9999;background:#fff;border:1.5px solid #fdba74;border-radius:10px;box-shadow:0 14px 30px rgba(15,23,42,.16);max-height:210px;overflow-y:auto;padding:4px;}',
    '.cint-qf-ac-list.is-open{display:block;}',
    '.cint-qf-ac-item{width:100%;text-align:left;background:transparent;border:none;border-radius:7px;padding:7px 9px;cursor:pointer;display:flex;align-items:center;justify-content:space-between;gap:8px;font-family:inherit;font-size:12.5px;color:#0f172a;transition:background-color .12s ease;}',
    '.cint-qf-ac-item:hover,.cint-qf-ac-item.is-active{background:#fff7ed;}',
    '.cint-qf-ac-main{font-weight:600;color:#0f172a;line-height:1.3;}',
    '.cint-qf-ac-zip{flex-shrink:0;font-size:10.5px;font-weight:800;color:#c2410c;background:#ffedd5;border:1px solid #fdba74;padding:1px 6px;border-radius:999px;white-space:nowrap;}',
    '.cint-qf-ac-meta{padding:5px 9px;font-size:11px;color:#64748b;}',
    isHorizontal
      ? '.cint-qf-verified{display:none;font-size:10px;font-weight:700;color:#fef9c3;margin:0;}'
      : '.cint-qf-verified{display:none;font-size:11px;font-weight:600;color:#047857;margin:0;}',
    '.cint-qf-verified.is-visible{display:block;}',
    isHorizontal
      ? `.cint-qf-terms{display:flex;align-items:center;gap:7px;height:${inlineCtrlH};min-height:${inlineCtrlH};padding:0 10px;background:rgba(255,255,255,.16);border:1px solid rgba(255,255,255,.32);border-radius:9px;font-size:11px;line-height:1.3;color:#fff;white-space:nowrap;overflow:hidden;cursor:pointer;}`
      : '.cint-qf-terms{display:flex;align-items:flex-start;gap:8px;padding:8px 10px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;font-size:11.5px;line-height:1.4;color:#334155;cursor:pointer;}',
    '.cint-qf-terms input[type="checkbox"]{width:15px;height:15px;margin:0;accent-color:#111827;flex-shrink:0;cursor:pointer;}',
    isHorizontal
      ? '.cint-qf-terms a{color:#fef08a;font-weight:800;text-decoration:underline;}'
      : '.cint-qf-terms a{color:#ea580c;font-weight:700;text-decoration:underline;}',
    isHorizontal
      ? `.cint-qf-btn{width:100%;height:${inlineCtrlH};border:1.5px solid #1f2937;border-radius:9px;padding:0 16px;font-family:inherit;font-size:13.5px;font-weight:800;color:#111827;background:#ffd859;cursor:pointer;box-shadow:0 4px 12px rgba(0,0,0,.12);transition:transform .15s ease,background-color .15s ease,opacity .15s ease;}`
      : '.cint-qf-btn{width:100%;border:none;border-radius:9px;padding:10px 16px;font-size:14px;font-weight:800;color:#fff;background:linear-gradient(135deg,#ea580c 0%,#f97316 100%);cursor:pointer;box-shadow:0 6px 16px rgba(234,88,12,.25);transition:transform .15s ease,box-shadow .15s ease,opacity .15s ease;}',
    isHorizontal
      ? '.cint-qf-btn:hover:not(:disabled){transform:translateY(-1px);background:#ffe07d;}'
      : '.cint-qf-btn:hover:not(:disabled){transform:translateY(-1px);box-shadow:0 8px 20px rgba(234,88,12,.34);}',
    '.cint-qf-btn:disabled{opacity:.65;cursor:not-allowed;}',
    '.cint-qf-privacy{margin:2px 0 0;font-size:10.5px;color:#64748b;text-align:center;}',
    '@keyframes cintPopIn{0%{opacity:0;transform:translateY(8px) scale(.97);}100%{opacity:1;transform:translateY(0) scale(1);}}',
    '.cint-qf-status{display:none;margin-top:6px;padding:10px 14px;border-radius:10px;font-size:12.5px;line-height:1.45;position:relative;animation:cintPopIn .25s ease-out;}',
    '.cint-qf-status.is-success{display:block;background:#ecfdf5;border:1.5px solid #10b981;border-left:5px solid #059669;color:#065f46;box-shadow:0 8px 22px rgba(5,150,105,.16);}',
    '.cint-qf-status.is-error{display:block;background:#fef2f2;border:1.5px solid #fca5a5;border-left:5px solid #dc2626;color:#991b1b;}',
    '.cint-qf-status-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:3px;}',
    '.cint-qf-status-title{font-weight:800;font-size:13px;}',
    '.cint-qf-status-close{background:transparent;border:none;color:inherit;font-size:16px;font-weight:800;line-height:1;cursor:pointer;padding:0 4px;opacity:.7;}',
    '.cint-qf-status-close:hover{opacity:1;}',
    '.cint-qf-hp{position:absolute!important;left:-9999px!important;width:1px!important;height:1px!important;overflow:hidden!important;opacity:0!important;pointer-events:none!important;}',
  ].filter(Boolean).join('\n');

  /* WordPress-safe inline JS: ZERO blank lines, ZERO // comments, ZERO fragile regex escapes */
  const jsBlock = [
    '(function(){',
    'function boot(){',
    `var ENDPOINT="${endpoint}";`,
    `var SUPABASE_REST_FALLBACK="${supabaseRestUrl}";`,
    `var SUPABASE_PUBLISHABLE_KEY="${supabaseAnonKey}";`,
    `var COMPANY_INBOX="${companyInbox}";`,
    `var TERMS_URL="${termsUrl}";`,
    `var SUBJECT_TPL="${subjectTpl}";`,
    `var AUTOCOMPLETE_MODE="${autocompleteMode}";`,
    `var GOOGLE_MAPS_API_KEY="${googleKey}";`,
    `var FORM_NAME="${formName}";`,
    `var FORM_LAYOUT="${layout}";`,
    'var ALLOWED_SERVICES=["Air Cargo","Sea Cargo","Home Moving","Baggage Shipping"];',
    'var form=document.getElementById("cint-quote-form");',
    'var btn=document.getElementById("cint-submit-btn");',
    'var statusBox=document.getElementById("cint-status");',
    'if(!form||!btn||!statusBox||form.getAttribute("data-cint-ready")==="1"){return;}',
    'form.setAttribute("data-cint-ready","1");',
    'var formLoadedAt=Date.now();',
    'var isSubmitting=false;',
    'var googleReady=false;',
    'var googleFailed=false;',
    'var gAutocompleteService=null;',
    'var gPlacesService=null;',
    'var gGeocoder=null;',
    'function initGoogleServices(){',
    '  try{',
    '    if(window.google&&window.google.maps&&window.google.maps.places){',
    '      gAutocompleteService=new window.google.maps.places.AutocompleteService();',
    '      gPlacesService=new window.google.maps.places.PlacesService(document.createElement("div"));',
    '      gGeocoder=new window.google.maps.Geocoder();',
    '      googleReady=true;',
    '    }',
    '  }catch(e){googleFailed=true;}',
    '}',
    'if(AUTOCOMPLETE_MODE==="GOOGLE_WITH_FALLBACK"&&GOOGLE_MAPS_API_KEY){',
    '  var prevAuthFail=window.gm_authFailure;',
    '  window.gm_authFailure=function(){googleFailed=true;googleReady=false;if(typeof prevAuthFail==="function"){prevAuthFail();}};',
    '  if(window.google&&window.google.maps&&window.google.maps.places){initGoogleServices();}',
    '  else{',
    '    var gScript=document.createElement("script");',
    '    gScript.src="https://maps.googleapis.com/maps/api/js?key="+encodeURIComponent(GOOGLE_MAPS_API_KEY)+"&libraries=places";',
    '    gScript.async=true;gScript.defer=true;',
    '    gScript.onload=initGoogleServices;',
    '    gScript.onerror=function(){googleFailed=true;};',
    '    document.head.appendChild(gScript);',
    '  }',
    '}',
    'function formatSingleLineFromGoogleComponents(components,fallbackText){',
    '  var streetNum="",route="",sublocality="",city="",admin="",postal="",country="";',
    '  (components||[]).forEach(function(c){',
    '    var t=c.types||[];',
    '    if(t.indexOf("street_number")!==-1){streetNum=c.long_name;}',
    '    else if(t.indexOf("route")!==-1){route=c.long_name;}',
    '    else if(t.indexOf("sublocality_level_1")!==-1||t.indexOf("sublocality")!==-1||t.indexOf("neighborhood")!==-1){if(!sublocality){sublocality=c.long_name;}}',
    '    else if(t.indexOf("locality")!==-1||t.indexOf("postal_town")!==-1){if(!city){city=c.long_name;}}',
    '    else if(t.indexOf("administrative_area_level_1")!==-1){if(!admin){admin=c.long_name;}}',
    '    else if(t.indexOf("postal_code")!==-1){postal=c.long_name;}',
    '    else if(t.indexOf("country")!==-1){country=c.long_name;}',
    '  });',
    '  var street=[streetNum,route].filter(Boolean).join(" ");',
    '  var placeCandidates=[street,sublocality,city||admin].filter(Boolean);',
    '  var uniquePlaces=[];',
    '  placeCandidates.forEach(function(p){if(!uniquePlaces.some(function(u){return u.toLowerCase()===p.toLowerCase();})){uniquePlaces.push(p);}});',
    '  var parts=uniquePlaces.concat([postal,country]).filter(Boolean);',
    '  return{singleLine:parts.length>0?parts.join(", "):fallbackText,postalCode:postal,country:country,basePlaces:uniquePlaces.join(", ")};',
    '}',
    'function fetchOsmSuggestions(query,callback){',
    '  var url="https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=6&q="+encodeURIComponent(query);',
    '  fetch(url,{headers:{Accept:"application/json"}}).then(function(r){return r.ok?r.json():[];}).then(function(rows){',
    '    if(!Array.isArray(rows)){return callback([]);}',
    '    var seen={};var items=[];',
    '    rows.forEach(function(item){',
    '      var a=item.address||{};',
    '      var street=[a.house_number,a.road].filter(Boolean).join(" ");',
    '      var area=a.suburb||a.neighbourhood||a.quarter||"";',
    '      var city=a.city||a.town||a.village||a.municipality||a.state_district||a.state||"";',
    '      var postal=a.postcode||"";',
    '      var country=a.country||"";',
    '      var primaryParts=[street,area,city].filter(Boolean);',
    '      var uniq=[];',
    '      primaryParts.forEach(function(p){if(!uniq.some(function(u){return u.toLowerCase()===p.toLowerCase();})){uniq.push(p);}});',
    '      var primary=uniq.join(", ")||String(item.display_name||"").split(",").slice(0,2).join(", ").trim();',
    '      var singleLine=[primary,postal,country].filter(Boolean).join(", ");',
    '      var key=singleLine.toLowerCase();',
    '      if(singleLine&&!seen[key]){seen[key]=true;items.push({label:singleLine,singleLine:singleLine,postalCode:postal,country:country,provider:"osm"});}',
    '    });',
    '    callback(items);',
    '  }).catch(function(){callback([]);});',
    '}',
    'function attachAddressAutocomplete(inputId,listId,verifiedId){',
    '  if(AUTOCOMPLETE_MODE==="OFF"){return;}',
    '  var input=document.getElementById(inputId);',
    '  var list=document.getElementById(listId);',
    '  var verified=document.getElementById(verifiedId);',
    '  if(!input||!list||!verified){return;}',
    '  var debounceTimer=null;var activeIndex=-1;var currentItems=[];',
    '  function closeList(){list.className="cint-qf-ac-list";list.textContent="";activeIndex=-1;currentItems=[];}',
    '  function setVerified(text){if(text){verified.textContent=text;verified.className="cint-qf-verified is-visible";}else{verified.textContent="";verified.className="cint-qf-verified";}}',
    '  function selectItem(item){',
    '    if(item.provider==="google"&&item.placeId&&gPlacesService){',
    '      setVerified("Resolving postal code from Google Maps...");',
    '      closeList();',
    '      gPlacesService.getDetails({placeId:item.placeId,fields:["address_components","formatted_address","geometry","name"]},function(place,status){',
    '        if(status===window.google.maps.places.PlacesServiceStatus.OK&&place){',
    '          var parsed=formatSingleLineFromGoogleComponents(place.address_components,place.formatted_address||item.label);',
    '          if(!parsed.postalCode&&place.geometry&&place.geometry.location&&gGeocoder){',
    '            gGeocoder.geocode({location:place.geometry.location},function(geoRes,geoStatus){',
    '              if(geoStatus==="OK"&&Array.isArray(geoRes)){',
    '                for(var i=0;i<geoRes.length;i++){',
    '                  var p2=formatSingleLineFromGoogleComponents(geoRes[i].address_components,"");',
    '                  if(p2.postalCode){',
    '                    parsed.postalCode=p2.postalCode;',
    '                    parsed.singleLine=[parsed.basePlaces||parsed.singleLine,parsed.postalCode,parsed.country||p2.country].filter(Boolean).join(", ");',
    '                    break;',
    '                  }',
    '                }',
    '              }',
    '              input.value=parsed.singleLine;',
    '              setVerified("\\u2713 Google Maps"+(parsed.postalCode?" \\u2022 Postal: "+parsed.postalCode:"")+(parsed.country?" \\u2022 "+parsed.country:""));',
    '            });',
    '          }else{',
    '            input.value=parsed.singleLine;',
    '            setVerified("\\u2713 Google Maps"+(parsed.postalCode?" \\u2022 Postal: "+parsed.postalCode:"")+(parsed.country?" \\u2022 "+parsed.country:""));',
    '          }',
    '        }else{input.value=item.label;setVerified("");}',
    '      });',
    '      return;',
    '    }',
    '    input.value=item.singleLine||item.label;',
    '    closeList();',
    '    setVerified("\\u2713 Matched"+(item.postalCode?" \\u2022 Postal: "+item.postalCode:"")+(item.country?" \\u2022 "+item.country:""));',
    '  }',
    '  function renderSuggestions(items,providerLabel){',
    '    list.textContent="";currentItems=items;activeIndex=-1;',
    '    if(!items||items.length===0){closeList();return;}',
    '    items.forEach(function(item){',
    '      var btnEl=document.createElement("button");',
    '      btnEl.type="button";btnEl.className="cint-qf-ac-item";btnEl.setAttribute("role","option");',
    '      var mainSpan=document.createElement("span");mainSpan.className="cint-qf-ac-main";mainSpan.textContent=item.label;',
    '      btnEl.appendChild(mainSpan);',
    '      if(item.postalCode){var zipSpan=document.createElement("span");zipSpan.className="cint-qf-ac-zip";zipSpan.textContent="Postal: "+item.postalCode;btnEl.appendChild(zipSpan);}',
    '      else if(item.provider==="google"){var gSpan=document.createElement("span");gSpan.className="cint-qf-ac-zip";gSpan.textContent="Google Maps";btnEl.appendChild(gSpan);}',
    '      btnEl.addEventListener("mousedown",function(e){e.preventDefault();selectItem(item);});',
    '      btnEl.addEventListener("click",function(){selectItem(item);});',
    '      list.appendChild(btnEl);',
    '    });',
    '    var meta=document.createElement("div");meta.className="cint-qf-ac-meta";meta.textContent=providerLabel;list.appendChild(meta);',
    '    list.className="cint-qf-ac-list is-open";',
    '  }',
    '  input.addEventListener("input",function(){',
    '    setVerified("");',
    '    var q=(input.value||"").trim();',
    '    if(debounceTimer){clearTimeout(debounceTimer);}',
    '    if(q.length<3){closeList();return;}',
    '    debounceTimer=setTimeout(function(){',
    '      if(googleReady&&!googleFailed&&gAutocompleteService){',
    '        gAutocompleteService.getPlacePredictions({input:q},function(predictions,status){',
    '          if(status===window.google.maps.places.PlacesServiceStatus.OK&&Array.isArray(predictions)&&predictions.length>0){',
    '            var mapped=predictions.slice(0,6).map(function(p){return{label:p.description,placeId:p.place_id,provider:"google"};});',
    '            renderSuggestions(mapped,"Powered by Google Maps \\u2014 select to auto-fill Postal Code & Country");',
    '          }else{fetchOsmSuggestions(q,function(osmItems){renderSuggestions(osmItems,"Select a place to auto-fill City, Postal Code & Country");});}',
    '        });',
    '      }else{fetchOsmSuggestions(q,function(osmItems){renderSuggestions(osmItems,"Select a place to auto-fill City, Postal Code & Country");});}',
    '    },320);',
    '  });',
    '  input.addEventListener("keydown",function(e){',
    '    if(!currentItems.length){return;}',
    '    var nodes=list.querySelectorAll(".cint-qf-ac-item");',
    '    if(e.key==="ArrowDown"){e.preventDefault();activeIndex=(activeIndex+1)%currentItems.length;}',
    '    else if(e.key==="ArrowUp"){e.preventDefault();activeIndex=(activeIndex-1+currentItems.length)%currentItems.length;}',
    '    else if(e.key==="Enter"&&activeIndex>=0){e.preventDefault();selectItem(currentItems[activeIndex]);return;}',
    '    else if(e.key==="Escape"){closeList();return;}',
    '    else{return;}',
    '    nodes.forEach(function(n,i){n.className="cint-qf-ac-item"+(i===activeIndex?" is-active":"");});',
    '  });',
    '  document.addEventListener("click",function(e){if(e.target!==input&&!list.contains(e.target)){closeList();}});',
    '}',
    'attachAddressAutocomplete("cint-pickup","cint-pickup-list","cint-pickup-verified");',
    'attachAddressAutocomplete("cint-delivery","cint-delivery-list","cint-delivery-verified");',
    'function showStatus(type,title,message){',
    '  statusBox.className="cint-qf-status "+(type==="success"?"is-success":"is-error");',
    '  statusBox.textContent="";',
    '  var head=document.createElement("div");head.className="cint-qf-status-head";',
    '  var titleEl=document.createElement("span");titleEl.className="cint-qf-status-title";',
    '  titleEl.textContent=(type==="success"?"\\u2713 ":"\\u26A0 ")+title;',
    '  var closeBtn=document.createElement("button");closeBtn.type="button";closeBtn.className="cint-qf-status-close";closeBtn.setAttribute("aria-label","Close message");closeBtn.textContent="\\u00D7";',
    '  closeBtn.addEventListener("click",function(){statusBox.className="cint-qf-status";statusBox.textContent="";});',
    '  head.appendChild(titleEl);head.appendChild(closeBtn);',
    '  var msgEl=document.createElement("div");msgEl.textContent=message;',
    '  statusBox.appendChild(head);statusBox.appendChild(msgEl);',
    '  try{statusBox.scrollIntoView({behavior:"smooth",block:"nearest"});}catch(e){}',
    '}',
    'function isValidEmail(val){',
    '  var at=val.indexOf("@");var dot=val.lastIndexOf(".");',
    '  return at>0&&dot>at+1&&dot<val.length-1&&val.indexOf(" ")===-1;',
    '}',
    'function makeFallbackId(){return "enq-"+Date.now()+"-"+Math.random().toString(36).slice(2,8);}',
    'function submitDirectFallback(payload){',
    '  var nowIso=new Date().toISOString();',
    '  var refNo="ENQ-"+new Date().getFullYear()+"-"+String(Date.now()).slice(-4);',
    '  var id=makeFallbackId();',
    '  var subject=SUBJECT_TPL.split("{{enquiryNumber}}").join(refNo).split("{{serviceType}}").join(payload.serviceType);',
    '  var row={id:id,enquiryNumber:refNo,pickupAddress:payload.pickupAddress,deliveryAddress:payload.deliveryAddress,email:payload.email.toLowerCase(),phone:payload.phone||"",serviceType:payload.serviceType,approximateWeight:payload.approximateWeight||"",numberOfBoxes:payload.numberOfBoxes||"",formName:FORM_NAME,formLayout:FORM_LAYOUT,termsAccepted:true,termsAcceptedAt:payload.termsAcceptedAt||nowIso,termsUrl:TERMS_URL,source:"WORDPRESS_WEB_FORM",status:"NEW",threadSubject:subject,threadRootMessageId:"<"+id+"@carryint.com>",threadLastMessageId:"<"+id+"@carryint.com>",threadReferences:["<"+id+"@carryint.com>"],emailLogs:[{id:"log-"+id,direction:"OUTBOUND_AUTO",fromEmail:COMPANY_INBOX,fromName:"Carryint Quotes Desk",toEmail:payload.email.toLowerCase(),ccEmails:[COMPANY_INBOX],subject:subject,bodyPreview:"Submitted via WordPress form.",sentAt:nowIso,deliveryStatus:"QUEUED"}],createdAt:nowIso,updatedAt:nowIso};',
    '  return fetch(SUPABASE_REST_FALLBACK,{method:"POST",mode:"cors",credentials:"omit",headers:{"Content-Type":"application/json","Accept":"application/json","apikey":SUPABASE_PUBLISHABLE_KEY,"Authorization":"Bearer "+SUPABASE_PUBLISHABLE_KEY,"Prefer":"return=minimal"},body:JSON.stringify(row)}).then(function(r){',
    '    if(!r.ok){return r.text().then(function(txt){throw new Error("CRM_FALLBACK_HTTP_"+r.status+": "+txt);});}',
    '    return{ok:true,enquiryNumber:refNo,emailSent:false,viaFallback:true};',
    '  });',
    '}',
    'function handleSubmit(event){',
    '  if(event&&typeof event.preventDefault==="function"){event.preventDefault();}',
    '  if(event&&typeof event.stopPropagation==="function"){event.stopPropagation();}',
    '  if(isSubmitting){return false;}',
    '  var pickupEl=document.getElementById("cint-pickup");',
    '  var deliveryEl=document.getElementById("cint-delivery");',
    '  var emailEl=document.getElementById("cint-email");',
    '  var phoneEl=document.getElementById("cint-phone");',
    '  var serviceEl=document.getElementById("cint-service");',
    '  var weightEl=document.getElementById("cint-weight");',
    '  var boxesEl=document.getElementById("cint-boxes");',
    '  var termsEl=document.getElementById("cint-terms");',
    '  var hpEl=document.getElementById("cint-website-url");',
    '  var pickupAddress=(pickupEl.value||"").trim();',
    '  var deliveryAddress=(deliveryEl.value||"").trim();',
    '  var email=(emailEl.value||"").trim();',
    '  var phone=(phoneEl.value||"").trim();',
    '  var serviceType=(serviceEl.value||"").trim();',
    '  var approximateWeight=weightEl?(weightEl.value||"").trim():"";',
    '  var numberOfBoxes=boxesEl?(boxesEl.value||"").trim():"";',
    '  var termsAccepted=Boolean(termsEl.checked);',
    '  var honeypot=(hpEl.value||"").trim();',
    '  if(pickupAddress.length<3){showStatus("error","Pickup Address Required","Please enter your Pickup Address (City, Postal Code, Country).");pickupEl.focus();return false;}',
    '  if(deliveryAddress.length<3){showStatus("error","Delivery Address Required","Please enter your Delivery Address (City, Postal Code, Country).");deliveryEl.focus();return false;}',
    '  if(!isValidEmail(email)){showStatus("error","Valid Email Required","Please enter a valid Email Address so we can send your quote confirmation.");emailEl.focus();return false;}',
    '  if(ALLOWED_SERVICES.indexOf(serviceType)===-1){showStatus("error","Select a Service","Please select a Service from the dropdown list.");serviceEl.focus();return false;}',
    '  if(!termsAccepted){showStatus("error","Terms & Conditions Required","Please accept the Terms & Conditions before requesting a quote.");termsEl.focus();return false;}',
    '  if(honeypot.length>0){showStatus("success","Enquiry Submitted Successfully!","Thank you! Our team will contact you within 24 hours (next working hours).");form.reset();return false;}',
    '  isSubmitting=true;btn.disabled=true;btn.textContent="Submitting your request...";',
    '  statusBox.className="cint-qf-status";statusBox.textContent="";',
    '  var payload={pickupAddress:pickupAddress,deliveryAddress:deliveryAddress,email:email,phone:phone,serviceType:serviceType,approximateWeight:approximateWeight,numberOfBoxes:numberOfBoxes,formName:FORM_NAME,formLayout:FORM_LAYOUT,termsAccepted:true,termsAcceptedAt:new Date().toISOString(),termsUrl:TERMS_URL,website_url:honeypot,elapsedMs:Date.now()-formLoadedAt,pageUrl:window.location.origin+window.location.pathname};',
    '  fetch(ENDPOINT,{method:"POST",mode:"cors",credentials:"omit",referrerPolicy:"strict-origin-when-cross-origin",headers:{"Content-Type":"application/json","Accept":"application/json"},body:JSON.stringify(payload)}).then(function(response){',
    '    if(response.status===404){throw new Error("EDGE_NOT_DEPLOYED");}',
    '    return response.json().catch(function(){return{};}).then(function(data){',
    '      if(!response.ok){var e=new Error(data.error||"Unable to submit your enquiry right now.");e.isValidationError=response.status>=400&&response.status<500&&response.status!==404;throw e;}',
    '      return data;',
    '    });',
    '  }).catch(function(edgeErr){',
    '    if(edgeErr&&edgeErr.isValidationError){throw edgeErr;}',
    '    return submitDirectFallback(payload);',
    '  }).then(function(data){',
    '    var refText=data&&data.enquiryNumber?" (Ref: "+data.enquiryNumber+")":"";',
    '    showStatus("success","Enquiry Submitted Successfully!"+refText,"We have successfully received your shipping enquiry. A confirmation email has been sent to "+email+" and our team will contact you within 24 hours (next working hours).");',
    '    form.reset();',
    '    var v1=document.getElementById("cint-pickup-verified");',
    '    var v2=document.getElementById("cint-delivery-verified");',
    '    if(v1){v1.textContent="";v1.className="cint-qf-verified";}',
    '    if(v2){v2.textContent="";v2.className="cint-qf-verified";}',
    '    formLoadedAt=Date.now();',
    '  }).catch(function(err){',
    '    console.error("[Carryint Quote Form] Submission error:",err);',
    '    showStatus("error","Unable to Submit Right Now",err&&err.isValidationError?err.message:"We could not connect to the quote server right now. Please try again in a moment or email us at "+COMPANY_INBOX+".");',
    '  }).finally(function(){',
    '    isSubmitting=false;btn.disabled=false;btn.textContent="Get Free Quote";',
    '  });',
    '  return false;',
    '}',
    'btn.addEventListener("click",handleSubmit);',
    'form.addEventListener("submit",handleSubmit);',
    '}',
    'if(document.readyState==="loading"){document.addEventListener("DOMContentLoaded",boot);}else{boot();}',
    '})();',
  ].join('\n');

  const serviceOptionsHtml = ENQUIRY_SERVICE_OPTIONS.map(
    (svc) =>
      `        <option value="${escapeHtml(svc)}"${defaultService === svc ? ' selected' : ''}>${escapeHtml(svc)}</option>`
  ).join('\n');

  const formCommentName = formName
    ? `CARRYINT SECURE QUOTE FORM: ${formName} (${isHorizontal ? 'Horizontal Banner View' : 'Vertical Card View'})`
    : `CARRYINT SECURE QUOTE FORM FOR WORDPRESS (${isHorizontal ? 'Horizontal Banner View' : 'Vertical Card View'})`;

  if (isHorizontal) {
    return `<!-- ${formCommentName} -->
<div id="carryint-quote-widget" class="cint-qf-wrap">
  <style>
${cssBlock}
  </style>
  <form id="cint-quote-form" class="cint-qf-grid" onsubmit="return false;" novalidate autocomplete="on">
    <div class="cint-qf-hp" aria-hidden="true">
      <label for="cint-website-url">Website</label>
      <input id="cint-website-url" name="website_url" type="text" tabindex="-1" autocomplete="off" />
    </div>
    <div class="cint-qf-hrow">
      <div class="cint-qf-field">
        <div class="cint-qf-label-row">
          <label class="cint-qf-label" for="cint-pickup">Pickup Address <span class="cint-qf-req">*</span></label>
          ${autocompleteMode !== 'OFF' ? '<span class="cint-qf-geo-tag">&#128205; Auto Postal</span>' : ''}
        </div>
        <div class="cint-qf-input-wrap">
          <input id="cint-pickup" name="pickupAddress" type="text" class="cint-qf-input" placeholder="City, Postal Code, Country" autocomplete="off" maxlength="280" required />
          <div id="cint-pickup-list" class="cint-qf-ac-list" role="listbox" aria-label="Pickup address suggestions"></div>
        </div>
        <p id="cint-pickup-verified" class="cint-qf-verified"></p>
      </div>
      <div class="cint-qf-field">
        <div class="cint-qf-label-row">
          <label class="cint-qf-label" for="cint-delivery">Delivery Address <span class="cint-qf-req">*</span></label>
          ${autocompleteMode !== 'OFF' ? '<span class="cint-qf-geo-tag">&#128205; Auto Postal</span>' : ''}
        </div>
        <div class="cint-qf-input-wrap">
          <input id="cint-delivery" name="deliveryAddress" type="text" class="cint-qf-input" placeholder="City, Postal Code, Country" autocomplete="off" maxlength="280" required />
          <div id="cint-delivery-list" class="cint-qf-ac-list" role="listbox" aria-label="Delivery address suggestions"></div>
        </div>
        <p id="cint-delivery-verified" class="cint-qf-verified"></p>
      </div>
      <div class="cint-qf-field">
        <label class="cint-qf-label" for="cint-email">Email <span class="cint-qf-req">*</span></label>
        <input id="cint-email" name="email" type="email" class="cint-qf-input" placeholder="you@example.com" autocomplete="email" maxlength="160" required />
      </div>
      <div class="cint-qf-field">
        <label class="cint-qf-label" for="cint-phone">Contact <span class="cint-qf-opt">(Optional)</span></label>
        <input id="cint-phone" name="phone" type="tel" class="cint-qf-input" placeholder="+971 50 000 0000" autocomplete="tel" maxlength="40" />
      </div>
    </div>
    <div class="cint-qf-hrow">
      <div class="cint-qf-field">
        <label class="cint-qf-label" for="cint-service">Choose Service <span class="cint-qf-req">*</span></label>
        <select id="cint-service" name="serviceType" class="cint-qf-select" required>
          <option value="">-- Select service --</option>
${serviceOptionsHtml}
        </select>
      </div>
      <div class="cint-qf-hpair">
        <div class="cint-qf-field">
          <label class="cint-qf-label" for="cint-weight">Approx. Wt <span class="cint-qf-opt">(Opt.)</span></label>
          <input id="cint-weight" name="approximateWeight" type="text" class="cint-qf-input" placeholder="e.g. 25 kg" maxlength="60" />
        </div>
        <div class="cint-qf-field">
          <label class="cint-qf-label" for="cint-boxes">No. Of Boxes <span class="cint-qf-opt">(Opt.)</span></label>
          <input id="cint-boxes" name="numberOfBoxes" type="text" inputmode="numeric" class="cint-qf-input" placeholder="e.g. 3" maxlength="30" />
        </div>
      </div>
      <div class="cint-qf-field">
        <span class="cint-qf-label">Terms &amp; Conditions <span class="cint-qf-req">*</span></span>
        <label class="cint-qf-terms" for="cint-terms">
          <input id="cint-terms" name="termsAccepted" type="checkbox" required />
          <span>Accept <a href="${termsUrl}" target="_blank" rel="noopener noreferrer">Terms &amp; Conditions</a></span>
        </label>
      </div>
      <div class="cint-qf-field">
        <button id="cint-submit-btn" type="button" class="cint-qf-btn">Get Free Quote</button>
      </div>
    </div>
    <div id="cint-status" class="cint-qf-status" role="status" aria-live="polite"></div>
  </form>
  <script>
${jsBlock}
  </script>
</div>`;
  }

  return `<!-- ${formCommentName} -->
<div id="carryint-quote-widget" class="cint-qf-wrap">
  <style>
${cssBlock}
  </style>
  <div class="cint-qf-header">
    <h3 class="cint-qf-title">Get Your Free Shipping Quote</h3>
    <span class="cint-qf-badge">24h Response</span>
  </div>
  <form id="cint-quote-form" class="cint-qf-grid" onsubmit="return false;" novalidate autocomplete="on">
    <div class="cint-qf-hp" aria-hidden="true">
      <label for="cint-website-url">Website</label>
      <input id="cint-website-url" name="website_url" type="text" tabindex="-1" autocomplete="off" />
    </div>
    <div class="cint-qf-field">
      <div class="cint-qf-label-row">
        <label class="cint-qf-label" for="cint-pickup">Pickup Address <span class="cint-qf-req">*</span></label>
        ${autocompleteMode !== 'OFF' ? '<span class="cint-qf-geo-tag">&#128205; Auto Postal Code</span>' : ''}
      </div>
      <div class="cint-qf-input-wrap">
        <input id="cint-pickup" name="pickupAddress" type="text" class="cint-qf-input" placeholder="City, Postal Code, Country (type city or street)" autocomplete="off" maxlength="280" required />
        <div id="cint-pickup-list" class="cint-qf-ac-list" role="listbox" aria-label="Pickup address suggestions"></div>
      </div>
      <p id="cint-pickup-verified" class="cint-qf-verified"></p>
    </div>
    <div class="cint-qf-field">
      <div class="cint-qf-label-row">
        <label class="cint-qf-label" for="cint-delivery">Delivery Address <span class="cint-qf-req">*</span></label>
        ${autocompleteMode !== 'OFF' ? '<span class="cint-qf-geo-tag">&#128205; Auto Postal Code</span>' : ''}
      </div>
      <div class="cint-qf-input-wrap">
        <input id="cint-delivery" name="deliveryAddress" type="text" class="cint-qf-input" placeholder="City, Postal Code, Country (type city or street)" autocomplete="off" maxlength="280" required />
        <div id="cint-delivery-list" class="cint-qf-ac-list" role="listbox" aria-label="Delivery address suggestions"></div>
      </div>
      <p id="cint-delivery-verified" class="cint-qf-verified"></p>
    </div>
    <div class="cint-qf-row-2">
      <div class="cint-qf-field">
        <label class="cint-qf-label" for="cint-email">Email <span class="cint-qf-req">*</span></label>
        <input id="cint-email" name="email" type="email" class="cint-qf-input" placeholder="you@example.com" autocomplete="email" maxlength="160" required />
      </div>
      <div class="cint-qf-field">
        <label class="cint-qf-label" for="cint-phone">Contact <span class="cint-qf-opt">(Optional)</span></label>
        <input id="cint-phone" name="phone" type="tel" class="cint-qf-input" placeholder="+971 50 000 0000" autocomplete="tel" maxlength="40" />
      </div>
    </div>
    <div class="cint-qf-field">
      <label class="cint-qf-label" for="cint-service">Choose Service <span class="cint-qf-req">*</span></label>
      <select id="cint-service" name="serviceType" class="cint-qf-select" required>
        <option value="">-- Select a shipping service --</option>
${serviceOptionsHtml}
      </select>
    </div>
    <div class="cint-qf-row-2">
      <div class="cint-qf-field">
        <label class="cint-qf-label" for="cint-weight">Approximate Weight <span class="cint-qf-opt">(Optional)</span></label>
        <input id="cint-weight" name="approximateWeight" type="text" class="cint-qf-input" placeholder="e.g. 25 kg" maxlength="60" />
      </div>
      <div class="cint-qf-field">
        <label class="cint-qf-label" for="cint-boxes">No. Of Boxes <span class="cint-qf-opt">(Optional)</span></label>
        <input id="cint-boxes" name="numberOfBoxes" type="text" inputmode="numeric" class="cint-qf-input" placeholder="e.g. 3" maxlength="30" />
      </div>
    </div>
    <label class="cint-qf-terms" for="cint-terms">
      <input id="cint-terms" name="termsAccepted" type="checkbox" required />
      <span>I accept Carryint's <a href="${termsUrl}" target="_blank" rel="noopener noreferrer">Terms &amp; Conditions</a>. <span class="cint-qf-req">*</span></span>
    </label>
    <button id="cint-submit-btn" type="button" class="cint-qf-btn">Get Free Quote</button>
    <div id="cint-status" class="cint-qf-status" role="status" aria-live="polite"></div>
    <p class="cint-qf-privacy">&#128274; Secured over HTTPS &bull; Your details are kept strictly confidential.</p>
  </form>
  <script>
${jsBlock}
  </script>
</div>`;
};
