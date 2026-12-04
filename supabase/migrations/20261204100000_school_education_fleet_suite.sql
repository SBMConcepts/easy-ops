CREATE TABLE public.school_campus_zones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth0_org_id text NOT NULL,
  site_id uuid,
  zone_name text NOT NULL CHECK (length(btrim(zone_name)) > 0),
  zone_type text NOT NULL DEFAULT 'perimeter'
    CHECK (zone_type IN ('perimeter', 'gate', 'boarding_house', 'sports_field', 'satellite_campus')),
  center_lat double precision NOT NULL CHECK (center_lat BETWEEN -90 AND 90),
  center_lng double precision NOT NULL CHECK (center_lng BETWEEN -180 AND 180),
  radius_meters numeric(8, 2) NOT NULL DEFAULT 150 CHECK (radius_meters BETWEEN 50 AND 500),
  polygon_coordinates jsonb
    CHECK (
      polygon_coordinates IS NULL
      OR (
        jsonb_typeof(polygon_coordinates) = 'array'
        AND jsonb_array_length(polygon_coordinates) >= 4
      )
    ),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT school_campus_zones_org_fkey
    FOREIGN KEY (auth0_org_id) REFERENCES public.organizations (auth0_org_id) ON DELETE CASCADE,
  CONSTRAINT school_campus_zones_site_fkey
    FOREIGN KEY (site_id, auth0_org_id)
    REFERENCES public.org_sites (id, auth0_org_id) ON DELETE CASCADE,
  CONSTRAINT school_campus_zones_id_org_key UNIQUE (id, auth0_org_id),
  CONSTRAINT school_campus_zones_name_key UNIQUE (auth0_org_id, zone_name)
);

ALTER TABLE public.org_attendance
  ADD COLUMN school_campus_zone_id uuid,
  ADD CONSTRAINT org_attendance_school_campus_zone_fkey
    FOREIGN KEY (school_campus_zone_id, auth0_org_id)
    REFERENCES public.school_campus_zones (id, auth0_org_id)
    ON DELETE SET NULL (school_campus_zone_id);

CREATE TABLE public.school_vehicles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth0_org_id text NOT NULL,
  registration_number text NOT NULL CHECK (length(btrim(registration_number)) > 0),
  fleet_number text,
  make_model text NOT NULL CHECK (length(btrim(make_model)) > 0),
  passenger_capacity integer NOT NULL DEFAULT 14 CHECK (passenger_capacity BETWEEN 1 AND 100),
  telematics_provider text
    CHECK (telematics_provider IS NULL OR telematics_provider IN (
      'cartrack', 'netstar', 'tracker', 'mix_telematics', 'manual', 'other'
    )),
  telematics_unit_id text,
  license_disc_expiry date NOT NULL,
  roadworthy_expiry date NOT NULL,
  insurance_policy_number text,
  is_active boolean NOT NULL DEFAULT true,
  current_latitude double precision CHECK (current_latitude BETWEEN -90 AND 90),
  current_longitude double precision CHECK (current_longitude BETWEEN -180 AND 180),
  current_speed_kmh numeric(6, 2) CHECK (current_speed_kmh BETWEEN 0 AND 400),
  last_telematics_at timestamptz,
  last_gate_arrival_at timestamptz,
  last_speed_alert_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT school_vehicles_org_fkey
    FOREIGN KEY (auth0_org_id) REFERENCES public.organizations (auth0_org_id) ON DELETE CASCADE,
  CONSTRAINT school_vehicles_id_org_key UNIQUE (id, auth0_org_id),
  CONSTRAINT school_vehicles_registration_key UNIQUE (auth0_org_id, registration_number),
  CONSTRAINT school_vehicles_tracker_key
    UNIQUE (auth0_org_id, telematics_provider, telematics_unit_id),
  CONSTRAINT school_vehicles_location_pair_chk
    CHECK ((current_latitude IS NULL) = (current_longitude IS NULL))
);

