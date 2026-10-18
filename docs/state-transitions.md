# Comfort Chauffeurs — State Transitions & Lifecycle Rules

**Version:** 3.0 (Phase 3: Service States, Dispatch Allocation, Chauffeur Execution)  
**Entities:** Bookings, Quotes, Change Requests, Assignments, Service Milestones, Resource Holds, Defects.

---

## 1. Booking Commercial State Machine

```
   [Guest / Customer Submit]
               │
               ▼
           submitted
               │
               ▼ (Staff Review)
         under_review
               │
               ▼ (Quote Issued)
     awaiting_acceptance
          │          │
 (Decline)│          │ (Accept Quote)
          ▼          ▼
      cancelled   awaiting_payment / confirmed
                         │
                         ▼ (Dispatch Allocation - Phase 3)
                     allocated
                         │
                         ▼ (Chauffeur Execution)
                    in_service
                         │
                         ▼
                     completed
```

---

## 2. Chauffeur Service Operational State Machine

```
      [Assigned by Dispatch]
                 │
                 ▼
              planned
                 │
                 ▼ (Chauffeur Confirms Acceptance)
           acknowledged
                 │
                 ▼ (Chauffeur Departs Base / Previous Location)
             en_route
                 │
                 ▼ (Chauffeur Arrives at Pickup Address)
             arrived
                 │
                 ▼ (Passenger Greeted & Seated)
        passenger_onboard
                 │
                 ▼ (Journey In Transit)
            in_progress
                 │
                 ▼ (Passenger Dropped Off at Destination)
            completed
```

### Transition Enforcement Rules:
- **Strict Monotonic Order:** A chauffeur cannot skip intermediate states (e.g., jumping from `planned` directly to `completed` returns `400 Bad Request`).
- **Duplicate Event Idempotency:** Submitting an event corresponding to the current state (e.g. submitting `acknowledged` when already `acknowledged`) is handled idempotently without throwing error or corrupting service event history.
- **Exceptions & Deviations:** Incidents such as `passenger_no_show`, `diverted`, or `breakdown` record an exception `incident` entry and transition the job status with an operational escalation task to dispatch.

---

## 3. Dispatch Assignment Lifecycle

```
        [Dispatch Allocates Job]
                   │
                   ▼
               allocated (Active Reservation Locked)
              ┌────┴──────────────────────────┐
              │                               │
              ▼ (Reassigned to new resource)  ▼ (Service Finished)
          superseded                      completed
```

- **Reassignment Atomicity:** When dispatch reassigns a job, the new assignment and its resource reservations are verified and persisted in a single transaction. If valid, the former assignment transitions to `superseded` and the former chauffeur's access is immediately revoked (`403 Forbidden`). If invalid, the entire transaction rolls back and the original assignment remains active.

---

## 4. Resource Reservation & Provisional Hold Lifecycle

```
       [Provisional Hold (max 30m)]
                   │
         ┌─────────┴─────────┐
         │                   │
         ▼ (Time Passes)     ▼ (Allocated to Confirmed Job)
      expired            confirmed (active reservation)
                             │
                             ▼ (Job Released / Superseded)
                         released
```

- **Expired Hold Disregard:** Any provisional hold whose `expires_at` is in the past is treated as released and does not block assignment of the resource.

---

## 5. Vehicle Operating Status & Defect Lifecycle

```
        [Vehicle Active]
               │
               ▼ (Chauffeur Reports Critical Defect)
          maintenance (Assignment Engine Blocks Vehicle)
               │
               ▼ (Dispatcher / Workshop Resolves Defect)
            active
```

- Critical defects immediately update `physical_vehicles.operating_status = 'maintenance'` and generate an `operational_task` in dispatch.
- When maintenance is completed and signed off, dispatch resolves the defect report, automatically returning the vehicle to `active`.
