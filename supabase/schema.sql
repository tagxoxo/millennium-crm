-- Millennium CRM Database Schema
-- Run this in Supabase SQL Editor: https://supabase.com/dashboard → your project → SQL Editor → New query

-- Enable UUID generation
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================
-- POLICIES TABLE
-- ============================================================
CREATE TABLE policies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_name TEXT NOT NULL,
  carrier TEXT NOT NULL CHECK (carrier IN (
    'trexis', 'progressive', 'gainsco', 'foremost', 'safeco',
    'national_general', 'bristol_west', 'geico',
    'liberty_mutual_bop', 'liberty_mutual_surety_bond',
    'tapco', 'cna', 'bruce_messier', 'mesa', 'acceptance_independent',
    'safeway', 'xs_brokers'
  )),
  premium NUMERIC(10, 2) NOT NULL DEFAULT 0,
  effective_date DATE,
  renewal_date DATE NOT NULL,
  stage TEXT NOT NULL DEFAULT 'active' CHECK (stage IN ('upcoming', 'contacted', 'quoted', 'retained', 'active', 'lapsed')),
  spanish_speaker BOOLEAN NOT NULL DEFAULT false,
  client_state TEXT NOT NULL DEFAULT 'TN' CHECK (client_state IN ('TN', 'TX', 'MA', 'RI')),
  commercial BOOLEAN NOT NULL DEFAULT false,
  term_months INTEGER NOT NULL DEFAULT 12 CHECK (term_months IN (6, 12)),
  phone TEXT,
  email TEXT,
  policy_number TEXT,
  client_since DATE,
  prior_carrier TEXT CHECK (prior_carrier IS NULL OR prior_carrier IN (
    'trexis', 'progressive', 'gainsco', 'foremost', 'safeco',
    'national_general', 'bristol_west', 'geico',
    'liberty_mutual_bop', 'liberty_mutual_surety_bond',
    'tapco', 'cna', 'bruce_messier', 'mesa', 'acceptance_independent',
    'safeway', 'xs_brokers'
  )),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  win_back_closed_at TIMESTAMPTZ
);

-- Index for common queries
CREATE INDEX idx_policies_stage ON policies(stage);
CREATE INDEX idx_policies_carrier ON policies(carrier);
CREATE INDEX idx_policies_renewal_date ON policies(renewal_date);
CREATE INDEX idx_policies_effective_date ON policies(effective_date);
CREATE INDEX idx_policies_spanish_speaker ON policies(spanish_speaker);
CREATE INDEX idx_policies_commercial ON policies(commercial);
CREATE INDEX idx_policies_term_months ON policies(term_months);

-- ============================================================
-- CONTACT LOG TABLE
-- ============================================================
CREATE TABLE contact_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  policy_id UUID NOT NULL REFERENCES policies(id) ON DELETE CASCADE,
  contact_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  contact_type TEXT NOT NULL CHECK (contact_type IN (
    'call', 'sms', 'whatsapp', 'email', 'non_pay_alert',
    'renewal_reminder_45', 'manual_policy_review'
  )),
  outcome TEXT,
  notes TEXT
);

CREATE INDEX idx_contact_log_policy_id ON contact_log(policy_id);
CREATE INDEX idx_contact_log_contact_date ON contact_log(contact_date DESC);

-- ============================================================
-- AUTOMATIONS TABLE
-- ============================================================
CREATE TABLE automations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  trigger_type TEXT NOT NULL CHECK (trigger_type IN ('days_before_renewal', 'non_pay', 'post_retain', 'lapsed')),
  trigger_days INTEGER,
  channel TEXT NOT NULL CHECK (channel IN ('whatsapp', 'sms', 'email')),
  template_text TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- USERS TABLE (CRM admin + 2FA)
-- ============================================================
CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  two_factor_secret TEXT,
  two_factor_enabled BOOLEAN NOT NULL DEFAULT false,
  two_factor_verified BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- ROW LEVEL SECURITY (allows your app to read/write data)
-- ============================================================
ALTER TABLE policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE contact_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE automations ENABLE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;

-- Allow all operations for authenticated and anon users (adjust later for production)
CREATE POLICY "Allow all on policies" ON policies FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow all on contact_log" ON contact_log FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow all on automations" ON automations FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow all on users" ON users FOR ALL USING (true) WITH CHECK (true);

-- ============================================================
-- LEADS TABLE (new business pipeline)
-- ============================================================
CREATE TABLE leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name TEXT NOT NULL,
  phone TEXT,
  email TEXT,
  stage TEXT NOT NULL DEFAULT 'new' CHECK (stage IN ('new', 'quoted', 'luis_leads', 'win_back')),
  label TEXT,
  agent_initials TEXT NOT NULL DEFAULT 'JG',
  notes TEXT,
  left_on DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_leads_stage ON leads(stage);
CREATE INDEX idx_leads_created_at ON leads(created_at DESC);

ALTER TABLE leads ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow all on leads" ON leads FOR ALL USING (true) WITH CHECK (true);

-- ============================================================
-- DEFAULT AUTOMATIONS (5 pre-built)
-- ============================================================
INSERT INTO automations (name, trigger_type, trigger_days, channel, template_text, active) VALUES
(
  '30-Day WhatsApp Renewal Reminder (Spanish)',
  'days_before_renewal',
  30,
  'whatsapp',
  'Hola {{client_name}}, le recordamos que su póliza de seguro con {{carrier}} vence el {{renewal_date}}. Por favor contáctenos para renovar. Millennium Insurance - Clarksville, TN',
  true
),
(
  '7-Day WhatsApp Renewal Reminder (Spanish)',
  'days_before_renewal',
  7,
  'whatsapp',
  'Hola {{client_name}}, su póliza de seguro vence en 7 días ({{renewal_date}}). Llámenos hoy para evitar interrupciones en su cobertura. Millennium Insurance',
  true
),
(
  'Non-Pay Alert (Email)',
  'non_pay',
  NULL,
  'email',
  'Hi {{client_name}}, this is Millennium Insurance. We noticed a payment issue on your {{carrier}} policy. Please call us at your earliest convenience to avoid a lapse in coverage.',
  true
),
(
  'Post-Retention Google Review Request (English SMS)',
  'post_retain',
  NULL,
  'sms',
  'Hi {{client_name}}, thank you for renewing your policy with Millennium Insurance! If you had a great experience, we would appreciate a Google review: {{google_review_link}}',
  true
),
(
  'Lapsed Client Reactivation (English SMS)',
  'lapsed',
  NULL,
  'sms',
  'Hi {{client_name}}, your {{carrier}} insurance policy has lapsed. Millennium Insurance can help you get reinstated quickly. Call us today for a quote!',
  true
);
