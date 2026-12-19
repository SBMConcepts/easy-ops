import React from 'react'

export interface DashboardLoaderProps {
  message?: string
  sublabel?: string
  fullScreen?: boolean
  className?: string
}

export const DashboardLoader: React.FC<DashboardLoaderProps> = ({
  message = 'Loading EasyOps Workspace...',
  sublabel,
  fullScreen = true,
  className = '',
}) => {
  const containerClasses = fullScreen
    ? 'fixed inset-0 z-50 flex flex-col items-center justify-center bg-slate-950/80 backdrop-blur-sm px-4'
    : 'flex min-h-[200px] w-full flex-col items-center justify-center rounded-xl border border-slate-800/80 bg-slate-950/60 p-6'

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className={`${containerClasses} ${className}`.trim()}
    >
      <div className="relative flex h-12 w-12 items-center justify-center" aria-hidden="true">
        <div className="absolute inset-0 rounded-full border-2 border-slate-800" />
        <div className="absolute inset-0 animate-spin rounded-full border-2 border-transparent border-t-emerald-400" />
        <div className="h-2.5 w-2.5 rounded-full bg-emerald-400/90" />
      </div>

      <p className="mt-4 text-sm font-medium tracking-wide text-slate-100">{message}</p>

      {sublabel ? <p className="mt-1 text-xs text-slate-400">{sublabel}</p> : null}
    </div>
  )
}

export default DashboardLoader
