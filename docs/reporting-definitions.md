# Comfort Chauffeurs — Financial & Operational Reporting Definitions

> **Document Status**: Production Standard  
> **Applicability**: Phase 6 Financial Architecture, Executive Dashboards & Operational Analytics  
> **Target Audience**: Executive Leadership, Finance Directors, Head of Operations, Lead Auditors  
> **Compliance**: Strict distinction between Cash Accounting and Accrual Invoicing; zero theoretical payout fabrication.

---

## 1. Principles of Financial Integrity

1. **Cash Received vs. Invoiced Revenue**:
   - **Invoiced Revenue** reflects issued, legal customer billing obligations (`customer_invoices.total_amount_pence`). It does **NOT** constitute cash in the bank.
   - **Cash Received** reflects authoritative, settled customer payments captured through verified payment gateway transactions (`payment_transactions.amount_pence` where `status = 'succeeded'`). Under no circumstances is invoiced debt labeled as received revenue.

2. **Supplier Liabilities vs. Settled Payouts**:
   - **Supplier Liability** reflects approved payables (`supplier_payables.agreed_payout_pence`) generated from completed, compliant service delivery.
   - **Settled Payouts** reflects funds that have definitively executed through the banking rail (BACS/Faster Payments) or sandbox payout adapter (`payout_attempts.status = 'settled'`). Theoretical or draft settlement batches are never reported as settled disbursements.

3. **Role-Based Commercial Privacy**:
   - Profit margins, markup calculations, and supplier cost breakdowns are strictly restricted to `admin` and `finance` roles. Chauffeurs, fleet operators, and external providers have zero access to margin analytics.

---

## 2. Executive Dashboard Metrics

### 2.1 Accepted Quote Conversion Rate
- **Definition**: The percentage of issued commercial quotations that have been formally accepted by the customer within their validity period.
- **Formula**:
  $$\text{Accepted Quote Conversion Rate (\%)} = \left( \frac{\text{Count of Quotes with status 'accepted'}}{\text{Total Issued Quotes (drafts excluded)}} \right) \times 100$$
- **Filters**: Time-bounded by quote issue timestamp (`issued_at`). Superseded quotes count towards the denominator.

### 2.2 Bookings by Service Type & Date
- **Definition**: Volume count and distribution of bookings segmented by chauffeur service classification across specified calendar periods (e.g., daily, weekly, monthly).
- **Service Categories**:
  - `point-to-point`: Fixed A-to-B luxury transfers.
  - `airport-pickup`: Arrival meet-and-greet transfers with included flight tracking.
  - `airport-dropoff`: Departure terminal transfers.
  - `hourly-hire`: Dedicated chauffeur hire subject to strict 6-hour minimum booking windows.
- **Metric Grouping**: Grouped by booking creation timestamp (`created_at`) and scheduled pickup timestamp (`pickup_datetime`).

### 2.3 Received Revenue (Cash Inflow)
- **Definition**: Gross cumulative cash funds received, captured, and cleared into Comfort Chauffeurs' merchant account, net of settled refunds.
- **Formula**:
  $$\text{Net Received Revenue} = \sum (\text{Captured Payment Transactions}) - \sum (\text{Settled Refunds})$$
- **Authoritative Source**: `payment_transactions` (`status = 'succeeded'`) and `refunds` (`status = 'succeeded'`).
- **Currency**: Great British Pounds (GBP, stored as integer pence).

### 2.4 Invoiced Amounts (Accrued Billing)
- **Definition**: The total value of formal, immutable tax invoices generated and issued to customers.
- **Formula**:
  $$\text{Gross Invoiced Amount} = \sum (\text{customer_invoices.total_amount_pence})$$
  $$\text{Net Invoiced Amount} = \sum (\text{customer_invoices.total_amount_pence}) - \sum (\text{credit_notes.total_credit_pence})$$
- **Authoritative Source**: `customer_invoices` join `credit_notes`.

