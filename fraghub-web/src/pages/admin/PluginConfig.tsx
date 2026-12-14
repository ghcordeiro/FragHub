import { useCallback, useEffect, useState } from 'react'
import { adminService } from '@/services/adminService'
import type { ApiError } from '@/types/auth'
import { AdminHeader } from './AdminHeader'
import './Admin.css'

const SERVERS = [
  { id: 'cs2', label: 'CS2' },
  { id: 'csgo', label: 'CS:GO' },
]

export function AdminPluginConfig() {
  const [serverId, setServerId] = useState('cs2')
  const [plugins, setPlugins] = useState<string[]>([])
  const [selectedPlugin, setSelectedPlugin] = useState<string>('')
  const [content, setContent] = useState('')
  const [originalContent, setOriginalContent] = useState('')
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [unavailable, setUnavailable] = useState(false)
  // 409/503 da API: servidor de jogo desligado ou ligando (o arquivo fica na VM do CS2).
  const [offline, setOffline] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)

  const offlineMessage = (err: unknown) => {
    const e = err as ApiError
    if (e.statusCode === 409) return 'Ligue o servidor para editar: a configuração fica no servidor de jogo, que está desligado.'
    if (e.statusCode === 503) return `${e.error || 'Servidor ligando'}.`
    return null
  }

  const fetchPlugins = useCallback(async (id: string) => {
    try {
      setError(null)
      const res = await adminService.getPluginList(id)
      setPlugins(res.data.plugins ?? [])
      setSelectedPlugin('')
      setUnavailable(false)
      setOffline(null)
      setContent('')
      setOriginalContent('')
    } catch {
      setError('Não foi possível carregar a lista de plugins.')
    }
  }, [])

  useEffect(() => {
    void fetchPlugins(serverId)
  }, [serverId, fetchPlugins])

  const loadConfig = async (plugin: string) => {
    if (!plugin) return
    setLoading(true)
    setError(null)
    setSuccess(null)
    setUnavailable(false)
    setOffline(null)
    setNote(null)
    try {
      const res = await adminService.getPluginConfig(serverId, plugin)
      setContent(res.data.content ?? '')
      setOriginalContent(res.data.content ?? '')
      setNote(res.data.note ?? null)
    } catch (err: unknown) {
      // 404: o arquivo do plugin não existe no servidor (plugin não instalado ou fora deste servidor).
      const off = offlineMessage(err)
      if (off) setOffline(off)
      else if ((err as ApiError).statusCode === 404) setUnavailable(true)
      else setError('Não foi possível carregar a configuração.')
    } finally {
      setLoading(false)
    }
  }

  const handlePluginChange = (plugin: string) => {
    setSelectedPlugin(plugin)
    setUnavailable(false)
    setOffline(null)
    void loadConfig(plugin)
  }

  const handleSave = async () => {
    if (!selectedPlugin) return
    setSaving(true)
    setError(null)
    setSuccess(null)
    try {
      const res = await adminService.savePluginConfig(serverId, selectedPlugin, content)
      setOriginalContent(content)
      setSuccess(res?.data?.message ?? 'Configuração salva com sucesso.')
    } catch (err: unknown) {
      const e = err as ApiError
      setError(offlineMessage(err) ?? (e.statusCode === 400 && e.error ? e.error : 'Não foi possível salvar a configuração.'))
    } finally {
      setSaving(false)
    }
  }

  const isDirty = content !== originalContent

  return (
    <div className="admin-page">
      <AdminHeader title="Config. de plugins" subtitle="Edite o arquivo de configuração dos plugins do servidor de jogo." />

      <div className="toolbar">
        <div className="field">
          <label htmlFor="cfg-servidor">Servidor</label>
          <select id="cfg-servidor" className="select-input" value={serverId} onChange={(e) => setServerId(e.target.value)}>
            {SERVERS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </div>

        <div className="field">
          <label htmlFor="cfg-plugin">Plugin</label>
          <select
            id="cfg-plugin"
            className="select-input"
            value={selectedPlugin}
            onChange={(e) => handlePluginChange(e.target.value)}
            disabled={plugins.length === 0}
          >
            <option value="">Selecionar plugin…</option>
            {plugins.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </div>
      </div>

      {error && <div className="error" role="alert">{error}</div>}
      {success && <div className="success" role="status">{success}</div>}
      {unavailable && (
        <div className="notice" role="status">
          Configuração deste plugin não está disponível neste servidor: o arquivo de{' '}
          <span className="mono">{selectedPlugin}</span> não foi encontrado (o plugin está instalado e ligado?).
        </div>
      )}
      {offline && <div className="notice" role="status">{offline}</div>}
      {loading && <div className="loading" role="status">Carregando configuração…</div>}

      {!loading && !unavailable && !offline && selectedPlugin && (
        <section className="admin-card">
          <label htmlFor="cfg-conteudo" className="field-label">{selectedPlugin}</label>
          {note && <p className="notice">{note}</p>}
          <textarea
            id="cfg-conteudo"
            className="admin-textarea"
            value={content}
            onChange={(e) => { setContent(e.target.value); setSuccess(null) }}
            rows={24}
            spellCheck={false}
          />
          <div className="form-actions">
            <button className="btn btn-primary" onClick={handleSave} disabled={saving || !isDirty}>
              {saving ? 'Salvando…' : 'Salvar'}
            </button>
            {isDirty && (
              <button className="btn btn-secondary" onClick={() => { setContent(originalContent); setSuccess(null) }}>
                Descartar
              </button>
            )}
            {isDirty && <span className="dirty-hint">Alterações não salvas</span>}
          </div>
        </section>
      )}

      {!loading && !selectedPlugin && plugins.length > 0 && (
        <p className="empty">Selecione um plugin para editar a configuração.</p>
      )}
    </div>
  )
}
