# EasyOps Specification & Execution Blueprint: SA Education Suite

## Executive Summary & System Roles

In South African basic and secondary education (IEB independent schools, AdvTech/Curro private networks, and SGB-governed public institutions), the School Management Information System (MIS/SIS), such as **Ed-admin, d6, ADAM, Tes Engage, Edupac, or MyEncore**, serves as the **Academic System of Record** (student records, academic rosters, parent billing, official educator appointments).

**EasyOps** serves as the **Operational Verification & Workforce Engine**:

1. Non-academic and academic frontline staff attendance (support, facilities, security, boarding, kitchen, coaches, teachers).
2. Campus multi-zone geofencing (preventing gate bottlenecks, off-campus sports ground tracking, boarding house night rosters).
3. School bus and shuttle fleet tracking (driver clock-in, PrDP validation, vehicle safety checklists, telematics webhook ingest from Cartrack, Netstar, Tracker, MiX).
4. SGB and BCEA payroll reconciliation (overtime for sports tours, weekend boarding duty, public holiday rates).
5. POPIA and Child Safeguarding compliance (biometric template hashing, visitor/contractor gate audit logs).

---

## 1. High-Level Integration Architecture

```text
┌──────────────────────────────────────────────────────────────────────────┐
│   SCHOOL INFORMATION SYSTEMS (System of Record)                          │
│   Ed-admin | d6 Plus | ADAM | Tes Engage | Edupac | MyEncore             │
└──────────────────────────────────────────────────────────────────────────┘
                                     │ 1. Daily Inbound Staff Directory Sync
                                     │ (REST API / Webhook / SFTP CSV Drop)
                                     ▼
┌──────────────────────────────────────────────────────────────────────────┐
│               EasyOps CORE PLATFORM                                      │
│ ┌────────────────────────────┐ ┌───────────────────────────────────────┐ │
│ │ Education Connect Engine   │ │ Multi-Zone Campus Geofences           │ │
│ │ (Adapter Layer)            │ │ (Main Gate, Boarding, Oval, Sat.)     │ │
│ └────────────────────────────┘ └───────────────────────────────────────┘ │
│                                                                          │
│ ┌────────────────────────────┐ ┌───────────────────────────────────────┐ │
│ │ Fleet & Driver SafeOps     │ │ Frontline Check-In Engine             │ │
│ │ - PrDP Expiry Check        │ │ - Biometric / QR Token                │ │
│ │ - Pre-Trip Inspection      │ │ - Offline PWA Support                 │ │
│ │ - Active Route Status      │ │ - WhatsApp Chatbot Check-In           │ │
│ └────────────────────────────┘ └───────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────────────────────┘
                 │                                   │
                 │ 2. Telemetry Ingest               │ 3. Validated Time Logs
                 ▲                                   ▼
┌──────────────────────────────────┐  ┌────────────────────────────────────┐
│ VEHICLE TELEMATICS PROVIDERS     │  │ SGB / BURSAR PAYROLL & BCEA        │
│ (Cartrack / Netstar / Tracker /  │  │ (Sage / Xero / Edupac CSV / VIP)   │
│ MiX)                             │  │                                    │
└──────────────────────────────────┘  └────────────────────────────────────┘
```

---

## 2. What Needs to Be Added to EasyOps

### 2.1 Database Schema Additions (PostgreSQL / Supabase)

#### Table: `school_campus_zones`

Supports large, non-contiguous school campuses (e.g., main gates, sports pavilion, boarding houses, equestrian centre).

```sql
CREATE TABLE public.school_campus_zones (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    site_id UUID REFERENCES public.sites(id) ON DELETE CASCADE,
    zone_name TEXT NOT NULL, -- e.g. 'Main Gate Security', 'Founders Boarding House'
    zone_type TEXT NOT NULL DEFAULT 'perimeter' CHECK (zone_type IN ('perimeter', 'gate', 'boarding_house', 'sports_field', 'satellite_campus')),
    center_lat DOUBLE PRECISION NOT NULL,
    center_lng DOUBLE PRECISION NOT NULL,
    radius_meters NUMERIC NOT NULL DEFAULT 150,
    polygon_coordinates JSONB, -- GeoJSON array of [lat, lng] for irregular perimeters
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);
```