CREATE TABLE public.school_driver_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth0_org_id text NOT NULL,
  auth0_user_id text NOT NULL,
  driver_license_number text NOT NULL CHECK (length(btrim(driver_license_number)) > 0),
  license_codes text[] NOT NULL DEFAULT ARRAY['C1']::text[]
    CHECK (cardinality(license_codes) > 0),
  prdp_number text NOT NULL CHECK (length(btrim(prdp_number)) > 0),
  prdp_expiry date NOT NULL,
  child_protection_clearance_date date,
  child_protection_clearance_expires_at date,
  last_breathalyzer_pass timestamptz,
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'expired_prdp', 'suspended', 'off_duty')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT school_driver_profiles_org_fkey
    FOREIGN KEY (auth0_org_id) REFERENCES public.organizations (auth0_org_id) ON DELETE CASCADE,
  CONSTRAINT school_driver_profiles_member_fkey
    FOREIGN KEY (auth0_user_id, auth0_org_id)
    REFERENCES public.org_members (auth0_user_id, auth0_org_id) ON DELETE CASCADE,
  CONSTRAINT school_driver_profiles_id_org_key UNIQUE (id, auth0_org_id),
  CONSTRAINT school_driver_profiles_member_key UNIQUE (auth0_org_id, auth0_user_id),
  CONSTRAINT school_driver_profiles_prdp_key UNIQUE (auth0_org_id, prdp_number)
);

CREATE TABLE public.vehicle_inspections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth0_org_id text NOT NULL,
  vehicle_id uuid NOT NULL,
  driver_user_id text NOT NULL,
  trip_type text NOT NULL
    CHECK (trip_type IN ('morning_pickup', 'afternoon_dropoff', 'sports_tour', 'maintenance', 'charter')),
  trip_name text NOT NULL CHECK (length(btrim(trip_name)) > 0),
  odometer_reading numeric(12, 1) NOT NULL CHECK (odometer_reading >= 0),
  tires_condition boolean NOT NULL,
  brakes_functional boolean NOT NULL,
  emergency_doors_clear boolean NOT NULL,
  seatbelts_intact boolean NOT NULL,
  fire_extinguisher_valid boolean NOT NULL,
  first_aid_kit_stocked boolean NOT NULL,
  horn_functional boolean NOT NULL,
  lights_functional boolean NOT NULL,
  mirrors_intact boolean NOT NULL,
  no_fluid_leaks boolean NOT NULL,
  driver_signature_sha256 text NOT NULL
    CHECK (driver_signature_sha256 ~ '^[0-9a-f]{64}$'),
  passed boolean NOT NULL,
  rejection_notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT vehicle_inspections_org_fkey
    FOREIGN KEY (auth0_org_id) REFERENCES public.organizations (auth0_org_id) ON DELETE CASCADE,
  CONSTRAINT vehicle_inspections_vehicle_fkey
    FOREIGN KEY (vehicle_id, auth0_org_id)
    REFERENCES public.school_vehicles (id, auth0_org_id) ON DELETE CASCADE,
  CONSTRAINT vehicle_inspections_driver_fkey
    FOREIGN KEY (driver_user_id, auth0_org_id)
    REFERENCES public.org_members (auth0_user_id, auth0_org_id) ON DELETE CASCADE,
  CONSTRAINT vehicle_inspections_id_org_key UNIQUE (id, auth0_org_id),
  CONSTRAINT vehicle_inspections_passed_check CHECK (
    passed = (
      tires_condition AND brakes_functional AND emergency_doors_clear
      AND seatbelts_intact AND fire_extinguisher_valid AND first_aid_kit_stocked
      AND horn_functional AND lights_functional AND mirrors_intact AND no_fluid_leaks
    )
  )
);

