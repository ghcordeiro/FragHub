import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { adminService, type AdminServer } from '@/services/adminService'
import { AdminHeader } from './AdminHeader'
import './Admin.css'

type Action = 'start' | 'stop' | 'restart'

type Server = AdminServer

interface RconOutput {
  command: string
  output: string
  ts: string
}

const CS_MAPS = [
  'de_dust2', 'de_mirage', 'de_inferno', 'de_nuke',
  'de_overpass', 'de_vertigo', 'de_ancient', 'de_anubis',
]

const QUICK_COMMANDS: { label: string; cmd: string; variant?: string }[][] = [
  [
    { label: 'Status', cmd: 'status' },
    { label: 'Reiniciar Partida', cmd: 'mp_restartgame 1', variant: 'secondary' },
    { label: 'Cheats OFF', cmd: 'sv_cheats 0', variant: 'danger' },
    { label: 'Cheats ON', cmd: 'sv_cheats 1', variant: 'danger' },
  ],
  [
    { label: '30 Rounds', cmd: 'mp_maxrounds 30' },
    { label: '16 Rounds', cmd: 'mp_maxrounds 16' },
    { label: 'Freeze 15s', cmd: 'mp_freezetime 15' },
    { label: 'Freeze 3s', cmd: 'mp_freezetime 3' },
    { label: 'Buy 20s', cmd: 'mp_buytime 20' },
    { label: 'Buy 45s', cmd: 'mp_buytime 45' },
  ],
  [
    { label: 'Modo Competitivo', cmd: 'exec gamemode_competitive.cfg', variant: 'success' },
    { label: 'Modo Casual', cmd: 'exec gamemode_casual.cfg' },
  ],
]

const ACTION_LABEL = { start: 'ligar', stop: 'desligar', restart: 'reiniciar' } as const
const ACTION_BUSY = { start: 'Ligando…', stop: 'Desligando…', restart: 'Reiniciando…' } as const
const STATUS_LABEL = { online: 'online', offline: 'desligado', starting: 'ligando', stopping: 'desligando' } as const

/** Ações que fazem sentido no estado atual. Instalador avulso (sem estado real): todas, como antes. */
export function allowedActions(s: Server): Record<Action, boolean> {
  if (!s.remote) return { start: true, restart: true, stop: true }
  return {
    start: s.status === 'offline',
    restart: s.status === 'online',
    stop: s.status === 'online' || s.vm === 'RUNNING' || s.vm === 'STARTING',
  }
}

const consoleReady = (s: Server | undefined) => !!s && (!s.remote || s.status === 'online')
const errorText = (err: unknown) => (err as { error?: string } | null)?.error