#### Table: `school_vehicles`

School-owned or contracted minibuses, coach buses, and maintenance bakkies.

```sql
CREATE TABLE public.school_vehicles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    registration_number TEXT NOT NULL, -- e.g. 'CA 123-456' or 'ZN 4489'
    fleet_number TEXT, -- e.g. 'BUS-04'
    make_model TEXT NOT NULL, -- e.g. 'Toyota Quantum 14-Seater'
    passenger_capacity INTEGER NOT NULL DEFAULT 14,
    telematics_provider TEXT CHECK (telematics_provider IN ('cartrack', 'netstar', 'tracker', 'mix_telematics', 'manual', 'other')),
    telematics_unit_id TEXT, -- Device IMEI or tracker vehicle ID
    license_disc_expiry DATE NOT NULL,
    roadworthy_expiry DATE NOT NULL,
    insurance_policy_number TEXT,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);
```

#### Table: `school_driver_profiles`

Safeguarding and legal driving compliance (PrDP, child protection screening).

```sql
CREATE TABLE public.school_driver_profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    driver_license_number TEXT NOT NULL,
    license_codes TEXT[] NOT NULL DEFAULT ARRAY['C1'], -- B, EB, C1, EC
    prdp_number TEXT NOT NULL,
    prdp_expiry DATE NOT NULL, -- South African PrDP must be renewed every two years
    child_protection_clearance_date DATE, -- National Child Protection Register (NCPR) clearance
    last_breathalyzer_pass TIMESTAMPTZ,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'expired_prdp', 'suspended', 'off_duty')),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);
```

#### Tables: `vehicle_inspections` and `vehicle_trips`

Live trip tracking and SA Road Traffic Act safety inspections prior to carrying learners.

```sql
CREATE TABLE public.vehicle_inspections (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vehicle_id UUID NOT NULL REFERENCES public.school_vehicles(id) ON DELETE CASCADE,
    driver_id UUID NOT NULL REFERENCES public.profiles(id),
    trip_type TEXT NOT NULL CHECK (trip_type IN ('morning_pickup', 'afternoon_dropoff', 'sports_tour', 'maintenance', 'charter')),
    odometer_reading NUMERIC NOT NULL,
    tires_condition BOOLEAN NOT NULL DEFAULT true,
    brakes_functional BOOLEAN NOT NULL DEFAULT true,
    emergency_doors_clear BOOLEAN NOT NULL DEFAULT true,
    seatbelts_intact BOOLEAN NOT NULL DEFAULT true,
    fire_extinguisher_valid BOOLEAN NOT NULL DEFAULT true,
    first_aid_kit_stocked BOOLEAN NOT NULL DEFAULT true,
    driver_signature_url TEXT NOT NULL,
    passed BOOLEAN NOT NULL DEFAULT true,
    rejection_notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE public.vehicle_trips (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vehicle_id UUID NOT NULL REFERENCES public.school_vehicles(id) ON DELETE CASCADE,
    driver_id UUID NOT NULL REFERENCES public.profiles(id),
    inspection_id UUID REFERENCES public.vehicle_inspections(id),
    trip_name TEXT NOT NULL, -- e.g. 'Route 4: Durban North to Campus'
    start_time TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    end_time TIMESTAMPTZ,
    start_lat DOUBLE PRECISION,
    start_lng DOUBLE PRECISION,
    end_lat DOUBLE PRECISION,
    end_lng DOUBLE PRECISION,
    learners_onboard_count INTEGER DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'completed', 'delayed', 'incident'))
);
```

#### Table: `school_mis_integrations`

