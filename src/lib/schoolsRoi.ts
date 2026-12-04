// Savings estimate for the schools page. The rates mirror the sample ROI on the
// pricing section (60 admin hours per 200 employees at R150/hr, 3% payroll leakage).
export const ADMIN_HOURS_PER_STAFF = 60 / 200
export const ADMIN_HOURLY_RATE = 150
export const PAYROLL_LEAKAGE_RATE = 0.03
export const TRIPS_PER_VEHICLE_PER_DAY = 2
export const SCHOOL_DAYS_PER_MONTH = 21

const PLAN_BASE_PRICE = 49
const PLANS = [
  { name: 'Starter', maxStaff: 25, perStaff: 8 },
  { name: 'Growth', maxStaff: 50, perStaff: 13 },
  { name: 'Pro', maxStaff: 100, perStaff: 18 },
] as const

export interface PlanFit {
  name: string
  /** Monthly price in rand, or null when the plan is quoted. */
  monthlyCost: number | null
}

export function planForHeadcount(staff: number): PlanFit {
  const plan = PLANS.find((p) => staff <= p.maxStaff)
  if (!plan) return { name: 'Enterprise', monthlyCost: null }
  return { name: plan.name, monthlyCost: plan.maxStaff * plan.perStaff + PLAN_BASE_PRICE }
}

export interface SchoolRoiInput {
  staff: number
  avgMonthlyWage: number
  vehicles: number
}

export interface SchoolRoi {
  adminHoursSaved: number
  adminSaving: number
  leakageRecovered: number
  tripChecksPerMonth: number
  plan: PlanFit
  /** Null when the plan is quoted, because the cost is not known. */
  netMonthlyBenefit: number | null
}

export function estimateSchoolRoi({ staff, avgMonthlyWage, vehicles }: SchoolRoiInput): SchoolRoi {
  const safeStaff = Math.max(0, Math.round(staff) || 0)
  const safeWage = Math.max(0, avgMonthlyWage || 0)
  const safeVehicles = Math.max(0, Math.round(vehicles) || 0)

  const adminHoursSaved = Math.round(safeStaff * ADMIN_HOURS_PER_STAFF)
  const adminSaving = adminHoursSaved * ADMIN_HOURLY_RATE
  const leakageRecovered = Math.round(safeStaff * safeWage * PAYROLL_LEAKAGE_RATE)
  const plan = planForHeadcount(safeStaff)

  return {
    adminHoursSaved,
    adminSaving,
    leakageRecovered,
    tripChecksPerMonth: safeVehicles * TRIPS_PER_VEHICLE_PER_DAY * SCHOOL_DAYS_PER_MONTH,
    plan,
    netMonthlyBenefit:
      plan.monthlyCost === null ? null : adminSaving + leakageRecovered - plan.monthlyCost,
  }
}

export const formatRand = (amount: number) => `R${Math.round(amount).toLocaleString('en-ZA')}`
