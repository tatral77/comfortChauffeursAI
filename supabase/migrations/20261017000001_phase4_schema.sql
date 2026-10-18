-- Comfort Chauffeurs: Phase 4 Schema Migration
-- External Chauffeuring Company Portal, Partner Compliance & Supplier Settlements

-- 1. PROVIDERS TABLE
CREATE TABLE IF NOT EXISTS providers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  type VARCHAR(50) NOT NULL, -- 'independent_chauffeur', 'company'
  business_name VARCHAR(255) NOT NULL,
  trading_name VARCHAR(255) NULL,
  company_number VARCHAR(100) NULL,
  vat_number VARCHAR(100) NULL,
  contact_name VARCHAR(255) NOT NULL,
  contact_email VARCHAR(255) NOT NULL,
  contact_phone VARCHAR(50) NOT NULL,
  address_line1 VARCHAR(255) NOT NULL,
  address_line2 VARCHAR(255) NULL,
  city VARCHAR(100) NOT NULL,
  postcode VARCHAR(20) NOT NULL,
  tfl_operator_licence_number VARCHAR(100) NULL,
  tfl_operator_licence_expiry DATE NULL,
  status VARCHAR(50) NOT NULL DEFAULT 'applicant', -- 'applicant', 'active', 'suspended', 'inactive'
  bank_details JSONB NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_providers_status ON providers(status);
CREATE INDEX IF NOT EXISTS idx_providers_type ON providers(type);
CREATE INDEX IF NOT EXISTS idx_providers_email ON providers(contact_email);

-- 2. PROVIDER MEMBERSHIPS TABLE
CREATE TABLE IF NOT EXISTS provider_memberships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id UUID NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  role VARCHAR(50) NOT NULL, -- 'coordinator', 'driver', 'finance'
  status VARCHAR(50) NOT NULL DEFAULT 'active', -- 'active', 'suspended', 'revoked'
  chauffeur_id UUID NULL REFERENCES chauffeurs(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(provider_id, user_id, role)
);

CREATE INDEX IF NOT EXISTS idx_provider_memberships_user ON provider_memberships(user_id);
CREATE INDEX IF NOT EXISTS idx_provider_memberships_provider ON provider_memberships(provider_id);

-- 3. PARTNER APPLICATIONS TABLE
CREATE TABLE IF NOT EXISTS partner_applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  provider_id UUID NULL REFERENCES providers(id) ON DELETE SET NULL,
  applicant_type VARCHAR(50) NOT NULL, -- 'independent_chauffeur', 'company'
  status VARCHAR(50) NOT NULL DEFAULT 'draft', -- 'draft', 'submitted', 'under_review', 'information_required', 'resubmitted', 'approved', 'rejected'
  form_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  information_request_notes TEXT NULL,
  rejection_reason TEXT NULL,
  submitted_at TIMESTAMPTZ NULL,
  reviewed_at TIMESTAMPTZ NULL,
  reviewed_by UUID NULL REFERENCES profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_partner_applications_user ON partner_applications(user_id);
CREATE INDEX IF NOT EXISTS idx_partner_applications_status ON partner_applications(status);

-- 4. APPLICATION REVIEWS TABLE
CREATE TABLE IF NOT EXISTS application_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id UUID NOT NULL REFERENCES partner_applications(id) ON DELETE CASCADE,
  reviewer_id UUID NOT NULL REFERENCES profiles(id),
  previous_status VARCHAR(50) NOT NULL,
  new_status VARCHAR(50) NOT NULL,
  decision_notes TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_application_reviews_app ON application_reviews(application_id, created_at DESC);

-- 5. COMPLIANCE DOCUMENTS TABLE (Private short-lived access, scan/quarantine workflow)
CREATE TABLE IF NOT EXISTS compliance_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id UUID NULL REFERENCES providers(id) ON DELETE CASCADE,
  chauffeur_id UUID NULL REFERENCES chauffeurs(id) ON DELETE CASCADE,
  vehicle_id UUID NULL REFERENCES physical_vehicles(id) ON DELETE CASCADE,
  document_type VARCHAR(100) NOT NULL,
  document_name VARCHAR(255) NOT NULL,
  file_url VARCHAR(500) NOT NULL,
  file_size_bytes INTEGER NOT NULL DEFAULT 0,
  mime_type VARCHAR(100) NOT NULL DEFAULT 'application/pdf',
  status VARCHAR(50) NOT NULL DEFAULT 'quarantined', -- 'quarantined', 'pending_review', 'approved', 'rejected', 'expired'
  expiry_date DATE NULL,
  rejection_reason TEXT NULL,
  uploaded_by UUID NOT NULL REFERENCES profiles(id),
  verified_by UUID NULL REFERENCES profiles(id),
  verified_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_compliance_docs_provider ON compliance_documents(provider_id, status);
