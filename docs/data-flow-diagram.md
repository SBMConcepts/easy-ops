# EasyOps — Data Flow & Relationships

Visual map of how the frontend **hooks**, **pages**, and **contexts** connect through the Express API (hosted on Cloudflare Workers via `worker/index.ts` or Node) and **Supabase Edge Functions** to the Supabase **schema** (`supabase/migrations/20260801000001` through `20261204100000_school_education_fleet_suite.sql`).

Two columns join _everything_ together:

| Shared column   | Meaning                        | Where it comes from                               |
| --------------- | ------------------------------ | ------------------------------------------------- |
| `auth0_org_id`  | Tenant key (text, never empty) | Auth0 JWT `org_id` → RLS `auth0.current_org_id()` |
| `auth0_user_id` | User identity (Auth0 `sub`)    | Auth0 JWT `sub` → RLS `auth0.current_user_id()`   |

Every table carries `auth0_org_id`; every per-user table also carries `auth0_user_id`.
RLS policies filter each request on these two columns.

---

## 1. High-level data flow

```mermaid
flowchart LR
    subgraph FE["Frontend (React 19 / Vite 8)"]
        direction TB
        AC["AuthContext<br/>useAuth()"]
        DC["DatabaseContext<br/>useDB()"]
        subgraph HOOKS["Hooks & Direct Consumers"]
            OA["useOrgApi()<br/>apiFetch()"]
            CU["useCurrentUser"]
            OD["useOrgData"]
            FC["useForecasting"]
            PR["usePayroll"]
            SF["useSafety"]
            SP["useSupport"]
            FF["feature-flags<br/>use*Access()"]
            WB["WorkspaceBilling /<br/>WorkspaceMembers"]
            SC["SchoolFleet / CampusZones /<br/>EducationConnect"]
            AR["useAccessRequestApi"]
        end
    end

    subgraph API["Express API (Cloudflare Worker / Node — service_role)"]
        direction TB
        E1["/userinfo /session /api/login<br/>/auth/callback /auth/logout"]
        E2["/supabase-token"]
        E3["/org-sites /org-departments<br/>/org-roles /org-shifts /org-roster-shifts"]
        E4["/org-attendance /org-leave<br/>/compliance /compliance/config"]
        E5["/labour-forecasts* /labour-alerts*"]
        E6["/payroll-export/*"]
        E7["/safety/*"]
        E8["/support/*"]
        E9["/billing/* /subscriptions"]
        E10["/invitations /accept-invite/:token<br/>/org-members /user-credentials /auth/sync"]
        E11["/organizations /org-lookup<br/>/onboarding/complete /demo-request"]
    end

    subgraph EDGE["Supabase Edge Functions (Deno 2)"]
        direction TB
        EF1["labour-forecast / forecast-accuracy"]
        EF2["payroll-export"]
        EF3["support-ticket"]
        EF4["edadmin-sync"]
        EF5["vehicle-inspection-submit"]
        EF6["telematics-webhook"]
    end

    subgraph DB["Supabase / Postgres (RLS)"]
        direction TB
        T_ORG[("organizations")]
        T_USR[("users")]
        T_CRED[("user_credentials")]
        T_MEM[("org_members")]
        T_SUB[("subscriptions")]
        T_BWE[("billing_webhook_events")]
        T_SITE[("org_sites")]
        T_DEPT[("org_departments")]
        T_ROLE[("org_roles")]
        T_SHIFT[("org_shifts")]
        T_ROSTER[("org_roster_shifts")]
        T_ATT[("org_attendance")]
        T_LEAVE[("org_leave_balances")]
        T_FC[("labour_forecasts")]
        T_AL[("labour_alerts")]
        T_PAY[("payroll_export_runs")]
        T_ST[("safety_checklist_templates")]
        T_SR[("safety_checklist_responses")]
        T_INC[("incident_reports")]
        T_TIC[("support_tickets")]
        T_MSG[("support_messages")]
        T_CSM[("csm_assignments")]
        T_SCH[("School Suite (9 tables)<br/>zones, vehicles, drivers,<br/>inspections, trips, MIS")]
    end

    AC --> OA & FF
    CU --> OA
    OD --> OA
    FC --> OA
    PR --> OA
    SF --> OA
    SP --> OA
    WB --> OA
    AR --> OA

    OA --> API
    DC --> E2
    SC --> DC
    SC -.->|JWT invoke| EF4 & EF5

    AC --> E1
    E1 --> T_USR & T_MEM & T_ORG & T_SUB & T_LEAVE
    E2 -.->|signed JWT| DB
    DC -->|Bearer JWT| T_SCH

    CU --> E1
    OD --> E3 & E4
    FC --> E5
    PR --> E6
    SF --> E7
    SP --> E8
    WB --> E9 & E10
    E5 -->|secret| EF1 --> T_FC & T_AL
    E6 -->|secret| EF2 --> T_PAY & T_ATT & T_MEM
    E8 -->|secret| EF3 --> T_TIC
    EF4 & EF5 & EF6 --> T_SCH

    E3 --> T_SITE & T_DEPT & T_ROLE & T_SHIFT & T_ROSTER
    E4 --> T_ATT & T_LEAVE & T_SCH
    E4 --> T_USR
    E5 --> T_FC & T_AL
    E6 --> T_PAY
    E7 --> T_ST & T_SR & T_INC
    E8 --> T_TIC & T_MSG & T_CSM
    E9 --> T_SUB & T_BWE
    E10 --> T_MEM & T_USR & T_CRED
    E11 --> T_ORG & T_MEM & T_SUB
```

