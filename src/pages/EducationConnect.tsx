import { useMemo, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, PlugZap, RefreshCw, ShieldCheck } from 'lucide-react'
import { toast } from 'sonner'
import { useAuth } from '../contexts/AuthContext'
import { useDB } from '../contexts/DatabaseContext'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import { Label } from '../components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select'
import '../styles/education-connect.css'

const PROVIDERS = [
  { id: 'ed_admin', name: 'Ed-admin', detail: 'Staff attendance and workforce data' },
  { id: 'd6_plus', name: 'd6 Plus', detail: 'Staff directory and school notifications' },
  { id: 'adam', name: 'ADAM', detail: 'Staff records and daily reconciliation' },
  { id: 'tes_engage', name: 'Tes Engage', detail: 'Staff register and HR integration' },
  { id: 'edupac', name: 'Edupac', detail: 'Secure attendance and payroll exchange' },
  { id: 'my_encore', name: 'MyEncore', detail: 'Staff and payroll file exchange' },
  { id: 'custom_sftp', name: 'Custom SFTP', detail: 'Institution-managed file exchange' },
] as const

type ProviderId = (typeof PROVIDERS)[number]['id']

interface Integration {
  id: string
  provider: ProviderId
  connection_mode: string
  api_endpoint: string | null
  institution_code: string | null
  sftp_host: string | null
  sftp_username: string | null
  sync_frequency: string
  last_sync_at: string | null
  sync_status: string
  last_error_message: string | null
  has_credentials: boolean
}

interface SyncLog {
  id: string
  provider: string
  direction: string
  records_synced: number
  status: string
  duration_ms: number | null
  error_message: string | null
  created_at: string
}

interface IntegrationForm {
  connection_mode: string
  api_endpoint: string
  institution_code: string
  credential: string
  sftp_host: string
  sftp_username: string
  sync_frequency: string
}

const initialForm: IntegrationForm = {
  connection_mode: 'file_exchange',
  api_endpoint: '',
  institution_code: '',
  credential: '',
  sftp_host: '',
  sftp_username: '',
  sync_frequency: 'daily',
}

async function functionErrorMessage(error: {
  message: string
  context?: unknown
}): Promise<string> {
  if (error.context instanceof Response) {
    const body = (await error.context.json().catch(() => null)) as { error?: string } | null
    if (body?.error) return body.error
  }
  return error.message
}