export function AdminServers() {
  const [servers, setServers] = useState<Server[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [selectedServer, setSelectedServer] = useState<string | null>(null)
  const [rconHistory, setRconHistory] = useState<RconOutput[]>([])
  const [freeCommand, setFreeCommand] = useState('')
  const [rconLoading, setRconLoading] = useState(false)
  const [selectedMap, setSelectedMap] = useState(CS_MAPS[0])
  const [sayMessage, setSayMessage] = useState('')
  const [busy, setBusy] = useState<{ id: string; action: Action } | null>(null)
  const [confirm, setConfirm] = useState<{ id: string; action: 'stop' | 'restart' } | null>(null)

  const fetchServers = useCallback(async () => {
    try {
      const res = await adminService.getServers()
      setServers(res.data)
      setError(null)
    } catch {
      setError('Não foi possível carregar os servidores.')
    } finally {
      setLoading(false)
    }
  }, [])

  // Polling leve: 5 s enquanto algo liga/desliga (ou logo depois de uma ação), 30 s parado.
  const transitioning = busy !== null || servers.some((s) => s.status === 'starting' || s.status === 'stopping')
  useEffect(() => {
    void fetchServers()
    const interval = setInterval(() => void fetchServers(), transitioning ? 5000 : 30000)
    return () => clearInterval(interval)
  }, [fetchServers, transitioning])

  const handleServerControl = async (serverId: string, action: Action) => {
    setConfirm(null)
    setBusy({ id: serverId, action })
    try {
      const res = await adminService.controlServer(serverId, action)
      const updated = res.data?.server
      if (updated) setServers((list) => list.map((s) => (s.id === updated.id ? updated : s)))
      setActionError(null)
      await fetchServers()
    } catch (err: unknown) {
      setActionError(errorText(err) ?? `Não foi possível ${ACTION_LABEL[action]} o servidor.`)
    } finally {
      setBusy(null)
    }
  }

  const askOrRun = (serverId: string, action: Action) => {
    if (action === 'start') void handleServerControl(serverId, action)
    else setConfirm({ id: serverId, action })
  }

  const selected = servers.find((s) => s.id === selectedServer)
  const consoleOn = consoleReady(selected)
  const showUptime = servers.some((s) => s.uptime)

  const sendCommand = async (command: string) => {
    if (!selectedServer || !command.trim() || rconLoading || !consoleOn) return
    setRconLoading(true)
    const ts = new Date().toLocaleTimeString('pt-BR')
    try {
      const res = await adminService.sendRcon(selectedServer, command.trim())
      setRconHistory((h) => [{ command, output: res.data.output ?? '(ok)', ts }, ...h].slice(0, 50))
    } catch (err: unknown) {
      setRconHistory((h) =>
        [{ command, output: `Erro: ${errorText(err) ?? 'erro desconhecido'}`, ts }, ...h].slice(0, 50)
      )
    } finally {
      setRconLoading(false)
    }
  }

  const handleFreeCommand = () => {
    void sendCommand(freeCommand)
    setFreeCommand('')
  }

  const group = (label: string, children: ReactNode) => (
    <div className="rcon-group">
      <span className="field-label">{label}</span>
      <div className="btn-row">{children}</div>
    </div>
  )

  return (
    <div className="admin-page">
      <AdminHeader title="Servidores" subtitle="Ligue, desligue e mande comandos RCON." />

      {(actionError ?? error) && <div className="error" role="alert">{actionError ?? error}</div>}
      {loading && servers.length === 0 && <div className="loading" role="status">Carregando servidores…</div>}
      {!loading && !error && servers.length === 0 && <p className="empty">Nenhum servidor configurado.</p>}

      {servers.length > 0 && (
        <div className="table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Nome</th>
                <th>Status</th>
                <th>Jogadores</th>
                {showUptime && <th>Uptime</th>}
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {servers.map((server) => (
                <tr
                  key={server.id}
                  className={selectedServer === server.id ? 'selected-row' : undefined}
                >
                  <td>
                    <button
                      className="row-link"
                      aria-pressed={selectedServer === server.id}
                      onClick={() => { setSelectedServer(server.id); setRconHistory([]) }}
                    >
                      {server.name}
                    </button>
                  </td>
                  <td>
                    <span className={`status-badge status-${server.status}`}>{STATUS_LABEL[server.status] ?? server.status}</span>
                  </td>
                  <td className="mono">
                    {server.players_connected}
                    {server.max_players ? `/${server.max_players}` : ''}
                    {server.map && <span className="cell-muted"> · {server.map}</span>}
                  </td>
                  {showUptime && <td className="mono cell-muted">{server.uptime ?? '—'}</td>}
                  <td className="actions">
                    {busy?.id === server.id ? (
                      <span className="cell-muted" role="status">{ACTION_BUSY[busy.action]}</span>
                    ) : (
                      <>
                        {allowedActions(server).start && (
                          <button onClick={() => askOrRun(server.id, 'start')} disabled={busy !== null} className="btn btn-sm btn-success">Ligar</button>
                        )}
                        {allowedActions(server).restart && (
                          <button onClick={() => askOrRun(server.id, 'restart')} disabled={busy !== null} className="btn btn-sm btn-secondary">Reiniciar</button>
                        )}
                        {allowedActions(server).stop && (
                          <button onClick={() => askOrRun(server.id, 'stop')} disabled={busy !== null} className="btn btn-sm btn-danger">Desligar</button>
                        )}
                        {server.status === 'starting' && !allowedActions(server).stop && <span className="cell-muted">Ligando…</span>}
                        {server.status === 'stopping' && <span className="cell-muted">Desligando…</span>}
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {selectedServer && (
        <section className="admin-card">
          <h2>RCON — {selected?.name ?? selectedServer}</h2>

          {!consoleOn && (
            <div className="notice" role="status">
              {selected?.status === 'starting'
                ? 'Servidor ligando: o console abre quando o jogo estiver no ar (2 a 5 min).'
                : 'Servidor desligado: ligue para usar o console.'}
            </div>
          )}

          {group('Partida e status', QUICK_COMMANDS[0].map(({ label, cmd, variant }) => (
            <button key={cmd} className={`btn btn-sm btn-${variant ?? 'secondary'}`} disabled={rconLoading || !consoleOn} onClick={() => void sendCommand(cmd)} title={cmd}>
              {label}
            </button>
          )))}

          {group('Configurações de round', QUICK_COMMANDS[1].map(({ label, cmd }) => (
            <button key={cmd} className="btn btn-sm btn-secondary" disabled={rconLoading || !consoleOn} onClick={() => void sendCommand(cmd)} title={cmd}>
              {label}
            </button>
          )))}

          {group('Modo de jogo', QUICK_COMMANDS[2].map(({ label, cmd, variant }) => (
            <button key={cmd} className={`btn btn-sm btn-${variant ?? 'secondary'}`} disabled={rconLoading || !consoleOn} onClick={() => void sendCommand(cmd)} title={cmd}>
              {label}
            </button>
          )))}

          {group('Trocar mapa', <>
            <select aria-label="Mapa" className="select-input" disabled={!consoleOn} value={selectedMap} onChange={(e) => setSelectedMap(e.target.value)}>
              {CS_MAPS.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
            <button className="btn btn-sm btn-primary" disabled={rconLoading || !consoleOn} onClick={() => void sendCommand(`changelevel ${selectedMap}`)}>
              Trocar mapa
            </button>
          </>)}

          <div className="rcon-group">
            <label htmlFor="rcon-say" className="field-label">Anúncio no servidor</label>
            <div className="console-input">
              <input
                id="rcon-say"
                type="text"
                className="input-field"
                disabled={!consoleOn}
                placeholder="Mensagem para todos os jogadores…"
                value={sayMessage}
                onChange={(e) => setSayMessage(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && sayMessage.trim()) {
                    void sendCommand(`say ${sayMessage.trim()}`)
                    setSayMessage('')
                  }
                }}
              />
              <button
                className="btn btn-primary"
                disabled={rconLoading || !consoleOn || !sayMessage.trim()}
                onClick={() => { void sendCommand(`say ${sayMessage.trim()}`); setSayMessage('') }}
              >
                Enviar
              </button>
            </div>
          </div>

          {rconHistory.length > 0 && (
            <div className="console-output" role="log" aria-label="Saída do RCON">
              {rconHistory.map((entry, i) => (
                <div key={i} className="console-entry">
                  <span className="console-ts">[{entry.ts}]</span>{' '}
                  <span className="console-cmd">{entry.command}</span>
                  {'\n'}{entry.output}
                </div>
              ))}
            </div>
          )}

          <div className="rcon-group">
            <label htmlFor="rcon-livre" className="field-label">Console livre</label>
            <div className="console-input">
              <input
                id="rcon-livre"
                type="text"
                className="input-field mono"
                disabled={!consoleOn}
                placeholder="Comando RCON…"
                value={freeCommand}
                onChange={(e) => setFreeCommand(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') handleFreeCommand() }}
              />
              <button className="btn btn-primary" disabled={rconLoading || !consoleOn || !freeCommand.trim()} onClick={handleFreeCommand}>
                {rconLoading ? '…' : 'Executar'}
              </button>
            </div>
          </div>
        </section>
      )}

      {!selectedServer && servers.length > 0 && (
        <p className="empty">Clique no nome de um servidor para abrir o console RCON.</p>
      )}
      {confirm && (
        <div className="modal-overlay">
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="servidor-confirma">
            <h2 id="servidor-confirma">{confirm.action === 'stop' ? 'Desligar o servidor?' : 'Reiniciar o servidor?'}</h2>
            <p>
              {confirm.action === 'stop'
                ? 'Quem estiver jogando cai e a partida em andamento se perde.'
                : 'O jogo fecha e sobe de novo (1 a 3 min): quem estiver jogando cai.'}
              {(() => {
                const n = servers.find((s) => s.id === confirm.id)?.players_connected ?? 0
                return n > 0 ? ` Agora tem ${n} jogando.` : ''
              })()}
            </p>
            <div className="modal-actions">
              <button onClick={() => setConfirm(null)} className="btn btn-secondary">
                Cancelar
              </button>
              <button onClick={() => void handleServerControl(confirm.id, confirm.action)} className="btn btn-danger">
                {confirm.action === 'stop' ? 'Desligar' : 'Reiniciar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