---

## 2. Hook / Consumer → endpoint / edge function → table → columns

| Consumer (hook or page)                                      | Express endpoint / Edge Function                                                 | Table(s)                                                                                           | Key columns used / shared                                                                                                                   |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `useCurrentUser` / `AuthContext`                             | `/userinfo`, `/session`, `/api/login`                                            | `users`, `user_credentials`, `org_members`, `organizations`, `subscriptions`, `org_leave_balances` | `auth0_user_id`, `auth0_org_id`, `role`, `permissions`, `plan`, `billing_state`, `mobile_number`, `leave_type`, `balance_days`              |
| `useSites` (`useOrgData`)                                    | `/org-sites`                                                                     | `org_sites`                                                                                        | `(auth0_org_id, id)` PK, `site_name`, `department_id`, `latitude`, `longitude`, `geo_radius_m`                                              |
| `useDepartments` (`useOrgData`)                              | `/org-departments`                                                               | `org_departments`                                                                                  | `(auth0_org_id, id)` PK, `department_name`                                                                                                  |
| `useRoles` (`useOrgData`)                                    | `/org-roles`                                                                     | `org_roles`                                                                                        | `(auth0_org_id, id)` PK, `name`, `base_role`                                                                                                |
| `useShifts` (`useOrgData`)                                   | `/org-shifts`                                                                    | `org_shifts`                                                                                       | `(auth0_org_id, id)` PK, `shift_name`, `start_time`, `end_time`, `grace_period_minutes`, `weekly_hours`                                     |
| `useRosterShifts` (`useOrgData`)                             | `/org-roster-shifts`                                                             | `org_roster_shifts` (+ `org_members`, `org_sites`)                                                 | `(auth0_org_id, id)` PK, `auth0_user_id`, `site_id`, `start_at`, `end_at`, `status`                                                         |
| `useAttendanceRecords` (`useOrgData`)                        | `/org-attendance`                                                                | `org_attendance` (+ `users`, `org_departments`, `org_sites`, `school_campus_zones`)                | `(auth0_org_id, id)` PK, `auth0_user_id`, `date`, `hours_worked`, `overtime`, `status`, `department_id`, `site_id`, `school_campus_zone_id` |
| `useLeaveBalances` (`useOrgData`)                            | `/org-leave?user_id=`                                                            | `org_leave_balances`                                                                               | `(auth0_org_id, id)` PK, `auth0_user_id`, `leave_type`, `balance_days`                                                                      |
| `useComplianceCheck` (`useOrgData`)                          | `/compliance`, `/compliance/config`                                              | `org_attendance`, `organizations`                                                                  | derived from `hours_worked`, `overtime`, `organizations.metadata.workRules`                                                                 |
| `useForecasts` / `useAlerts` (`useForecasting`)              | `/labour-forecasts*`, `/labour-alerts*` → `labour-forecast`, `forecast-accuracy` | `labour_forecasts`, `labour_alerts` (+ `org_roster_shifts`, `org_attendance`)                      | `(auth0_org_id, id)` PK, `site_id`, `forecast_date`, `predicted_required_staff`, `predicted_hours`, `alert_type`, `severity`, `status`      |
| `usePayrollRuns` / `useGeneratePayroll` (`usePayroll`)       | `/payroll-export/*` → `payroll-export`                                           | `payroll_export_runs` (+ `org_attendance`, `org_members`)                                          | `(auth0_org_id, id)` PK, `period_start`, `period_end`, `gross_total`, `paye_total`, `uif_total`, `net_total`                                |
| `useSafetyTemplates` … (`useSafety`)                         | `/safety/templates`                                                              | `safety_checklist_templates`                                                                       | `(auth0_org_id, id)` PK, `name`, `items`, `active`, `created_by`                                                                            |
| `useSafetyResponses` / `useSubmitResponse` (`useSafety`)     | `/safety/responses`                                                              | `safety_checklist_responses` (+ `users`)                                                           | `(auth0_org_id, id)` PK, `auth0_user_id`, `template_id`, `shift_id`, `site_id`, `signature_data`, `passed`                                  |
| `useIncidents` … (`useSafety`)                               | `/safety/incidents`                                                              | `incident_reports` (+ `org_members`)                                                               | `(auth0_org_id, id)` PK, `reporter_id`, `manager_user_id`, `site_id`, `department_id`, `incident_type`, `severity`                          |
| `useSupportTickets` … (`useSupport`)                         | `/support/tickets` → `support-ticket`                                            | `support_tickets`                                                                                  | `(auth0_org_id, id)` PK, `created_by`, `assigned_to`, `subject`, `category`, `priority`, `status`                                           |
| `usePostReply` / `useSupportTicket` (`useSupport`)           | `/support/tickets/:id/messages`                                                  | `support_messages` (+ `support_tickets`)                                                           | `(auth0_org_id, id)` PK, `ticket_id`, `author_id`, `author_role`, `is_internal`                                                             |
| `useCsmContact` / `useUpsertCsm` (`useSupport`)              | `/support/csm`                                                                   | `csm_assignments`                                                                                  | `(auth0_org_id, id)` PK, `csm_name`, `csm_email`, `csm_phone`                                                                               |
| `WorkspaceBilling` (`Billing.tsx`)                           | `/billing/*`, `/subscriptions`                                                   | `subscriptions`, `billing_webhook_events`                                                          | `auth0_org_id`, `billing_state`, `provider`, `provider_subscription_code`, `access_ends_at`, `payment_method_summary`                       |
| `WorkspaceMembers` / `InviteEmployeeDialog` / `InviteAccept` | `/invitations`, `/accept-invite/:token`, `/org-members`                          | `invitations`, `org_members` (+ Amazon SNS / Auth0)                                                | `(auth0_org_id, id)` PK, `email`, `phone_number`, `role`, `token`, `expires_at`, `invited_by`                                               |
| `CampusZones` (`CampusZones.tsx`)                            | Direct RLS via `useDB()`                                                         | `school_campus_zones`, `school_campus_zone_role_access`                                            | `(id, auth0_org_id)` UK, `site_id`, `zone_name`, `zone_type`, `center_lat/lng`, `radius_meters`, `polygon_coordinates`, `job_role_id`       |
| `SchoolFleet` (`SchoolFleet.tsx`)                            | Direct RLS via `useDB()` + Edge Fn `vehicle-inspection-submit`                   | `school_vehicles`, `school_driver_profiles`, `vehicle_inspections`, `vehicle_trips`                | `registration_number`, `telematics_provider`, `prdp_expiry`, `driver_signature_sha256`, `passed`, `status`                                  |
| `EducationConnect` (`EducationConnect.tsx`)                  | Direct RLS via `useDB()` + Edge Fn `edadmin-sync`                                | `school_mis_integrations`, `school_mis_integration_secrets`, `school_sync_logs`                    | `provider`, `connection_mode`, `credentials_encrypted` (service_role only), `records_synced`, `status`                                      |
| _(External telematics)_                                      | Edge Fn `telematics-webhook` (HMAC-SHA256)                                       | `school_vehicles`, `school_campus_zones`                                                           | `telematics_provider`, `telematics_unit_id`, `current_latitude`, `current_longitude`, `current_speed_kmh`                                   |
| `useAccessRequestApi`                                        | `/access-requests`                                                               | _(dropped in v2 — 404 at runtime)_                                                                 | —                                                                                                                                           |
| `DatabaseContext` (`useDB`)                                  | `/supabase-token`                                                                | _(all RLS-enabled tables & Edge Functions)_                                                        | Injects signed JWT with `org_id` + `sub`                                                                                                    |

