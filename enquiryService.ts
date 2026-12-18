import {
  CompanyInfo,
  Enquiry,
  EnquiryAutomationConfig,
  EnquiryServiceType,
  Quotation,
  RepresentativeSignature,
  User,
} from './types';
import { formatCurrency } from './utils';

export const SUPABASE_PROJECT_URL = 'https://beqyvmcizjlcmkpqdkio.supabase.co';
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
    'Thank you for contacting Carryint! Your shipping quote enquiry has been submitted successfully. Our logistics team is reviewing your route details and will reply shortly on this same email thread with your personalized quote.',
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

/**
 * Generates a complete, standalone, privacy- & security-hardened WordPress HTML snippet
 * ready to paste into any WordPress Custom HTML block or Elementor HTML widget.
 */
export const generateWordPressEnquiryFormHtml = (config: EnquiryAutomationConfig): string => {
  const endpoint = escapeHtml(
    config.supabaseEdgeFunctionUrl || DEFAULT_ENQUIRY_AUTOMATION_CONFIG.supabaseEdgeFunctionUrl
  );
  const termsUrl = escapeHtml(config.termsUrl || DEFAULT_TERMS_URL);

  return `<!-- ======================================================================
     CARRYINT SECURE QUOTE ENQUIRY FORM FOR WORDPRESS
     Paste inside a WordPress "Custom HTML" block or Elementor "HTML" widget.
     Security & Privacy Standards Included:
       • HTTPS-only submission (credentials: 'omit', strict-origin referrer)
       • Zero API keys, zero Outlook secrets exposed in HTML/JS
       • Anti-bot Honeypot field + minimum interaction timing check
       • Strict input validation & XSS-safe textContent status rendering
       • Explicit GDPR / Terms of Use consent capture with timestamp
     ====================================================================== -->
<div id="carryint-quote-widget" class="cint-qf-wrap">
  <style>
    .cint-qf-wrap {
      box-sizing: border-box;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, Arial, sans-serif;
      max-width: 640px;
      margin: 0 auto;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-top: 4px solid #ea580c;
      border-radius: 16px;
      padding: 28px 26px;
      box-shadow: 0 14px 38px rgba(15, 23, 42, 0.08);
      color: #0f172a;
    }
    .cint-qf-wrap *, .cint-qf-wrap *::before, .cint-qf-wrap *::after {
      box-sizing: border-box;
    }
    .cint-qf-header {
      margin-bottom: 20px;
    }
    .cint-qf-badge {
      display: inline-block;
      background: #fff7ed;
      color: #c2410c;
      border: 1px solid #fed7aa;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      padding: 4px 10px;
      border-radius: 999px;
      margin-bottom: 8px;
    }
    .cint-qf-title {
      margin: 0 0 6px;
      font-size: 22px;
      line-height: 1.25;
      font-weight: 800;
      color: #0f172a;
    }
    .cint-qf-sub {
      margin: 0;
      font-size: 13.5px;
      color: #475569;
      line-height: 1.5;
    }
    .cint-qf-grid {
      display: grid;
      grid-template-columns: 1fr;
      gap: 15px;
    }
    @media (min-width: 560px) {
      .cint-qf-row-2 {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 14px;
      }
    }
    .cint-qf-field {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .cint-qf-label {
      font-size: 12.5px;
      font-weight: 700;
      color: #1e293b;
      display: flex;
      align-items: center;
      gap: 4px;
    }
    .cint-qf-req {
      color: #dc2626;
      font-weight: 800;
    }
    .cint-qf-opt {
      color: #64748b;
      font-weight: 500;
      font-size: 11.5px;
    }
    .cint-qf-input, .cint-qf-select {
      width: 100%;
      padding: 11px 13px;
      font-size: 14px;
      line-height: 1.4;
      color: #0f172a;
      background: #f8fafc;
      border: 1.5px solid #cbd5e1;
      border-radius: 10px;
      outline: none;
      transition: border-color 0.18s ease, box-shadow 0.18s ease, background-color 0.18s ease;
    }
    .cint-qf-input:focus, .cint-qf-select:focus {
      background: #ffffff;
      border-color: #ea580c;
      box-shadow: 0 0 0 3px rgba(234, 88, 12, 0.16);
    }
    .cint-qf-hint {
      font-size: 11.5px;
      color: #64748b;
      margin: 0;
    }
    .cint-qf-terms {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      padding: 12px 13px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      font-size: 12.5px;
      line-height: 1.5;
      color: #334155;
      cursor: pointer;
    }
    .cint-qf-terms input[type="checkbox"] {
      margin-top: 2px;
      width: 17px;
      height: 17px;
      accent-color: #ea580c;
      flex-shrink: 0;
      cursor: pointer;
    }
    .cint-qf-terms a {
      color: #ea580c;
      font-weight: 700;
      text-decoration: underline;
    }
    .cint-qf-btn {
      width: 100%;
      border: none;
      border-radius: 11px;
      padding: 13px 20px;
      font-size: 15px;
      font-weight: 800;
      color: #ffffff;
      background: linear-gradient(135deg, #ea580c 0%, #f97316 100%);
      cursor: pointer;
      box-shadow: 0 8px 20px rgba(234, 88, 12, 0.28);
      transition: transform 0.15s ease, box-shadow 0.15s ease, opacity 0.15s ease;
    }
    .cint-qf-btn:hover:not(:disabled) {
      transform: translateY(-1px);
      box-shadow: 0 10px 24px rgba(234, 88, 12, 0.36);
    }
    .cint-qf-btn:disabled {
      opacity: 0.65;
      cursor: not-allowed;
    }
    .cint-qf-privacy {
      margin: 10px 0 0;
      font-size: 11.5px;
      color: #64748b;
      text-align: center;
    }
    .cint-qf-status {
      display: none;
      margin-top: 14px;
      padding: 13px 14px;
      border-radius: 10px;
      font-size: 13px;
      line-height: 1.5;
      font-weight: 600;
    }
    .cint-qf-status.is-success {
      display: block;
      background: #ecfdf5;
      border: 1px solid #6ee7b7;
      color: #065f46;
    }
    .cint-qf-status.is-error {
      display: block;
      background: #fef2f2;
      border: 1px solid #fca5a5;
      color: #991b1b;
    }
    /* Anti-bot Honeypot (hidden from human visitors & screen readers) */
    .cint-qf-hp {
      position: absolute !important;
      left: -9999px !important;
      width: 1px !important;
      height: 1px !important;
      overflow: hidden !important;
      opacity: 0 !important;
      pointer-events: none !important;
    }
  </style>

  <div class="cint-qf-header">
    <span class="cint-qf-badge">Instant Logistics Quote</span>
    <h3 class="cint-qf-title">Request Your Free Shipping Quote</h3>
    <p class="cint-qf-sub">Enter your pickup and delivery details below. You will receive an instant email confirmation and a tailored quotation from our logistics team.</p>
  </div>

  <form id="cint-quote-form" class="cint-qf-grid" novalidate autocomplete="on">
    <!-- Anti-bot honeypot field -->
    <div class="cint-qf-hp" aria-hidden="true">
      <label for="cint-website-url">Website</label>
      <input id="cint-website-url" name="website_url" type="text" tabindex="-1" autocomplete="off" />
    </div>

    <div class="cint-qf-field">
      <label class="cint-qf-label" for="cint-pickup">
        Pickup Address <span class="cint-qf-req">*</span>
      </label>
      <input
        id="cint-pickup"
        name="pickupAddress"
        type="text"
        class="cint-qf-input"
        placeholder="City, Postal Code, Country (e.g. Dubai, 00000, UAE)"
        maxlength="280"
        required
      />
      <p class="cint-qf-hint">Enter City, Postal Code, and Country together in this box.</p>
    </div>

    <div class="cint-qf-field">
      <label class="cint-qf-label" for="cint-delivery">
        Delivery Address <span class="cint-qf-req">*</span>
      </label>
      <input
        id="cint-delivery"
        name="deliveryAddress"
        type="text"
        class="cint-qf-input"
        placeholder="City, Postal Code, Country (e.g. London, SW1A 1AA, UK)"
        maxlength="280"
        required
      />
      <p class="cint-qf-hint">Enter destination City, Postal Code, and Country together.</p>
    </div>

    <div class="cint-qf-row-2">
      <div class="cint-qf-field">
        <label class="cint-qf-label" for="cint-email">
          Email Address <span class="cint-qf-req">*</span>
        </label>
        <input
          id="cint-email"
          name="email"
          type="email"
          class="cint-qf-input"
          placeholder="you@example.com"
          autocomplete="email"
          maxlength="160"
          required
        />
      </div>

      <div class="cint-qf-field">
        <label class="cint-qf-label" for="cint-phone">
          Contact Number <span class="cint-qf-opt">(Optional)</span>
        </label>
        <input
          id="cint-phone"
          name="phone"
          type="tel"
          class="cint-qf-input"
          placeholder="+971 50 000 0000"
          autocomplete="tel"
          maxlength="40"
        />
      </div>
    </div>

    <div class="cint-qf-field">
      <label class="cint-qf-label" for="cint-service">
        Choose Service <span class="cint-qf-req">*</span>
      </label>
      <select id="cint-service" name="serviceType" class="cint-qf-select" required>
        <option value="">-- Select a shipping service --</option>
        <option value="Air Cargo">Air Cargo</option>
        <option value="Sea Cargo">Sea Cargo</option>
        <option value="Home Moving">Home Moving</option>
        <option value="Baggage Shipping">Baggage Shipping</option>
      </select>
    </div>

    <label class="cint-qf-terms" for="cint-terms">
      <input id="cint-terms" name="termsAccepted" type="checkbox" required />
      <span>
        I agree to Carryint's
        <a href="${termsUrl}" target="_blank" rel="noopener noreferrer">Terms &amp; Conditions</a>
        and consent to Carryint contacting me regarding this shipping quotation. <span class="cint-qf-req">*</span>
      </span>
    </label>

    <button id="cint-submit-btn" type="submit" class="cint-qf-btn">
      Get Free Quote
    </button>

    <p class="cint-qf-privacy">
      &#128274; Secured with HTTPS encryption. Your personal details are kept strictly confidential and used only for your shipping quote.
    </p>

    <div id="cint-status" class="cint-qf-status" role="status" aria-live="polite"></div>
  </form>

  <script>
    (function () {
      var ENDPOINT = "${endpoint}";
      var TERMS_URL = "${termsUrl}";
      var ALLOWED_SERVICES = ["Air Cargo", "Sea Cargo", "Home Moving", "Baggage Shipping"];
      var form = document.getElementById("cint-quote-form");
      var btn = document.getElementById("cint-submit-btn");
      var statusBox = document.getElementById("cint-status");
      var formLoadedAt = Date.now();
      var isSubmitting = false;

      if (!form || !btn || !statusBox) return;

      function showStatus(type, message) {
        statusBox.className = "cint-qf-status " + (type === "success" ? "is-success" : "is-error");
        statusBox.textContent = message;
      }

      function isValidEmail(val) {
        return /^[^\\s@]+@[^\\s@]+\\.[^\\s@]{2,}$/.test(val);
      }

      form.addEventListener("submit", function (event) {
        event.preventDefault();
        if (isSubmitting) return;

        var pickupAddress = (document.getElementById("cint-pickup").value || "").trim();
        var deliveryAddress = (document.getElementById("cint-delivery").value || "").trim();
        var email = (document.getElementById("cint-email").value || "").trim();
        var phone = (document.getElementById("cint-phone").value || "").trim();
        var serviceType = (document.getElementById("cint-service").value || "").trim();
        var termsAccepted = Boolean(document.getElementById("cint-terms").checked);
        var honeypot = (document.getElementById("cint-website-url").value || "").trim();

        // Client-side validation
        if (pickupAddress.length < 3) {
          showStatus("error", "Please enter your Pickup Address (City, Postal Code, Country).");
          document.getElementById("cint-pickup").focus();
          return;
        }
        if (deliveryAddress.length < 3) {
          showStatus("error", "Please enter your Delivery Address (City, Postal Code, Country).");
          document.getElementById("cint-delivery").focus();
          return;
        }
        if (!isValidEmail(email)) {
          showStatus("error", "Please enter a valid Email Address so we can send your quote confirmation.");
          document.getElementById("cint-email").focus();
          return;
        }
        if (ALLOWED_SERVICES.indexOf(serviceType) === -1) {
          showStatus("error", "Please select a Service from the dropdown list.");
          document.getElementById("cint-service").focus();
          return;
        }
        if (!termsAccepted) {
          showStatus("error", "Please accept the Terms & Conditions before requesting a quote.");
          document.getElementById("cint-terms").focus();
          return;
        }

        isSubmitting = true;
        btn.disabled = true;
        btn.textContent = "Submitting your request...";
        statusBox.className = "cint-qf-status";
        statusBox.textContent = "";

        var payload = {
          pickupAddress: pickupAddress,
          deliveryAddress: deliveryAddress,
          email: email,
          phone: phone,
          serviceType: serviceType,
          termsAccepted: true,
          termsAcceptedAt: new Date().toISOString(),
          termsUrl: TERMS_URL,
          website_url: honeypot,
          elapsedMs: Date.now() - formLoadedAt,
          pageUrl: window.location.origin + window.location.pathname
        };

        fetch(ENDPOINT, {
          method: "POST",
          mode: "cors",
          credentials: "omit",
          referrerPolicy: "strict-origin-when-cross-origin",
          headers: {
            "Content-Type": "application/json",
            "Accept": "application/json"
          },
          body: JSON.stringify(payload)
        })
          .then(function (response) {
            return response.json().catch(function () { return {}; }).then(function (data) {
              if (!response.ok) {
                throw new Error(data.error || "Unable to submit your enquiry right now. Please try again.");
              }
              return data;
            });
          })
          .then(function (data) {
            var refText = data && data.enquiryNumber ? " (Reference: " + data.enquiryNumber + ")" : "";
            showStatus(
              "success",
              "Submission successful!" + refText + " A confirmation email has been sent to " + email + ". Our team will reply shortly with your quote."
            );
            form.reset();
            formLoadedAt = Date.now();
          })
          .catch(function (err) {
            showStatus(
              "error",
              err && err.message ? err.message : "Network error while submitting your quote request. Please try again."
            );
          })
          .finally(function () {
            isSubmitting = false;
            btn.disabled = false;
            btn.textContent = "Get Free Quote";
          });
      });
    })();
  </script>
</div>`;
};
