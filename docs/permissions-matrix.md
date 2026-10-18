# Comfort Chauffeurs — Permissions & Capabilities Matrix

**Version:** 3.0 (Phase 3: Company Chauffeurs & Dispatch)  
**Roles & Scopes:** Granular RBAC definitions across Customer, Staff, and Chauffeur roles.

---

## 1. Role Definitions

| Role Key | Name | Scope & Responsibilities |
|---|---|---|
| `customer` | Customer | Authenticated private or corporate customer. Access strictly limited to own bookings, quotes, profile, and change requests. |
| `owner/admin` | Owner / System Admin | Full system administration, fleet master, staff role management, financial oversight, and audit logs. |
| `operations` | Operations Staff | Full fleet management, driver compliance reviews, dispatch allocations, reassignment, leave approval, and defect resolution. |
| `dispatcher` | Dispatcher | Real-time dispatch console, provisional resource holds, job assignment, driver tracking, escalation handling. |
| `company_chauffeur`| Company Chauffeur | Mobile execution portal. View only currently assigned active jobs, submit pre-service vehicle checks, report defects, advance job milestones, log parking/toll expenses. ZERO access to customer pricing, invoices, or internal notes. |
| `finance` | Finance Officer | Manage billing, offline payment confirmations, financial audit, and approved driver expense reviews. |
| `customer_support` | Customer Support | View enquiries, reply to customer booking messages, resend acknowledgements, assist bookings. No financial/security mutations. |
| `content_editor` | Content Editor | Manage CMS pages, marketing copy, FAQs, announcements, and media assets. No financial, booking, or security privileges. |

---

## 2. Capabilities Matrix

| Capability / Action | Anonymous | Customer | Chauffeur | Editor | Support | Dispatch | Operations | Admin |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| **View Active Fleet** | Yes | Yes | - | Yes | Yes | Yes | Yes | Yes |
| **Submit Guest Booking** | Yes | Yes | - | Yes | Yes | Yes | Yes | Yes |
| **Submit Contact Enquiry** | Yes | Yes | - | Yes | Yes | Yes | Yes | Yes |
| **View Own Bookings** | - | Yes | - | - | - | - | - | - |
| **Claim Guest Booking** | - | Yes | - | - | - | - | - | - |
| **Accept/Decline Quote** | - | Yes | - | - | - | - | - | - |
| **View Assigned Jobs Only** | - | - | Yes | - | - | - | - | - |
| **Advance Job Milestones** | - | - | Yes | - | - | - | Yes | Yes |
| **Submit Vehicle Checks** | - | - | Yes | - | - | - | Yes | Yes |
| **Report Vehicle Defects** | - | - | Yes | - | - | - | Yes | Yes |
| **Request Chauffeur Leave**| - | - | Yes | - | - | - | - | - |
| **View Customer Pricing/Notes** | - | Yes (own) | **NO** | - | - | Yes | Yes | Yes |
| **View Dispatch Console** | - | - | - | - | - | Yes | Yes | Yes |
| **Allocate Vehicle/Driver**| - | - | - | - | - | Yes | Yes | Yes |
| **Reassign Active Job** | - | - | - | - | - | Yes | Yes | Yes |
| **Approve Driver Leave** | - | - | - | - | - | - | Yes | Yes |
| **Resolve Defect Report** | - | - | - | - | - | - | Yes | Yes |
| **Manage Fleet & Documents**| - | - | - | - | - | - | Yes | Yes |
| **View Audit Trail** | - | - | - | - | - | - | Yes (read) | Yes |

---

## 3. Strict Boundary Rules
- **Chauffeur Boundary Isolation:** Chauffeurs can ONLY retrieve details for jobs currently assigned to their user ID. Attempting to view another chauffeur's job returns `403 Forbidden`.
- **Customer Financial Redaction:** Customer selling prices (`total_pence`, `vat_pence`, `selling_price`), quote records, gross margins, customer payment details, and staff internal notes (`internal_notes`) are 100% stripped from all chauffeur API responses.
- **Former Driver Access Withdrawal:** Upon dispatcher reassignment, the former chauffeur's access to the job itinerary is terminated immediately (`403 Forbidden`).
- **Customer Multi-Tenant Isolation:** Customer A cannot view, update, export, or message on Customer B's bookings.
- **Internal Staff Isolation:** Internal notes on bookings (`internal_notes`) and internal messages (`visibility = 'internal'`) are filtered out of all customer API responses.
- **Separation of Duties:** Content Editors and Customer Support cannot change quotation amounts, approve cancellations, assign fleet, or access system configuration.
