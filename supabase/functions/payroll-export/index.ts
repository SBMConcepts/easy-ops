import { createClient } from '@supabase/supabase-js'
import { corsHeaders } from '../_shared/cors.ts'
import { verifyAuth0 } from '../_shared/auth0.ts'

const FULL_PAYROLL_PLANS = new Set(['pro', 'enterprise'])

// SA statutory constants (2024/25 tax year) — used for estimates only.
const OVERTIME_MULTIPLIER = 1.5
const SUNDAY_PREMIUM_MULTIPLIER = 1 // extra on top of ordinary => 2x effective
const UIF_RATE = 0.01
const UIF_MONTHLY_CEILING = 17712
const PRIMARY_REBATE = 17235
const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/

type ExportFormat = 'full' | 'sage' | 'xero' | 'payspace' | 'sars_emp201'
const EXPORT_FORMATS: ExportFormat[] = ['full', 'sage', 'xero', 'payspace', 'sars_emp201']

interface MemberRow {
  auth0_user_id: string
  hourly_rate: number | null
  tax_number: string | null
  employee_code: string | null
  employment_type: string | null
}

interface AttendanceRow {
  auth0_user_id: string
  date: string
  hours_worked: number | null
  overtime: number | null
}

interface RegisterLine {
  auth0_user_id: string
  employee_code: string
  name: string
  tax_number: string
  hourly_rate: number
  ordinary_hours: number
  overtime_hours: number
  sunday_hours: number
  ordinary_pay: number
  overtime_pay: number
  sunday_pay: number
  gross: number
  paye: number
  uif: number
  net: number
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100
}

function periodsPerYear(periodStart: string, periodEnd: string): number {
  const startMs = Date.parse(`${periodStart}T00:00:00Z`)
  const endMs = Date.parse(`${periodEnd}T00:00:00Z`)
  const days = Math.max(1, Math.floor((endMs - startMs) / 86_400_000) + 1)
  if (days <= 8) return 52
  if (days <= 16) return 26
  return 12
}

function annualTaxBeforeRebate(annual: number): number {
  if (annual <= 237100) return annual * 0.18
  if (annual <= 370500) return 42678 + (annual - 237100) * 0.26
  if (annual <= 512800) return 77362 + (annual - 370500) * 0.31
  if (annual <= 673000) return 121475 + (annual - 512800) * 0.36
  if (annual <= 857900) return 179147 + (annual - 673000) * 0.39
  if (annual <= 1817000) return 251258 + (annual - 857900) * 0.41
  return 644489 + (annual - 1817000) * 0.45
}

function estimatePeriodPaye(gross: number, annualFactor: number): number {
  const annual = gross * annualFactor
  const annualTax = Math.max(0, annualTaxBeforeRebate(annual) - PRIMARY_REBATE)
  return round2(annualTax / annualFactor)
}

function estimatePeriodUif(gross: number, annualFactor: number): number {
  const monthlyCeilingForPeriod = (UIF_MONTHLY_CEILING * 12) / annualFactor
  return round2(Math.min(gross, monthlyCeilingForPeriod) * UIF_RATE)
}

function isSunday(iso: string): boolean {
  return new Date(iso + 'T00:00:00Z').getUTCDay() === 0
}