---

## 3. Schema relationships (entity view, join columns)

```mermaid
erDiagram
    organizations ||--o{ users : "auth0_org_id"
    organizations ||--o{ org_members : "auth0_org_id"
    organizations ||--o{ subscriptions : "auth0_org_id"
    organizations ||--o{ billing_webhook_events : "auth0_org_id"
    organizations ||--o{ org_departments : "auth0_org_id"
    organizations ||--o{ org_sites : "auth0_org_id"
    organizations ||--o{ org_roles : "auth0_org_id"
    organizations ||--o{ org_shifts : "auth0_org_id"
    organizations ||--o{ org_roster_shifts : "auth0_org_id"

    users ||--|| user_credentials : "auth0_user_id + auth0_org_id"
    users ||--o{ org_members : "auth0_user_id + auth0_org_id"

    org_members ||--o{ org_roster_shifts : "auth0_org_id + auth0_user_id"
    org_members ||--o{ org_attendance : "auth0_org_id + auth0_user_id"
    org_members ||--o{ org_leave_balances : "auth0_org_id + auth0_user_id"
    org_members ||--o{ safety_checklist_responses : "auth0_user_id"
    org_members ||--o{ incident_reports : "reporter_id / manager_user_id"
    org_members ||--o{ support_tickets : "created_by"
    org_members ||--o{ labour_alerts : "auth0_user_id"
    org_members }o--o| org_members : "manager_id (self)"

    org_departments ||--o{ org_sites : "department_id"
    org_departments ||--o{ org_members : "department_id"
    org_sites ||--o{ org_members : "site_id"
    org_roles ||--o{ org_members : "job_role_id"
    org_shifts ||--o{ org_members : "shift_id"
    org_sites ||--o{ org_roster_shifts : "site_id"

    org_sites ||--o{ labour_forecasts : "site_id"
    labour_forecasts ||--o{ labour_alerts : "forecast_id"
    org_sites ||--o{ labour_alerts : "site_id"

    safety_checklist_templates ||--o{ safety_checklist_responses : "template_id"
    org_shifts ||--o{ safety_checklist_responses : "shift_id"
    org_sites ||--o{ safety_checklist_responses : "site_id"

    support_tickets ||--o{ support_messages : "ticket_id"
    organizations ||--|| csm_assignments : "auth0_org_id (1:1)"

    organizations ||--o{ payroll_export_runs : "auth0_org_id"
    organizations ||--o{ audit_logs : "auth0_org_id"

    organizations ||--o{ school_campus_zones : "auth0_org_id"
    org_sites ||--o{ school_campus_zones : "site_id"
    school_campus_zones ||--o{ org_attendance : "school_campus_zone_id"
    school_campus_zones ||--o{ school_campus_zone_role_access : "zone_id"
    org_roles ||--o{ school_campus_zone_role_access : "job_role_id"

    organizations ||--o{ school_vehicles : "auth0_org_id"
    org_members ||--o| school_driver_profiles : "auth0_user_id"
    school_vehicles ||--o{ vehicle_inspections : "vehicle_id"
    school_vehicles ||--o{ vehicle_trips : "vehicle_id"
    vehicle_inspections ||--o{ vehicle_trips : "inspection_id"

    organizations ||--o{ school_mis_integrations : "auth0_org_id"
    school_mis_integrations ||--|| school_mis_integration_secrets : "integration_id"
    organizations ||--o{ school_sync_logs : "auth0_org_id"
```

