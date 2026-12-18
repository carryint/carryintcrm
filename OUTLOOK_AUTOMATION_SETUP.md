# Carryint CRM — WordPress Enquiries & Outlook Connected Email Automation Setup

This guide activates live **Microsoft 365 / Outlook** connected email threading between your **WordPress Quote Form**, **`info@carryint.com`**, your **Carryint CRM Enquiries Inbox**, and each **Sales Representative's Outlook Account**.

---

## How the Connected Email Chain Works

1. **Customer submits the WordPress Quote Form** (`Pickup Address`, `Delivery Address`, `Email`, optional `Phone`, `Service`, `Terms & Conditions`):
   - **Action 1 (Customer Auto-Confirmation)** & **Action 3 (Company Notification to `info@carryint.com`)**:
     - `enquiry-intake` sends Email #1 via Microsoft Graph **From `info@carryint.com`** → **To `<customer_email>`** with **`CC: info@carryint.com`**.
     - Both the customer and `info@carryint.com` receive the confirmation + full quote request simultaneously on the **same Outlook conversation thread**.
   - **Action 2 (CRM Enquiries Projection)**:
     - The enquiry is saved immediately into Supabase `public.enquiries` and broadcast in real time so every new enquiry appears **at the top** of the CRM Enquiries section.
2. **Sales Representative Quotes the Customer from CRM**:
   - The rep clicks **Quote & Reply (Outlook)** on the enquiry.
   - `enquiry-outlook-reply` sends Email #2 **From the representative's own Outlook email** (e.g., `sales@carryint.com`), **To `<customer_email>`**, and automatically puts **`info@carryint.com` in CC**.
   - Standard RFC 5322 `In-Reply-To` and `References` headers link Email #2 directly underneath Email #1, keeping the entire chain in one Outlook conversation thread.
   - Because Microsoft Graph does not auto-append Outlook desktop signatures, the rep's **CRM Representative Signature** is automatically appended.

---

## Step 1: Run the Database SQL Schema in Supabase

1. Open your Supabase Dashboard → **SQL Editor**.
2. Paste and run [`schema_enquiries.sql`](./schema_enquiries.sql).
3. Verify the tables `enquiries`, `representative_signatures`, and `enquiry_automation_settings` are created.

---

## Step 2: Register an Azure Entra ID App for Outlook (Microsoft Graph)

1. Go to [Azure Portal](https://portal.azure.com/) → **Microsoft Entra ID** → **App registrations** → **New registration**.
   - Name: `Carryint CRM Outlook Automation`
   - Supported account types: **Single tenant** (your organization only).
2. Copy the **Application (client) ID** and **Directory (tenant) ID**.
3. Go to **Certificates & secrets** → **New client secret** → copy the secret **Value**.
4. Go to **API permissions** → **Add a permission** → **Microsoft Graph** → **Application permissions**:
   - `Mail.ReadWrite` (needed to create the root confirmation draft & read Exchange's exact `internetMessageId` + `conversationId`)
   - `Mail.Send` (needed to send from `info@carryint.com` and sales representatives' `@carryint.com` mailboxes)
5. Click **Grant admin consent** for your organization.
6. *(Recommended Security Best Practice)* Restrict the app to only `@carryint.com` sales mailboxes using an Exchange Online Application Access Policy (`New-ApplicationAccessPolicy`).

---

## Step 3: Set Secrets & Deploy the Two Supabase Edge Functions

Install the [Supabase CLI](https://supabase.com/docs/guides/cli), log in, link your project (`beqyvmcizjlcmkpqdkio`), and run:

```bash
supabase login
supabase link --project-ref beqyvmcizjlcmkpqdkio

supabase secrets set \
  AZURE_TENANT_ID="YOUR_TENANT_ID" \
  AZURE_CLIENT_ID="YOUR_CLIENT_ID" \
  AZURE_CLIENT_SECRET="YOUR_CLIENT_SECRET" \
  COMPANY_INBOX_EMAIL="info@carryint.com" \
  ALLOWED_ORIGINS="https://carryint.com,https://www.carryint.com,https://carryint.github.io"

supabase functions deploy enquiry-intake --no-verify-jwt
supabase functions deploy enquiry-outlook-reply --no-verify-jwt
```

---

## Step 4: Paste the HTML Form into WordPress

1. Inside Carryint CRM, open **Enquiries** → **Automation & WordPress Form**.
2. Click **Copy WordPress HTML Code**.
3. In WordPress (Gutenberg **Custom HTML** block or Elementor **HTML** widget), paste the snippet and publish!
4. Configure each sales representative's **Outlook Email & Email Signature** under **Enquiries** → **Representative Signatures**.