### 2.5 Receivables Ageing (Aged Debt)
- **Definition**: Outstanding balances on issued customer invoices categorized by days elapsed past the invoice due date.
- **Ageing Buckets**:
  - **Current**: 0–30 days from invoice issue.
  - **Overdue 31–60 days**: First-stage arrears; trigger automated finance reminders.
  - **Overdue 61–90 days**: Second-stage arrears; customer account flagged for review.
  - **Overdue 90+ days**: Critical arrears; operational hold on new quote requests.
- **Formula**:
  $$\text{Invoice Balance Due} = \text{total_amount_pence} - \sum (\text{allocated_payment_pence}) - \sum (\text{credit_note_pence})$$

### 2.6 Supplier Liabilities & Payables Balance
- **Definition**: Total outstanding debt owed to partner companies, independent chauffeurs, and subcontracted operators for verified completed journeys.
- **Status Lifecycle**:
  - `draft`: Chauffeur service completed; subject to operational compliance review.
  - `approved`: Audited and approved by dispatch/finance; eligible for settlement inclusion.
  - `included`: Locked inside an active settlement batch (`settlement_batches`); double-inclusion prevented by unique constraint.
  - `paid`: Batch payout confirmed settled.

### 2.7 Actual vs. Estimated Margin
- **Role Requirement**: `admin`, `finance` only.
- **Estimated Margin**:
  $$\text{Estimated Margin (£)} = \text{Accepted Quote Value (£)} - \text{Estimated Supplier Cost (£)}$$
  $$\text{Estimated Margin (\%)} = \left( \frac{\text{Estimated Margin}}{\text{Accepted Quote Value}} \right) \times 100$$
- **Actual Margin**:
  $$\text{Actual Margin (£)} = \text{Final Invoiced Revenue (£)} - \left( \text{Approved Supplier Payout} + \text{Approved Expenses} \right)$$
- **Variance Analysis**: Identifies route diversions, extended standby hours, or unforeseen parking/toll charges that impacted net profitability.

### 2.8 Fleet Vehicle Utilisation
- **Definition**: The ratio of active revenue-generating hours to total operational available hours per physical fleet vehicle.
- **Formula**:
  $$\text{Vehicle Utilisation (\%)} = \left( \frac{\sum (\text{Active Service Hours} + \text{Turnaround Buffer Hours})}{\text{Total Operating Window Hours (excluding maintenance)}} \right) \times 100$$
- **Exclusions**: Scheduled downtime in `operating_status = 'maintenance'` is excluded from capacity to assess true productive efficiency.

### 2.9 On-Time Service Delivery
- **Definition**: Punctuality rate of chauffeurs arriving at the passenger pickup location relative to the contracted pickup time.
- **Standards**:
  - **On-Time / Early**: Chauffeur milestone `arrived` logged $\ge 15\text{ minutes}$ prior to scheduled pickup (Airport pickups: on or before actual flight landing).
  - **Delayed**: Chauffeur milestone `arrived` logged $> 0\text{ minutes}$ after scheduled pickup.
- **Target**: $> 99.2\%$ on-time across all corporate and private services.

### 2.10 Complaints & Dispute Ratio
- **Definition**: The percentage of executed journeys that resulted in a logged customer dispute, complaint, or chargeback event.
- **Formula**:
  $$\text{Complaint Ratio (\%)} = \left( \frac{\text{Count of Bookings with Logged Dispute or Refund Request}}{\text{Total Executed Bookings}} \right) \times 100$$

---

## 3. Data Export & CSV Spreadsheet Sanitization

In accordance with strict security standards against **CSV / Formula Injection (CWE-1236)**:
- Any text field exported to CSV (including booker names, references, addresses, notes, and remarks) that begins with one of the following characters:
  - `=` (Equals)
  - `+` (Plus)
  - `-` (Minus)
  - `@` (At symbol)
  - `\t` (Tab)
  - `\r` (Carriage return)
- Is automatically prefixed with an apostrophe (`'`) in the generated export stream.
- This neutralizes dynamic formula evaluation in spreadsheet viewers (e.g. Microsoft Excel, Apple Numbers, Google Sheets, LibreOffice Calc) while preserving data fidelity.