---

## 3b. Column-level schema (PK / FK / shared keys)

Full attribute view. `PK` = primary key, `FK` = foreign key, `UK` = unique key.
Every tenant table uses composite `PRIMARY KEY (auth0_org_id, id)` with standalone `UNIQUE (id)`
(normalized in 3NF under migration `20260805100000_composite-pk-normalization.sql`).
The two shared tenant columns (`auth0_org_id`, `auth0_user_id`) are flagged on every table
that carries them, since they are the join keys the RLS policies filter on.

### Identity & tenancy core

```mermaid
erDiagram
    organizations {
        text auth0_org_id PK "tenant key"
        text name
        text slug UK
        org_plan plan
        org_status status
        text industry
        text country
        text logo_url
        jsonb metadata
    }
    users {
        text auth0_org_id PK "composite PK"
        uuid id PK "composite PK, standalone UK"
        text auth0_user_id UK "shared"
        citext email "nullable with mobile"
        text mobile_number "E.164 format UK per org"
        text full_name
        text first_name
        text last_name
        text national_id
        identification_type id_type
        text emergency_contact_name
        text emergency_contact_phone
    }
    user_credentials {
        text auth0_org_id PK "composite PK"
        uuid id PK "composite PK, standalone UK"
        text auth0_user_id FK "shared"
        citext email "nullable with mobile"
        text mobile_number "E.164 format"
        text password_hash "revoked from PostgREST"
        boolean email_verified
        boolean phone_verified
        text identity_provider "auth0|google-oauth2|sms"
        credential_status status
    }
    org_members {
        text auth0_org_id PK "composite PK"
        uuid id PK "composite PK, standalone UK"
        text auth0_user_id FK "shared, unique (1 org/user)"
        org_role role
        member_status status
        uuid department_id FK
        uuid site_id FK
        uuid job_role_id FK
        uuid shift_id FK
        uuid manager_id FK "self-ref"
        text employee_code UK
        employment_type employment_type
        numeric hourly_rate
        text tax_number
        text mobile_number
        text full_name "trigger synced from user_credentials"
        text first_name "trigger synced from user_credentials"
        text last_name "trigger synced from user_credentials"
    }
    subscriptions {
        text auth0_org_id PK "composite PK"
        uuid id PK "composite PK, standalone UK"
        org_plan plan
        subscription_status status
        text billing_state "trial|pending_payment_method|active|past_due|cancelled"
        text provider "paystack"
        text provider_customer_code
        text provider_subscription_code UK
        text provider_plan_code
        text provider_reference UK
        timestamptz trial_started_at
        timestamptz trial_ends_at
        timestamptz billing_started_at
        timestamptz access_ends_at
        timestamptz current_period_end
        timestamptz cancelled_at
        jsonb payment_method_summary
    }
    billing_webhook_events {
        uuid id PK
        text provider "paystack"
        text event_key UK "(provider, event_key)"
        text event_type
        text auth0_org_id FK
        text provider_reference
        jsonb payload
        timestamptz received_at
        timestamptz processed_at
        text processing_error
    }
    invitations {
        text auth0_org_id PK "composite PK"
        uuid id PK "composite PK, standalone UK"
        citext email "nullable with phone"
        text phone_number "E.164 nullable with email"
        org_role role
        text token UK
        text invited_by FK "-> org_members.auth0_user_id"
        uuid accepted_member_id FK "-> org_members.id"
        timestamptz expires_at
    }

    organizations ||--o{ users : auth0_org_id
    organizations ||--o{ org_members : auth0_org_id
    organizations ||--o{ subscriptions : auth0_org_id
    organizations ||--o{ billing_webhook_events : auth0_org_id
    organizations ||--o{ invitations : auth0_org_id
    users ||--|| user_credentials : "auth0_user_id + auth0_org_id"
    users ||--o{ org_members : "auth0_user_id + auth0_org_id"
    org_members }o--o| org_members : manager_id
    org_members ||--o{ invitations : "invited_by / accepted_member_id"
```