CREATE INDEX IF NOT EXISTS idx_compliance_docs_chauffeur ON compliance_documents(chauffeur_id);
CREATE INDEX IF NOT EXISTS idx_compliance_docs_vehicle ON compliance_documents(vehicle_id);
CREATE INDEX IF NOT EXISTS idx_compliance_docs_expiry ON compliance_documents(expiry_date);

-- 6. DOCUMENT REVIEWS TABLE
CREATE TABLE IF NOT EXISTS document_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID NOT NULL REFERENCES compliance_documents(id) ON DELETE CASCADE,
  reviewer_id UUID NOT NULL REFERENCES profiles(id),
  action VARCHAR(50) NOT NULL, -- 'approved', 'rejected', 'flagged'
  notes TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_document_reviews_doc ON document_reviews(document_id);

-- 7. PROVIDER COVERAGE TABLE
CREATE TABLE IF NOT EXISTS provider_coverage (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id UUID NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
  area_name VARCHAR(100) NOT NULL,
  postcodes JSONB NOT NULL DEFAULT '[]'::jsonb,
  capabilities JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_provider_coverage_prov ON provider_coverage(provider_id);

-- 8. SUPPLIER AGREEMENT VERSIONS TABLE
CREATE TABLE IF NOT EXISTS supplier_agreement_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  version VARCHAR(50) UNIQUE NOT NULL,
  title VARCHAR(255) NOT NULL,
  terms_text TEXT NOT NULL,
  effective_from TIMESTAMPTZ NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. OFFERS TABLE (Broadcasted to providers; atomic first-acceptance-wins)
CREATE TABLE IF NOT EXISTS offers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id UUID NOT NULL REFERENCES booking_jobs(id) ON DELETE CASCADE,
  provider_id UUID NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
  supplier_fee_pence INTEGER NOT NULL,
  currency VARCHAR(10) NOT NULL DEFAULT 'GBP',
  status VARCHAR(50) NOT NULL DEFAULT 'pending', -- 'pending', 'accepted', 'declined', 'withdrawn', 'expired'
  decline_reason TEXT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  accepted_at TIMESTAMPTZ NULL,
  accepted_by UUID NULL REFERENCES profiles(id),
  terms_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(job_id, provider_id)
);

CREATE INDEX IF NOT EXISTS idx_offers_job_status ON offers(job_id, status);
CREATE INDEX IF NOT EXISTS idx_offers_provider ON offers(provider_id, status);

-- 10. OFFER EVENTS TABLE
CREATE TABLE IF NOT EXISTS offer_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  offer_id UUID NOT NULL REFERENCES offers(id) ON DELETE CASCADE,
  actor_id UUID NOT NULL REFERENCES profiles(id),
  event_type VARCHAR(50) NOT NULL, -- 'broadcasted', 'accepted', 'declined', 'withdrawn', 'expired'
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_offer_events_offer ON offer_events(offer_id, created_at ASC);

-- 11. PROVIDER RESOURCE LINKS (Approved Chauffeur & Vehicle Memberships for Company Providers)
CREATE TABLE IF NOT EXISTS provider_resource_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id UUID NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
  chauffeur_id UUID NULL REFERENCES chauffeurs(id) ON DELETE CASCADE,
  vehicle_id UUID NULL REFERENCES physical_vehicles(id) ON DELETE CASCADE,
  status VARCHAR(50) NOT NULL DEFAULT 'approved', -- 'pending_compliance', 'approved', 'suspended'
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(provider_id, chauffeur_id, vehicle_id)
);

CREATE INDEX IF NOT EXISTS idx_provider_res_links_prov ON provider_resource_links(provider_id);

-- 12. SUPPLIER INVOICES TABLE
CREATE TABLE IF NOT EXISTS supplier_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number VARCHAR(100) UNIQUE NOT NULL,
  provider_id UUID NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
  total_amount_pence INTEGER NOT NULL,
  currency VARCHAR(10) NOT NULL DEFAULT 'GBP',
  status VARCHAR(50) NOT NULL DEFAULT 'pending_review', -- 'draft', 'pending_review', 'approved', 'on_hold', 'settled', 'disputed'
  completion_evidence_url VARCHAR(500) NULL,
  notes TEXT NULL,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  approved_at TIMESTAMPTZ NULL,
  approved_by UUID NULL REFERENCES profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_supplier_invoices_prov ON supplier_invoices(provider_id, status);

