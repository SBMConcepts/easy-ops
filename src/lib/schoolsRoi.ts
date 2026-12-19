export interface SchoolRoiInputs {
  staffCount: number
  averageHourlyRateZar: number
  weeklyAdminHoursSpent: number
  overtimeLeakagePercentage: number // 0 - 100
}

export interface SchoolRoiOutputs {
  monthlyAdminCostZar: number
  projectedMonthlySavingsZar: number
  projectedAnnualSavingsZar: number
  hoursSavedPerMonth: number
}

const WEEKS_PER_MONTH = 52 / 12
const BCEA_STANDARD_WEEKLY_HOURS = 45
const ADMIN_OVERHEAD_REDUCTION = 0.7
const LEAKAGE_RECOVERY_FACTOR = 0.5

function clampNonNegative(value: number, max = Number.POSITIVE_INFINITY): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(max, Math.max(0, value))
}

export function calculateSchoolRoi(inputs: SchoolRoiInputs): SchoolRoiOutputs {
  const staff = clampNonNegative(inputs.staffCount)
  const hourlyRate = clampNonNegative(inputs.averageHourlyRateZar)
  const adminHours = clampNonNegative(inputs.weeklyAdminHoursSpent)
  const leakagePct = clampNonNegative(inputs.overtimeLeakagePercentage, 100) / 100

  const monthlyAdminHours = adminHours * WEEKS_PER_MONTH
  const monthlyAdminCost = monthlyAdminHours * hourlyRate

  const hoursSavedPerMonth = Math.round(monthlyAdminHours * ADMIN_OVERHEAD_REDUCTION)
  const adminSavings = monthlyAdminCost * ADMIN_OVERHEAD_REDUCTION
  const leakageSavings =
    staff *
    hourlyRate *
    BCEA_STANDARD_WEEKLY_HOURS *
    WEEKS_PER_MONTH *
    (leakagePct * LEAKAGE_RECOVERY_FACTOR)

  const projectedMonthlySavingsZar = Math.round(adminSavings + leakageSavings)
  const projectedAnnualSavingsZar = projectedMonthlySavingsZar * 12

  return {
    monthlyAdminCostZar: Math.round(monthlyAdminCost),
    projectedMonthlySavingsZar,
    projectedAnnualSavingsZar,
    hoursSavedPerMonth,
  }
}
