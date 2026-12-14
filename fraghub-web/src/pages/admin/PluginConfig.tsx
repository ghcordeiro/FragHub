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

  const fetchPlugins = useCallback(async (id: string) => {
    try {
      setError(null)
      const res = await adminService.getPluginList(id)
      setPlugins(res.data.plugins ?? [])
      setSelectedPlugin('')
      setUnavailable(false)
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
    try {
      const res = await adminService.getPluginConfig(serverId, plugin)
      setContent(res.data.content ?? '')
      setOriginalContent(res.data.content ?? '')
    } catch (err: unknown) {
      // 404: a API não acha o arquivo do plugin no disco dela (servidor de jogo em outra máquina/contêiner).
      if ((err as ApiError).statusCode === 404) setUnavailable(true)
      else setError('Não foi possível carregar a configuração.')
    } finally {
      setLoading(false)
    }
  }

  const handlePluginChange = (plugin: string) => {
    setSelectedPlugin(plugin)
    setUnavailable(false)
    void loadConfig(plugin)
  }

  const handleSave = async () => {
    if (!selectedPlugin) return
    setSaving(true)
    setError(null)
    setSuccess(null)
    try {
      await adminService.savePluginConfig(serverId, selectedPlugin, content)
      setOriginalContent(content)
      setSuccess('Configuração salva com sucesso.')
    } catch {
      setError('Não foi possível salvar a configuração.')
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
          Configuração deste plugin não está disponível neste servidor: a API não encontrou o arquivo{' '}
          <span className="mono">{selectedPlugin}</span> no disco dela.
        </div>
      )}
      {loading && <div className="loading" role="status">Carregando configuração…</div>}

      {!loading && !unavailable && selectedPlugin && (
        <section className="admin-card">
          <label htmlFor="cfg-conteudo" className="field-label">{selectedPlugin}</label>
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
