// ==============================================================================
// Supabase Edge Function: enquiry-intake
// Receives WordPress Quote Enquiry form submissions over HTTPS, enforces
// privacy/security/anti-bot validation, projects the enquiry to the top of the
// Carryint CRM Enquiries table, and sends a connected Outlook confirmation email
// via Microsoft Graph API (From: info@carryint.com -> To: Customer, CC: info@carryint.com)
// so both customer confirmation and company notification live in one Outlook thread.
// ==============================================================================

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const ALLOWED_SERVICES = new Set([
  'Air Cargo',
  'Sea Cargo',
  'Home Moving',
  'Baggage Shipping',
]);

const DEFAULT_COMPANY_INBOX = 'info@carryint.com';
const DEFAULT_TERMS_URL = 'https://carryint.com/terms-of-use/';

const escapeHtml = (input = ''): string =>
  String(input)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const stripHeaderInjection = (val = ''): string =>
  String(val).replace(/[\r\n]+/g, ' ').trim();

const isValidEmail = (val: string): boolean =>
  /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(val) && val.length <= 160;

function buildCorsHeaders(origin: string | null): Record<string, string> {
  const configured = (Deno.env.get('ALLOWED_ORIGINS') || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const defaultAllowed = [
    'https://carryint.com',
    'https://www.carryint.com',
    'https://carryint.github.io',
    'http://localhost:3000',
    'http://localhost:5173',
  ];

  const allowList = configured.length > 0 ? configured : defaultAllowed;
  const allowOrigin =
    origin && (allowList.includes('*') || allowList.includes(origin))
      ? origin
      : allowList[0] || 'https://carryint.com';

  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Accept, Authorization',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
    'X-Content-Type-Options': 'nosniff',
  };
}

async function getMicrosoftGraphToken(): Promise<string> {
  const tenantId = Deno.env.get('AZURE_TENANT_ID');
  const clientId = Deno.env.get('AZURE_CLIENT_ID');
  const clientSecret = Deno.env.get('AZURE_CLIENT_SECRET');

  if (!tenantId || !clientId || !clientSecret) {
    throw new Error(
      'Microsoft Graph secrets (AZURE_TENANT_ID, AZURE_CLIENT_ID, AZURE_CLIENT_SECRET) are not configured.'
    );
  }

  const tokenUrl = `https://login.microsoftonline.com/${encodeURIComponent(
    tenantId
  )}/oauth2/v2.0/token`;

  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    scope: 'https://graph.microsoft.com/.default',
    grant_type: 'client_credentials',
  });

  const res = await fetch(tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  const data = await res.json();
  if (!res.ok || !data.access_token) {
    throw new Error(data.error_description || 'Failed to obtain Microsoft Graph access token.');
  }
  return data.access_token;
}

/**
 * Creates a draft in info@carryint.com's mailbox to obtain Exchange's genuine
 * internetMessageId & conversationId, then sends it immediately.
 * Customer is in To, info@carryint.com is in CC so both confirmation + company
 * quote-received alert live on the exact same connected Outlook thread.
 */
async function sendRootOutlookConfirmation(params: {
  companyInbox: string;
  customerEmail: string;
  subject: string;
  htmlBody: string;
  includeCompanyCc: boolean;
}): Promise<{ internetMessageId: string; conversationId: string }> {
  const token = await getMicrosoftGraphToken();
  const mailbox = encodeURIComponent(params.companyInbox);

  const messagePayload: Record<string, unknown> = {
    subject: stripHeaderInjection(params.subject),
    body: {
      contentType: 'HTML',
      content: params.htmlBody,
    },
    toRecipients: [{ emailAddress: { address: params.customerEmail } }],
    replyTo: [{ emailAddress: { address: params.companyInbox, name: 'Carryint Logistics' } }],
  };

  if (params.includeCompanyCc) {
    messagePayload.ccRecipients = [
      { emailAddress: { address: params.companyInbox, name: 'Carryint Quotes Desk' } },
    ];
  }

  // 1. Create message draft so Microsoft Exchange assigns internetMessageId + conversationId
  const createRes = await fetch(`https://graph.microsoft.com/v1.0/users/${mailbox}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(messagePayload),
  });

  const draft = await createRes.json();
  if (!createRes.ok || !draft.id) {
    throw new Error(draft?.error?.message || 'Failed to create Outlook confirmation email.');
  }

  // 2. Send the draft immediately
  const sendRes = await fetch(
    `https://graph.microsoft.com/v1.0/users/${mailbox}/messages/${encodeURIComponent(draft.id)}/send`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    }
  );

  if (!sendRes.ok) {
    const errBody = await sendRes.text();
    throw new Error(`Failed to send Outlook confirmation email: ${errBody}`);
  }

  return {
    internetMessageId: draft.internetMessageId || '',
    conversationId: draft.conversationId || '',
  };
}

