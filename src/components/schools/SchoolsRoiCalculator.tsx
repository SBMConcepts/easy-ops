import { useState } from 'react'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Slider } from '@/components/ui/slider'
import '@/styles/schools-roi-calculator.css'
import {
  ADMIN_HOURLY_RATE,
  ADMIN_HOURS_PER_STAFF,
  PAYROLL_LEAKAGE_RATE,
  SCHOOL_DAYS_PER_MONTH,
  TRIPS_PER_VEHICLE_PER_DAY,
  estimateSchoolRoi,
  formatRand,
  SchoolRoiInput,
  SchoolRoiEstimate,
} from '@/lib/schoolsRoi'

const SchoolsRoiCalculator = () => {
  const [staff, setStaff] = useState(40)
  const [vehicles, setVehicles] = useState(3)
  const [wage, setWage] = useState(10000)

  const roi = estimateSchoolRoi({
    staffCount: staff,
    averageMonthlySalary: wage,
    vehicleCount: vehicles,
  })

  return (
    <Card className="schools-roi">
      <div className="schools-roi__layout">
        <div className="schools-roi__inputs">
          <div className="schools-roi__field">
            <div className="schools-roi__field-heading">
              <Label htmlFor="roi-staff" className="schools-roi__label">
                Support and operations staff
              </Label>
              <span className="schools-roi__counter" data-testid="roi-staff-value">
                {staff}
              </span>
            </div>
            <Slider
              id="roi-staff"
              aria-label="Support and operations staff"
              min={5}
              max={150}
              step={1}
              className="schools-roi__slider"
              value={[staff]}
              onValueChange={(value) =>
                setStaff(typeof value === 'number' ? value : (value[0] ?? staff))
              }
            />
            <p className="schools-roi__help">
              Grounds, cleaning, maintenance, security, hostel, kitchen, drivers and coaches.
            </p>
          </div>

          <div className="schools-roi__field">
            <div className="schools-roi__field-heading">
              <Label htmlFor="roi-vehicles" className="schools-roi__label">
                School vehicles
              </Label>
              <span className="schools-roi__counter">{vehicles}</span>
            </div>
            <Slider
              id="roi-vehicles"
              aria-label="School vehicles"
              min={0}
              max={20}
              step={1}
              className="schools-roi__slider"
              value={[vehicles]}
              onValueChange={(value) =>
                setVehicles(typeof value === 'number' ? value : (value[0] ?? vehicles))
              }
            />
          </div>

          <div className="schools-roi__field">
            <Label htmlFor="roi-wage" className="schools-roi__label">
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
              className="schools-roi__input"
            />
          </div>
        </div>

        <div className="schools-roi__results geometric-pattern">
          <p className="schools-roi__eyebrow">Estimated each month</p>
          <dl className="schools-roi__metrics">
            <div className="schools-roi__metric">
              <dt className="schools-roi__metric-label">
                Admin time saved ({roi.adminHoursSavedMonthly} hrs)
              </dt>
              <dd className="schools-roi__metric-value" data-testid="roi-admin-saving">
                {formatRand(roi.adminSavingsMonthly)}
              </dd>
            </div>
            <div className="schools-roi__metric">
              <dt className="schools-roi__metric-label">Unverified hours no longer paid</dt>
              <dd className="schools-roi__metric-value" data-testid="roi-leakage">
                {formatRand(roi.payrollLeakageSavingsMonthly)}
              </dd>
            </div>
            <div className="schools-roi__metric">
              <dt className="schools-roi__metric-label">Paper trip checks replaced</dt>
              <dd className="schools-roi__metric-value">{roi.fleetSavingsMonthly}</dd>
            </div>
            <div className="schools-roi__metric">
              <dd className="schools-roi__metric-value" data-testid="roi-plan-cost">
                {roi.paybackMonths === null ? 'Quoted' : `− ${formatRand(roi.netMonthlyBenefit)}`}
              </dd>
            </div>
          </dl>

          <div className="schools-roi__net">
            <p className="schools-roi__eyebrow">
              {roi.netMonthlyBenefit === null ? 'Savings before plan cost' : 'Net monthly benefit'}
            </p>
            <p className="schools-roi__net-value" data-testid="roi-net">
              {formatRand(
                roi.netMonthlyBenefit ??
                  roi.adminHoursSavedMonthly + roi.payrollLeakageSavingsMonthly
              )}
            </p>
          </div>

          <p className="schools-roi__assumption">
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