CREATE TABLE public.vehicle_trips (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth0_org_id text NOT NULL,
  vehicle_id uuid NOT NULL,
  driver_user_id text NOT NULL,
  inspection_id uuid,
  trip_name text NOT NULL CHECK (length(btrim(trip_name)) > 0),
  start_time timestamptz,
  end_time timestamptz,
  start_lat double precision CHECK (start_lat BETWEEN -90 AND 90),
  start_lng double precision CHECK (start_lng BETWEEN -180 AND 180),
  end_lat double precision CHECK (end_lat BETWEEN -90 AND 90),
  end_lng double precision CHECK (end_lng BETWEEN -180 AND 180),
  learners_onboard_count integer NOT NULL DEFAULT 0 CHECK (learners_onboard_count >= 0),
  status text NOT NULL DEFAULT 'in_progress'
    CHECK (status IN ('in_progress', 'completed', 'delayed', 'incident', 'rejected')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT vehicle_trips_org_fkey
    FOREIGN KEY (auth0_org_id) REFERENCES public.organizations (auth0_org_id) ON DELETE CASCADE,
  CONSTRAINT vehicle_trips_vehicle_fkey
    FOREIGN KEY (vehicle_id, auth0_org_id)
    REFERENCES public.school_vehicles (id, auth0_org_id) ON DELETE CASCADE,
  CONSTRAINT vehicle_trips_driver_fkey
    FOREIGN KEY (driver_user_id, auth0_org_id)
    REFERENCES public.org_members (auth0_user_id, auth0_org_id) ON DELETE CASCADE,
  CONSTRAINT vehicle_trips_inspection_fkey
    FOREIGN KEY (inspection_id, auth0_org_id)
    REFERENCES public.vehicle_inspections (id, auth0_org_id) ON DELETE RESTRICT,
  CONSTRAINT vehicle_trips_id_org_key UNIQUE (id, auth0_org_id),
  CONSTRAINT vehicle_trips_time_chk CHECK (
    (start_time IS NULL OR end_time IS NULL OR end_time >= start_time)
    AND (status <> 'in_progress' OR start_time IS NOT NULL)
    AND (status <> 'rejected' OR start_time IS NULL)
  ),
  CONSTRAINT vehicle_trips_location_pair_chk CHECK (
    ((start_lat IS NULL) = (start_lng IS NULL))
    AND ((end_lat IS NULL) = (end_lng IS NULL))
  )
);

CREATE TABLE public.school_mis_integrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth0_org_id text NOT NULL,
  provider text NOT NULL
    CHECK (provider IN ('ed_admin', 'd6_plus', 'adam', 'tes_engage', 'edupac', 'my_encore', 'custom_sftp')),
  connection_mode text NOT NULL DEFAULT 'file_exchange'
    CHECK (connection_mode IN ('direct_api', 'webhook', 'file_exchange', 'hybrid')),
  api_endpoint text,
  institution_code text,
  sftp_host text,
  sftp_username text,
  sync_frequency text NOT NULL DEFAULT 'daily'
    CHECK (sync_frequency IN ('hourly', 'daily', 'twice_daily', 'manual')),
  last_sync_at timestamptz,
  sync_status text NOT NULL DEFAULT 'idle'
    CHECK (sync_status IN ('idle', 'in_progress', 'success', 'failed')),
  last_error_message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT school_mis_integrations_org_fkey
    FOREIGN KEY (auth0_org_id) REFERENCES public.organizations (auth0_org_id) ON DELETE CASCADE,
  CONSTRAINT school_mis_integrations_id_org_key UNIQUE (id, auth0_org_id),
  CONSTRAINT school_mis_integrations_provider_key UNIQUE (auth0_org_id, provider)
);

CREATE TABLE public.school_mis_integration_secrets (
  integration_id uuid PRIMARY KEY,
  auth0_org_id text NOT NULL,
  credentials_encrypted text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT school_mis_integration_secrets_integration_fkey
    FOREIGN KEY (integration_id, auth0_org_id)
    REFERENCES public.school_mis_integrations (id, auth0_org_id) ON DELETE CASCADE
);

CREATE TABLE public.school_sync_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth0_org_id text NOT NULL,
  provider text NOT NULL
    CHECK (provider IN ('ed_admin', 'd6_plus', 'adam', 'tes_engage', 'edupac', 'my_encore', 'custom_sftp')),
  direction text NOT NULL CHECK (direction IN ('inbound', 'outbound')),
  records_synced integer NOT NULL DEFAULT 0 CHECK (records_synced >= 0),
  status text NOT NULL CHECK (status IN ('success', 'failed', 'partial')),
  duration_ms integer CHECK (duration_ms IS NULL OR duration_ms >= 0),
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT school_sync_logs_org_fkey
    FOREIGN KEY (auth0_org_id) REFERENCES public.organizations (auth0_org_id) ON DELETE CASCADE
);