-- 13. INVOICE LINES TABLE
CREATE TABLE IF NOT EXISTS invoice_lines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id UUID NOT NULL REFERENCES supplier_invoices(id) ON DELETE CASCADE,
  job_id UUID NULL REFERENCES booking_jobs(id) ON DELETE SET NULL,
  description VARCHAR(255) NOT NULL,
  line_type VARCHAR(50) NOT NULL DEFAULT 'job_fee', -- 'job_fee', 'parking', 'toll', 'waiting_time', 'adjustment'
  amount_pence INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_invoice_lines_invoice ON invoice_lines(invoice_id);

-- 14. COMPLETION REVIEWS TABLE
CREATE TABLE IF NOT EXISTS completion_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id UUID NOT NULL REFERENCES booking_jobs(id) ON DELETE CASCADE,
  reviewer_id UUID NOT NULL REFERENCES profiles(id),
  status VARCHAR(50) NOT NULL, -- 'approved', 'adjustment_required', 'disputed'
  notes TEXT NULL,
  operational_check_passed BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_completion_reviews_job ON completion_reviews(job_id);

-- 15. PAYABLE ALLOCATIONS TABLE
CREATE TABLE IF NOT EXISTS payable_allocations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id UUID NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
  job_id UUID NOT NULL REFERENCES booking_jobs(id) ON DELETE CASCADE,
  invoice_id UUID NULL REFERENCES supplier_invoices(id) ON DELETE SET NULL,
  amount_pence INTEGER NOT NULL,
  status VARCHAR(50) NOT NULL DEFAULT 'pending_review', -- 'pending_review', 'approved', 'on_hold', 'settled'
  hold_reason TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payable_allocations_prov ON payable_allocations(provider_id, status);
CREATE INDEX IF NOT EXISTS idx_payable_allocations_job ON payable_allocations(job_id);

-- 16. DISPUTES TABLE
CREATE TABLE IF NOT EXISTS disputes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payable_id UUID NULL REFERENCES payable_allocations(id) ON DELETE SET NULL,
  job_id UUID NULL REFERENCES booking_jobs(id) ON DELETE SET NULL,
  provider_id UUID NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
  raised_by UUID NOT NULL REFERENCES profiles(id),
  reason VARCHAR(255) NOT NULL,
  status VARCHAR(50) NOT NULL DEFAULT 'open', -- 'open', 'under_investigation', 'resolved', 'closed'
  resolution_notes TEXT NULL,
  resolved_by UUID NULL REFERENCES profiles(id),
  resolved_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_disputes_prov ON disputes(provider_id, status);

-- 17. SETTLEMENT BATCHES TABLE (Manual settlement recording with audit; zero fake live payouts)
CREATE TABLE IF NOT EXISTS settlement_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_reference VARCHAR(100) UNIQUE NOT NULL,
  total_amount_pence INTEGER NOT NULL,
  currency VARCHAR(10) NOT NULL DEFAULT 'GBP',
  status VARCHAR(50) NOT NULL DEFAULT 'draft', -- 'draft', 'ready', 'recorded_manually'
  manual_settlement_notes TEXT NULL,
  recorded_by UUID NULL REFERENCES profiles(id),
  recorded_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 18. EXTEND BOOKING_JOBS AND ASSIGNMENTS FOR EXTERNAL PROVIDER ALLOCATION
ALTER TABLE booking_jobs ADD COLUMN IF NOT EXISTS assigned_provider_id UUID NULL REFERENCES providers(id);
ALTER TABLE booking_jobs ADD COLUMN IF NOT EXISTS provider_commitment_status VARCHAR(50) NULL; -- 'awaiting_named_resources', 'resources_allocated', 'direct'
ALTER TABLE booking_jobs ADD COLUMN IF NOT EXISTS accepted_offer_id UUID NULL REFERENCES offers(id);

ALTER TABLE assignments ADD COLUMN IF NOT EXISTS provider_id UUID NULL REFERENCES providers(id);
ALTER TABLE assignments ADD COLUMN IF NOT EXISTS substitution_reason TEXT NULL;
ALTER TABLE assignments ADD COLUMN IF NOT EXISTS substitution_approved_by UUID NULL REFERENCES profiles(id);

-- 19. SEED INITIAL DEFAULT SUPPLIER AGREEMENT VERSION
INSERT INTO supplier_agreement_versions (version, title, terms_text, effective_from, is_active)
VALUES (
  '2026-v1',
  'Comfort Chauffeurs Standard Supplier Service Agreement',
  'This Agreement governs the provision of chauffeur and executive transportation services by approved external providers to Comfort Chauffeurs. All assignments require validated compliance documents, timely check-in, strict passenger confidentiality, and professional standards adhering to TfL private hire regulations.',
  NOW(),
  true
)
ON CONFLICT (version) DO NOTHING;