### Org structure & operations

```mermaid
erDiagram
    org_departments {
        text auth0_org_id PK "composite PK"
        uuid id PK "composite PK, standalone UK"
        text department_name UK
    }
    org_sites {
        text auth0_org_id PK "composite PK"
        uuid id PK "composite PK, standalone UK"
        uuid department_id FK
        text site_name UK
        text address
        double latitude
        double longitude
        numeric geo_radius_m
    }
    org_roles {
        text auth0_org_id PK "composite PK"
        uuid id PK "composite PK, standalone UK"
        text name UK
        org_role base_role
    }
    org_shifts {
        text auth0_org_id PK "composite PK"
        uuid id PK "composite PK, standalone UK"
        text shift_name UK
        time start_time
        time end_time
        int grace_period_minutes
        numeric weekly_hours
    }
    org_roster_shifts {
        text auth0_org_id PK "composite PK"
        uuid id PK "composite PK, standalone UK"
        text auth0_user_id FK "shared"
        uuid site_id FK
        timestamptz start_at
        timestamptz end_at
        roster_shift_status status
    }
    org_attendance {
        text auth0_org_id PK "composite PK"
        uuid id PK "composite PK, standalone UK"
        text auth0_user_id FK "shared"
        date date UK "(org,user,date)"
        attendance_method method
        attendance_status status "present|absent|leave|sick_leave"
        numeric hours_worked
        numeric overtime
        uuid department_id FK
        uuid site_id FK
        uuid school_campus_zone_id FK
    }
    org_leave_balances {
        text auth0_org_id PK "composite PK"
        uuid id PK "composite PK, standalone UK"
        text auth0_user_id FK "shared"
        leave_type leave_type UK "(org,user,type)"
        numeric balance_days
    }
    audit_logs {
        text auth0_org_id PK "composite PK"
        uuid id PK "composite PK, standalone UK"
        text auth0_user_id FK "shared actor"
        text action
        text resource_type
        text resource_id
        jsonb diff
    }

    org_departments ||--o{ org_sites : department_id
    org_departments ||--o{ org_members : department_id
    org_sites ||--o{ org_members : site_id
    org_roles ||--o{ org_members : job_role_id
    org_shifts ||--o{ org_members : shift_id
    org_members ||--o{ org_roster_shifts : "auth0_org_id + auth0_user_id"
    org_sites ||--o{ org_roster_shifts : site_id
    org_members ||--o{ org_attendance : "auth0_org_id + auth0_user_id"
    org_members ||--o{ org_leave_balances : "auth0_org_id + auth0_user_id"
    org_departments ||--o{ org_attendance : department_id
    org_sites ||--o{ org_attendance : site_id
```

### Forecasting, payroll, safety & support

