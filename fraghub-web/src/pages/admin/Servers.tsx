import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { adminService } from '@/services/adminService'
import { AdminHeader } from './AdminHeader'
import './Admin.css'

interface Server {
  id: string
  name: string
  service: string
  status: 'online' | 'offline'
  players_connected: number
  uptime: string
}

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

export function AdminServers() {
  const [servers, setServers] = useState<Server[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selectedServer, setSelectedServer] = useState<string | null>(null)
  const [rconHistory, setRconHistory] = useState<RconOutput[]>([])
  const [freeCommand, setFreeCommand] = useState('')
  const [rconLoading, setRconLoading] = useState(false)
  const [selectedMap, setSelectedMap] = useState(CS_MAPS[0])
  const [sayMessage, setSayMessage] = useState('')

  const fetchServers = useCallback(async () => {
    try {
      setLoading(true)
      const res = await adminService.getServers()
      setServers(res.data)
      setError(null)
    } catch {
      setError('Não foi possível carregar os servidores.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void fetchServers()
    const interval = setInterval(() => void fetchServers(), 30000)
    return () => clearInterval(interval)
  }, [fetchServers])

  const handleServerControl = async (serverId: string, action: 'start' | 'stop' | 'restart') => {
    try {
      await adminService.controlServer(serverId, action)
      void fetchServers()
    } catch {
      setError(`Não foi possível ${ACTION_LABEL[action]} o servidor.`)
    }
  }

  const sendCommand = async (command: string) => {
    if (!selectedServer || !command.trim() || rconLoading) return
    setRconLoading(true)
    const ts = new Date().toLocaleTimeString('pt-BR')
    try {
      const res = await adminService.sendRcon(selectedServer, command.trim())
      setRconHistory((h) => [{ command, output: res.data.output ?? '(ok)', ts }, ...h].slice(0, 50))
    } catch (err: unknown) {
      setRconHistory((h) =>
        [{ command, output: `Erro: ${(err as { error?: string }).error ?? 'erro desconhecido'}`, ts }, ...h].slice(0, 50)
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

      {error && <div className="error" role="alert">{error}</div>}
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
                <th>Uptime</th>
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
                    <span className={`status-badge status-${server.status}`}>{server.status}</span>
                  </td>
                  <td className="mono">{server.players_connected}</td>
                  <td className="mono cell-muted">{server.uptime}</td>
                  <td className="actions">
                    <button onClick={() => handleServerControl(server.id, 'start')} className="btn btn-sm btn-success">Ligar</button>
                    <button onClick={() => handleServerControl(server.id, 'restart')} className="btn btn-sm btn-secondary">Reiniciar</button>
                    <button onClick={() => handleServerControl(server.id, 'stop')} className="btn btn-sm btn-danger">Desligar</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {selectedServer && (
        <section className="admin-card">
          <h2>RCON — {servers.find((s) => s.id === selectedServer)?.name ?? selectedServer}</h2>

          {group('Partida e status', QUICK_COMMANDS[0].map(({ label, cmd, variant }) => (
            <button key={cmd} className={`btn btn-sm btn-${variant ?? 'secondary'}`} disabled={rconLoading} onClick={() => void sendCommand(cmd)} title={cmd}>
              {label}
            </button>
          )))}

          {group('Configurações de round', QUICK_COMMANDS[1].map(({ label, cmd }) => (
            <button key={cmd} className="btn btn-sm btn-secondary" disabled={rconLoading} onClick={() => void sendCommand(cmd)} title={cmd}>
              {label}
            </button>
          )))}

          {group('Modo de jogo', QUICK_COMMANDS[2].map(({ label, cmd, variant }) => (
            <button key={cmd} className={`btn btn-sm btn-${variant ?? 'secondary'}`} disabled={rconLoading} onClick={() => void sendCommand(cmd)} title={cmd}>
              {label}
            </button>
          )))}

          {group('Trocar mapa', <>
            <select aria-label="Mapa" className="select-input" value={selectedMap} onChange={(e) => setSelectedMap(e.target.value)}>
              {CS_MAPS.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
            <button className="btn btn-sm btn-primary" disabled={rconLoading} onClick={() => void sendCommand(`changelevel ${selectedMap}`)}>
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
                disabled={rconLoading || !sayMessage.trim()}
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
                placeholder="Comando RCON…"
                value={freeCommand}
                onChange={(e) => setFreeCommand(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') handleFreeCommand() }}
              />
              <button className="btn btn-primary" disabled={rconLoading || !freeCommand.trim()} onClick={handleFreeCommand}>
                {rconLoading ? '…' : 'Executar'}
              </button>
            </div>
          </div>
        </section>
      )}

      {!selectedServer && servers.length > 0 && (
        <p className="empty">Clique no nome de um servidor para abrir o console RCON.</p>
      )}
    </div>
  )
}