Stores per-school connector configurations for Ed-admin, d6, ADAM, etc.

```sql
CREATE TABLE public.school_mis_integrations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    provider TEXT NOT NULL CHECK (provider IN ('ed_admin', 'd6_plus', 'adam', 'tes_engage', 'edupac', 'my_encore', 'custom_sftp')),
    connection_mode TEXT NOT NULL DEFAULT 'file_exchange' CHECK (connection_mode IN ('direct_api', 'webhook', 'file_exchange', 'hybrid')),
    api_endpoint TEXT,
    api_key_encrypted TEXT,
    institution_code TEXT, -- e.g. School ID in Ed-admin or ADAM database code
    sftp_host TEXT,
    sftp_username TEXT,
    sync_frequency TEXT NOT NULL DEFAULT 'daily' CHECK (sync_frequency IN ('hourly', 'daily', 'twice_daily', 'manual')),
    last_sync_at TIMESTAMPTZ,
    sync_status TEXT NOT NULL DEFAULT 'idle' CHECK (sync_status IN ('idle', 'in_progress', 'success', 'failed')),
    last_error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);
```

---

## 3. School MIS Integration Specifications

### 3.1 Ed-admin Integration Strategy

- **System characteristics:** Dominant in independent South African private schools. Ed-admin holds official academic master rosters, staff HR records, and leave registers.
- **API availability:** No self-serve public developer portal. Ed-admin operates a managed Web API and SFTP bulk ingest per institution, upon authorisation by the school head or bursar.
- **EasyOps adapter blueprint:**
  - **Inbound staff sync**
    - **Primary mode (API):** Scheduled daily Edge Function `edadmin-staff-sync` queries Ed-admin's REST gateway using the school's Institution Code and Bearer Token (`GET /api/staff/active`).
    - **Fallback mode (SFTP/CSV):** Automated SFTP folder watcher parses Ed-admin standard staff exports (`Staff_Export_DDMMYYYY.csv`).
  - **Outbound attendance feed**
    - EasyOps generates a consolidated daily clock-in/out payload (`POST /api/attendance/staff-batch`, or an automated daily CSV upload to `/inbox/easyops_attendance_YYYYMMDD.csv`).
    - Fields: `StaffNumber`, `Date`, `ClockInTime`, `ClockOutTime`, `GateLocation`, `BCEA_OvertimeHours`, `VerificationMethod` (`QR_GEOFENCE`, `BIOMETRIC_DEVICE`, `SUPERVISOR_SIGN`).
  - **Transport/bus route push**
    - Pre-trip safety inspection approvals and bus departure timestamps are pushed into Ed-admin's transport tracking module notes.

### 3.2 d6 Plus / d6 Connect Integration Strategy

- **System characteristics:** High penetration across state, semi-private, and SGB schools in Gauteng, Western Cape, KZN, and Free State.
- **API availability:** Documented REST API (v2) for authenticated ecosystem partners.
- **EasyOps adapter blueprint:**
  - **Partner handshake:** The school issues an authorised d6 Connect school API token.
  - **Staff roster mirroring:** Daily pull of teaching staff and administrative rosters via `GET https://api.d6.co.za/v2/staff`.
  - **Broadcast and absence alerts:** When support or transport staff fail to clock in 15 minutes before the first morning bell (e.g., 07:15), EasyOps triggers an incident payload to the d6 school emergency notification channel.

### 3.3 ADAM (Advanced Database and Administration Management)

- **System characteristics:** Widely used across top IEB independent schools. Highly customisable, relational, with clean data structures.
- **API availability:** ADAM exposes a school-specific Web API with token-based authentication and a structured batch import engine.
- **EasyOps adapter blueprint:**
  - **School token ingest:** EasyOps registers the school institution token in `school_mis_integrations`.
  - **Automated end-of-day reconciliation:** A daily cron job runs at 18:00 SAST via `adam-sync-worker`, translating biometric/geofence clock-ins into ADAM's staff absence register (distinguishing between Present, School Business, Medical Leave, and Unexcused Absence).