```mermaid
erDiagram
    labour_forecasts {
        text auth0_org_id PK "composite PK"
        uuid id PK "composite PK, standalone UK"
        uuid site_id FK
        date forecast_date
        int horizon_days
        int predicted_required_staff
        numeric predicted_hours
        numeric confidence
        text generated_by FK "-> org_members.auth0_user_id"
    }
    labour_alerts {
        text auth0_org_id PK "composite PK"
        uuid id PK "composite PK, standalone UK"
        uuid forecast_id FK
        uuid site_id FK
        text auth0_user_id FK "shared"
        forecast_alert_type alert_type
        forecast_alert_severity severity
        forecast_alert_status status
        text acknowledged_by FK
    }
    payroll_export_runs {
        text auth0_org_id PK "composite PK"
        uuid id PK "composite PK, standalone UK"
        date period_start
        date period_end
        payroll_export_format format
        numeric gross_total
        numeric paye_total
        numeric uif_total
        numeric net_total
        text generated_by FK
    }
    safety_checklist_templates {
        text auth0_org_id PK "composite PK"
        uuid id PK "composite PK, standalone UK"
        text name UK
        jsonb items
        boolean active
        text created_by FK
    }
    safety_checklist_responses {
        text auth0_org_id PK "composite PK"
        uuid id PK "composite PK, standalone UK"
        uuid template_id FK
        text auth0_user_id FK "shared"
        uuid shift_id FK
        uuid site_id FK
        jsonb responses
        boolean passed
        text signature_data
    }
    incident_reports {
        text auth0_org_id PK "composite PK"
        uuid id PK "composite PK, standalone UK"
        text reporter_id FK "shared -> member"
        uuid site_id FK
        uuid department_id FK
        incident_type incident_type
        incident_severity severity
        incident_status status
        text manager_user_id FK "countersign"
    }
    support_tickets {
        text auth0_org_id PK "composite PK"
        uuid id PK "composite PK, standalone UK"
        text subject
        support_ticket_category category
        support_ticket_priority priority
        support_ticket_status status
        text created_by FK
        text assigned_to "internal agent"
    }
    support_messages {
        text auth0_org_id PK "composite PK"
        uuid id PK "composite PK, standalone UK"
        uuid ticket_id FK
        text author_id
        support_message_author author_role
        boolean is_internal
        text body
    }
    csm_assignments {
        text auth0_org_id PK "composite PK, 1:1"
        uuid id PK "composite PK, standalone UK"
        text csm_name
        citext csm_email
        text csm_phone
    }

    labour_forecasts ||--o{ labour_alerts : forecast_id
    org_sites ||--o{ labour_forecasts : site_id
    org_sites ||--o{ labour_alerts : site_id
    safety_checklist_templates ||--o{ safety_checklist_responses : template_id
    org_shifts ||--o{ safety_checklist_responses : shift_id
    org_sites ||--o{ safety_checklist_responses : site_id
    org_sites ||--o{ incident_reports : site_id
    org_departments ||--o{ incident_reports : department_id
    support_tickets ||--o{ support_messages : ticket_id
```

### School Operations, Fleet & Education Connect

```mermaid
erDiagram
    school_campus_zones {
        uuid id PK
        text auth0_org_id FK "shared, (id, auth0_org_id) UK"
        uuid site_id FK
        text zone_name UK "(auth0_org_id, zone_name)"
        text zone_type "perimeter|gate|boarding_house|sports_field|satellite_campus"
        double center_lat
        double center_lng
        numeric radius_meters "50..500"
        jsonb polygon_coordinates
        boolean is_active
    }
    school_campus_zone_role_access {
        uuid id PK
        text auth0_org_id FK
        uuid zone_id FK
        uuid job_role_id FK "(auth0_org_id, zone_id, job_role_id) UK"
    }
    school_vehicles {
        uuid id PK
        text auth0_org_id FK "shared, (id, auth0_org_id) UK"
        text registration_number UK
        text fleet_number
        text make_model
        int passenger_capacity
        text telematics_provider "cartrack|netstar|tracker|mix_telematics|manual|other"
        text telematics_unit_id
        date license_disc_expiry
        date roadworthy_expiry
        double current_latitude
        double current_longitude
        numeric current_speed_kmh
    }
    school_driver_profiles {
        uuid id PK
        text auth0_org_id FK
        text auth0_user_id FK "(auth0_org_id, auth0_user_id) UK"
        text driver_license_number
        text[] license_codes
        text prdp_number UK
        date prdp_expiry
        date child_protection_clearance_expires_at
        text status "active|expired_prdp|suspended|off_duty"
    }
    vehicle_inspections {
        uuid id PK
        text auth0_org_id FK
        uuid vehicle_id FK
        text driver_user_id FK
        text trip_type
        text trip_name
        numeric odometer_reading
        text driver_signature_sha256 "SHA-256 hex digest"
        boolean passed
    }
    vehicle_trips {
        uuid id PK
        text auth0_org_id FK
        uuid vehicle_id FK
        text driver_user_id FK
        uuid inspection_id FK
        text trip_name
        timestamptz start_time
        timestamptz end_time
        int learners_onboard_count
        text status "in_progress|completed|delayed|incident|rejected"
    }
    school_mis_integrations {
        uuid id PK
        text auth0_org_id FK "shared, (auth0_org_id, provider) UK"
        text provider "ed_admin|d6_plus|adam|tes_engage|edupac|my_encore|custom_sftp"
        text connection_mode "direct_api|webhook|file_exchange|hybrid"
        text api_endpoint
        text institution_code
        text sync_frequency
        text sync_status
    }
    school_mis_integration_secrets {
        uuid integration_id PK "FK -> school_mis_integrations"
        text auth0_org_id
        text credentials_encrypted "service_role only"
    }
    school_sync_logs {
        uuid id PK
        text auth0_org_id FK
        text provider
        text direction "inbound|outbound"
        int records_synced
        text status "success|failed|partial"
        int duration_ms
    }

    school_campus_zones ||--o{ school_campus_zone_role_access : zone_id
    school_vehicles ||--o{ vehicle_inspections : vehicle_id
    school_vehicles ||--o{ vehicle_trips : vehicle_id
    vehicle_inspections ||--o{ vehicle_trips : inspection_id
    school_mis_integrations ||--|| school_mis_integration_secrets : integration_id
```

