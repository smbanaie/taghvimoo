// src/app/dashboard/audit-logs/page.tsx
// Business Admin / Staff Audit Trail panel — uses the real-time ActivityLogs viewer
// powered by CentralEventDispatcher.
'use client'

import { ActivityLogs } from '@/components/dashboard/activity-logs'
import { useWorkspace } from '@/components/dashboard/workspace-context'
import { fa } from '@/lib/translations/fa'

export default function BusinessAuditLogsPage() {
  const { activeBusinessId, setActiveBusinessId, handleAccessRevoked } = useWorkspace()
  return (
    <ActivityLogs
      businessId={activeBusinessId || undefined}
      onBusinessChange={setActiveBusinessId}
      onAccessRevoked={handleAccessRevoked}
      title={fa.auditLogs.title}
      subtitle={fa.auditLogs.subtitle}
      showHeader={true}
      showInboxLink={true}
      showDateRangeFilter={true}
      enableRealtime={true}
    />
  )
}
