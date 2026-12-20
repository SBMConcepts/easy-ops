import React, { useMemo, useState } from 'react'
import { UserPlus, Search, Shield, Building, Loader2, Mail, X } from 'lucide-react'
import { useOrgData } from '../hooks/useOrgData'
import { useAuth, type OrgRole } from '../contexts/AuthContext'

interface OrgMember {
  id: string
  user_id?: string
  name?: string | null
  email: string
  role: OrgRole | string
  site_name?: string | null
  status?: 'active' | 'invited' | 'suspended' | string
}

const ROLE_STYLES: Record<string, string> = {
  owner: 'border-emerald-500/40 bg-emerald-950/50 text-emerald-300',
  admin: 'border-sky-500/40 bg-sky-950/50 text-sky-300',
  manager: 'border-amber-500/40 bg-amber-950/50 text-amber-300',
  member: 'border-slate-700 bg-slate-800/70 text-slate-300',
}

export const EmployeeManagementPage: React.FC = () => {
  const { members, isLoadingMembers, inviteMember, isInvitingMember } = useOrgData() as unknown as {
    members: OrgMember[]
    isLoadingMembers: boolean
    inviteMember?: (payload: { email: string; role: OrgRole }) => Promise<unknown>
    isInvitingMember?: boolean
  }
  const { user, organization } = useAuth()

  const [searchTerm, setSearchTerm] = useState('')
  const [roleFilter, setRoleFilter] = useState<'all' | OrgRole>('all')
  const [isInviteOpen, setIsInviteOpen] = useState(false)
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteRole, setInviteRole] = useState<OrgRole>('member')
  const [inviteFeedback, setInviteFeedback] = useState<{
    type: 'success' | 'error'
    message: string
  } | null>(null)

  const canManageMembers = user?.role === 'owner' || user?.role === 'admin'

  const filteredMembers = useMemo(() => {
    const query = searchTerm.trim().toLowerCase()
    return (members ?? []).filter((member) => {
      const normalizedRole = String(member.role ?? 'member').toLowerCase()
      if (roleFilter !== 'all' && normalizedRole !== roleFilter) {
        return false
      }
      if (!query) return true

      const nameMatch = (member.name ?? '').toLowerCase().includes(query)
      const emailMatch = (member.email ?? '').toLowerCase().includes(query)
      const siteMatch = (member.site_name ?? '').toLowerCase().includes(query)
      const roleMatch = normalizedRole.includes(query)
      return nameMatch || emailMatch || siteMatch || roleMatch
    })
  }, [members, roleFilter, searchTerm])

  const handleInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setInviteFeedback(null)

    const trimmedEmail = inviteEmail.trim().toLowerCase()
    if (!trimmedEmail) {
      setInviteFeedback({ type: 'error', message: 'Enter a valid email address.' })
      return
    }

    if (!inviteMember) {
      setInviteFeedback({
        type: 'error',
        message: 'Invite mutation is not wired in useOrgData yet.',
      })
      return
    }

    try {
      await inviteMember({ email: trimmedEmail, role: inviteRole })
      setInviteEmail('')
      setInviteRole('member')
      setInviteFeedback({
        type: 'success',
        message: `Invitation sent to ${trimmedEmail}.`,
      })
    } catch (err: unknown) {
      setInviteFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to send invitation.',
      })
    }
  }

  return (
    <section className="space-y-6 text-slate-100">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-emerald-400">
            Roster &amp; Access
          </p>
          <h1 className="text-2xl font-semibold tracking-tight">Employee Management</h1>
          <p className="text-sm text-slate-400">
            Manage RBAC roles and invitations for {organization?.name ?? 'your organization'}.
          </p>
        </div>

        {canManageMembers && (
          <button
            type="button"
            onClick={() => {
              setInviteFeedback(null)
              setIsInviteOpen(true)
            }}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400"
          >
            <UserPlus className="h-4 w-4" />
            Invite Member
          </button>
        )}
      </header>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search by name, email, role, or site…"
            aria-label="Search employees"
            className="w-full rounded-lg border border-slate-700 bg-slate-900 py-2 pl-9 pr-3.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
          />
        </div>

        <select
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value as 'all' | OrgRole)}
          aria-label="Filter by role"
          className="rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm text-slate-100 focus:border-emerald-400 focus:outline-none"
        >
          <option value="all">All roles</option>
          <option value="owner">Owner</option>
          <option value="admin">Admin</option>
          <option value="manager">Manager</option>
          <option value="member">Member</option>
        </select>
      </div>

      {isLoadingMembers ? (
        <div className="flex items-center gap-2.5 rounded-xl border border-slate-800 bg-slate-900/60 p-6 text-sm text-slate-300">
          <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
          Loading organization members…
        </div>
      ) : filteredMembers.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-8 text-center text-sm text-slate-400">
          {members.length === 0
            ? 'No members found for this organization yet.'
            : 'No members match your current search or role filter.'}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-800 text-xs uppercase text-slate-400">
              <tr>
                <th className="px-4 py-3">Member</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Assigned Site</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {filteredMembers.map((member) => {
                const roleKey = String(member.role ?? 'member').toLowerCase()
                const badgeClass = ROLE_STYLES[roleKey] ?? ROLE_STYLES.member
                return (
                  <tr key={member.id} className="hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-100">
                        {member.name || member.email}
                      </div>
                      <div className="text-xs text-slate-400">{member.email}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${badgeClass}`}
                      >
                        <Shield className="h-3 w-3" />
                        {roleKey}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-300">
                      <span className="inline-flex items-center gap-1.5">
                        <Building className="h-3.5 w-3.5 text-slate-500" />
                        {member.site_name || 'Unassigned'}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-xs capitalize text-slate-300">
                        {member.status || 'active'}
                      </span>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {isInviteOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="invite-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 px-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl space-y-5">
            <div className="flex items-center justify-between">
              <h2 id="invite-dialog-title" className="text-lg font-semibold text-slate-100">
                Invite Team Member
              </h2>
              <button
                type="button"
                onClick={() => setIsInviteOpen(false)}
                aria-label="Close invite dialog"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleInviteSubmit(e)} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="invite-email" className="block text-sm font-medium text-slate-200">
                  Work Email
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                  <input
                    id="invite-email"
                    type="email"
                    required
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder="colleague@company.co.za"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 py-2 pl-9 pr-3 text-sm text-slate-100 focus:border-emerald-400 focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="invite-role" className="block text-sm font-medium text-slate-200">
                  Organization Role
                </label>
                <select
                  id="invite-role"
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as OrgRole)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-emerald-400 focus:outline-none"
                >
                  <option value="member">Member</option>
                  <option value="manager">Manager</option>
                  <option value="admin">Admin</option>
                </select>
              </div>

              {inviteFeedback && (
                <div
                  role={inviteFeedback.type === 'error' ? 'alert' : 'status'}
                  className={`rounded-lg border px-3.5 py-2.5 text-sm ${
                    inviteFeedback.type === 'error'
                      ? 'border-red-500/40 bg-red-950/50 text-red-200'
                      : 'border-emerald-500/40 bg-emerald-950/40 text-emerald-200'
                  }`}
                >
                  {inviteFeedback.message}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsInviteOpen(false)}
                  className="rounded-lg border border-slate-700 px-4 py-2 text-sm font-medium text-slate-300 hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={Boolean(isInvitingMember)}
                  className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60"
                >
                  {isInvitingMember && <Loader2 className="h-4 w-4 animate-spin" />}
                  {isInvitingMember ? 'Sending…' : 'Send Invite'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  )
}

export default EmployeeManagementPage