---

## 4. Context boundary (how identity reaches the DB)

```mermaid
sequenceDiagram
    participant UI as React UI
    participant AC as AuthContext
    participant DC as DatabaseContext
    participant API as Express (service_role)
    participant PG as Postgres (RLS)

    UI->>AC: useAuth()
    AC->>API: GET /session (cookie)
    AC->>API: GET /userinfo
    API->>PG: read users + org_members + organizations + subscriptions
    PG-->>API: profile rows (filtered by auth0_org_id)
    API-->>AC: CurrentUserProfile { role, permissions, org, leave_balances }

    UI->>DC: useDB()
    DC->>API: GET /api/supabase-token
    API-->>DC: signed JWT { org_id, sub, role } (from post-login claim or minted fallback)
    DC->>PG: PostgREST / Edge Function call with Bearer JWT
    Note over PG: auth0.current_org_id() = org_id<br/>auth0.current_user_id() = sub<br/>RLS filters every row
```

---

## 5. Hooks → Contexts → Schema (the join map)

Every hook depends on exactly two contexts, and each context resolves to a
concrete set of schema columns. `AuthContext` supplies the **identity**
(`auth0_org_id`, `auth0_user_id`, `role`, `permissions`); `DatabaseContext`
supplies the **typed, RLS-scoped client** used for direct reads.

| Consumer (hook / page)                             | `AuthContext` field used     | `DatabaseContext` used | Schema columns reached (via API/RLS)                                                             |
| -------------------------------------------------- | ---------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------ |
| `useCurrentUser`                                   | `user.id`, `isAuthenticated` | –                      | `users.*`, `org_members.role`, `organizations.*`, `subscriptions.plan`, `org_leave_balances`     |
| `useSites`                                         | `user` (gate)                | `useDB()` (gate)       | `org_sites.id/site_name/department_id/lat/lng/geo_radius_m`                                      |
| `useDepartments`                                   | `user` (gate)                | –                      | `org_departments.id/department_name`                                                             |
| `useRoles`                                         | `user` (gate)                | –                      | `org_roles.id/name/base_role`                                                                    |
| `useShifts`                                        | `user` (gate)                | –                      | `org_shifts.id/shift_name/start_time/end_time`                                                   |
| `useRosterShifts`                                  | `user` (gate)                | –                      | `org_roster_shifts.*` (+ `org_members`, `org_sites`)                                             |
| `useAttendanceRecords`                             | `user` (gate)                | –                      | `org_attendance.*` + `users` + `org_departments`/`org_sites` names                               |
| `useLeaveBalances`                                 | –                            | –                      | `org_leave_balances.leave_type/balance_days`                                                     |
| `useComplianceCheck`                               | `user` (gate)                | –                      | `org_attendance`, `organizations.metadata.workRules`                                             |
| `useForecasts` / `useAlerts`                       | `user` (gate)                | –                      | `labour_forecasts.*`, `labour_alerts.*`                                                          |
| `usePayrollRuns`                                   | `user` (gate)                | –                      | `payroll_export_runs.*` (+ `org_attendance`, `org_members`)                                      |
| `useSafety*`                                       | `user` (gate)                | –                      | `safety_checklist_templates/_responses`, `incident_reports`                                      |
| `useSupport*`                                      | `user` (gate)                | –                      | `support_tickets/_messages`, `csm_assignments`                                                   |
| `WorkspaceBilling`                                 | `organization`               | –                      | `subscriptions.*`, `billing_webhook_events.*`                                                    |
| `WorkspaceMembers`                                 | `user` (permissions)         | –                      | `invitations.*`, `org_members.*` (+ Amazon SNS)                                                  |
| `CampusZones` / `SchoolFleet` / `EducationConnect` | `organization`, `user`       | `useDB()`              | `school_campus_zones`, `school_vehicles`, `school_driver_profiles`, `vehicle_*`, `school_mis_*`  |
| `AuthContext` (self)                               | –                            | –                      | `/userinfo` → `users` + `org_members` + `organizations` + `subscriptions` + `org_leave_balances` |
| `DatabaseContext` (self)                           | –                            | issues client          | `/supabase-token` → signed JWT `{ org_id, sub, role }` for RLS & Edge Functions                  |

