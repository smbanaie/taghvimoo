// src/components/dashboard/workspace-context.tsx
'use client'

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react'
import {
  hasCapability as roleHasCapability,
  type BusinessCapability,
} from '@/lib/auth/capabilities'
import type {
  BusinessInvitationRecord,
  BusinessMemberRoleValue,
  BusinessRecord,
} from '@/lib/tenants/types'

export interface WorkspaceBusiness extends BusinessRecord {
  myRole: BusinessMemberRoleValue
  roleLabelFa: string
  myBranchId: string | null
  myBranchName: string | null
  myMemberId: string | null
  capabilities: BusinessCapability[]
}

export interface PendingInviteItem extends BusinessInvitationRecord {
  roleLabelFa?: string
}

interface WorkspaceContextValue {
  businesses: WorkspaceBusiness[]
  activeBusiness: WorkspaceBusiness | null
  activeBusinessId: string
  allBusinessesMode: boolean
  setActiveBusinessId: (id: string) => void
  setAllBusinessesMode: (enabled: boolean) => void
  myRole: BusinessMemberRoleValue | null
  myBranchId: string | null
  myBranchName: string | null
  hasCapability: (capability: BusinessCapability) => boolean
  pendingInvites: PendingInviteItem[]
  loadingWorkspaces: boolean
  revokedNotice: string | null
  clearRevokedNotice: () => void
  refreshWorkspaces: () => Promise<WorkspaceBusiness[]>
  handleAccessRevoked: (reason?: string) => Promise<void>
}

const STORAGE_KEY = 'tt_active_business_id'
const ALL_MODE_KEY = 'tt_all_businesses_mode'

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null)

function readPreferredBusinessId(): string {
  if (typeof window === 'undefined') return ''
  try {
    const params = new URLSearchParams(window.location.search)
    const fromUrl = params.get('businessId')?.trim()
    if (fromUrl) return fromUrl
    return window.localStorage.getItem(STORAGE_KEY) || ''
  } catch {
    return ''
  }
}

function readAllMode(): boolean {
  if (typeof window === 'undefined') return false
  try {
    return window.localStorage.getItem(ALL_MODE_KEY) === '1'
  } catch {
    return false
  }
}

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const [businesses, setBusinesses] = useState<WorkspaceBusiness[]>([])
  const [activeBusinessId, setActiveBusinessIdState] = useState<string>('')
  const [allBusinessesMode, setAllBusinessesModeState] = useState<boolean>(false)
  const [pendingInvites, setPendingInvites] = useState<PendingInviteItem[]>([])
  const [loadingWorkspaces, setLoadingWorkspaces] = useState<boolean>(true)
  const [revokedNotice, setRevokedNotice] = useState<string | null>(null)

  const refreshWorkspaces = useCallback(async (): Promise<WorkspaceBusiness[]> => {
    try {
      const [bizRes, invRes] = await Promise.all([
        fetch('/api/v1/businesses', { credentials: 'include' }),
        fetch('/api/v1/invitations/mine', { credentials: 'include' }),
      ])

      const bizData = bizRes.ok ? await bizRes.json() : { businesses: [] }
      const invData = invRes.ok ? await invRes.json() : { invitations: [] }
      const list: WorkspaceBusiness[] = Array.isArray(bizData.businesses)
        ? bizData.businesses
        : []

      setBusinesses(list)
      setPendingInvites(Array.isArray(invData.invitations) ? invData.invitations : [])

      setActiveBusinessIdState((prev) => {
        if (prev && list.some((b) => b.id === prev)) return prev
        const preferred = readPreferredBusinessId()
        if (preferred && list.some((b) => b.id === preferred)) return preferred
        return list[0]?.id || ''
      })

      if (list.length <= 1) {
        setAllBusinessesModeState(false)
      }
      return list
    } catch {
      return []
    } finally {
      setLoadingWorkspaces(false)
    }
  }, [])

  useEffect(() => {
    setAllBusinessesModeState(readAllMode())
    void refreshWorkspaces()
  }, [refreshWorkspaces])

  const setActiveBusinessId = useCallback((id: string) => {
    setActiveBusinessIdState(id)
    setAllBusinessesModeState(false)
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(STORAGE_KEY, id)
        window.localStorage.setItem(ALL_MODE_KEY, '0')
      } catch {
        // ignore storage errors
      }
    }
  }, [])

  const setAllBusinessesMode = useCallback((enabled: boolean) => {
    setAllBusinessesModeState(enabled)
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(ALL_MODE_KEY, enabled ? '1' : '0')
      } catch {
        // ignore storage errors
      }
    }
  }, [])

  const handleAccessRevoked = useCallback(
    async (reason?: string) => {
      setRevokedNotice(
        reason || 'دسترسی شما به این کسب‌وکار تغییر کرده یا لغو شده است. فهرست کسب‌وکارها بروزرسانی شد.',
      )
      const list = await refreshWorkspaces()
      if (list.length > 0) {
        setActiveBusinessId(list[0].id)
      } else {
        setActiveBusinessIdState('')
      }
    },
    [refreshWorkspaces, setActiveBusinessId],
  )

  const activeBusiness = useMemo(
    () => businesses.find((b) => b.id === activeBusinessId) ?? businesses[0] ?? null,
    [businesses, activeBusinessId],
  )

  const myRole = activeBusiness?.myRole ?? null

  const hasCapability = useCallback(
    (capability: BusinessCapability) => {
      if (!activeBusiness) return false
      if (Array.isArray(activeBusiness.capabilities)) {
        return activeBusiness.capabilities.includes(capability)
      }
      return roleHasCapability(activeBusiness.myRole, capability)
    },
    [activeBusiness],
  )

  const value = useMemo<WorkspaceContextValue>(
    () => ({
      businesses,
      activeBusiness,
      activeBusinessId: activeBusiness?.id || '',
      allBusinessesMode: businesses.length > 1 && allBusinessesMode,
      setActiveBusinessId,
      setAllBusinessesMode,
      myRole,
      myBranchId: activeBusiness?.myBranchId ?? null,
      myBranchName: activeBusiness?.myBranchName ?? null,
      hasCapability,
      pendingInvites,
      loadingWorkspaces,
      revokedNotice,
      clearRevokedNotice: () => setRevokedNotice(null),
      refreshWorkspaces,
      handleAccessRevoked,
    }),
    [
      businesses,
      activeBusiness,
      allBusinessesMode,
      setActiveBusinessId,
      setAllBusinessesMode,
      myRole,
      hasCapability,
      pendingInvites,
      loadingWorkspaces,
      revokedNotice,
      refreshWorkspaces,
      handleAccessRevoked,
    ],
  )

  return (
    <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>
  )
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext)
  if (!ctx) {
    throw new Error('useWorkspace must be used within WorkspaceProvider')
  }
  return ctx
}
