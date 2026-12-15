import { httpClient } from './http'

// --- Dashboard ---

export interface AdminServer {
  id: string
  name: string
  status: 'online' | 'offline' | 'starting' | 'stopping'
  players_connected: number
  uptime: string | null
  /** Servidor do lab (fraghub-power): ações e console seguem o estado real. */
  remote?: boolean
  vm?: string
  max_players?: number | null
  map?: string | null
}

export interface DashboardMetrics {
  total_players: number
  matches_today: number
  servers_online: number
  recent_logs: Array<{
    id: number
    action_type: string
    target_type?: string
    target_id?: number | null
    created_at: string
  }>
}

export const adminService = {
  // Dashboard
  getDashboard(): Promise<{ data: DashboardMetrics }> {
    return httpClient.get('/admin/dashboard')
  },

  // Players
  getPlayers(params: { page: number; limit: number; search?: string }): Promise<{
    data: Array<{
      id: number
      email: string
      display_name: string
      role: string
      banned_at: string | null
      created_at: string
    }>
    pagination: { page: number; limit: number; total: number }
  }> {
    const p = new URLSearchParams({ page: String(params.page), limit: String(params.limit) })
    if (params.search) p.set('search', params.search)
    return httpClient.get(`/admin/players?${p.toString()}`)
  },

  banPlayer(playerId: number, reason: string, durationDays: number | null = null): Promise<unknown> {
    return httpClient.post('/admin/players/ban', { player_id: playerId, reason, duration_days: durationDays })
  },

  unbanPlayer(playerId: number): Promise<unknown> {
    return httpClient.post('/admin/players/unban', { player_id: playerId })
  },

  /** Papel do jogador: organizador liga/desliga o servidor da noite de jogo. */
  setRole(playerId: number, role: 'player' | 'organizer') {
    return httpClient.patch(`/admin/players/${playerId}`, { role })
  },

  unlinkSteam(playerId: number | string): Promise<unknown> {
    return httpClient.delete(`/admin/players/${playerId}/steam`)
  },

  // Servers
  getServers(): Promise<{ data: AdminServer[] }> {
    return httpClient.get('/admin/servers')
  },

  controlServer(
    serverId: string,
    action: 'start' | 'stop' | 'restart',
  ): Promise<{ data?: { server?: AdminServer } }> {
    return httpClient.post(`/admin/servers/${serverId}/${action}`)
  },

  sendRcon(serverId: string, command: string): Promise<{ data: { output: string } }> {
    return httpClient.post(`/admin/servers/${serverId}/rcon`, { command })
  },

  // Logs
  getLogs(params: { page: number; limit: number; actionType?: string }): Promise<{
    data: Array<{
      id: number
      admin_id: number
      action_type: string
      target_type?: string
      target_id?: number
      details: Record<string, unknown>
      ip_address?: string
      created_at: string
    }>
    pagination: { page: number; limit: number; total: number }
  }> {
    const p = new URLSearchParams({ page: String(params.page), limit: String(params.limit) })
    if (params.actionType) p.set('action_type', params.actionType)
    return httpClient.get(`/admin/logs?${p.toString()}`)
  },

  // Plugin Config
  getPluginList(serverId: string): Promise<{ data: { plugins: string[] } }> {
    return httpClient.get(`/admin/servers/${serverId}/config`)
  },

  // note: aviso do servidor sobre o arquivo (o que é regravado a cada boot e como é aplicado).
  getPluginConfig(serverId: string, plugin: string): Promise<{ data: { content: string; note?: string } }> {
    return httpClient.get(`/admin/servers/${serverId}/config/${plugin}`)
  },

  savePluginConfig(
    serverId: string,
    plugin: string,
    content: string
  ): Promise<{ data: { success: boolean; applied?: boolean; message?: string; warning?: string } }> {
    return httpClient.put(`/admin/servers/${serverId}/config/${plugin}`, { content })
  },
}
