export const ADMIN_HOURLY_RATE = 185 // ZAR / hour fallback assumption
export const ADMIN_HOURS_PER_STAFF = 1.5 // hours / staff / month
export const PAYROLL_LEAKAGE_RATE = 0.015 // 1.5% attendance/shift leakage
export const SCHOOL_DAYS_PER_MONTH = 21
export const TRIPS_PER_VEHICLE_PER_DAY = 2
export const FLEET_FUEL_SAVINGS_RATE = 0.1 // 10% route/idling fuel savings

export interface SchoolRoiInput {
  staffCount: number
  averageMonthlySalary: number
  vehicleCount?: number
  fuelCostPerTrip?: number
  monthlyPlatformCost?: number
}

export interface SchoolRoiEstimate {
  adminHoursSavedMonthly: number
  adminSavingsMonthly: number
  payrollLeakageSavingsMonthly: number
  fleetSavingsMonthly: number
  totalSavingsMonthly: number
  netMonthlyBenefit: number
  annualNetBenefit: number
  paybackMonths: number | null
}

function sanitizeNonNegative(value: number | undefined, fallback = 0): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return fallback
  }
  return value
}

export function estimateSchoolRoi(input: SchoolRoiInput): SchoolRoiEstimate {
  const staffCount = sanitizeNonNegative(input.staffCount)
  const averageMonthlySalary = sanitizeNonNegative(input.averageMonthlySalary)
  const vehicleCount = sanitizeNonNegative(input.vehicleCount)
  const fuelCostPerTrip = sanitizeNonNegative(input.fuelCostPerTrip)
  const monthlyPlatformCost = sanitizeNonNegative(input.monthlyPlatformCost)

  const adminHoursSavedMonthly = staffCount * ADMIN_HOURS_PER_STAFF
  const adminSavingsMonthly = adminHoursSavedMonthly * ADMIN_HOURLY_RATE
  const payrollLeakageSavingsMonthly = staffCount * averageMonthlySalary * PAYROLL_LEAKAGE_RATE
  const fleetSavingsMonthly =
    vehicleCount *
    TRIPS_PER_VEHICLE_PER_DAY *
    SCHOOL_DAYS_PER_MONTH *
    fuelCostPerTrip *
    FLEET_FUEL_SAVINGS_RATE

  const totalSavingsMonthly =
    adminSavingsMonthly + payrollLeakageSavingsMonthly + fleetSavingsMonthly
  const netMonthlyBenefit = totalSavingsMonthly - monthlyPlatformCost
  const annualNetBenefit = netMonthlyBenefit * 12

  const paybackMonths =
    monthlyPlatformCost > 0 && totalSavingsMonthly > 0
      ? monthlyPlatformCost / totalSavingsMonthly
      : null

  return {
    adminHoursSavedMonthly,
    adminSavingsMonthly,
    payrollLeakageSavingsMonthly,
    fleetSavingsMonthly,
    totalSavingsMonthly,
    netMonthlyBenefit,
    annualNetBenefit,
    paybackMonths,
  }
}

export function formatRand(amount: number, maximumFractionDigits = 0): string {
  const safeAmount = Number.isFinite(amount) ? amount : 0
  return new Intl.NumberFormat('en-ZA', {
    style: 'currency',
    currency: 'ZAR',
    maximumFractionDigits,
  }).format(safeAmount)
}
