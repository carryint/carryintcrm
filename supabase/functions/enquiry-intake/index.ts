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
const DEFAULT_WHATSAPP_NUMBER = '+971565997212';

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

  let allowOrigin = '*';
  if (configured.length > 0) {
    allowOrigin =
      origin && (configured.includes('*') || configured.includes(origin))
        ? origin
        : configured[0];
  } else if (origin) {
    allowOrigin = origin;
  }

  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Accept, Authorization, apikey',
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

async function sendViaResend(params: {
  companyInbox: string;
  customerEmail: string;
  subject: string;
  htmlBody: string;
  includeCompanyCc: boolean;
  messageId: string;
}): Promise<{ internetMessageId: string; conversationId: string }> {
  const apiKey = (Deno.env.get('RESEND_API_KEY') || '').trim();
  if (!apiKey) {
    throw new Error('RESEND_API_KEY is not configured yet in Supabase Edge Function Secrets.');
  }

  const fromEmail = (Deno.env.get('RESEND_FROM_EMAIL') || params.companyInbox || DEFAULT_COMPANY_INBOX).trim();
  const ccList = params.includeCompanyCc
    ? Array.from(new Set([params.companyInbox].filter((e) => e && e.toLowerCase() !== params.customerEmail.toLowerCase())))
    : [];

  const payload: Record<string, unknown> = {
    from: `Carryint Logistics <${fromEmail}>`,
    to: [params.customerEmail],
    reply_to: params.companyInbox,
    subject: stripHeaderInjection(params.subject),
    html: params.htmlBody,
    headers: {
      'Message-ID': params.messageId,
      'X-Entity-Ref-ID': params.messageId,
    },
  };

  if (ccList.length > 0) {
    payload.cc = ccList;
  }

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.message || data?.error || `Resend API error (HTTP ${res.status})`);
  }

  return {
    internetMessageId: params.messageId,
    conversationId: data?.id || '',
  };
}

/**
 * Dispatches Email #1 via Resend (primary when RESEND_API_KEY is set) or
 * Microsoft Graph API (if AZURE_* secrets are configured).
 * Customer is in To and info@carryint.com is in CC so both customer confirmation
 * and company quote-received alert live on the exact same connected Outlook thread.
 */