CREATE TABLE public.school_campus_zone_role_access (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth0_org_id text NOT NULL,
  zone_id uuid NOT NULL,
  job_role_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT school_campus_zone_role_access_org_fkey
    FOREIGN KEY (auth0_org_id) REFERENCES public.organizations (auth0_org_id) ON DELETE CASCADE,
  CONSTRAINT school_campus_zone_role_access_zone_fkey
    FOREIGN KEY (zone_id, auth0_org_id)
    REFERENCES public.school_campus_zones (id, auth0_org_id) ON DELETE CASCADE,
  CONSTRAINT school_campus_zone_role_access_role_fkey
    FOREIGN KEY (job_role_id, auth0_org_id)
    REFERENCES public.org_roles (id, auth0_org_id) ON DELETE CASCADE,
  CONSTRAINT school_campus_zone_role_access_key UNIQUE (auth0_org_id, zone_id, job_role_id)
);

CREATE INDEX idx_school_campus_zones_org_site
  ON public.school_campus_zones (auth0_org_id, site_id, is_active);
CREATE INDEX idx_org_attendance_campus_zone
  ON public.org_attendance (auth0_org_id, school_campus_zone_id, date);
CREATE INDEX idx_school_vehicles_org_active
  ON public.school_vehicles (auth0_org_id, is_active);
CREATE INDEX idx_school_vehicles_tracker
  ON public.school_vehicles (telematics_provider, telematics_unit_id)
  WHERE telematics_unit_id IS NOT NULL;
CREATE INDEX idx_school_driver_profiles_org_prdp
  ON public.school_driver_profiles (auth0_org_id, prdp_expiry);
CREATE INDEX idx_vehicle_inspections_org_vehicle_created
  ON public.vehicle_inspections (auth0_org_id, vehicle_id, created_at DESC);
CREATE INDEX idx_vehicle_inspections_org_driver_created
  ON public.vehicle_inspections (auth0_org_id, driver_user_id, created_at DESC);
CREATE INDEX idx_vehicle_trips_org_status_start
  ON public.vehicle_trips (auth0_org_id, status, start_time DESC);
CREATE INDEX idx_vehicle_trips_org_vehicle
  ON public.vehicle_trips (auth0_org_id, vehicle_id, start_time DESC);
CREATE INDEX idx_school_mis_integrations_org_provider
  ON public.school_mis_integrations (auth0_org_id, provider);
CREATE INDEX idx_school_sync_logs_org_created
  ON public.school_sync_logs (auth0_org_id, created_at DESC);
CREATE INDEX idx_school_sync_logs_provider
  ON public.school_sync_logs (provider, created_at DESC);
CREATE INDEX idx_school_campus_zone_role_access_org_role
  ON public.school_campus_zone_role_access (auth0_org_id, job_role_id);

ALTER TABLE public.school_campus_zones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.school_vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.school_driver_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicle_inspections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicle_trips ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.school_mis_integrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.school_mis_integration_secrets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.school_sync_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.school_campus_zone_role_access ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.school_campus_zones TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.school_vehicles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.school_driver_profiles TO authenticated;
GRANT SELECT, INSERT ON public.vehicle_inspections TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.vehicle_trips TO authenticated;
GRANT SELECT ON public.school_mis_integrations TO authenticated;
REVOKE ALL ON public.school_mis_integration_secrets FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.school_mis_integration_secrets TO service_role;
GRANT SELECT ON public.school_sync_logs TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.school_campus_zone_role_access TO authenticated;

CREATE POLICY school_campus_zones_select ON public.school_campus_zones
  FOR SELECT TO authenticated
  USING (auth0_org_id = auth0.current_org_id() AND auth0.is_org_member());
CREATE POLICY school_campus_zones_write ON public.school_campus_zones
  FOR ALL TO authenticated
  USING (auth0_org_id = auth0.current_org_id() AND auth0.is_org_manager())
  WITH CHECK (auth0_org_id = auth0.current_org_id() AND auth0.is_org_manager());