```mermaid
flowchart TB
    subgraph CTX["Contexts (identity boundary)"]
        AC["AuthContext.user<br/>{ id, auth0_org_id, auth0_user_id,<br/>role, permissions }"]
        DC["DatabaseContext<br/>TypedSupabaseClient(JWT)"]
    end

    subgraph H["Hooks & Direct Pages (consumers)"]
        CU["useCurrentUser"]
        OD["useOrgData*"]
        FC["useForecasting*"]
        PR["usePayroll*"]
        SF["useSafety*"]
        SP["useSupport*"]
        WB["WorkspaceBilling / Members"]
        SC["SchoolFleet / CampusZones /<br/>EducationConnect"]
    end

    subgraph K["Join keys"]
        ORG(["auth0_org_id"])
        USR(["auth0_user_id"])
    end

    AC --> CU & OD & FC & PR & SF & SP & WB & SC
    DC --> OD & SC
    AC --> ORG & USR
    DC --> ORG & USR

    ORG --> TBL["every table<br/>(tenant filter)"]
    USR --> UTBL["per-user tables<br/>users, org_members, org_attendance,<br/>org_leave_balances, labour_alerts,<br/>safety_*, incident_reports, support_*,<br/>school_driver_profiles, vehicle_*"]
```

---

## 6. Final end-to-end data flow

```mermaid
flowchart LR
    subgraph BROWSER["Browser — React"]
        direction TB
        PAGES["Pages / Components"]
        subgraph CTX["Contexts"]
            AUTH["AuthContext<br/>useAuth()"]
            DB["DatabaseContext<br/>useDB()"]
        end
        subgraph HK["Hooks & Pages"]
            OAPI["useOrgApi.apiFetch()"]
            DATA["useCurrentUser · useOrgData<br/>useForecasting · usePayroll<br/>useSafety · useSupport · School pages"]
        end
        RQ["React Query cache<br/>(queryKeys)"]
    end

    subgraph EDGE["Express API (Cloudflare Worker / Node) — service_role"]
        SESS["/session · /userinfo · /api/login"]
        TOK["/supabase-token"]
        REST["/org-* · /labour-* · /payroll-*<br/>/safety/* · /support/*"]
    end

    subgraph PGDB["Supabase Postgres & Edge Functions"]
        RLS{{"RLS gate<br/>auth0.current_org_id() = org_id<br/>auth0.current_user_id() = sub"}}
        TABLES[("31 tenant tables<br/>keyed on auth0_org_id<br/>(+ auth0_user_id)")]
    end

    PAGES --> AUTH & DB & DATA
    DATA --> OAPI
    DATA <--> RQ
    AUTH --> SESS
    DB --> TOK
    OAPI --> REST

    SESS --> RLS
    REST --> RLS
    TOK -.->|signs JWT<br/>org_id + sub + role| DB
    DB -->|Bearer JWT| RLS
    RLS --> TABLES
    TABLES -->|rows scoped to tenant| RLS
    RLS -->|JSON| REST
    REST -->|JSON| OAPI
    OAPI -->|typed data| DATA
    DATA -->|render| PAGES
```

**Read path:** Component → hook → `useOrgApi` → Express (service_role) → RLS-scoped query → table rows → JSON back up the chain, cached by React Query.
**Identity path:** `AuthContext` establishes the session (`auth0_org_id` + `auth0_user_id`); `DatabaseContext` mints the signed JWT so any direct `useDB()` read is filtered by the same two keys.

---

### Notes

- **`useOrgApi`** is the shared transport — Express data hooks and workspace pages call its `apiFetch`, which sends the session cookie (`credentials: 'include'`). It touches no table directly.
- **Runtime & ports:** In production, Cloudflare Workers (`worker/index.ts`, `wrangler.jsonc`) serves the Vite `./dist` SPA via `ASSETS` and runs the Express 5 API via `cloudflare:node` `httpServerHandler`. Locally, Vite runs on `http://localhost:5173` and Express runs on `http://localhost:3000` (or `npm run worker:dev` for Wrangler emulation).
- **`org_attendance`** has RLS enabled but _no direct-read policy_, so the client cannot read it via `useDB()`; it is served only through the service-role Express `/org-attendance` endpoint (see [useOrgData.ts](../src/hooks/useOrgData.ts#L74-L90)).
- **`user_credentials.password_hash`** and **`school_mis_integration_secrets`** are never exposed through PostgREST (column/table `revoke`); only `service_role` (Express / Edge Functions) and Auth0 custom-DB scripts access them.
- **Identity sync trigger:** `trg_sync_org_members_identity` automatically propagates `full_name`, `first_name`, and `last_name` from `user_credentials` down to `org_members`.
- **Dual identifiers & federated identity:** Users, credentials, and invitations support both E.164 phone numbers and email addresses, plus federated Google OAuth2 and Passwordless SMS logins (`user_credentials.identity_provider`). Phone invites trigger transactional SMS via Amazon SNS.
- **`useAccessRequestApi`** targets a feature removed in v2; its endpoints 404.
