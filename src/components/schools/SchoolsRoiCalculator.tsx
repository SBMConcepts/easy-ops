import { useState } from 'react'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Slider } from '@/components/ui/slider'
import {
  ADMIN_HOURLY_RATE,
  ADMIN_HOURS_PER_STAFF,
  PAYROLL_LEAKAGE_RATE,
  SCHOOL_DAYS_PER_MONTH,
  TRIPS_PER_VEHICLE_PER_DAY,
  estimateSchoolRoi,
  formatRand,
} from '@/lib/schoolsRoi'

const SchoolsRoiCalculator = () => {
  const [staff, setStaff] = useState(40)
  const [vehicles, setVehicles] = useState(3)
  const [wage, setWage] = useState(10000)

  const roi = estimateSchoolRoi({ staff, avgMonthlyWage: wage, vehicles })

  return (
    <Card className="rounded-2xl border-border bg-card shadow-card overflow-hidden">
      <div className="grid lg:grid-cols-2">
        <div className="p-6 md:p-10 space-y-8">
          <div>
            <div className="flex items-baseline justify-between mb-3">
              <Label htmlFor="roi-staff" className="text-sm font-semibold text-foreground">
                Support and operations staff
              </Label>
              <span
                className="font-display text-2xl font-bold text-primary"
                data-testid="roi-staff-value"
              >
                {staff}
              </span>
            </div>
            <Slider
              id="roi-staff"
              aria-label="Support and operations staff"
              min={5}
              max={150}
              step={1}
              className="[&>span:first-child]:bg-muted"
              value={[staff]}
              onValueChange={(value) =>
                setStaff(typeof value === 'number' ? value : (value[0] ?? staff))
              }
            />
            <p className="text-xs text-muted-foreground mt-2">
              Grounds, cleaning, maintenance, security, hostel, kitchen, drivers and coaches.
            </p>
          </div>

          <div>
            <div className="flex items-baseline justify-between mb-3">
              <Label htmlFor="roi-vehicles" className="text-sm font-semibold text-foreground">
                School vehicles
              </Label>
              <span className="font-display text-2xl font-bold text-primary">{vehicles}</span>
            </div>
            <Slider
              id="roi-vehicles"
              aria-label="School vehicles"
              min={0}
              max={20}
              step={1}
              className="[&>span:first-child]:bg-muted"
              value={[vehicles]}
              onValueChange={(value) =>
                setVehicles(typeof value === 'number' ? value : (value[0] ?? vehicles))
              }
            />
          </div>

          <div>
            <Label htmlFor="roi-wage" className="text-sm font-semibold text-foreground">
              Average monthly wage per staff member (R)
            </Label>
            <Input
              id="roi-wage"
              type="number"
              inputMode="numeric"
              min={0}
              step={500}
              value={wage}
              onChange={(e) => setWage(Number(e.target.value))}
              className="mt-2 max-w-50"
            />
          </div>
        </div>

        <div className="bg-hero-gradient geometric-pattern p-6 md:p-10 text-primary-foreground">
          <p className="text-xs uppercase tracking-wide text-primary-foreground/70">
            Estimated each month
          </p>
          <dl className="mt-6 space-y-5">
            <div className="flex items-baseline justify-between gap-4 border-b border-primary-foreground/15 pb-4">
              <dt className="text-sm text-primary-foreground/80">
                Admin time saved ({roi.adminHoursSaved} hrs)
              </dt>
              <dd className="font-display text-xl font-bold" data-testid="roi-admin-saving">
                {formatRand(roi.adminSaving)}
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-4 border-b border-primary-foreground/15 pb-4">
              <dt className="text-sm text-primary-foreground/80">
                Unverified hours no longer paid
              </dt>
              <dd className="font-display text-xl font-bold" data-testid="roi-leakage">
                {formatRand(roi.leakageRecovered)}
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-4 border-b border-primary-foreground/15 pb-4">
              <dt className="text-sm text-primary-foreground/80">Paper trip checks replaced</dt>
              <dd className="font-display text-xl font-bold">{roi.tripChecksPerMonth}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-4 border-b border-primary-foreground/15 pb-4">
              <dt className="text-sm text-primary-foreground/80">EazyOps {roi.plan.name} plan</dt>
              <dd className="font-display text-xl font-bold" data-testid="roi-plan-cost">
                {roi.plan.monthlyCost === null ? 'Quoted' : `− ${formatRand(roi.plan.monthlyCost)}`}
              </dd>
            </div>
          </dl>

          <div className="mt-6 rounded-xl bg-primary-foreground/10 border border-primary-foreground/15 p-5">
            <p className="text-xs uppercase tracking-wide text-primary-foreground/70">
              {roi.netMonthlyBenefit === null ? 'Savings before plan cost' : 'Net monthly benefit'}
            </p>
            <p className="font-display text-4xl font-bold mt-1" data-testid="roi-net">
              {formatRand(roi.netMonthlyBenefit ?? roi.adminSaving + roi.leakageRecovered)}
            </p>
          </div>

          <p className="text-xs text-primary-foreground/60 mt-5 leading-relaxed">
            An estimate, not a quote. Assumes {Math.round(ADMIN_HOURS_PER_STAFF * 60)} minutes of
            register and timesheet admin per staff member each month at R{ADMIN_HOURLY_RATE} an
            hour, {PAYROLL_LEAKAGE_RATE * 100}% of payroll lost to unverified hours, and{' '}
            {TRIPS_PER_VEHICLE_PER_DAY} trips per vehicle over {SCHOOL_DAYS_PER_MONTH} school days.
          </p>
        </div>
      </div>
    </Card>
  )
}

export default SchoolsRoiCalculator
