# EasyOps — Workforce Management Platform

> Simplifying attendance tracking, shift scheduling, predictive labour forecasting, payroll integration, and BCEA compliance for businesses across South Africa.

---

## Table of Contents

- [EasyOps — Workforce Management Platform](#easyops--workforce-management-platform)
  - [Table of Contents](#table-of-contents)
  - [Overview](#overview)
  - [Tech Stack](#tech-stack)
  - [Architecture \& Key Highlights](#architecture--key-highlights)
  - [Platform Features](#platform-features)
    - [1. Multi-Method Attendance \& Time Tracking](#1-multi-method-attendance--time-tracking)
    - [2. Smart Shift Scheduling \& Rosters](#2-smart-shift-scheduling--rosters)
    - [3. Predictive Labour Forecasting \& Alerts](#3-predictive-labour-forecasting--alerts)
    - [4. BCEA Labour Law Compliance](#4-bcea-labour-law-compliance)
    - [5. Payroll Export Engine](#5-payroll-export-engine)
    - [6. Safety Ops (HSE)](#6-safety-ops-hse)
    - [7. Support Center \& Customer Success](#7-support-center--customer-success)
    - [8. School Operations, Fleet \& Education Connect](#8-school-operations-fleet--education-connect)
  - [Project Structure](#project-structure)
  - [Getting Started](#getting-started)
    - [Prerequisites](#prerequisites)
    - [Installation](#installation)
    - [Development](#development)
    - [Testing](#testing)
    - [Building \& Deploying](#building--deploying)
    - [Docker Development](#docker-development)
  - [API Route Tiers \& Edge Functions](#api-route-tiers--edge-functions)
    - [1. Public Endpoints (Pre-Auth / Intake)](#1-public-endpoints-pre-auth--intake)
    - [2. Identity Provider Webhook](#2-identity-provider-webhook)
    - [3. Authenticated Session Tier](#3-authenticated-session-tier)
    - [4. Operational Feature Routes](#4-operational-feature-routes)
    - [5. Supabase Edge Functions (Deno 2)](#5-supabase-edge-functions-deno-2)
  - [Multi-Tenant Data \& Security](#multi-tenant-data--security)
  - [Billing \& Plans](#billing--plans)
  - [South African Regulatory Compliance](#south-african-regulatory-compliance)

---

## Overview

EasyOps is a complete, enterprise-grade multi-tenant workforce operations platform built specifically for the South African market. It unifies digital time-and-attendance logging, automated shift rostering, predictive AI-assisted labour forecasting, health and safety checklists, payroll exports, and statutory BCEA/LRA compliance auditing into a single intuitive system.

The platform serves organizations scaling from single-site SMEs to large distributed enterprises with tens of thousands of workforce members.

---

## Tech Stack

| Layer                     | Technology                                                                                                                     | Details                                                                                                                                 |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| **Frontend Framework**    | [React 19](https://react.dev) + [Vite 8](https://vitejs.dev)                                                                   | High-performance SPA with client-side routing via React Router v7                                                                       |
| **Language**              | [TypeScript 6](https://www.typescriptlang.org/)                                                                                | Strict type-safety across frontend client, backend server, and Cloudflare Worker entry point                                            |
| **Styling & UI**          | [Tailwind CSS v4](https://tailwindcss.com) + [shadcn/ui](https://ui.shadcn.com)                                                | Modern styling with `@tailwindcss/vite`, `tw-animate-css`, and `@base-ui/react` primitives                                              |
| **State & Data Fetching** | [TanStack React Query v5](https://tanstack.com/query)                                                                          | Client-side cache synchronization, automatic refetching, and optimistic mutations                                                       |
| **Icons & Animations**    | [Lucide React](https://lucide.dev) + [Framer Motion](https://www.framer.com/motion/)                                           | Consistent iconography and smooth micro-interactions                                                                                    |
| **Backend API & Runtime** | [Express 5](https://expressjs.com) on [Cloudflare Workers](https://workers.cloudflare.com/) / [Node.js 26](https://nodejs.org) | Express 5 REST API hosted on Cloudflare Workers (`cloudflare:node` `httpServerHandler` + `ASSETS` SPA binding) or standalone Node 24/26 |
| **Edge Functions**        | [Supabase Edge Functions](https://supabase.com/docs/guides/functions) (Deno 2)                                                 | Serverless Deno workers for forecasting, payroll exports, SLA ticket stamping, MIS sync, and fleet telematics                           |
| **Authentication & IAM**  | [Auth0 by Okta](https://auth0.com)                                                                                             | Universal Login, OIDC sessions (`express-openid-connect`), Google OAuth2, Passwordless SMS, account linking, and Auth0 Actions          |
| **Database & Tenancy**    | [Supabase](https://supabase.com) (PostgreSQL 17)                                                                               | Row-Level Security (RLS), composite primary keys, triggers, and PostgREST access                                                        |
| **Payments & Billing**    | [Paystack](https://paystack.com)                                                                                               | Recurring subscriptions in ZAR, hosted card authorization, and HMAC-SHA512 webhooks                                                     |
| **Telephony & SMS**       | [Amazon SNS](https://aws.amazon.com/sns/)                                                                                      | Dual integration: Auth0 Custom Phone Provider for MFA/signup OTP + app-level SMS invites                                                |
| **Email Delivery**        | [Resend](https://resend.com)                                                                                                   | Transactional Auth0 emails (`custom-email-provider` Action) and sales demo request delivery                                             |

---

## Architecture & Key Highlights

- **Multi-Tenant Logical Isolation:** Tenant boundary is strictly enforced at the database layer via `auth0_org_id` and composite primary keys `PRIMARY KEY (auth0_org_id, id)` across tenant tables. Supabase Row-Level Security (RLS) filters queries based on the authenticated session's `auth0.current_org_id()` and `auth0.current_user_id()`. Express routes enforce `req.orgId` scoping (verified by `npm run test:tenant-isolation`).
- **Cloudflare Workers + Express Hybrid:** `worker/index.ts` boots the Express 5 app inside Cloudflare Workers using `httpServerHandler` from `cloudflare:node` (`nodejs_compat`), hydrating `process.env` from Worker bindings while Wrangler serves the built `./dist` SPA via `ASSETS` (`not_found_handling: "single-page-application"`, `run_worker_first` for `/auth/login`, `/auth/callback`, `/auth/logout`, `/api/health`).
- **Hybrid Auth & Token Minting:** Browser sessions use secure, HTTP-only rolling OIDC cookies (`express-openid-connect`). Auth0's `post-login.js` Action mints an HS256 `supabase_jwt` claim onto the ID token; `/api/supabase-token` returns that claim (or mints a fresh HS256 JWT using `SUPABASE_JWT_SECRET`) whenever the frontend needs direct RLS-scoped PostgREST or Supabase Edge Function access via `DatabaseContext`.
- **Multi-Method Identity & Account Linking:** Supports custom database credentials (email or E.164 `+27...` phone numbers), **Google OAuth2 (`google-oauth2`)**, and **Passwordless SMS (`sms`)** login. `auth0/actions/account-linking.js` links verified Google logins onto existing verified `auth0|<uuid>` accounts so the primary `sub` stays consistent.
- **Role-Based Portals:** Four access tiers (`owner`, `admin`, `manager`, `member`, with `jobRoleToTier()` mapping titles like `supervisor`, `team_lead`, `site_manager`, `fleet_manager` to `manager`) drive dashboard routing, sidebar navigation, and middleware permissions.

---

## Platform Features

### 1. Multi-Method Attendance & Time Tracking

- **QR Code Scanning:** Dynamic, time-expiring site QR codes for rapid mobile clock-in/out.
- **Biometric Verification:** Facial/biometric verification vectors on supported kiosk/mobile devices.
- **WhatsApp Check-In:** Low-friction messaging bot clock-in for field workers.
- **Live Attendance Board:** Real-time visibility of clocked-in staff, active sites, tardiness, and overtime.
- **Geofenced Sites:** GPS radius verification ensuring workers clock in within authorized boundaries.

### 2. Smart Shift Scheduling & Rosters

- Reusable shift templates (`org_shifts`) with configurable grace periods and weekly hours.
- Scheduled dated assignments (`org_roster_shifts`) mapping workers to specific sites, dates, and times.
- Shift variance tracking comparing scheduled rosters directly against actual clock-in attendance records.

### 3. Predictive Labour Forecasting & Alerts

- AI-driven staffing demand prediction over 7-day, 30-day, and 90-day horizons.
- Automated anomaly detection flagging staffing shortages, understaffed shifts, and employee burnout risks.
- Department- and site-specific labour requirement modeling.

### 4. BCEA Labour Law Compliance

- Continuous compliance monitoring against South Africa’s **Basic Conditions of Employment Act (BCEA)**.
- Overtime caps enforcement (maximum 10 hours/week, 1.5× rate calculation).
- Mandatory statutory meal interval deductions.
- Statutory leave balance ledgers (Annual, Sick, Family Responsibility, Maternity, Study).
- Immutable system audit logs recording operational changes for Department of Employment audits.

### 5. Payroll Export Engine

- Automated payroll export runs calculating gross pay, PAYE tax brackets, and UIF statutory deductions.
- Export formats ready for direct ingestion into Sage Pastel, Xero, PaySpace, and SARS EMP201 reconciliation reports.

### 6. Safety Ops (HSE)

- Digital safety checklist templates with versioned inspection items.
- Digital sign-offs with recorded signatures and pass/fail thresholds.
- Incident report logging with severity levels and mandatory manager countersignatures.

### 7. Support Center & Customer Success

- Integrated support ticketing with plan-tiered SLA response/resolution deadlines stamped by `supabase/functions/support-ticket`, categorized queues, and internal notes.
- Dedicated Customer Success Manager (CSM) assignment for Enterprise tier organizations.

### 8. School Operations, Fleet & Education Connect

- **Campus Zones & Role-Gated Geofencing:** Configurable school campus zones (`school_campus_zones`) supporting circular radii (50–500 m) and multi-point polygon coordinates, plus per-role zone access (`school_campus_zone_role_access`) enforced during check-in in `POST /api/org-attendance`.
- **School Fleet & Driver Compliance (`/app/school-fleet`):** Vehicle registry (`school_vehicles`) with license disc and roadworthy expiry tracking, driver profiles (`school_driver_profiles`) with PrDP and child-protection clearance tracking, 10-point pre-trip safety inspections (`vehicle_inspections`) submitted via `vehicle-inspection-submit` with SHA-256 signature digests, and trip logs (`vehicle_trips`).
- **Live Telematics Ingestion:** HMAC-SHA256-authenticated `telematics-webhook` Edge Function supporting Cartrack, Netstar, Tracker, and MiX Telematics position/speed updates and campus-gate arrival detection.
- **Education Connect (`/app/education-connect`):** Encrypted MIS integration configuration (`school_mis_integrations`, `school_mis_integration_secrets`, `school_sync_logs`) managed via `edadmin-sync`, supporting Ed-admin attendance CSV export and generic direct-API CSV delivery alongside provider connection testing (Ed-admin, d6 Plus, ADAM, Tes Engage, Edupac, MyEncore, Custom SFTP).
- **Public Schools Landing & ROI Estimator (`/schools`):** Dedicated SA schools marketing overview and interactive ROI calculator (`SchoolsRoiCalculator.tsx`).

---

## Project Structure

```text
easy-ops/
├── api/
│   └── index.ts                 # Vercel serverless entry point exporting Express app
├── auth0/
│   ├── actions/                 # Auth0 Flow Actions
│   │   ├── account-linking.js         # Links verified Google OAuth2 logins to auth0|<uuid> users
│   │   ├── custom-email-provider.js   # Resend transactional email provider
│   │   ├── custom-phone-provider.js   # Amazon SNS SMS OTP provider
│   │   ├── post-login.js              # Syncs user, stamps claims, mints supabase_jwt
│   │   ├── post-user-registration.js  # Sets default app_metadata & syncs new users
│   │   └── pre-user-registration.js   # Enforces invite/org context on interactive signup
│   ├── database-scripts/        # Custom Database Connection scripts
│   │   ├── change-password.js
│   │   ├── create.js
│   │   ├── delete.js
│   │   ├── get-user.js
│   │   ├── login.js
│   │   └── verify.js
│   └── email-templates/         # Auth0 Liquid HTML templates & apply.mjs uploader
├── docs/                        # Technical architecture & compliance specifications
│   ├── data-flow-diagram.md     # Full sequence diagrams, ERDs, and API-to-DB join maps
│   ├── EasyOps_Billing_Plan_Model.md # Paystack billing formula, limits, and webhooks
│   ├── easyops_compliance_suite.md   # POPIA, BCEA, CPA, ECTA, and Cybercrimes legal suite
│   ├── sns-phone-integration.md # Amazon SNS setup for OTP and SMS invitations
│   ├── auth0-metadata-checklist.txt
│   └── permissions.txt
├── server/                      # Express 5 backend API
│   ├── app.ts                   # Express server definition, middleware, and route mounting
│   ├── index.ts                 # Local development and container entry point (Port 3000)
│   ├── lib/                     # Server-side business logic & client singletons
│   │   ├── auth-middleware.ts   # requireAuth, requireOrg, requireRole, requirePermission, requireOperationalAccess
│   │   ├── auth.ts              # JWKS JWT verification and claim extraction
│   │   ├── auth0-admin.ts       # Auth0 Management API client
│   │   ├── database.ts          # Postgres pool helper
│   │   ├── error-handler.ts     # Global 404 and error handlers
│   │   ├── org-members.ts       # Active organization membership lookup
│   │   ├── paystack.ts          # Paystack API client
│   │   ├── permissions.ts       # Granular permission sets per AccessRole
│   │   ├── phone.ts             # E.164 phone validation
│   │   ├── rbac.ts              # AccessRole hierarchy (owner, admin, manager, member)
│   │   ├── sns.ts               # Amazon SNS SMS client
│   │   └── supabase-admin.ts    # Supabase service_role client
│   ├── routes/                  # Modular route controllers
│   │   ├── auth-sync.ts         # Identity sync webhook from Auth0
│   │   ├── billing.ts           # Paystack checkout, subscriptions, and webhooks
│   │   ├── compliance.ts        # BCEA compliance audit checks and rules config
│   │   ├── demo-request.ts      # Demo lead intake (Resend email delivery)
│   │   ├── invitations.ts       # Email & SMS invitations + public /accept-invite/:token lookup
│   │   ├── labour-forecasting.ts# Forecast read/generate proxy, accuracy, and alerts
│   │   ├── onboarding.ts        # Organization setup completion RPC (/api/onboarding/complete)
│   │   ├── org-attendance.ts    # Attendance records & geofenced/campus-zone check-ins
│   │   ├── org-departments.ts   # Department hierarchy management
│   │   ├── org-leave.ts         # Leave balances and updates
│   │   ├── org-lookup.ts        # Slug and email organization lookup
│   │   ├── org-members.ts       # Member directory, roles, assignments, and removal
│   │   ├── org-roles.ts         # Custom job roles & base permission assignment
│   │   ├── org-roster-shifts.ts # Scheduled roster shift assignments
│   │   ├── org-shifts.ts        # Shift templates
│   │   ├── org-sites.ts         # Sites, locations, and geofence coordinates
│   │   ├── organizations.ts     # Org creation and metadata
│   │   ├── payroll-export.ts    # Payroll export proxy & run history
│   │   ├── safety.ts            # Safety templates, responses, and incident reports
│   │   ├── session.ts           # Current authenticated OIDC session state
│   │   ├── subscriptions.ts     # Subscription metadata read
│   │   ├── supabase-token.ts    # Returns or mints scoped Supabase PostgREST JWTs
│   │   ├── support.ts           # Support tickets, messages, and CSM assignment
│   │   ├── user-credentials.ts  # Credential status management
│   │   └── userinfo.ts          # Full profile, avatar upload, and organization resolution
│   ├── scripts/                 # Utility scripts (SQL executor, type generator)
│   ├── tests/                   # Automated tests (org-attendance tenant isolation)
│   └── types/                   # Backend TypeScript declarations & Supabase DB types
├── src/                         # React 19 frontend application
│   ├── components/              # Shared UI components and layout blocks
│   │   ├── AppHeader.tsx        # Workspace header bar
│   │   ├── AppLayout.tsx        # Authenticated application shell
│   │   ├── AppSidebar.tsx       # Dynamic navigation sidebar with role gating
│   │   ├── DemoModal.tsx        # Interactive demo request dialog
│   │   ├── PricingSection.tsx   # Tiered pricing plans
│   │   ├── ProtectedRoute.tsx   # Client-side authentication and role guard
│   │   ├── RouteSeo.tsx         # Route-level SEO metadata
│   │   ├── TopNavBar.tsx        # Public marketing navbar
│   │   ├── employees/           # Employee management modals and forms
│   │   ├── onboarding/          # Step-by-step company onboarding wizard
│   │   ├── schools/             # CampusZones and SchoolsRoiCalculator
│   │   └── ui/                  # Reusable shadcn/ui components
│   ├── contexts/                # React context providers
│   │   ├── AuthContext.tsx      # Current user session, role, and Auth0 login/logout
│   │   └── DatabaseContext.tsx  # Typed, RLS-scoped Supabase client
│   ├── hooks/                   # Custom business hooks (useOrgApi, useOrgData, useForecasting, etc.)
│   ├── lib/                     # Client helpers (feature-flags, permissions, schoolsRoi, supabase-client)
│   ├── pages/                   # Application views and public marketing pages
│   │   ├── Index.tsx            # Marketing landing page
│   │   ├── Schools.tsx          # Public SA Schools landing & ROI estimator
│   │   ├── SchoolFleet.tsx      # School fleet, driver compliance, inspections, trips
│   │   ├── EducationConnect.tsx # School MIS integrations & CSV exports
│   │   ├── LoginPage.tsx        # Auth0 redirection trigger
│   │   ├── Register.tsx         # Organization registration & plan selection
│   │   ├── Onboarding.tsx       # Initial organization setup
│   │   ├── InviteAccept.tsx     # Resolves SMS invitation tokens
│   │   ├── CheckIn.tsx          # Worker clock-in terminal
│   │   ├── dashboard/           # Role-specific dashboards (Admin, Manager, Supervisor, Employee)
│   │   ├── workspace/           # General settings, Members, and Paystack Billing
│   │   └── settings/            # User profile, attendance rules, and security
│   └── styles/                  # Custom CSS stylesheets
├── supabase/                    # Supabase database config, Edge Functions & migrations
│   ├── config.toml              # Local Supabase & Edge Function JWT configuration
│   ├── functions/               # Deno 2 Edge Functions
│   │   ├── _shared/             # Auth0 verifier, CORS, forecast-model, school-ops helpers
│   │   ├── edadmin-sync/        # MIS config, connection test & Ed-admin/CSV export
│   │   ├── forecast-accuracy/   # Walk-forward forecast accuracy backtest
│   │   ├── labour-forecast/     # Statistical + optional AI demand forecasting
│   │   ├── payroll-export/      # SA PAYE/UIF payroll register & Sage/Xero/PaySpace/EMP201 CSVs
│   │   ├── support-ticket/      # Plan-based SLA ticket creation
│   │   ├── telematics-webhook/  # HMAC-SHA256 vehicle telematics ingestion
│   │   ├── vehicle-inspection-submit/ # Pre-trip inspection & trip creation
│   │   └── school-operations.md # School functions secrets & integration guide
│   └── migrations/              # Incremental SQL migrations
├── worker/
│   ├── index.ts                 # Cloudflare Workers entry point wrapping Express via cloudflare:node
│   └── cloudflare-node.d.ts     # Type definitions for cloudflare:node
├── wrangler.jsonc               # Cloudflare Workers & static ASSETS configuration
├── vercel.json                  # Vercel SPA rewrite & caching configuration
├── docker-compose.yml           # Multi-container local orchestration
├── Dockerfile                   # Multi-stage production container build (Node 24)
├── Dockerfile.dev               # Fast-reload development container build
├── package.json                 # Project dependencies and workspace scripts
└── vite.config.ts               # Vite build configuration with Tailwind CSS plugin
```

---

## Getting Started

### Prerequisites

- **Node.js 24+** (26+ recommended for local server/types)
- **npm 11+**
- **Wrangler / Cloudflare account** (for Cloudflare Workers local emulation and production deployment)
- **Docker & Docker Compose** (optional, for containerized development)
- An active **Auth0** tenant
- A **Supabase** project (local CLI or hosted PostgreSQL + Edge Functions)
- **Paystack** test credentials (for billing workflows)
- **Amazon Web Services (AWS)** account with SNS access (for SMS verification and invites)
- **Resend** API key (for Auth0 transactional email and demo request delivery)

### Installation

Clone the repository and install all dependencies:

```bash
git clone https://github.com/SBMConcepts/easy-ops.git
cd easy-ops
npm install
```

### Development

Run the frontend and backend concurrently in separate terminals or with the unified script:

```bash
# Option A: Run frontend and backend concurrently
npm run dev:full

# Option B: Run in separate terminals
# Terminal 1: Vite React SPA (http://localhost:5173)
npm run dev

# Terminal 2: Express API with live tsx watch (http://localhost:3000)
npm run server:dev
```

### Testing

Run the Express tenant-isolation test suite:

```bash
npm run test:tenant-isolation
```

### Building & Deploying

Compile TypeScript, build production bundles, or run/deploy on Cloudflare Workers:

```bash
# Build frontend Vite application (outputs to ./dist)
npm run build

# Build standalone backend Express server (outputs to ./dist/server)
npm run build:server

# Preview the built frontend locally
npm run preview

# Build and emulate locally on Cloudflare Workers (uses .dev.vars + wrangler.jsonc)
npm run worker:dev

# Build and deploy to Cloudflare Workers production (easyops.co.za / www.easyops.co.za)
npm run worker:deploy
```

### Docker Development

You can run the entire platform within isolated Docker containers using Node 24:

```bash
# Start development container with hot-reloading
docker compose up dev

# Build and start the production image
docker compose up prod --build
```

---

## API Route Tiers & Edge Functions

The Express backend organizes routes into strict, predictable security tiers in [server/app.ts](server/app.ts):

### 1. Public Endpoints (Pre-Auth / Intake)

- **Gate:** Open access (no authentication required; webhooks verify cryptographic signatures).
- **Endpoints:** `POST /api/organizations`, `GET /api/org-lookup`, `POST /api/demo-request`, `GET /api`, `GET /api/health`, `GET /api/login` (supports `organization`, `invitation`, `returnTo`, `connection=google-oauth2|sms`), `GET /auth/callback`, `GET|POST /auth/logout`, `GET /api/accept-invite/:token`, `GET|POST /api/billing/webhooks/paystack` (HMAC-SHA512 `x-paystack-signature`).

### 2. Identity Provider Webhook

- **Gate:** Secured via `x-api-key` shared secret header (`AUTH0_SYNC_SECRET`).
- **Endpoints:** `POST /api/auth/sync` (called by Auth0 Post-Login & Post-Registration Actions).

### 3. Authenticated Session Tier

- **Gate:** Valid rolling Auth0 OIDC session (`requireAuth`, `requireOrg`, plus `requireRole('admin')` or `requirePermission(...)` where noted).
- **Endpoints:** `GET /api/session`, `GET|PUT /api/userinfo`, `POST|DELETE /api/userinfo/avatar`, `GET /api/supabase-token`, `GET /api/organizations`, `POST /api/onboarding/complete` (`requireRole('admin')`), `GET /api/subscriptions`, `GET /api/billing/summary`, `POST /api/billing/checkout` (`requireRole('admin')`), `POST /api/billing/verify-checkout` (`requireRole('admin')`), `POST /api/billing/manage-payment` (`requireRole('admin')`), `POST /api/invitations` (`requirePermission('write:invitations')`).

### 4. Operational Feature Routes

- **Gate:** `requireOperationalAccess` (active, `past_due`, or unexpired `trial` entitlement) + `requireAuth` + `requireOrg` + granular RBAC permissions (`requirePermission` / `requireRole`).
- **Endpoints:** `/api/org-sites`, `/api/org-departments`, `/api/org-roles`, `/api/org-shifts`, `/api/org-roster-shifts`, `/api/org-attendance`, `/api/org-leave`, `/api/compliance` & `/api/compliance/config`, `/api/labour-forecasts*` & `/api/labour-alerts*`, `/api/payroll-export/*`, `/api/safety/*`, `/api/support/*`, `/api/user-credentials/*`, `/api/org-members*`.

### 5. Supabase Edge Functions (Deno 2)

- **Express-Proxied Functions (shared secret):** `labour-forecast`, `forecast-accuracy`, `payroll-export`, `support-ticket`.
- **Direct Client-Invoked Functions (Supabase JWT via `DatabaseContext`):** `edadmin-sync`, `vehicle-inspection-submit`.
- **External Webhook (HMAC-SHA256 `X-EasyOps-Signature`, `verify_jwt = false`):** `telematics-webhook` (see [supabase/functions/school-operations.md](supabase/functions/school-operations.md)).

---

## Multi-Tenant Data & Security

1. **Row-Level Security (RLS):** PostgREST and Supabase queries enforce tenancy via `auth0.current_org_id()` and `auth0.current_user_id()`.
2. **Composite Primary Keys:** All tenant tables are keyed as `PRIMARY KEY (auth0_org_id, id)` with standalone `UNIQUE (id)`. This physically prevents accidental cross-tenant data leakage.
3. **Database Identity Synchronization:** A dedicated PostgreSQL trigger `trg_sync_org_members_identity` automatically propagates `full_name`, `first_name`, and `last_name` from `user_credentials` down to `org_members`.
4. **Cache Invalidation & ETag Controls:** The API enforces `Cache-Control: no-store` and disables ETags across JSON routes to guarantee zero cross-tenant browser caching issues on shared terminals.

---

## Billing & Plans

EasyOps operates on a transparent per-employee pricing formula in South African Rand (ZAR), billed via Paystack:

$$\text{Monthly Price} = (\text{Included Employees} \times \text{Per-Employee Rate}) + \text{R49 Base}$$

Annual billing includes **2 months free** (~17% discount).

| Plan           | Included Employees | Monthly (ZAR)    | Annual (ZAR) | Key Included Features                                                                   |
| -------------- | ------------------ | ---------------- | ------------ | --------------------------------------------------------------------------------------- |
| **Free Trial** | Up to 25           | R0               | —            | 14-day free access, QR/manual check-in, 1 site, 3 departments                           |
| **Starter**    | 25                 | **R249**         | R2,490       | 1 site, 3 departments, WhatsApp check-in (500/mo), 12m data retention                   |
| **Growth**     | 50                 | **R699**         | R6,990       | Up to 3 sites, 6 departments, Biometrics, Smart Rosters, 7-day AI forecasts, BCEA audit |
| **Pro**        | 100                | **R1,849**       | R18,490      | Up to 10 sites, 25 departments, 30-day AI forecasts, Payroll Export Pro, Safety Ops     |
| **Enterprise** | 250+               | **Custom (POA)** | Contracted   | Unlimited sites & staff, 90-day AI forecasts, SSO, Dedicated CSM, 2h SLA                |

_For complete billing specifications, overage structures, and webhook event lifecycles, see [docs/EasyOps_Billing_Plan_Model.md](docs/EasyOps_Billing_Plan_Model.md). Note: in the live API and frontend feature-flag configuration (`src/lib/feature-flags.ts`), full Labour Forecasting, Payroll Export Pro, and Safety Ops are currently gated to `pro` and `enterprise` plans._

---

## South African Regulatory Compliance

EasyOps is architected from the ground up to comply with South African legal frameworks:

- **POPIA (Protection of Personal Information Act 4 of 2013):** Clear separation between Customer (Responsible Party), Workforce (Data Subjects), and EasyOps (Operator). Full data sovereignty within South African borders.
- **BCEA (Basic Conditions of Employment Act 75 of 1997):** Automated calculation of statutory overtime thresholds, daily/weekly rest intervals, and mandatory meal deductions.
- **ECTA (Electronic Communications and Transactions Act 25 of 2002):** Full Section 43 statutory provider disclosures, electronic signatures for HSE checklists, and e-commerce compliance.
- **Cybercrimes Act 19 of 2020:** Security event logging, telemetry audits, and anti-tamper mechanisms protecting timesheets and employee data.

_For complete legal disclosures and statutory terms, consult [docs/easyops_compliance_suite.md](docs/easyops_compliance_suite.md)._

---

Built with ❤️ for South Africa 🇿🇦