CREATE POLICY school_vehicles_select ON public.school_vehicles
  FOR SELECT TO authenticated
  USING (auth0_org_id = auth0.current_org_id() AND auth0.is_org_member());
CREATE POLICY school_vehicles_write ON public.school_vehicles
  FOR ALL TO authenticated
  USING (auth0_org_id = auth0.current_org_id() AND auth0.is_org_manager())
  WITH CHECK (auth0_org_id = auth0.current_org_id() AND auth0.is_org_manager());

CREATE POLICY school_driver_profiles_select ON public.school_driver_profiles
  FOR SELECT TO authenticated
  USING (
    auth0_org_id = auth0.current_org_id()
    AND (
      auth0_user_id = auth0.current_user_id()
      OR auth0.is_org_manager()
    )
  );
CREATE POLICY school_driver_profiles_write ON public.school_driver_profiles
  FOR ALL TO authenticated
  USING (auth0_org_id = auth0.current_org_id() AND auth0.is_org_manager())
  WITH CHECK (auth0_org_id = auth0.current_org_id() AND auth0.is_org_manager());

CREATE POLICY vehicle_inspections_select ON public.vehicle_inspections
  FOR SELECT TO authenticated
  USING (
    auth0_org_id = auth0.current_org_id()
    AND (driver_user_id = auth0.current_user_id() OR auth0.is_org_manager())
  );
CREATE POLICY vehicle_inspections_insert ON public.vehicle_inspections
  FOR INSERT TO authenticated
  WITH CHECK (
    auth0_org_id = auth0.current_org_id()
    AND (driver_user_id = auth0.current_user_id() OR auth0.is_org_manager())
  );

CREATE POLICY vehicle_trips_select ON public.vehicle_trips
  FOR SELECT TO authenticated
  USING (auth0_org_id = auth0.current_org_id() AND auth0.is_org_member());
CREATE POLICY vehicle_trips_insert ON public.vehicle_trips
  FOR INSERT TO authenticated
  WITH CHECK (
    auth0_org_id = auth0.current_org_id()
    AND (driver_user_id = auth0.current_user_id() OR auth0.is_org_manager())
  );
CREATE POLICY vehicle_trips_update ON public.vehicle_trips
  FOR UPDATE TO authenticated
  USING (auth0_org_id = auth0.current_org_id() AND auth0.is_org_manager())
  WITH CHECK (auth0_org_id = auth0.current_org_id() AND auth0.is_org_manager());

CREATE POLICY school_mis_integrations_select ON public.school_mis_integrations
  FOR SELECT TO authenticated
  USING (auth0_org_id = auth0.current_org_id() AND auth0.is_org_manager());

CREATE POLICY school_sync_logs_select ON public.school_sync_logs
  FOR SELECT TO authenticated
  USING (auth0_org_id = auth0.current_org_id() AND auth0.is_org_manager());

CREATE POLICY school_campus_zone_role_access_select ON public.school_campus_zone_role_access
  FOR SELECT TO authenticated
  USING (auth0_org_id = auth0.current_org_id() AND auth0.is_org_member());
CREATE POLICY school_campus_zone_role_access_write ON public.school_campus_zone_role_access
  FOR ALL TO authenticated
  USING (auth0_org_id = auth0.current_org_id() AND auth0.is_org_manager())
  WITH CHECK (auth0_org_id = auth0.current_org_id() AND auth0.is_org_manager());

CREATE TRIGGER trg_school_campus_zones_updated_at
  BEFORE UPDATE ON public.school_campus_zones
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_school_vehicles_updated_at
  BEFORE UPDATE ON public.school_vehicles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_school_driver_profiles_updated_at
  BEFORE UPDATE ON public.school_driver_profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_vehicle_trips_updated_at
  BEFORE UPDATE ON public.vehicle_trips
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_school_mis_integrations_updated_at
  BEFORE UPDATE ON public.school_mis_integrations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_school_mis_integration_secrets_updated_at
  BEFORE UPDATE ON public.school_mis_integration_secrets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
