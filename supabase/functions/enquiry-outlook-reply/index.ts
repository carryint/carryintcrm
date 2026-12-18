// ==============================================================================
// Supabase Edge Function: enquiry-outlook-reply
// Sends a threaded Sales Representative Quote email directly from that sales
// representative's Outlook / Microsoft 365 mailbox via Microsoft Graph MIME
// sendMail, automatically putting info@carryint.com in CC and preserving RFC 5322
// In-Reply-To & References headers so Outlook & customer inboxes thread it
// directly under the initial info@carryint.com confirmation email.
// ==============================================================================

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import nodemailer from 'npm:nodemailer@6.9.16';

const DEFAULT_COMPANY_INBOX = 'info@carryint.com';

const stripHeader = (val = ''): string => String(val).replace(/[\r\n]+/g, ' ').trim();

const isValidEmail = (val: string): boolean =>
  /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(val) && val.length <= 160;

function encodeBase64Utf8(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function encodeMimeWord(str: string): string {
  const clean = stripHeader(str);
  if (/^[\x20-\x7E]*$/.test(clean)) return clean;
  return `=?UTF-8?B?${encodeBase64Utf8(clean)}?=`;
}

function wrapBase6476(b64: string): string {
  return b64.replace(/.{1,76}/g, '$&\r\n').trimEnd();
}

function buildCorsHeaders(origin: string | null): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': origin || '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Accept, Authorization, apikey',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
  };
}

