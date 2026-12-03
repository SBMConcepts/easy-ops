import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import test from 'node:test'
import express from 'express'

import {
  createGetOrgAttendanceHandler,
  createPostOrgAttendanceHandler,
} from '../routes/org-attendance.js'
import { requireAuth, requireOrg, requirePermission } from '../lib/auth-middleware.js'
import { supabaseAdmin } from '../lib/supabase-admin.js'

type Row = Record<string, unknown>
type Operator = 'eq' | 'in' | 'gte' | 'lte'

interface Filter {
  operator: Operator
  column: string
  value: unknown
}

interface QueryRecord {
  table: string
  filters: Filter[]
}

interface QueryResult {
  data: Row[] | Row | null
  error: null
  count: number | null
}

class MockQuery {
  private readonly filters: Filter[] = []
  private operation: 'select' | 'upsert' = 'select'
  private payload: Row[] = []
  private head = false
  private rowLimit: number | undefined

  constructor(
    private readonly table: string,
    private readonly rows: Record<string, Row[]>,
    private readonly queries: QueryRecord[],
    private readonly writes: Array<{ table: string; row: Row }>
  ) {}

  select(_columns: string, options?: { head?: boolean }) {
    this.head = options?.head ?? false
    return this
  }

  eq(column: string, value: unknown) {
    this.filters.push({ operator: 'eq', column, value })
    return this
  }

  in(column: string, value: unknown[]) {
    this.filters.push({ operator: 'in', column, value })
    return this
  }

  gte(column: string, value: unknown) {
    this.filters.push({ operator: 'gte', column, value })
    return this
  }

  lte(column: string, value: unknown) {
    this.filters.push({ operator: 'lte', column, value })
    return this
  }

  order() {
    return this
  }

  limit(value: number) {
    this.rowLimit = value
    return this
  }

  upsert(value: Row) {
    this.operation = 'upsert'
    this.payload = [value]
    return this
  }

  maybeSingle(): Promise<QueryResult & { data: Row | null }> {
    const result = this.execute()
    const data = Array.isArray(result.data) ? (result.data[0] ?? null) : result.data
    return Promise.resolve({ ...result, data })
  }

  single(): Promise<QueryResult & { data: Row | null }> {
    return this.maybeSingle()
  }

  then<TResult1 = QueryResult, TResult2 = never>(
    onfulfilled?: ((value: QueryResult) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
  ): PromiseLike<TResult1 | TResult2> {
    return Promise.resolve(this.execute()).then(onfulfilled, onrejected)
  }

  private execute(): QueryResult {
    this.queries.push({ table: this.table, filters: [...this.filters] })

    if (this.operation === 'upsert') {
      for (const row of this.payload) this.writes.push({ table: this.table, row })
      return { data: this.payload, error: null, count: this.payload.length }
    }

    let matches = (this.rows[this.table] ?? []).filter((row) =>
      this.filters.every(({ operator, column, value }) => {
        const rowValue = row[column]
        if (operator === 'eq') return rowValue === value
        if (operator === 'in') return Array.isArray(value) && value.includes(rowValue)
        if (operator === 'gte') return String(rowValue) >= String(value)
        return String(rowValue) <= String(value)
      })
    )
    if (this.rowLimit !== undefined) matches = matches.slice(0, this.rowLimit)
    return {
      data: this.head ? null : matches,
      error: null,
      count: matches.length,
    }
  }
}

function createMockSupabase(rows: Record<string, Row[]>) {
  const queries: QueryRecord[] = []
  const writes: Array<{ table: string; row: Row }> = []
  const supabase = {
    from(table: string) {
      return new MockQuery(table, rows, queries, writes)
    },
  } as unknown as typeof supabaseAdmin
  return { supabase, queries, writes }
}

const testAuth: typeof requireAuth = async (req, _res, next) => {
  req.auth = { sub: 'auth0|caller', org_id: 'org-a', auth0_org_id: 'org-a' }
  next()
}

const testOrg: typeof requireOrg = (req, _res, next) => {
  req.orgId = req.auth?.org_id
  next()
}

const testPermission: typeof requirePermission = () => async (_req, _res, next) => {
  next()
}

async function request(
  router: ReturnType<typeof createRouter>,
  path: string,
  init?: RequestInit
): Promise<Response> {
  const app = express()
  app.use(express.json())
  app.use(router)
  const server: Server = createServer(app)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')

  try {
    const address = server.address() as AddressInfo
    return await fetch(`http://127.0.0.1:${address.port}${path}`, init)
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()))
    })
  }
}

