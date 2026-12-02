-- Airport services on a quotation carry two prices: what the company that provides the service charges us (internal) and what we offer
-- the customer. The customer only ever sees their price; the cost and margin are for staff.
ALTER TABLE quote_lines ADD COLUMN IF NOT EXISTS service_code VARCHAR(40) NULL;
ALTER TABLE quote_lines ADD COLUMN IF NOT EXISTS unit_cost_pence INTEGER NULL;
ALTER TABLE quote_lines ADD COLUMN IF NOT EXISTS supplier_name VARCHAR(120) NULL;
ALTER TABLE quote_lines DROP CONSTRAINT IF EXISTS chk_quote_lines_cost;
ALTER TABLE quote_lines ADD CONSTRAINT chk_quote_lines_cost CHECK (unit_cost_pence IS NULL OR unit_cost_pence >= 0);