async function sendRootOutlookConfirmation(params: {
  companyInbox: string;
  customerEmail: string;
  subject: string;
  htmlBody: string;
  includeCompanyCc: boolean;
  messageId: string;
}): Promise<{ internetMessageId: string; conversationId: string }> {
  if (Deno.env.get('RESEND_API_KEY')) {
    return await sendViaResend(params);
  }

  if (Deno.env.get('AZURE_TENANT_ID') && Deno.env.get('AZURE_CLIENT_ID') && Deno.env.get('AZURE_CLIENT_SECRET')) {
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

  throw new Error('RESEND_API_KEY is not configured yet in Supabase Edge Function Secrets.');
}

function buildWhatsAppQuickChatUrl(params: {
  whatsappNumber: string;
  enquiryNumber: string;
  pickupAddress: string;
  deliveryAddress: string;
  email: string;
  phone: string;
  serviceType: string;
  approximateWeight: string;
  numberOfBoxes: string;
}): string {
  const digits = String(params.whatsappNumber || DEFAULT_WHATSAPP_NUMBER).replace(/\D/g, '') || '971565997212';
  const lines = [
    'Hello Carryint Team, I have submitted a quote enquiry and would like a quick response:',
    '',
    `*Enquiry Ref:* ${params.enquiryNumber}`,
    `*Service:* ${params.serviceType}`,
    `*Pickup Address:* ${params.pickupAddress}`,
    `*Delivery Address:* ${params.deliveryAddress}`,
    `*Email:* ${params.email}`,
  ];
  if (params.phone) {
    lines.push(`*Contact:* ${params.phone}`);
  }
  if (params.approximateWeight) {
    lines.push(`*Approximate Weight:* ${params.approximateWeight}`);
  }
  if (params.numberOfBoxes) {
    lines.push(`*No. Of Boxes:* ${params.numberOfBoxes}`);
  }
  lines.push('', 'Please assist me with the quotation. Thank you!');
  return `https://wa.me/${digits}?text=${encodeURIComponent(lines.join('\n'))}`;
}

function buildConfirmationEmailHtml(params: {
  enquiryNumber: string;
  pickupAddress: string;
  deliveryAddress: string;
  email: string;
  phone: string;
  serviceType: string;
  approximateWeight: string;
  numberOfBoxes: string;
  submittedAt: string;
  termsUrl: string;
  introText: string;
  companyInbox: string;
  whatsappNumber: string;
}): string {
  const submittedReadable = new Date(params.submittedAt).toUTCString();
  const whatsappUrl = buildWhatsAppQuickChatUrl({
    whatsappNumber: params.whatsappNumber,
    enquiryNumber: params.enquiryNumber,
    pickupAddress: params.pickupAddress,
    deliveryAddress: params.deliveryAddress,
    email: params.email,
    phone: params.phone,
    serviceType: params.serviceType,
    approximateWeight: params.approximateWeight,
    numberOfBoxes: params.numberOfBoxes,
  });
  const whatsappDisplay = '+971 56 599 7212';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
</head>
<body style="margin:0;padding:24px 12px;background-color:#f1f5f9;font-family:Arial,Helvetica,sans-serif;color:#0f172a;">
  <table cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:620px;margin:0 auto;background-color:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;box-shadow:0 8px 28px rgba(15,23,42,0.08);">
    <!-- Top Orange Accent Bar -->
    <tr>
      <td style="height:6px;background-color:#ea580c;font-size:0;line-height:0;">&nbsp;</td>
    </tr>

    <!-- Executive Brand Hero Header -->
    <tr>
      <td style="padding:26px 28px 22px;background-color:#0f172a;color:#ffffff;">
        <table cellpadding="0" cellspacing="0" border="0" width="100%">
          <tr>
            <td style="vertical-align:middle;">
              <div style="font-size:11px;font-weight:700;letter-spacing:1.6px;text-transform:uppercase;color:#fb923c;">
                CARRYINT INTERNATIONAL LOGISTICS
              </div>
              <h1 style="margin:8px 0 6px;font-size:22px;line-height:1.25;font-weight:800;color:#ffffff;">
                &#10003; Enquiry Successfully Received!
              </h1>
              <div style="font-size:13px;color:#cbd5e1;">
                Thank you for choosing Carryint for your <strong style="color:#fdba74;">${escapeHtml(
                  params.serviceType
                )}</strong> shipment.
              </div>
            </td>
            <td align="right" style="vertical-align:top;white-space:nowrap;padding-left:12px;">
              <span style="display:inline-block;background-color:#ea580c;color:#ffffff;font-size:11px;font-weight:800;letter-spacing:0.6px;padding:6px 12px;border-radius:999px;">
                ${escapeHtml(params.enquiryNumber)}
              </span>
            </td>
          </tr>
        </table>
      </td>
    </tr>

    <!-- Highlighted 24-Hour Next Working Hours Response Callout -->
    <tr>
      <td style="padding:20px 28px 0;">
        <table cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color:#fff7ed;border:1px solid #fed7aa;border-left:4px solid #ea580c;border-radius:10px;">
          <tr>
            <td style="padding:14px 16px;">
              <div style="font-size:13px;font-weight:800;color:#9a3412;margin-bottom:4px;">
                &#9201; Our Team Will Contact You Within 24 Hours (Next Working Hours)
              </div>
              <div style="font-size:13px;line-height:1.55;color:#431407;">
                ${escapeHtml(params.introText)}
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>

    <!-- Route Highlights Card -->
    <tr>
      <td style="padding:18px 28px 0;">
        <table cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;">
          <tr>
            <td width="50%" style="padding:14px 16px;vertical-align:top;border-right:1px solid #e2e8f0;">
              <div style="font-size:10px;font-weight:800;letter-spacing:1px;text-transform:uppercase;color:#059669;margin-bottom:4px;">
                &#9679; Pickup Location
              </div>
              <div style="font-size:13px;font-weight:700;color:#0f172a;line-height:1.4;">
                ${escapeHtml(params.pickupAddress)}
              </div>
            </td>
            <td width="50%" style="padding:14px 16px;vertical-align:top;">
              <div style="font-size:10px;font-weight:800;letter-spacing:1px;text-transform:uppercase;color:#ea580c;margin-bottom:4px;">
                &#9679; Delivery Location
              </div>
              <div style="font-size:13px;font-weight:700;color:#0f172a;line-height:1.4;">
                ${escapeHtml(params.deliveryAddress)}
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>

    <!-- Full Enquiry Details Table -->
    <tr>
      <td style="padding:18px 28px 0;">
        <div style="font-size:11px;font-weight:800;letter-spacing:1px;text-transform:uppercase;color:#64748b;margin-bottom:8px;">
          Your Quote Enquiry Summary
        </div>
        <table cellpadding="9" cellspacing="0" border="0" width="100%" style="border-collapse:collapse;border:1px solid #e2e8f0;border-radius:10px;font-size:13px;">
          <tr style="background-color:#f8fafc;">
            <td style="border-bottom:1px solid #e2e8f0;font-weight:700;color:#475569;width:38%;">Reference Number</td>
            <td style="border-bottom:1px solid #e2e8f0;font-weight:800;color:#ea580c;">${escapeHtml(
              params.enquiryNumber
            )}</td>
          </tr>
          <tr>
            <td style="border-bottom:1px solid #e2e8f0;font-weight:700;color:#475569;">Selected Service</td>
            <td style="border-bottom:1px solid #e2e8f0;font-weight:700;color:#0f172a;">${escapeHtml(
              params.serviceType
            )}</td>
          </tr>
          <tr style="background-color:#f8fafc;">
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
          ${
            params.approximateWeight || params.numberOfBoxes
              ? `<tr style="background-color:#f8fafc;">
            <td style="border-bottom:1px solid #e2e8f0;font-weight:700;color:#475569;">Cargo Estimate</td>
            <td style="border-bottom:1px solid #e2e8f0;color:#0f172a;">${escapeHtml(
              [
                params.approximateWeight ? `Approx. Weight: ${params.approximateWeight}` : '',
                params.numberOfBoxes ? `No. of Boxes: ${params.numberOfBoxes}` : '',
              ]
                .filter(Boolean)
                .join('  •  ')
            )}</td>
          </tr>`
              : ''
          }
          <tr style="background-color:#f8fafc;">
            <td style="font-weight:700;color:#475569;">Submitted On</td>
            <td style="color:#475569;font-size:12px;">${escapeHtml(submittedReadable)}</td>
          </tr>
        </table>
      </td>
    </tr>

    <!-- Quick Response WhatsApp Click-to-Chat CTA -->
    <tr>
      <td style="padding:20px 28px 0;">
        <table cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color:#ecfdf5;border:1px solid #a7f3d0;border-radius:12px;">
          <tr>
            <td align="center" style="padding:18px 20px;">
              <div style="font-size:11px;font-weight:800;letter-spacing:1px;text-transform:uppercase;color:#047857;margin-bottom:5px;">
                Instant Support &bull; Direct Representative Chat
              </div>
              <div style="font-size:15px;font-weight:800;color:#064e3b;margin-bottom:6px;">
                For Quick Response, Click to Chat With Our Team via WhatsApp
              </div>
              <div style="font-size:12.5px;line-height:1.5;color:#065f46;margin-bottom:14px;">
                Clicking the button below automatically sends your filled enquiry details straight to our Carryint representative so you can continue chatting right away.
              </div>
              <table cellpadding="0" cellspacing="0" border="0" style="margin:0 auto;">
                <tr>
                  <td align="center" bgcolor="#25D366" style="background-color:#25D366;border-radius:10px;">
                    <a href="${escapeHtml(
                      whatsappUrl
                    )}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:12px 24px;font-family:Arial,Helvetica,sans-serif;font-size:14px;font-weight:800;color:#ffffff;text-decoration:none;border-radius:10px;border:1px solid #16a34a;">
                      &#128172;&nbsp; Chat With Our Team on WhatsApp
                    </a>
                  </td>
                </tr>
              </table>
              <div style="font-size:11px;color:#047857;margin-top:9px;font-weight:600;">
                WhatsApp Direct: ${escapeHtml(whatsappDisplay)}
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>

    <!-- What Happens Next -->
    <tr>
      <td style="padding:18px 28px 22px;font-size:13px;line-height:1.6;color:#334155;">
        <div style="font-size:11px;font-weight:800;letter-spacing:1px;text-transform:uppercase;color:#64748b;margin-bottom:8px;">
          What Happens Next
        </div>
        <table cellpadding="0" cellspacing="0" border="0" width="100%" style="font-size:12.5px;color:#334155;">
          <tr>
            <td style="padding:4px 0;"><strong style="color:#ea580c;">1.</strong> A dedicated Carryint logistics consultant reviews your route &amp; service options.</td>
          </tr>
          <tr>
            <td style="padding:4px 0;"><strong style="color:#ea580c;">2.</strong> You will receive your customized quotation directly on <strong>this same email thread</strong> within <strong>24 hours (next working hours)</strong>.</td>
          </tr>
          <tr>
            <td style="padding:4px 0;"><strong style="color:#ea580c;">3.</strong> Want to share cargo weight, dimensions, or target pickup date right away? Simply hit <strong>Reply</strong> to this email.</td>
          </tr>
        </table>

        <p style="margin:18px 0 0;font-size:13px;color:#0f172a;">
          Warm Regards,<br />
          <strong style="font-size:14px;">Carryint Logistics Team</strong><br />
          <a href="mailto:${escapeHtml(
            params.companyInbox
          )}" style="color:#ea580c;font-weight:700;text-decoration:none;">${escapeHtml(
    params.companyInbox
  )}</a> &nbsp;|&nbsp;
          <a href="${escapeHtml(
            whatsappUrl
          )}" target="_blank" rel="noopener noreferrer" style="color:#15803d;font-weight:700;text-decoration:none;">WhatsApp: ${escapeHtml(
    whatsappDisplay
  )}</a> &nbsp;|&nbsp;
          <a href="https://carryint.com" target="_blank" rel="noopener noreferrer" style="color:#0f172a;font-weight:700;text-decoration:none;">www.carryint.com</a>
        </p>
      </td>
    </tr>

    <!-- Footer -->
    <tr>
      <td style="padding:14px 28px;background-color:#f8fafc;border-top:1px solid #e2e8f0;font-size:11px;color:#64748b;text-align:center;">
        Air Cargo &bull; Sea Cargo &bull; Home Moving &bull; Baggage Shipping<br />
        Terms &amp; Conditions accepted upon submission:
        <a href="${escapeHtml(
          params.termsUrl
        )}" target="_blank" rel="noopener noreferrer" style="color:#ea580c;text-decoration:underline;">${escapeHtml(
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
    const approximateWeight = stripHeaderInjection(
      body.approximateWeight || body.approximate_weight || ''
    ).slice(0, 60);
    const numberOfBoxes = stripHeaderInjection(
      body.numberOfBoxes || body.number_of_boxes || ''
    ).slice(0, 30);
    const formName = stripHeaderInjection(
      body.formName || body.form_name || ''
    ).slice(0, 120);
    const formLayout =
      String(body.formLayout || body.form_layout || '').toLowerCase() === 'horizontal'
        ? 'horizontal'
        : 'vertical';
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
    const whatsappNumber = Deno.env.get('WHATSAPP_CHAT_NUMBER') || DEFAULT_WHATSAPP_NUMBER;
    const termsUrl = cfg?.termsUrl || DEFAULT_TERMS_URL;
    const subjectTemplate =
      cfg?.confirmationSubjectTemplate || 'Quote Enquiry Received [{{enquiryNumber}}] - {{serviceType}}';
    const introText =
      cfg?.confirmationMessageIntro ||
      'We have successfully received your shipping enquiry! Our logistics team will review your route details and contact you within 24 hours (during the next working hours) on this same email thread with your personalized quotation.';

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
      approximateWeight,
      numberOfBoxes,
      formName,
      formLayout,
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
      approximateWeight,
      numberOfBoxes,
      submittedAt: nowIso,
      termsUrl,
      introText,
      companyInbox,
      whatsappNumber,
    });

    const generatedRootMsgId = `<enq-${enquiryId}@carryint.com>`;
    let emailSent = false;
    let emailError = '';
    try {
      const sent = await sendRootOutlookConfirmation({
        companyInbox,
        customerEmail: email,
        subject: threadSubject,
        htmlBody: confirmationHtml,
        includeCompanyCc: cfg?.autoNotifyCompany !== false,
        messageId: generatedRootMsgId,
      });

      emailSent = true;
      const rootMsgId = sent.internetMessageId || generatedRootMsgId;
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