async function getMicrosoftGraphToken(): Promise<string> {
  const tenantId = Deno.env.get('AZURE_TENANT_ID');
  const clientId = Deno.env.get('AZURE_CLIENT_ID');
  const clientSecret = Deno.env.get('AZURE_CLIENT_SECRET');

  if (!tenantId || !clientId || !clientSecret) {
    throw new Error(
      'Microsoft Graph credentials are not configured yet in Supabase Edge Function Secrets.'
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
 * Builds an RFC 5322 MIME HTML message with genuine Message-ID, In-Reply-To,
 * and References headers so Exchange Online / Outlook / Gmail thread it directly
 * onto Email #1 from info@carryint.com.
 */
function buildThreadedMimeMessage(params: {
  fromEmail: string;
  fromName: string;
  toEmail: string;
  ccEmails: string[];
  subject: string;
  htmlBody: string;
  messageId: string;
  inReplyTo?: string;
  references?: string[];
}): string {
  const headers: string[] = [
    `From: ${encodeMimeWord(params.fromName)} <${stripHeader(params.fromEmail)}>`,
    `To: <${stripHeader(params.toEmail)}>`,
  ];

  if (params.ccEmails.length > 0) {
    headers.push(`Cc: ${params.ccEmails.map((c) => `<${stripHeader(c)}>`).join(', ')}`);
  }

  headers.push(`Subject: ${encodeMimeWord(params.subject)}`);
  headers.push(`Date: ${new Date().toUTCString()}`);
  headers.push(`Message-ID: ${stripHeader(params.messageId)}`);

  if (params.inReplyTo) {
    headers.push(`In-Reply-To: ${stripHeader(params.inReplyTo)}`);
  }
  if (params.references && params.references.length > 0) {
    const cleanRefs = params.references.map(stripHeader).filter(Boolean);
    if (cleanRefs.length > 0) {
      headers.push(`References: ${cleanRefs.join(' ')}`);
    }
  }

  headers.push('MIME-Version: 1.0');
  headers.push('Content-Type: text/html; charset="UTF-8"');
  headers.push('Content-Transfer-Encoding: base64');

  const htmlBase64 = wrapBase6476(encodeBase64Utf8(params.htmlBody));
  return `${headers.join('\r\n')}\r\n\r\n${htmlBase64}\r\n`;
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
    const payload = await req.json().catch(() => null);
    if (!payload || typeof payload !== 'object') {
      return new Response(JSON.stringify({ error: 'Invalid JSON payload.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const fromEmail = stripHeader(payload.fromEmail || '').toLowerCase();
    const fromName = stripHeader(payload.fromName || 'Carryint Sales Team');
    const toEmail = stripHeader(payload.toEmail || '').toLowerCase();
    const bodyHtml = String(payload.bodyHtml || '');
    const bodyText = String(payload.bodyText || '');
    const companyInbox = (Deno.env.get('COMPANY_INBOX_EMAIL') || DEFAULT_COMPANY_INBOX).toLowerCase();

    if (!isValidEmail(fromEmail) || !isValidEmail(toEmail)) {
      return new Response(JSON.stringify({ error: 'Valid From and To email addresses are required.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    if (!bodyHtml.trim()) {
      return new Response(JSON.stringify({ error: 'Quote email body cannot be empty.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Ensure info@carryint.com is ALWAYS included in CC when a sales rep sends a quote
    const rawCc: string[] = Array.isArray(payload.ccEmails) ? payload.ccEmails : [];
    const ccSet = new Set<string>(
      rawCc.map((e) => stripHeader(e).toLowerCase()).filter(isValidEmail)
    );
    if (companyInbox !== toEmail) {
      ccSet.add(companyInbox);
    }
    const ccEmails = Array.from(ccSet);

    const rawSubject = stripHeader(payload.subject || 'Quote Follow-up');
    const subject = /^re:/i.test(rawSubject) ? rawSubject : `Re: ${rawSubject}`;

    const senderDomain = fromEmail.split('@')[1] || 'carryint.com';
    const newMessageId = `<quote-${crypto.randomUUID()}@${senderDomain}>`;
    const inReplyTo = payload.inReplyTo ? stripHeader(payload.inReplyTo) : undefined;
    const prevReferences: string[] = Array.isArray(payload.references)
      ? payload.references.map(stripHeader).filter(Boolean)
      : inReplyTo
      ? [inReplyTo]
      : [];

    const useSmtp = Boolean(Deno.env.get('SMTP_USER') && Deno.env.get('SMTP_PASS'));
    let actualSentFrom = fromEmail;

    if (useSmtp) {
      const host = Deno.env.get('SMTP_HOST') || 'smtp.office365.com';
      const port = Number(Deno.env.get('SMTP_PORT') || '587');
      const smtpUser = (Deno.env.get('SMTP_USER') || '').trim().toLowerCase();
      const smtpPass = Deno.env.get('SMTP_PASS') || '';

      const transporter = nodemailer.createTransport({
        host,
        port,
        secure: port === 465,
        requireTLS: port === 587,
        auth: { user: smtpUser, pass: smtpPass },
        tls: { minVersion: 'TLSv1.2' },
      });

      const baseMail = {
        to: toEmail,
        cc: ccEmails,
        subject,
        html: bodyHtml,
        text: bodyText || undefined,
        messageId: newMessageId,
        ...(inReplyTo ? { inReplyTo } : {}),
        ...(prevReferences.length > 0 ? { references: prevReferences } : {}),
        replyTo: `"${fromName}" <${fromEmail}>`,
      };

      try {
        // Attempt sending directly From the sales representative's email (works when Send As is enabled or matches SMTP_USER)
        await transporter.sendMail({
          ...baseMail,
          from: `"${fromName}" <${fromEmail}>`,
        });
      } catch (smtpErr: any) {
        const msg = String(smtpErr?.message || '');
        // If Exchange Online blocks Send-As for a different rep mailbox, fall back cleanly to SMTP_USER with Rep in Display Name, Reply-To & CC
        if (fromEmail !== smtpUser && /550|5\.7\.60|SendAsDenied|not have permissions|sender/i.test(msg)) {
          actualSentFrom = smtpUser;
          const fallbackCc = Array.from(new Set([...ccEmails, fromEmail]));
          await transporter.sendMail({
            ...baseMail,
            from: `"${fromName} (Carryint)" <${smtpUser}>`,
            cc: fallbackCc,
            replyTo: `"${fromName}" <${fromEmail}>`,
          });
        } else {
          return new Response(
            JSON.stringify({
              error: `GoDaddy Microsoft 365 SMTP send failed: ${msg}`,
            }),
            { status: 502, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }
      }
    } else {
      let token: string;
      try {
        token = await getMicrosoftGraphToken();
      } catch (cfgErr: any) {
        return new Response(
          JSON.stringify({
            error:
              cfgErr?.message ||
              'Neither GoDaddy M365 SMTP (SMTP_USER/SMTP_PASS) nor Microsoft Graph secrets are configured.',
            needsSetup: true,
          }),
          { status: 503, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      // Build RFC 5322 MIME payload and send from the sales representative's Outlook mailbox
      const mimeRaw = buildThreadedMimeMessage({
        fromEmail,
        fromName,
        toEmail,
        ccEmails,
        subject,
        htmlBody: bodyHtml,
        messageId: newMessageId,
        inReplyTo,
        references: prevReferences,
      });
      const mimeBase64 = encodeBase64Utf8(mimeRaw);

      const sendRes = await fetch(
        `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(fromEmail)}/sendMail`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'text/plain',
          },
          body: mimeBase64,
        }
      );

      if (!sendRes.ok) {
        const errText = await sendRes.text();
        return new Response(
          JSON.stringify({
            error: `Microsoft Graph Outlook send failed for ${fromEmail}: ${errText}`,
          }),
          { status: 502, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
    }

    // Update enquiry thread log in Supabase
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (supabaseUrl && supabaseServiceKey && payload.enquiryId) {
      const supabase = createClient(supabaseUrl, supabaseServiceKey);
      const { data: existing } = await supabase
        .from('enquiries')
        .select('emailLogs, threadReferences')
        .eq('id', payload.enquiryId)
        .maybeSingle();

      const currentLogs = Array.isArray(existing?.emailLogs) ? existing.emailLogs : [];
      const updatedRefs = Array.from(
        new Set([...(Array.isArray(existing?.threadReferences) ? existing.threadReferences : prevReferences), newMessageId])
      );

      const newLog = {
        id: crypto.randomUUID(),
        direction: 'OUTBOUND_QUOTE',
        fromEmail,
        fromName,
        toEmail,
        ccEmails,
        subject,
        bodyPreview: bodyText.slice(0, 240),
        messageId: newMessageId,
        inReplyTo: inReplyTo || null,
        references: updatedRefs,
        conversationId: payload.conversationId || null,
        sentAt: new Date().toISOString(),
        sentByUserId: payload.sentByUserId || null,
        sentByUserName: payload.sentByUserName || fromName,
        quotationNumber: payload.quotationNumber || null,
        deliveryStatus: 'SENT',
      };

      const updateFields: Record<string, unknown> = {
        status: 'QUOTED',
        threadLastMessageId: newMessageId,
        threadReferences: updatedRefs,
        emailLogs: [...currentLogs, newLog],
        updatedAt: new Date().toISOString(),
      };

      if (payload.quotationId) updateFields.linkedQuotationId = payload.quotationId;
      if (payload.quotationNumber) updateFields.linkedQuotationNumber = payload.quotationNumber;

      await supabase.from('enquiries').update(updateFields).eq('id', payload.enquiryId);
    }

    return new Response(
      JSON.stringify({
        ok: true,
        messageId: newMessageId,
        conversationId: payload.conversationId || null,
        ccEmails,
        sentFrom: actualSentFrom,
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err: any) {
    return new Response(
      JSON.stringify({ error: err?.message || 'Unexpected error sending Outlook quote email.' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