function createRouter(supabase: typeof supabaseAdmin) {
  const router = express.Router()
  router.get(
    '/api/org-attendance',
    testAuth,
    testOrg,
    testPermission('read:org_attendance'),
    createGetOrgAttendanceHandler(supabase)
  )
  router.post(
    '/api/org-attendance',
    testAuth,
    testOrg,
    testPermission('write:org_attendance'),
    createPostOrgAttendanceHandler(supabase)
  )
  return router
}

test('attendance list scopes its membership enrichment and rows to the caller organization', async () => {
  const { supabase, queries } = createMockSupabase({
    org_attendance: [
      {
        id: 'attendance-a',
        auth0_org_id: 'org-a',
        auth0_user_id: 'auth0|shared',
        date: '2026-12-01',
        method: 'qr',
        status: 'present',
        hours_worked: 8,
        overtime: 0,
        department_id: 'department-a',
        site_id: 'site-a',
      },
      {
        id: 'attendance-b',
        auth0_org_id: 'org-b',
        auth0_user_id: 'auth0|other',
        date: '2026-12-01',
        method: 'qr',
        status: 'present',
        hours_worked: 8,
        overtime: 0,
        department_id: 'department-b',
        site_id: 'site-b',
      },
    ],
    // Deliberately model the same subject appearing in two tenants to catch a
    // missing org predicate even if the current schema's uniqueness changes.
    org_members: [
      {
        auth0_org_id: 'org-a',
        auth0_user_id: 'auth0|shared',
        first_name: 'Tenant',
        last_name: 'A',
        full_name: 'Tenant A',
        status: 'active',
      },
      {
        auth0_org_id: 'org-b',
        auth0_user_id: 'auth0|shared',
        first_name: 'Tenant',
        last_name: 'B',
        full_name: 'Tenant B',
        status: 'active',
      },
    ],
    org_departments: [{ auth0_org_id: 'org-a', id: 'department-a', department_name: 'A Dept' }],
    org_sites: [{ auth0_org_id: 'org-a', id: 'site-a', site_name: 'A Site' }],
  })

  const response = await request(createRouter(supabase), '/api/org-attendance')
  const body = (await response.json()) as {
    attendance: Array<{ id: string; full_name: string | null }>
  }

  assert.equal(response.status, 200)
  assert.deepEqual(
    body.attendance.map(({ id }) => id),
    ['attendance-a']
  )
  assert.equal(body.attendance[0].full_name, 'Tenant A')
  assert(
    queries.some(
      ({ table, filters }) =>
        table === 'org_members' &&
        filters.some(({ operator, column }) => operator === 'in' && column === 'auth0_user_id') &&
        filters.some(
          ({ operator, column, value }) =>
            operator === 'eq' && column === 'auth0_org_id' && value === 'org-a'
        )
    ),
    'membership enrichment must be constrained to the authenticated organization'
  )
})

test('attendance check-in ignores organization and user identifiers supplied in the body', async () => {
  const { supabase, writes } = createMockSupabase({
    org_members: [
      {
        auth0_org_id: 'org-a',
        auth0_user_id: 'auth0|caller',
        department_id: 'department-a',
        site_id: 'site-a',
      },
    ],
  })

  const response = await request(createRouter(supabase), '/api/org-attendance', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      auth0_org_id: 'org-b',
      auth0_user_id: 'auth0|other',
      date: '2026-12-01',
      method: 'qr',
      status: 'present',
    }),
  })

  assert.equal(response.status, 201)
  assert.equal(writes.length, 1)
  assert.equal(writes[0].row.auth0_org_id, 'org-a')
  assert.equal(writes[0].row.auth0_user_id, 'auth0|caller')
})
