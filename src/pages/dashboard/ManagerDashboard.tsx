import React from 'react'
import { useCurrentUser } from '../../hooks/useCurrentUser'
import { useOrgData } from '../../hooks/useOrgData'
import { useDatabase } from '../../contexts/DatabaseContext'
import { DashboardLoader } from '../../pages/dashboard/DashboardLoader'

export const ManagerDashboard: React.FC = () => {
  const { userDisplayName, organization, permissions, isLoading: isUserLoading } = useCurrentUser()

  const { isReady: isDbReady, error: dbError, refreshToken } = useDatabase()

  const { members, sites, membersQuery, sitesQuery, isLoading, refetchAll } = useOrgData()

  const queryError = membersQuery.error || sitesQuery.error || null

  if (isUserLoading || (!isDbReady && isLoading)) {
    return (
      <DashboardLoader
        fullScreen={false}
        message="Loading Operations Manager Portal..."
        sublabel={organization ? `Syncing ${organization.name}` : 'Verifying workspace session'}
      />
    )
  }

  return (
    <section className="space-y-6 p-6 text-slate-100">
      {/* Header */}
      <header className="flex flex-col gap-4 border-b border-slate-800 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Operations Manager Portal</h1>
          <p className="text-sm text-slate-400">
            Shift Scheduling &amp; Team Allocation &bull; Hello,{' '}
            <span className="font-medium text-slate-200">{userDisplayName}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void refetchAll()}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm font-medium text-slate-200 hover:bg-slate-800"
          >
            Refresh Roster
          </button>
          {permissions.canEditSchedules ? (
            <span className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-300">
              Schedule Editing Enabled
            </span>
          ) : null}
        </div>
      </header>

      {/* Alerts */}
      {dbError ? (
        <div
          role="alert"
          className="flex items-center justify-between rounded-xl border border-amber-500/40 bg-amber-950/40 px-4 py-3 text-sm text-amber-200"
        >
          <span>Database session warning: {dbError}</span>
          <button
            type="button"
            onClick={() => void refreshToken()}
            className="rounded-md bg-amber-400/20 px-2.5 py-1 text-xs font-medium text-amber-100 hover:bg-amber-400/30"
          >
            Retry Token
          </button>
        </div>
      ) : null}

      {queryError ? (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/40 bg-rose-950/40 px-4 py-3 text-sm text-rose-200"
        >
          Failed to load workspace data:{' '}
          {queryError instanceof Error ? queryError.message : 'Unexpected error'}
        </div>
      ) : null}

      {/* Main Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Managed Sites Summary */}
        <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-100">Assigned Sites</h2>
            <span className="text-xs text-slate-400">{sites.length} total</span>
          </div>

          {sitesQuery.isLoading ? (
            <div className="py-6 text-sm text-slate-400">Loading assigned sites...</div>
          ) : sites.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-800 py-6 text-center text-sm text-slate-400">
              No sites assigned to this organization yet.
            </div>
          ) : (
            <ul className="divide-y divide-slate-800/80">
              {sites.map((site) => (
                <li key={site.id} className="flex items-center justify-between py-3">
                  <div>
                    <p className="font-medium text-slate-100">{site.name}</p>
                    <p className="text-xs text-slate-400">{site.location}</p>
                  </div>
                  <span className="rounded-full bg-emerald-500/15 px-2.5 py-1 text-xs font-medium text-emerald-300">
                    {site.active_workers_count} Active
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Team Roster List */}
        <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-100">Team Roster</h2>
            <span className="text-xs text-slate-400">{members.length} members</span>
          </div>

          {membersQuery.isLoading ? (
            <div className="py-6 text-sm text-slate-400">Loading team members...</div>
          ) : members.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-800 py-6 text-center text-sm text-slate-400">
              No team members found for this organization.
            </div>
          ) : (
            <ul className="divide-y divide-slate-800/80">
              {members.map((member) => (
                <li key={member.id} className="flex items-center justify-between gap-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-slate-100">{member.name}</p>
                    <p className="truncate text-xs text-slate-400">{member.email}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <span className="inline-block rounded-full bg-slate-800 px-2.5 py-0.5 text-xs capitalize text-slate-200">
                      {member.role}
                    </span>
                    <p className="mt-1 text-xs text-slate-400">
                      {member.site_name || 'Unassigned'}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </section>
  )
}

export default ManagerDashboard