### 3.4 Tes Engage (formerly Double First Engage)

- **System characteristics:** Premium independent schools, Cambridge curriculum schools, and international academies in South Africa.
- **API availability:** Formal RESTful API with OAuth2 and the "Engage API Centre".
- **EasyOps adapter blueprint:**
  - **Real-time two-way webhooks:** Engage fires employee updates to `https://<EasyOps-instance>/functions/v1/engage-webhook`.
  - **Staff absence API:** Real-time push of staff clock-in status to the Engage Staff Register endpoints.

### 3.5 Edupac & MyEncore Integration Strategy

- **System characteristics:** Heavy footprint in SGB, technical, and mid-tier South African schools.
- **Integration pattern:** Standardised file-exchange pipeline (SFTP / Dropbox / S3 bucket drop).
  - **Daily 06:00 SAST:** EasyOps reads `edupac_staff.csv` from secure storage to update active employees.
  - **Daily 17:30 SAST:** EasyOps exports `easyops_edupac_payroll_recon.csv`, formatted to Edupac's payroll import specification (normal hours, night duty, sports tour overtime).

### 3.6 Vehicle Telematics Ingestion (Cartrack, Netstar, Tracker, MiX)

- **Architecture:** Inbound webhook listener `telematics-ingest`.
- **Flow:**
  1. The school bus starts a trip: the driver completes the mandatory 10-point digital inspection in EasyOps and taps "Start Trip".
  2. The telematics device sends GPS breadcrumbs and speed events via the provider webhook.
  3. EasyOps matches the tracker IMEI to `school_vehicles` and calculates:
     - Geofence arrival at school gates.
     - Speed limit adherence around campus zones (strict 20 km/h perimeter enforcement).
     - Idling alerts (saving school diesel costs).

---

## 4. POPIA & South African Labour Law Compliance Checklist

- **Biometric data safeguards (POPIA Section 26, Special Personal Information):** EasyOps never stores raw fingerprint or facial images in the cloud. Only encrypted mathematical hashes (SHA-256 / AES-256) are retained, with the cryptographic salt stored in an environment vault.
- **Child Protection Act & PrDP verification:** Automated notification 30 days before any school bus driver's PrDP or NCPR clearance expires. If expired, EasyOps automatically restricts the driver's allocation to vehicle trips.
- **BCEA basic overtime calculations:**
  - 1.5x the regular rate for hours exceeding 45 hours per week.
  - 2.0x for Sunday and Public Holiday campus shifts (essential for boarding schools with weekend matrons, ground staff, and security guards).

---

## 5. Step-by-Step Executable Prompts for Implementation

To build and establish this on EasyOps, execute the following staged prompts in sequence.

### Prompt Block 1: Database Migrations (Run in Build Mode)

```text
Implement the database migrations for the South African Education & Fleet Management Suite.
Create the following tables with Row Level Security (RLS) enabled and tenant-scoped policies:
1. 'school_campus_zones' (multi-polygon geofences for school grounds, boarding houses, sports fields).
2. 'school_vehicles' (buses, capacity, tracker IMEI, license disc & roadworthy expiry).
3. 'school_driver_profiles' (PrDP numbers, licence codes, child protection clearance, status).
4. 'vehicle_inspections' (pre-trip 10-point safety checklist, odometer, digital signatures).
5. 'vehicle_trips' (trip routes, student count, start/end timestamps, geocoordinates).
6. 'school_mis_integrations' (Ed-admin, d6 Plus, ADAM, Tes Engage, Edupac, MyEncore config).
7. 'school_sync_logs' (timestamp, provider, direction, records_synced, status, error).
Ensure indexes on organization_id, vehicle_id, and provider. Add an enum or check constraint for providers.
```

### Prompt Block 2: Backend Adapters & Edge Functions