function buildConfirmationEmailHtml(params: {
  enquiryNumber: string;
  pickupAddress: string;
  deliveryAddress: string;
  email: string;
  phone: string;
  serviceType: string;
  submittedAt: string;
  termsUrl: string;
  introText: string;
  companyInbox: string;
}): string {
  return `<!DOCTYPE html>
<html>
<body style="margin:0;padding:18px;background:#f8fafc;font-family:Arial,Helvetica,sans-serif;color:#0f172a;">
  <table cellpadding="0" cellspacing="0" border="0" style="max-width:620px;width:100%;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-top:4px solid #ea580c;border-radius:12px;overflow:hidden;">
    <tr>
      <td style="padding:24px 26px 16px;background:#0f172a;color:#ffffff;">
        <div style="font-size:11px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:#fb923c;">Carryint International Logistics</div>
        <h2 style="margin:6px 0 4px;font-size:20px;color:#ffffff;">Quote Enquiry Submitted Successfully</h2>
        <div style="font-size:12px;color:#cbd5e1;">Reference: <strong style="color:#ffffff;">${escapeHtml(
          params.enquiryNumber
        )}</strong> &nbsp;•&nbsp; Service: <strong style="color:#fdba74;">${escapeHtml(
    params.serviceType
  )}</strong></div>
      </td>
    </tr>
    <tr>
      <td style="padding:22px 26px;font-size:14px;line-height:1.6;color:#334155;">
        <p style="margin:0 0 14px;">Dear Customer,</p>
        <p style="margin:0 0 18px;">${escapeHtml(params.introText)}</p>

        <table cellpadding="10" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;font-size:13px;">
          <tr>
            <td style="border-bottom:1px solid #e2e8f0;font-weight:700;color:#475569;width:36%;">Enquiry Number</td>
            <td style="border-bottom:1px solid #e2e8f0;font-weight:700;color:#ea580c;">${escapeHtml(
              params.enquiryNumber
            )}</td>
          </tr>
          <tr>
            <td style="border-bottom:1px solid #e2e8f0;font-weight:700;color:#475569;">Selected Service</td>
            <td style="border-bottom:1px solid #e2e8f0;font-weight:700;color:#0f172a;">${escapeHtml(
              params.serviceType
            )}</td>
          </tr>
          <tr>
            <td style="border-bottom:1px solid #e2e8f0;font-weight:700;color:#475569;">Pickup Address</td>
            <td style="border-bottom:1px solid #e2e8f0;color:#0f172a;">${escapeHtml(
              params.pickupAddress
            )}</td>
          </tr>
          <tr>
            <td style="border-bottom:1px solid #e2e8f0;font-weight:700;color:#475569;">Delivery Address</td>
            <td style="border-bottom:1px solid #e2e8f0;color:#0f172a;">${escapeHtml(
              params.deliveryAddress
            )}</td>
          </tr>
          <tr>
            <td style="border-bottom:1px solid #e2e8f0;font-weight:700;color:#475569;">Customer Email</td>
            <td style="border-bottom:1px solid #e2e8f0;color:#0f172a;">${escapeHtml(
              params.email
            )}</td>
          </tr>
          <tr>
            <td style="border-bottom:1px solid #e2e8f0;font-weight:700;color:#475569;">Contact Phone</td>
            <td style="border-bottom:1px solid #e2e8f0;color:#0f172a;">${
              params.phone ? escapeHtml(params.phone) : 'Not provided'
            }</td>
          </tr>
          <tr>
            <td style="font-weight:700;color:#475569;">Submitted On</td>
            <td style="color:#475569;">${escapeHtml(new Date(params.submittedAt).toUTCString())}</td>
          </tr>
        </table>

        <p style="margin:18px 0 0;font-size:13px;color:#475569;">
          Our sales representative will reply directly on this email thread with your personalized quote. If you have any additional cargo details (weight, dimensions, or preferred shipping date), simply reply to this email.
        </p>

        <p style="margin:18px 0 0;font-size:13px;color:#0f172a;">
          Best Regards,<br/>
          <strong>Carryint Logistics Team</strong><br/>
          <a href="mailto:${escapeHtml(params.companyInbox)}" style="color:#ea580c;text-decoration:none;">${escapeHtml(
    params.companyInbox
  )}</a> &nbsp;|&nbsp;
          <a href="https://carryint.com" target="_blank" rel="noopener noreferrer" style="color:#0f172a;text-decoration:none;">carryint.com</a>
        </p>
      </td>
    </tr>
    <tr>
      <td style="padding:12px 26px;background:#f1f5f9;font-size:11px;color:#64748b;text-align:center;">
        Terms &amp; Conditions accepted at submission:
        <a href="${escapeHtml(params.termsUrl)}" target="_blank" rel="noopener noreferrer" style="color:#ea580c;">${escapeHtml(
    params.termsUrl
  )}</a>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get('origin');
  const corsHeaders = buildCorsHeaders(origin);

  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return new Response(JSON.stringify({ error: 'Invalid JSON request payload.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // 1. Honeypot anti-bot check (silently discard automated bots)
    if (body.website_url && String(body.website_url).trim().length > 0) {
      return new Response(
        JSON.stringify({ ok: true, enquiryNumber: 'ENQ-RECEIVED' }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 2. Minimum form fill-time anti-bot check (allow CRM manual test flag to bypass)
    if (body.source !== 'CRM_TEST' && typeof body.elapsedMs === 'number' && body.elapsedMs < 1200) {
      return new Response(
        JSON.stringify({ error: 'Submission was too fast. Please review the form and try again.' }),
        { status: 429, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 3. Strict field sanitization & validation
    const pickupAddress = stripHeaderInjection(body.pickupAddress || '').slice(0, 300);
    const deliveryAddress = stripHeaderInjection(body.deliveryAddress || '').slice(0, 300);
    const email = stripHeaderInjection(body.email || '').toLowerCase();
    const phone = stripHeaderInjection(body.phone || '').slice(0, 40);
    const serviceType = stripHeaderInjection(body.serviceType || '');
    const termsAccepted = body.termsAccepted === true;
    const nowIso = new Date().toISOString();

    if (pickupAddress.length < 3) {
      return new Response(
        JSON.stringify({ error: 'Pickup Address (City, Postal Code, Country) is required.' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }
    if (deliveryAddress.length < 3) {
      return new Response(
        JSON.stringify({ error: 'Delivery Address (City, Postal Code, Country) is required.' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }
    if (!isValidEmail(email)) {
      return new Response(JSON.stringify({ error: 'A valid Email Address is required.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    if (!ALLOWED_SERVICES.has(serviceType)) {
      return new Response(
        JSON.stringify({
          error: 'Please choose a valid Service (Air Cargo, Sea Cargo, Home Moving, Baggage Shipping).',
        }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }
    if (!termsAccepted) {
      return new Response(
        JSON.stringify({ error: 'You must accept the Carryint Terms & Conditions to proceed.' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 4. Initialize Supabase admin client
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // 5. Rate-limit protection: max 5 enquiries per email per 10 minutes
    const tenMinsAgo = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const { count: recentCount } = await supabase
      .from('enquiries')
      .select('id', { count: 'exact', head: true })
      .eq('email', email)
      .gte('createdAt', tenMinsAgo);

    if ((recentCount || 0) >= 5) {
      return new Response(
        JSON.stringify({
          error: 'Too many quote submissions from this email. Please wait a few minutes before trying again.',
        }),
        { status: 429, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 6. Load automation settings (fallback to defaults)
    const { data: cfg } = await supabase
      .from('enquiry_automation_settings')
      .select('*')
      .eq('id', 'default')
      .maybeSingle();

    const companyInbox = cfg?.companyInboxEmail || Deno.env.get('COMPANY_INBOX_EMAIL') || DEFAULT_COMPANY_INBOX;
    const termsUrl = cfg?.termsUrl || DEFAULT_TERMS_URL;
    const subjectTemplate =
      cfg?.confirmationSubjectTemplate || 'Quote Enquiry Received [{{enquiryNumber}}] - {{serviceType}}';
    const introText =
      cfg?.confirmationMessageIntro ||
      'Thank you for contacting Carryint! Your shipping quote enquiry has been submitted successfully. Our logistics team is reviewing your route details and will reply shortly on this same email thread with your personalized quote.';

    // 7. Generate sequential enquiry number
    const year = new Date().getFullYear();
    const { count: totalEnquiries } = await supabase
      .from('enquiries')
      .select('id', { count: 'exact', head: true });
    const seq = String((totalEnquiries || 0) + 1).padStart(4, '0');
    const enquiryNumber = `ENQ-${year}-${seq}`;
    const enquiryId = crypto.randomUUID();
    const threadSubject = subjectTemplate
      .replace(/\{\{enquiryNumber\}\}/g, enquiryNumber)
      .replace(/\{\{serviceType\}\}/g, serviceType);

    // 8. ACTION #2: Save enquiry immediately to Supabase so it projects to top of CRM Enquiries
    const initialEnquiry = {
      id: enquiryId,
      enquiryNumber,
      pickupAddress,
      deliveryAddress,
      email,
      phone,
      serviceType,
      termsAccepted: true,
      termsAcceptedAt: body.termsAcceptedAt || nowIso,
      termsUrl,
      source: body.source || 'WORDPRESS_WEB_FORM',
      status: 'NEW',
      threadSubject,
      threadRootMessageId: null as string | null,
      threadLastMessageId: null as string | null,
      threadConversationId: null as string | null,
      threadReferences: [] as string[],
      emailLogs: [] as Record<string, unknown>[],
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const { error: insertErr } = await supabase.from('enquiries').insert([initialEnquiry]);
    if (insertErr) {
      throw new Error(`Database insert failed: ${insertErr.message}`);
    }

    // 9. ACTIONS #1 & #3: Send connected Outlook confirmation email from info@carryint.com
    //    (To: Customer, CC: info@carryint.com so customer confirmation + company notification
    //     are received simultaneously on the exact same connected Outlook thread)
    const confirmationHtml = buildConfirmationEmailHtml({
      enquiryNumber,
      pickupAddress,
      deliveryAddress,
      email,
      phone,
      serviceType,
      submittedAt: nowIso,
      termsUrl,
      introText,
      companyInbox,
    });

    let emailSent = false;
    let emailError = '';
    try {
      const sent = await sendRootOutlookConfirmation({
        companyInbox,
        customerEmail: email,
        subject: threadSubject,
        htmlBody: confirmationHtml,
        includeCompanyCc: cfg?.autoNotifyCompany !== false,
      });

      emailSent = true;
      const rootMsgId = sent.internetMessageId || `<${enquiryId}@carryint.com>`;
      const logEntry = {
        id: crypto.randomUUID(),
        direction: 'OUTBOUND_AUTO',
        fromEmail: companyInbox,
        fromName: 'Carryint Quotes Desk',
        toEmail: email,
        ccEmails: cfg?.autoNotifyCompany !== false ? [companyInbox] : [],
        subject: threadSubject,
        bodyPreview: `Auto-confirmation sent to ${email} and copied to ${companyInbox}.`,
        messageId: rootMsgId,
        conversationId: sent.conversationId,
        references: [rootMsgId],
        sentAt: new Date().toISOString(),
        deliveryStatus: 'SENT',
      };

      await supabase
        .from('enquiries')
        .update({
          threadRootMessageId: rootMsgId,
          threadLastMessageId: rootMsgId,
          threadConversationId: sent.conversationId || null,
          threadReferences: [rootMsgId],
          emailLogs: [logEntry],
          updatedAt: new Date().toISOString(),
        })
        .eq('id', enquiryId);
    } catch (mailErr: any) {
      emailError = mailErr?.message || 'Outlook Graph email dispatch failed';
      const failedLog = {
        id: crypto.randomUUID(),
        direction: 'OUTBOUND_AUTO',
        fromEmail: companyInbox,
        fromName: 'Carryint Quotes Desk',
        toEmail: email,
        ccEmails: [companyInbox],
        subject: threadSubject,
        bodyPreview: 'Auto-confirmation pending Outlook Graph API configuration.',
        sentAt: new Date().toISOString(),
        deliveryStatus: 'FAILED',
        errorMessage: emailError,
      };
      await supabase
        .from('enquiries')
        .update({
          emailLogs: [failedLog],
          updatedAt: new Date().toISOString(),
        })
        .eq('id', enquiryId);
    }

    return new Response(
      JSON.stringify({
        ok: true,
        enquiryId,
        enquiryNumber,
        emailSent,
        ...(emailError ? { emailNotice: emailError } : {}),
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err: any) {
    return new Response(
      JSON.stringify({ error: err?.message || 'Unexpected error processing enquiry.' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
