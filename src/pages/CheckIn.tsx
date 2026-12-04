/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Input } from '../components/ui/input'
import { Label } from '../components/ui/label'
import { useAttendanceRecords, attendanceKeys } from '../hooks/useOrgData'
import { useOrgApi } from '../hooks/useOrgApi'
import { useCurrentUser } from '../hooks/useCurrentUser'
import { useAuthRole } from '../contexts/AuthContext'
import { toast } from 'sonner'
import { QrCode, Fingerprint, MapPin, CheckCircle2, Loader2, Clock } from 'lucide-react'
import '../styles/checkin.css'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

/** Employee self-service page for logging a daily attendance check-in and viewing recent history. */
export default function CheckIn() {
  const { apiFetch } = useOrgApi()
  const { profile: currentUser } = useCurrentUser()
  const { hasPermission } = useAuthRole()
  const queryClient = useQueryClient()

  const canLog = hasPermission('write:org_attendance')

  const { data: attendanceHistory = [] } = useAttendanceRecords()
  const [selectedMethod, setSelectedMethod] = useState<'qr' | 'biometric' | 'ussd'>('qr')
  const [hoursWorked, setHoursWorked] = useState('8')
  const [overtime, setOvertime] = useState('0')

  const logAttendance = useMutation({
    mutationFn: async () => {
      if (!currentUser?.auth0_user_id || !currentUser.org_id) throw new Error('Not initialized')

      const dateStr = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Africa/Johannesburg',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date())
      // Writes go through the Express API (service-role); org_attendance has RLS
      // enabled with no policies, so a direct authenticated-client insert is denied.
      const attendancePayload = {
          date: dateStr,
          method: selectedMethod,
          hours_worked: Number(hoursWorked) || 0,
          overtime: Number(overtime) || 0,
        }
      try {
        await apiFetch('org-attendance', {
          method: 'POST',
          body: JSON.stringify(attendancePayload),
        })
      } catch (error) {
        if (!(error instanceof Error) || !error.message.includes('Enable device location')) throw error
        const location = await getCurrentLocation()
        await apiFetch('org-attendance', {
          method: 'POST',
          body: JSON.stringify({ ...attendancePayload, ...location }),
        })
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: attendanceKeys.all })
      toast.success('Attendance logged successfully!')
    },
    onError: (err: any) => {
      toast.error(err.message || 'Failed to log attendance')
    },
  })

  return (
    <div className="checkin-page">
      <div className="checkin-container">
        <div className="checkin-header">
          <h2 className="checkin-header__heading">Shift Gateway Terminal</h2>
          <p className="checkin-header__subheading">
            Log your shift hours, including standard and overtime hours.
          </p>
        </div>
        <div className="checkin-card">
          <div className="checkin-method-grid">
            <button
              className={`checkin-method-btn ${selectedMethod === 'qr' ? 'checkin-method-btn--active' : ''}`}
              onClick={() => setSelectedMethod('qr')}
            >
              <QrCode size={24} /> <span className="text-xs font-semibold">QR Code</span>
            </button>
            <button
              className={`checkin-method-btn ${selectedMethod === 'biometric' ? 'checkin-method-btn--active' : ''}`}
              onClick={() => setSelectedMethod('biometric')}
            >
              <Fingerprint size={24} /> <span className="text-xs font-semibold">Biometric</span>
            </button>
            <button
              className={`checkin-method-btn ${selectedMethod === 'ussd' ? 'checkin-method-btn--active' : ''}`}
              onClick={() => setSelectedMethod('ussd')}
            >
              <MapPin size={24} /> <span className="text-xs font-semibold">USSD</span>
            </button>
          </div>

          <div className="checkin-hours">
            <div className="checkin-hours__row">
              <Label className="checkin-hours__label">Standard Hours</Label>
              <Select value={hoursWorked} onValueChange={(value) => setHoursWorked(value ?? '0')}>
                <SelectTrigger className="checkin-hours__select-trigger">
                  <SelectValue className="checkin-hours__select-value" placeholder="Select hours" />
                </SelectTrigger>
                <SelectContent className="checkin-hours__select-content">
                  {Array.from({ length: 25 }, (_, i) => (
                    <SelectItem className="checkin-hours__select-item" key={i} value={String(i)}>
                      {i}h
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="checkin-hours__row">
              <Label className="checkin-hours__label">Overtime</Label>

              <Input
                type="number"
                min="0"
                max="24"
                step="0.5"
                value={overtime}
                onChange={(e) => setOvertime(e.target.value)}
                className="checkin-hours__input"
              />
            </div>
          </div>

          {attendanceHistory.length > 0 && (
            <div className="checkin-history mt-4">
              <span className="checkin-history__label">Recent Entries</span>
              {attendanceHistory.slice(0, 3).map((rec, i) => (
                <div key={i} className="checkin-history__row">
                  <span className="checkin-history__date">{rec.date}</span>
                  <div className="checkin-history__details">
                    <span className="checkin-history__method">{rec.method}</span>
                    <span className="checkin-history__hours">{rec.hours_worked}h</span>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="checkin-log-btn-container">
            {!canLog && (
              <p className="checkin-log-btn-warning">
                Attendance for your account is recorded by a manager or administrator.
              </p>
            )}
            <button
              className="checkin-log-btn"
              onClick={() => logAttendance.mutate()}
              disabled={logAttendance.isPending || !canLog}
            >
              {logAttendance.isPending ? (
                <Loader2 className="h-5 w-5 mr-2 animate-spin" />
              ) : (
                <CheckCircle2 className="h-5 w-5 mr-2" />
              )}
              Log Today's Attendance
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

function getCurrentLocation(): Promise<{ latitude: number; longitude: number }> {
  if (!navigator.geolocation) {
    return Promise.reject(new Error('This device does not support location checks required by the campus.'))
  }
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ latitude: coords.latitude, longitude: coords.longitude }),
      () => reject(new Error('Campus check-in needs location access. Enable location and try again.')),
      { enableHighAccuracy: true, maximumAge: 60_000, timeout: 10_000 }
    )
  })
}
