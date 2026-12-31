// src/app/dashboard/activity-logs/page.tsx
// Dedicated real-time 'Activity Logs' dashboard page powered by CentralEventDispatcher.
'use client'

import { ActivityLogs } from '@/components/dashboard/activity-logs'
import { useWorkspace } from '@/components/dashboard/workspace-context'
import { fa } from '@/lib/translations/fa'

export default function DashboardActivityLogsPage() {
  const { activeBusinessId, setActiveBusinessId, handleAccessRevoked } = useWorkspace()
  return (
    <ActivityLogs
      businessId={activeBusinessId || undefined}
      onBusinessChange={setActiveBusinessId}
      onAccessRevoked={handleAccessRevoked}
      title={fa.activityLogs.title}
      subtitle={fa.activityLogs.subtitle}
      showHeader={true}
      showInboxLink={true}
      showDateRangeFilter={true}
      enableRealtime={true}
    />
  )
}