```text
Build the Education & MIS Adapter edge functions in Supabase:
1. 'edadmin-sync': Edge function that accepts an organization_id, queries the school_mis_integrations table, and either pulls staff lists or exports daily attendance records matching Ed-admin's format.
2. 'vehicle-inspection-submit': Edge function to validate a driver's PrDP validity, record the digital pre-trip inspection, and lock out trips if tires, brakes, or first aid kits fail.
3. 'telematics-webhook': Edge function to receive webhook telemetry from Cartrack, Netstar, and Tracker, updating current vehicle location and verifying school gate arrival.
Include robust error handling, structured logging, and SAST timezone handling.
```

### Prompt Block 3: School Fleet & Transport Operations UI

```text
Create a dedicated 'School Fleet & Transport Ops' page registered at '/app/school-fleet' inside the authenticated dashboard:
1. Fleet Overview Cards: Active Buses on Route, Drivers on Duty, Expiring PrDP Licences (within 30 days), Inspection Pass Rate.
2. Vehicle Registry Tab: Table of school minibuses/buses with capacity, tracker status, disc expiry badge, and 'Add Vehicle' modal.
3. Driver Compliance Tab: Driver table displaying PrDP status, licence codes, and safeguarding clearance indicators.
4. Pre-Trip Inspection Modal: Digital mobile-friendly form with checkboxes for tires, brakes, emergency exit, seatbelts, fire extinguisher, and digital canvas signature.
5. Live Trip Board: Real-time list of current morning/afternoon bus routes with learner count and timestamps.
Use our deep navy and teal theme with Space Grotesk headings and Plus Jakarta Sans body.
```

### Prompt Block 4: "Education Connect" MIS Settings Hub

```text
Create an 'Education Connect' tab inside Settings or as a standalone integration page at '/app/education-connect':
1. Provider Cards for: Ed-admin, d6 Plus, ADAM, Tes Engage, Edupac, and MyEncore.
2. Configuration Drawer for the selected provider:
   - Connection Mode toggle (Direct API vs. Automated File Exchange / SFTP).
   - API Key / Bearer Token / School Institution Code inputs.
   - Sync Schedule selector (Daily at 06:00 / 18:00 SAST or Manual Trigger).
   - 'Test Connection' and 'Run Manual Sync' actions with toast feedback.
3. Sync Audit Log Table: Shows last sync date, records pushed/pulled, duration, and error report download.
4. Downloadable Spec Sheet link: Allows bursars to download our pre-formatted CSV template matching their system.
```

### Prompt Block 5: Multi-Zone School Campus Geofence Setup

```text
Build a 'Campus Zones' management component in Sites & Departments:
1. Allows school administrators to configure multiple geofences for one institution:
   - Main Entrance Gate (tight radius for biometric/phone tap).
   - Sports Grounds / Pavilion (wide zone for Saturday coaches & groundkeepers).
   - Boarding Houses (night check-in rules).
2. Radius slider (50m - 500m) and polygon coordinate support.
3. Auto-assignment of staff roles to permissible check-in zones (e.g. Grounds Staff permitted at Oval; Boarding Staff permitted at Hostels).
```

---

## 6. Verification & Acceptance Testing Runbook

- **PrDP expiry lockout test:** Set a test driver profile's PrDP expiry date to yesterday. Attempt to initiate a trip, and verify the system blocks trip creation with an alert to the transport manager.
- **Pre-trip inspection fail-safe:** Uncheck "Brakes Functional" on the inspection checklist. Verify the trip status is set to `REJECTED`, dispatch is alerted, and driver clock-in is prevented.
- **Ed-admin mock batch export:** Run `edadmin-sync?action=export_attendance` against seed data, and verify the JSON/CSV output matches Ed-admin's expected column header format: `[StaffCode, FullName, Date, CheckInTime, CheckOutTime, SiteZone, VerificationMethod]`.
- **POPIA audit trail:** Confirm that no plain biometric templates exist in any database column, verifying all entries are encrypted and hashed.