export default function EducationConnect() {
  const { organization } = useAuth()
  const supabase = useDB()
  const queryClient = useQueryClient()
  const [selectedProvider, setSelectedProvider] = useState<ProviderId>('ed_admin')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [form, setForm] = useState<IntegrationForm>(initialForm)
  const [operation, setOperation] = useState<'test' | 'sync' | 'download' | null>(null)
  const orgId = organization?.auth0_org_id ?? ''
  const {
    data: integrations = [],
    isLoading,
    error,
  } = useQuery<Integration[]>({
    queryKey: ['education-connect', organization?.auth0_org_id],
    queryFn: async () => {
      const { data, error: invokeError } = await supabase.functions.invoke('edadmin-sync', {
        body: { action: 'get_config' },
      })
      if (invokeError) throw new Error(await functionErrorMessage(invokeError))
      return (data as { integrations?: Integration[] }).integrations ?? []
    },
  })

  const { data: syncLogs = [], isLoading: logsLoading } = useQuery<SyncLog[]>({
    queryKey: ['education-connect-logs', organization?.auth0_org_id],
    queryFn: async () => {
      const { data, error: logError } = await supabase
        .from('school_sync_logs')
        .select(
          'id, provider, direction, records_synced, status, duration_ms, error_message, created_at'
        )
        .eq('auth0_org_id', organization?.auth0_org_id ?? '')
        .order('created_at', { ascending: false })
        .limit(30)
      if (logError) throw logError
      return data ?? []
    },
  })

  const integrationsByProvider = useMemo(
    () => new Map(integrations.map((integration) => [integration.provider, integration])),
    [integrations]
  )

  const saveConfig = useMutation({
    mutationFn: async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault()
      const { data, error: invokeError } = await supabase.functions.invoke('edadmin-sync', {
        body: { action: 'save_config', provider: selectedProvider, ...form },
      })
      if (invokeError) throw new Error(await functionErrorMessage(invokeError))
      return data as { integration: Integration }
    },
    onSuccess: ({ integration }) => {
      queryClient.invalidateQueries({ queryKey: ['education-connect'] })
      setDialogOpen(false)
      setForm(initialForm)
      toast.success(`${providerName(integration.provider)} settings saved`)
    },
    onError: (saveError: Error) => toast.error(saveError.message),
  })

  const openConfiguration = (provider: ProviderId) => {
    setSelectedProvider(provider)
    const current = integrationsByProvider.get(provider)
    setForm(
      current
        ? {
            connection_mode: current.connection_mode ?? '',
            api_endpoint: current.api_endpoint ?? '',
            institution_code: current.institution_code ?? '',
            credential: '',
            sftp_host: current.sftp_host ?? '',
            sftp_username: current.sftp_username ?? '',
            sync_frequency: current.sync_frequency,
          }
        : initialForm
    )
    setDialogOpen(true)
  }

  const runOperation = async (
    action: 'test_connection' | 'manual_sync' | 'export_attendance',
    provider: ProviderId = selectedProvider
  ) => {
    setOperation(
      action === 'test_connection' ? 'test' : action === 'manual_sync' ? 'sync' : 'download'
    )
    try {
      const { data, error: invokeError } = await supabase.functions.invoke('edadmin-sync', {
        body: { action, provider },
      })
      if (invokeError) throw new Error(await functionErrorMessage(invokeError))
      if (action === 'export_attendance') {
        const csv = typeof data === 'string' ? data : JSON.stringify(data)
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = `easyops-attendance-${new Date().toISOString().slice(0, 10)}.csv`
        link.click()
        URL.revokeObjectURL(url)
        toast.success('Attendance export downloaded')
      } else if (action === 'test_connection') {
        toast.success('MIS connection verified')
      } else {
        const records = (data as { records_synced?: number } | null)?.records_synced ?? 0
        toast.success(`Sync completed · ${records} records sent`)
        queryClient.invalidateQueries({ queryKey: ['education-connect-logs'] })
        queryClient.invalidateQueries({ queryKey: ['education-connect'] })
      }
    } catch (operationError) {
      toast.error(
        operationError instanceof Error ? operationError.message : 'Integration action failed'
      )
      queryClient.invalidateQueries({ queryKey: ['education-connect-logs'] })
    } finally {
      setOperation(null)
    }
  }

  const downloadTemplate = () => {
    const csv = 'StaffCode,FullName,Date,CheckInTime,CheckOutTime,SiteZone,VerificationMethod\r\n'
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'easyops-attendance-template.csv'
    link.click()
    URL.revokeObjectURL(url)
  }

  if (isLoading) return <div className="education-loading">Loading Education Connect…</div>

  return (
    <main className="education-page">
      <header className="education-header">
        <div>
          <p className="education-eyebrow">SCHOOL SYSTEMS</p>
          <h1>Education Connect</h1>
          <p>
            Manage MIS settings and reconcile EasyOps operational attendance with school systems of
            record.
          </p>
        </div>
        <Button variant="outline" onClick={downloadTemplate}>
          <Download aria-hidden="true" /> CSV template
        </Button>
      </header>

      <aside className="education-notice">
        <ShieldCheck aria-hidden="true" />
        <p>
          Provider credentials are encrypted before storage and are never returned to the browser.
          Automated sync schedules are recorded here; a scheduled worker must be configured before
          unattended transfers run.
        </p>
      </aside>

      {error && (
        <div className="education-error" role="alert">
          {error.message}
        </div>
      )}

      <section className="education-provider-grid" aria-label="MIS providers">
        {PROVIDERS.map((provider) => {
          const integration = integrationsByProvider.get(provider.id)
          return (
            <article className="education-provider" key={provider.id}>
              <div className="education-provider__icon">
                <PlugZap aria-hidden="true" />
              </div>
              <div className="education-provider__heading">
                <h2>{provider.name}</h2>
                <span
                  className={
                    integration
                      ? 'education-status education-status--connected'
                      : 'education-status'
                  }
                >
                  {integration ? 'Configured' : 'Not configured'}
                </span>
              </div>
              <p>{provider.detail}</p>
              {integration && (
                <div className="education-provider__meta">
                  <span>{integration.connection_mode.replaceAll('_', ' ')}</span>
                  <span>
                    Last sync:{' '}
                    {integration.last_sync_at
                      ? new Date(integration.last_sync_at).toLocaleString()
                      : 'Never'}
                  </span>
                </div>
              )}
              <div className="education-provider__actions">
                <Button variant="outline" size="sm" onClick={() => openConfiguration(provider.id)}>
                  {integration ? 'Configure' : 'Set up'}
                </Button>
                {integration && (
                  <>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={operation !== null}
                      onClick={() => {
                        void runOperation('test_connection', provider.id)
                      }}
                    >
                      Test
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={operation !== null}
                      onClick={() => {
                        void runOperation('manual_sync', provider.id)
                      }}
                    >
                      <RefreshCw aria-hidden="true" /> Sync
                    </Button>
                  </>
                )}
              </div>
            </article>
          )
        })}
      </section>

      <section className="education-panel">
        <div className="education-panel__header">
          <div>
            <h2>Sync audit log</h2>
            <p>Recent attendance exports and manual sync outcomes.</p>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void runOperation('export_attendance', 'ed_admin')}
            disabled={operation !== null}
          >
            <Download aria-hidden="true" /> Export Ed-admin CSV
          </Button>
        </div>
        <div className="education-table-wrap">
          <table className="education-table">
            <thead>
              <tr>
                <th>Provider</th>
                <th>Direction</th>
                <th>Records</th>
                <th>Status</th>
                <th>Duration</th>
                <th>Timestamp</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {syncLogs.map((log) => (
                <tr key={log.id}>
                  <td>{providerName(log.provider)}</td>
                  <td>{log.direction}</td>
                  <td>{log.records_synced}</td>
                  <td>
                    <span className={`education-log-status education-log-status--${log.status}`}>
                      {log.status}
                    </span>
                  </td>
                  <td>{log.duration_ms === null ? '—' : `${log.duration_ms} ms`}</td>
                  <td>{new Date(log.created_at).toLocaleString()}</td>
                  <td>{log.error_message || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {logsLoading && <p className="education-table__empty">Loading sync history…</p>}
          {!logsLoading && syncLogs.length === 0 && (
            <p className="education-table__empty">No sync activity yet.</p>
          )}
        </div>
      </section>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Configure {providerName(selectedProvider)}</DialogTitle>
            <DialogDescription>
              Connection secrets are encrypted server-side and are not displayed after saving.
            </DialogDescription>
          </DialogHeader>
          <form className="education-form" onSubmit={(event) => saveConfig.mutate(event)}>
            <div className="education-form__grid">
              <div className="education-form__field">
                <Label>Connection mode</Label>
                <Select
                  value={form.connection_mode}
                  onValueChange={(value) => setForm({ ...form, connection_mode: value ?? '' })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="direct_api">Direct API</SelectItem>
                    <SelectItem value="webhook">Webhook</SelectItem>
                    <SelectItem value="file_exchange">File exchange / SFTP</SelectItem>
                    <SelectItem value="hybrid">Hybrid</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="education-form__field">
                <Label>Sync frequency</Label>
                <Select
                  value={form.sync_frequency}
                  onValueChange={(value) => setForm({ ...form, sync_frequency: value ?? '' })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="manual">Manual</SelectItem>
                    <SelectItem value="hourly">Hourly</SelectItem>
                    <SelectItem value="daily">Daily · 06:00 SAST</SelectItem>
                    <SelectItem value="twice_daily">Twice daily · 06:00 / 18:00 SAST</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="education-form__field education-form__field--full">
                <Label htmlFor="education-api-endpoint">API endpoint (HTTPS)</Label>
                <Input
                  id="education-api-endpoint"
                  type="url"
                  placeholder="https://partner.example/api/attendance"
                  value={form.api_endpoint}
                  onChange={(event) => setForm({ ...form, api_endpoint: event.target.value })}
                />
              </div>
              <div className="education-form__field">
                <Label htmlFor="education-institution">Institution code</Label>
                <Input
                  id="education-institution"
                  value={form.institution_code}
                  onChange={(event) => setForm({ ...form, institution_code: event.target.value })}
                />
              </div>
              <div className="education-form__field">
                <Label htmlFor="education-credential">API key / Bearer token</Label>
                <Input
                  id="education-credential"
                  type="password"
                  autoComplete="new-password"
                  placeholder={
                    integrationsByProvider.get(selectedProvider)?.has_credentials
                      ? 'Saved securely · leave blank to keep'
                      : 'Enter provider credential'
                  }
                  value={form.credential}
                  onChange={(event) => setForm({ ...form, credential: event.target.value })}
                />
              </div>
              <div className="education-form__field">
                <Label htmlFor="education-sftp-host">SFTP host</Label>
                <Input
                  id="education-sftp-host"
                  value={form.sftp_host}
                  onChange={(event) => setForm({ ...form, sftp_host: event.target.value })}
                />
              </div>
              <div className="education-form__field">
                <Label htmlFor="education-sftp-user">SFTP username</Label>
                <Input
                  id="education-sftp-user"
                  value={form.sftp_username}
                  onChange={(event) => setForm({ ...form, sftp_username: event.target.value })}
                />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saveConfig.isPending}>
                {saveConfig.isPending ? 'Saving…' : 'Save configuration'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </main>
  )
}

function providerName(provider: string): string {
  return PROVIDERS.find((item) => item.id === provider)?.name ?? provider
}