function csvCell(value: string | number | null | undefined): string {
  let s = value === null || value === undefined ? '' : String(value)
  if (FORMULA_PREFIX_RE.test(s)) {
    s = `'${s}`
  }
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

function toCsv(headers: string[], rows: (string | number | null)[][]): string {
  const lines = [headers.map(csvCell).join(',')]
  for (const row of rows) lines.push(row.map(csvCell).join(','))
  return lines.join('\r\n')
}

function buildRegister(
  members: MemberRow[],
  attendance: AttendanceRow[],
  names: Record<string, string>,
  annualFactor: number
): RegisterLine[] {
  const byMember = new Map<string, MemberRow>()
  for (const m of members) byMember.set(m.auth0_user_id, m)

  const agg = new Map<string, { ordinary: number; overtime: number; sunday: number }>()
  for (const row of attendance) {
    const worked = Number(row.hours_worked ?? 0)
    const ot = Number(row.overtime ?? 0)
    const ordinary = Math.max(0, worked - ot)
    const cur = agg.get(row.auth0_user_id) ?? { ordinary: 0, overtime: 0, sunday: 0 }
    cur.ordinary += ordinary
    cur.overtime += ot
    if (isSunday(row.date)) cur.sunday += worked
    agg.set(row.auth0_user_id, cur)
  }

  const lines: RegisterLine[] = []
  for (const [userId, hours] of agg) {
    const member = byMember.get(userId)
    if (!member) continue
    const rate = Number(member.hourly_rate ?? 0)

    const ordinaryPay = round2(hours.ordinary * rate)
    const overtimePay = round2(hours.overtime * rate * OVERTIME_MULTIPLIER)
    const sundayPay = round2(hours.sunday * rate * SUNDAY_PREMIUM_MULTIPLIER)
    const gross = round2(ordinaryPay + overtimePay + sundayPay)
    const paye = estimatePeriodPaye(gross, annualFactor)
    const uif = estimatePeriodUif(gross, annualFactor)
    const net = round2(gross - paye - uif)

    lines.push({
      auth0_user_id: userId,
      employee_code: member.employee_code ?? userId.slice(-8),
      name: names[userId] ?? 'Unknown',
      tax_number: member.tax_number ?? '',
      hourly_rate: rate,
      ordinary_hours: round2(hours.ordinary),
      overtime_hours: round2(hours.overtime),
      sunday_hours: round2(hours.sunday),
      ordinary_pay: ordinaryPay,
      overtime_pay: overtimePay,
      sunday_pay: sundayPay,
      gross,
      paye,
      uif,
      net,
    })
  }

  lines.sort((a, b) => a.name.localeCompare(b.name))
  return lines
}

function buildFormats(
  register: RegisterLine[],
  period: { start: string; end: string },
  annualFactor: number
): Record<ExportFormat, string> {
  const full = toCsv(
    [
      'Employee Code',
      'Employee Name',
      'Tax Number',
      'Hourly Rate',
      'Ordinary Hours',
      'Overtime Hours',
      'Sunday Hours',
      'Ordinary Pay',
      'Overtime Pay',
      'Sunday Pay',
      'Gross Pay',
      'Estimated PAYE',
      'Estimated UIF',
      'Estimated Net Pay',
    ],
    register.map((r) => [
      r.employee_code,
      r.name,
      r.tax_number,
      r.hourly_rate.toFixed(2),
      r.ordinary_hours,
      r.overtime_hours,
      r.sunday_hours,
      r.ordinary_pay.toFixed(2),
      r.overtime_pay.toFixed(2),
      r.sunday_pay.toFixed(2),
      r.gross.toFixed(2),
      r.paye.toFixed(2),
      r.uif.toFixed(2),
      r.net.toFixed(2),
    ])
  )

  const sage = toCsv(
    [
      'Employee Code',
      'Employee Name',
      'Basic Pay',
      'Overtime Pay',
      'Sunday Pay',
      'Estimated PAYE',
      'Estimated UIF',
      'Estimated Net Pay',
    ],
    register.map((r) => [
      r.employee_code,
      r.name,
      r.ordinary_pay.toFixed(2),
      r.overtime_pay.toFixed(2),
      r.sunday_pay.toFixed(2),
      r.paye.toFixed(2),
      r.uif.toFixed(2),
      r.net.toFixed(2),
    ])
  )

  const xero = toCsv(
    ['Employee', 'Earnings Rate', 'Ordinary Hours', 'Overtime Hours', 'Gross', 'Estimated Net'],
    register.map((r) => [
      r.name,
      'Ordinary Time',
      r.ordinary_hours,
      r.overtime_hours,
      r.gross.toFixed(2),
      r.net.toFixed(2),
    ])
  )

  const payspace = toCsv(
    [
      'Employee Number',
      'Tax Reference',
      'Ordinary Hours',
      'Overtime Hours',
      'Gross Earnings',
      'Estimated PAYE',
      'Estimated UIF',
      'Estimated Net Pay',
    ],
    register.map((r) => [
      r.employee_code,
      r.tax_number,
      r.ordinary_hours,
      r.overtime_hours,
      r.gross.toFixed(2),
      r.paye.toFixed(2),
      r.uif.toFixed(2),
      r.net.toFixed(2),
    ])
  )

  const payeTotal = round2(register.reduce((s, r) => s + r.paye, 0))
  const uifEmployee = round2(register.reduce((s, r) => s + r.uif, 0))
  const grossTotal = round2(register.reduce((s, r) => s + r.gross, 0))
  const uifTotal = round2(uifEmployee * 2)
  const sdl = grossTotal * annualFactor > 500000 ? round2(grossTotal * 0.01) : 0
  const totalLiability = round2(payeTotal + uifTotal + sdl)
  const emp201 = toCsv(
    ['Field', 'Value'],
    [
      ['Period Start', period.start],
      ['Period End', period.end],
      ['Number of Employees', register.length],
      ['Estimated PAYE', payeTotal.toFixed(2)],
      ['Estimated UIF (employer + employee)', uifTotal.toFixed(2)],
      ['Estimated SDL', sdl.toFixed(2)],
      ['Estimated Total Liability', totalLiability.toFixed(2)],
    ]
  )

  return { full, sage, xero, payspace, sars_emp201: emp201 }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed.' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }

  const body = (await req.json().catch(() => ({}))) as {
    org_id?: string
    period_start?: string
    period_end?: string
    format?: ExportFormat
  }

  const sharedSecret = Deno.env.get('PAYROLL_FN_SECRET')
  const presentedSecret = req.headers.get('x-payroll-secret')
  const trustedBySecret = Boolean(sharedSecret) && presentedSecret === sharedSecret

  let orgId: string | undefined
  let generatedBy: string | null = null
  if (trustedBySecret) {
    orgId = typeof body.org_id === 'string' && body.org_id ? body.org_id : undefined
  } else {
    let claims: Awaited<ReturnType<typeof verifyAuth0>>
    try {
      claims = await verifyAuth0(req)
    } catch {
      return new Response(JSON.stringify({ error: 'Unauthorized.' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }
    orgId = claims.org_id ?? claims.auth0_org_id
    generatedBy = claims.sub ?? null
  }

  if (!orgId) {
    return new Response(JSON.stringify({ error: 'Missing organization context.' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }

  const periodStart = typeof body.period_start === 'string' ? body.period_start : ''
  const periodEnd = typeof body.period_end === 'string' ? body.period_end : ''
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(periodStart) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(periodEnd) ||
    periodStart > periodEnd
  ) {
    return new Response(
      JSON.stringify({
        error:
          'period_start and period_end (YYYY-MM-DD) are required with period_start <= period_end.',
      }),
      { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
  const format: ExportFormat = EXPORT_FORMATS.includes(body.format as ExportFormat)
    ? (body.format as ExportFormat)
    : 'full'

  const supabaseUrl = Deno.env.get('VITE_SUPABASE_URL')
  const serviceRoleKey = Deno.env.get('VITE_SUPABASE_SERVICE_ROLE_KEY')
  if (!supabaseUrl || !serviceRoleKey) {
    return new Response(JSON.stringify({ error: 'Database configuration missing.' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } })

  const { data: org, error: orgErr } = await supabase
    .from('organizations')
    .select('plan')
    .eq('auth0_org_id', orgId)
    .maybeSingle()
  if (orgErr) {
    console.error('payroll-export org lookup failed:', orgErr)
    return new Response(JSON.stringify({ error: 'Failed to verify organization plan.' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }
  if (!org || !FULL_PAYROLL_PLANS.has(String(org.plan))) {
    return new Response(
      JSON.stringify({ error: 'Payroll Export Pro requires a Business (Pro) or Enterprise plan.' }),
      { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }

  const { data: memberData, error: mErr } = await supabase
    .from('org_members')
    .select('auth0_user_id, hourly_rate, tax_number, employee_code, employment_type')
    .eq('auth0_org_id', orgId)
    .eq('status', 'active')
  if (mErr) {
    console.error('payroll-export members lookup failed:', mErr)
    return new Response(JSON.stringify({ error: 'Failed to load active members.' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }

  const { data: userData, error: uErr } = await supabase
    .from('users')
    .select('auth0_user_id, full_name')
    .eq('auth0_org_id', orgId)
  if (uErr) {
    console.error('payroll-export users lookup failed:', uErr)
    return new Response(JSON.stringify({ error: 'Failed to load user names.' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }

  const { data: attData, error: aErr } = await supabase
    .from('org_attendance')
    .select('auth0_user_id, date, hours_worked, overtime')
    .eq('auth0_org_id', orgId)
    .gte('date', periodStart)
    .lte('date', periodEnd)
  if (aErr) {
    console.error('payroll-export attendance lookup failed:', aErr)
    return new Response(JSON.stringify({ error: 'Failed to load attendance records.' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }

  const names: Record<string, string> = {}
  for (const u of (userData ?? []) as { auth0_user_id: string; full_name: string | null }[]) {
    names[u.auth0_user_id] = u.full_name ?? 'Unknown'
  }

  const annualFactor = periodsPerYear(periodStart, periodEnd)
  const register = buildRegister(
    (memberData ?? []) as MemberRow[],
    (attData ?? []) as AttendanceRow[],
    names,
    annualFactor
  )
  const formats = buildFormats(register, { start: periodStart, end: periodEnd }, annualFactor)

  const summary = {
    employee_count: register.length,
    gross_total: round2(register.reduce((s, r) => s + r.gross, 0)),
    paye_total: round2(register.reduce((s, r) => s + r.paye, 0)),
    uif_total: round2(register.reduce((s, r) => s + r.uif, 0)),
    net_total: round2(register.reduce((s, r) => s + r.net, 0)),
    overtime_hours: round2(register.reduce((s, r) => s + r.overtime_hours, 0)),
    sunday_hours: round2(register.reduce((s, r) => s + r.sunday_hours, 0)),
  }

  const DB_FORMAT: Record<ExportFormat, 'csv' | 'sage' | 'xero' | 'custom'> = {
    full: 'csv',
    sage: 'sage',
    xero: 'xero',
    payspace: 'custom',
    sars_emp201: 'custom',
  }

  const { error: auditErr } = await supabase.from('payroll_export_runs').insert({
    auth0_org_id: orgId,
    period_start: periodStart,
    period_end: periodEnd,
    format: DB_FORMAT[format],
    employee_count: summary.employee_count,
    gross_total: summary.gross_total,
    paye_total: summary.paye_total,
    uif_total: summary.uif_total,
    net_total: summary.net_total,
    generated_by: generatedBy,
  })
  if (auditErr) {
    console.error('payroll-export audit run insert failed:', auditErr)
  }

  return new Response(
    JSON.stringify({
      period: { start: periodStart, end: periodEnd },
      summary,
      register,
      formats,
      audit_recorded: !auditErr,
    }),
    { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
  )
})
