import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ProtectedRoute } from '@/components/ProtectedRoute'
import { Button } from '@/components/ui/Button'
import { ErrorAlert } from '@/components/ui/ErrorAlert'
import { LoadingSpinner } from '@/components/ui/LoadingSpinner'
import { useSession } from '@/hooks/useSession'
import { skinsService } from '@/services/skinsService'
import type { ApiError } from '@/types/auth'
import type {
  AgentCatalogEntry,
  GloveCatalogEntry,
  MusicCatalogEntry,
  SkinCatalogEntry,
  WeaponPaintsLoadout,
} from '@/types/skins'
import styles from './SkinsPage.module.css'

type TabId = 'weapons' | 'gloves' | 'agents' | 'music'

function paintKey(row: { weapon_defindex: number; paint: number | string }): string {
  return `${row.weapon_defindex}:${String(row.paint)}`
}

function toPaintNumber(paint: number | string): number {
  if (typeof paint === 'number' && Number.isFinite(paint)) return paint
  const n = Number.parseInt(String(paint), 10)
  return Number.isFinite(n) ? n : 0
}

export function SkinsPage() {
  const { user } = useSession()
  const [tab, setTab] = useState<TabId>('weapons')
  const [team, setTeam] = useState<2 | 3>(3)

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)

  const [skinRows, setSkinRows] = useState<SkinCatalogEntry[]>([])
  const [gloveRows, setGloveRows] = useState<GloveCatalogEntry[]>([])
  const [agentRows, setAgentRows] = useState<AgentCatalogEntry[]>([])
  const [musicRows, setMusicRows] = useState<MusicCatalogEntry[]>([])
  const [loadout, setLoadout] = useState<WeaponPaintsLoadout | null>(null)

  const [wpnDef, setWpnDef] = useState<number | null>(null)
  const [wpnPaintKey, setWpnPaintKey] = useState<string | null>(null)
  const [wear, setWear] = useState(0.000001)
  const [seed, setSeed] = useState(0)
  const [stattrak, setStattrak] = useState(false)
  const [nametag, setNametag] = useState('')

  const [gloveDef, setGloveDef] = useState<number | null>(null)
  const [glovePaintKey, setGlovePaintKey] = useState<string | null>(null)

  const [agentModel, setAgentModel] = useState<string | null>(null)

  const [musicId, setMusicId] = useState<string | null>(null)

  const weaponOptions = useMemo(() => {
    const m = new Map<number, string>()
    for (const r of skinRows) {
      if (!m.has(r.weapon_defindex)) {
        m.set(r.weapon_defindex, r.weapon_name || `weapon_defindex ${r.weapon_defindex}`)
      }
    }
    return [...m.entries()].sort((a, b) => a[0] - b[0])
  }, [skinRows])

  const paintsForWeapon = useMemo(() => {
    if (wpnDef == null) return []
    return skinRows.filter((r) => r.weapon_defindex === wpnDef)
  }, [skinRows, wpnDef])

  const selectedWeaponPaint = useMemo(() => {
    if (!wpnPaintKey) return null
    return paintsForWeapon.find((p) => paintKey(p) === wpnPaintKey) ?? null
  }, [paintsForWeapon, wpnPaintKey])

  const gloveModels = useMemo(() => {
    const m = new Map<number, string>()
    for (const r of gloveRows) {
      if (r.weapon_defindex === 0) continue
      if (!m.has(r.weapon_defindex)) {
        const label = r.paint_name.split('|').pop()?.trim() || `Modelo ${r.weapon_defindex}`
        m.set(r.weapon_defindex, label)
      }
    }
    return [...m.entries()].sort((a, b) => a[0] - b[0])
  }, [gloveRows])

  const paintsForGlove = useMemo(() => {
    if (gloveDef == null) return []
    return gloveRows.filter((r) => r.weapon_defindex === gloveDef)
  }, [gloveRows, gloveDef])

  const selectedGlovePaint = useMemo(() => {
    if (!glovePaintKey) return null
    return paintsForGlove.find((p) => paintKey(p) === glovePaintKey) ?? null
  }, [glovePaintKey, paintsForGlove])

  const agentsForTeam = useMemo(
    () => agentRows.filter((a) => a.team === team && a.model !== 'null'),
    [agentRows, team],
  )

  const refreshLoadout = useCallback(async () => {
    const data = await skinsService.getLoadout()
    setLoadout(data)
  }, [])

  useEffect(() => {
    const run = async () => {
      setError(null)
      setInfo(null)
      setLoading(true)
      try {
        const [s, g, a, m] = await Promise.all([
          skinsService.getSkinsEn(),
          skinsService.getGlovesEn(),
          skinsService.getAgentsEn(),
          skinsService.getMusicEn(),
        ])
        setSkinRows(s)
        setGloveRows(g)
        setAgentRows(a)
        setMusicRows(m)
        await refreshLoadout()
      } catch (e) {
        const ae = e as ApiError
        if (ae.code === 'SKINS_DISABLED') {
          setError('As skins estão desligadas neste servidor.')
        } else if (ae.statusCode === 428 || ae.code === 'STEAM_REQUIRED') {
          setError(
            'É necessário vincular a sua conta Steam no perfil para escolher skins neste servidor.',
          )
        } else {
          setError(ae.error || 'Erro ao carregar catálogo ou loadout.')
        }
      } finally {
        setLoading(false)
      }
    }
    void run()
  }, [refreshLoadout])

  useEffect(() => {
    if (weaponOptions.length === 0) return
    if (wpnDef != null && weaponOptions.some(([d]) => d === wpnDef)) return
    setWpnDef(weaponOptions[0]![0])
  }, [weaponOptions, wpnDef])

  useEffect(() => {
    if (paintsForWeapon.length === 0) {
      setWpnPaintKey(null)
      return
    }
    const firstKey = paintKey(paintsForWeapon[0]!)
    setWpnPaintKey((prev) => {
      if (prev && paintsForWeapon.some((p) => paintKey(p) === prev)) return prev
      return firstKey
    })
  }, [paintsForWeapon])

  useEffect(() => {
    if (gloveModels.length === 0) return
    if (gloveDef != null && gloveModels.some(([d]) => d === gloveDef)) return
    setGloveDef(gloveModels[0]![0])
  }, [gloveModels, gloveDef])

  useEffect(() => {
    if (paintsForGlove.length === 0) {
      setGlovePaintKey(null)
      return
    }
    const firstKey = paintKey(paintsForGlove[0]!)
    setGlovePaintKey((prev) => {
      if (prev && paintsForGlove.some((p) => paintKey(p) === prev)) return prev
      return firstKey
    })
  }, [paintsForGlove])

  useEffect(() => {
    if (agentsForTeam.length === 0) {
      setAgentModel(null)
      return
    }
    setAgentModel((prev) => {
      if (prev && agentsForTeam.some((a) => a.model === prev)) return prev
      return agentsForTeam[0]!.model
    })
  }, [agentsForTeam])

  useEffect(() => {
    if (musicRows.length === 0) {
      setMusicId(null)
      return
    }
    setMusicId((prev) => {
      if (prev && musicRows.some((x) => x.id === prev)) return prev
      return musicRows[0]!.id
    })
  }, [musicRows])

  const handleSaveWeapons = async () => {
    if (wpnDef == null || !selectedWeaponPaint) {
      setError('Selecione uma arma e um acabamento.')
      return
    }
    setSaving(true)
    setError(null)
    setInfo(null)
    try {
      await skinsService.patchLoadout({
        type: 'weapon',
        team,
        index: wpnDef,
        paint: toPaintNumber(selectedWeaponPaint.paint),
        wear,
        seed,
        stattrak: stattrak ? 1 : 0,
        nametag: nametag.trim() === '' ? undefined : nametag.trim(),
      })
      await refreshLoadout()
      setInfo('Arma atualizada. No jogo, use !wp ou reentre no servidor para atualizar.')
    } catch (e) {
      const ae = e as ApiError
      setError(ae.error || 'Falha ao salvar arma.')
    } finally {
      setSaving(false)
    }
  }

  const handleSaveGloves = async () => {
    if (gloveDef == null || !selectedGlovePaint) {
      setError('Selecione luvas e um acabamento.')
      return
    }
    setSaving(true)
    setError(null)
    setInfo(null)
    try {
      await skinsService.patchLoadout({
        type: 'gloves',
        team,
        index: gloveDef,
        paint: toPaintNumber(selectedGlovePaint.paint),
        wear: 0.000001,
        seed: 0,
        stattrak: 0,
      })
      await refreshLoadout()
      setInfo('Luvas atualizadas.')
    } catch (e) {
      const ae = e as ApiError
      setError(ae.error || 'Falha ao salvar luvas.')
    } finally {
      setSaving(false)
    }
  }

  const handleSaveAgent = async () => {
    if (!agentModel) {
      setError('Selecione um agente.')
      return
    }
    setSaving(true)
    setError(null)
    setInfo(null)
    try {
      await skinsService.patchLoadout({
        type: 'agents',
        team,
        index: agentModel,
      })
      await refreshLoadout()
      setInfo('Agente atualizado.')
    } catch (e) {
      const ae = e as ApiError
      setError(ae.error || 'Falha ao salvar agente.')
    } finally {
      setSaving(false)
    }
  }

  const handleResetAgent = async () => {
    setSaving(true)
    setError(null)
    setInfo(null)
    try {
      await skinsService.patchLoadout({
        type: 'agents',
        team,
        index: 'default',
      })
      await refreshLoadout()
      setInfo('Agente resetado para o lado selecionado.')
    } catch (e) {
      const ae = e as ApiError
      setError(ae.error || 'Falha ao resetar agente.')
    } finally {
      setSaving(false)
    }
  }

  const handleSaveMusic = async () => {
    if (!musicId) {
      setError('Selecione um kit de música.')
      return
    }
    setSaving(true)
    setError(null)
    setInfo(null)
    try {
      await skinsService.patchLoadout({
        type: 'mvp',
        team,
        index: Number.parseInt(musicId, 10),
      })
      await refreshLoadout()
      setInfo('Música MVP atualizada.')
    } catch (e) {
      const ae = e as ApiError
      setError(ae.error || 'Falha ao salvar música.')
    } finally {
      setSaving(false)
    }
  }

  const steamLinked = !!(user?.steamId && String(user.steamId).length >= 17)

  return (
    <ProtectedRoute>
      <div className={styles.page}>
        <h1 className={styles.title}>CS2 WeaponPaints</h1>
        <p className={styles.sub}>
          Escolha as skins do lado <strong>T (2)</strong> ou <strong>CT (3)</strong>. Requer servidor
          com plugin WeaponPaints e base <code>wp_*</code> aplicada pelo instalador FragHub.
        </p>

        {!steamLinked && (
          <p className={styles.hint}>
            Sua conta Steam ainda não está vinculada. <Link to="/players/me">Vincule no perfil</Link>{' '}
            para salvar skins.
          </p>
        )}

        {error && (
          <div style={{ marginBottom: '1rem' }}>
            <ErrorAlert>{error}</ErrorAlert>
            {(error.includes('Steam') || error.includes('steam')) && (
              <div className={styles.actions} style={{ marginTop: 'var(--sp-sm)' }}>
                <Link to="/players/me">
                  <Button variant="ghost" size="md">
                    Abrir perfil
                  </Button>
                </Link>
              </div>
            )}
          </div>
        )}
        {info && <div className={styles.hint}>{info}</div>}

        {loading ? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: '3rem 0' }}>
            <LoadingSpinner size="lg" />
          </div>
        ) : (
          <>
            <div className={styles.tabs}>
              {(
                [
                  ['weapons', 'Armas'],
                  ['gloves', 'Luvas'],
                  ['agents', 'Agentes'],
                  ['music', 'Música MVP'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={`${styles.tab}${tab === id ? ` ${styles.tabActive}` : ''}`}
                  onClick={() => setTab(id)}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className={styles.panel}>
              <div className={styles.row}>
                <span>Lado</span>
                <div className={styles.teamToggle}>
                  <button
                    type="button"
                    className={`${styles.tab}${team === 2 ? ` ${styles.tabActive}` : ''}`}
                    onClick={() => setTeam(2)}
                  >
                    T (2)
                  </button>
                  <button
                    type="button"
                    className={`${styles.tab}${team === 3 ? ` ${styles.tabActive}` : ''}`}
                    onClick={() => setTeam(3)}
                  >
                    CT (3)
                  </button>
                </div>
              </div>
            </div>

            {tab === 'weapons' && (
              <div className={styles.panel}>
                <div className={styles.row}>
                  <label htmlFor="weapon">Arma (defindex)</label>
                  <select
                    id="weapon"
                    className={styles.select}
                    value={wpnDef ?? ''}
                    onChange={(e) => setWpnDef(Number.parseInt(e.target.value, 10))}
                  >
                    {weaponOptions.map(([def, label]) => (
                      <option key={def} value={def}>
                        {label} ({def})
                      </option>
                    ))}
                  </select>
                </div>
                <p className={styles.hint}>Acabamentos disponíveis (clique para selecionar):</p>
                <div className={styles.grid}>
                  {paintsForWeapon.map((p) => {
                    const pk = paintKey(p)
                    const active = pk === wpnPaintKey
                    return (
                      <button
                        key={pk}
                        type="button"
                        className={`${styles.tile}${active ? ` ${styles.tileActive}` : ''}`}
                        onClick={() => setWpnPaintKey(pk)}
                        title={p.paint_name}
                      >
                        {p.image ? (
                          <img src={p.image} alt="" className={styles.img} loading="lazy" />
                        ) : (
                          <div className={styles.img} />
                        )}
                        <div className={styles.caption}>{p.paint_name}</div>
                      </button>
                    )
                  })}
                </div>
                <div className={styles.row}>
                  <label htmlFor="wear">Wear</label>
                  <input
                    id="wear"
                    type="number"
                    step={0.000001}
                    min={0}
                    max={1}
                    className={styles.input}
                    value={wear}
                    onChange={(e) => setWear(Number.parseFloat(e.target.value))}
                  />
                </div>
                <div className={styles.row}>
                  <label htmlFor="seed">Seed</label>
                  <input
                    id="seed"
                    type="number"
                    min={0}
                    max={1000}
                    className={styles.input}
                    value={seed}
                    onChange={(e) => setSeed(Number.parseInt(e.target.value, 10) || 0)}
                  />
                </div>
                <div className={styles.row}>
                  <span>StatTrak</span>
                  <div className={styles.checkboxRow}>
                    <input
                      id="stattrak"
                      type="checkbox"
                      checked={stattrak}
                      onChange={(e) => setStattrak(e.target.checked)}
                    />
                    <label htmlFor="stattrak" className={styles.hint}>
                      Ativar (1)
                    </label>
                  </div>
                </div>
                <div className={styles.row}>
                  <label htmlFor="nametag">Nametag</label>
                  <input
                    id="nametag"
                    className={styles.input}
                    maxLength={128}
                    placeholder="Opcional"
                    value={nametag}
                    onChange={(e) => setNametag(e.target.value)}
                  />
                </div>
                <div className={styles.actions}>
                  <Button variant="primary" size="md" disabled={saving} onClick={handleSaveWeapons}>
                    {saving ? 'Salvando…' : 'Salvar arma'}
                  </Button>
                </div>
              </div>
            )}

            {tab === 'gloves' && (
              <div className={styles.panel}>
                <div className={styles.row}>
                  <label htmlFor="glove-model">Modelo de luva</label>
                  <select
                    id="glove-model"
                    className={styles.select}
                    value={gloveDef ?? ''}
                    onChange={(e) => setGloveDef(Number.parseInt(e.target.value, 10))}
                  >
                    {gloveModels.map(([def, label]) => (
                      <option key={def} value={def}>
                        {label} ({def})
                      </option>
                    ))}
                  </select>
                </div>
                <div className={styles.grid}>
                  {paintsForGlove.map((p) => {
                    const pk = paintKey(p)
                    const active = pk === glovePaintKey
                    return (
                      <button
                        key={pk}
                        type="button"
                        className={`${styles.tile}${active ? ` ${styles.tileActive}` : ''}`}
                        onClick={() => setGlovePaintKey(pk)}
                        title={p.paint_name}
                      >
                        {p.image ? (
                          <img src={p.image} alt="" className={styles.img} loading="lazy" />
                        ) : (
                          <div className={styles.img} />
                        )}
                        <div className={styles.caption}>{p.paint_name}</div>
                      </button>
                    )
                  })}
                </div>
                <p className={styles.hint}>
                  Para remover luvas de um lado, a API também aceita{' '}
                  <code>{`paint: 'ct'`}</code>/<code>{`paint: 't'`}</code> — UI simples foca em escolher
                  skin.
                </p>
                <div className={styles.actions}>
                  <Button variant="primary" size="md" disabled={saving} onClick={handleSaveGloves}>
                    {saving ? 'Salvando…' : 'Salvar luvas'}
                  </Button>
                </div>
              </div>
            )}

            {tab === 'agents' && (
              <div className={styles.panel}>
                <div className={styles.row}>
                  <label htmlFor="agent">Agente</label>
                  <select
                    id="agent"
                    className={styles.select}
                    value={agentModel ?? ''}
                    onChange={(e) => setAgentModel(e.target.value)}
                  >
                    {agentsForTeam.map((a) => (
                      <option key={a.model} value={a.model}>
                        {a.agent_name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className={styles.actions}>
                  <Button variant="primary" size="md" disabled={saving} onClick={handleSaveAgent}>
                    {saving ? 'Salvando…' : 'Salvar agente'}
                  </Button>
                  <Button variant="ghost" size="md" disabled={saving} onClick={handleResetAgent}>
                    Reset lado
                  </Button>
                </div>
              </div>
            )}

            {tab === 'music' && (
              <div className={styles.panel}>
                <div className={styles.row}>
                  <label htmlFor="music">Kit</label>
                  <select
                    id="music"
                    className={styles.select}
                    value={musicId ?? ''}
                    onChange={(e) => setMusicId(e.target.value)}
                  >
                    {musicRows.map((x) => (
                      <option key={x.id} value={x.id}>
                        #{x.id} — {x.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className={styles.actions}>
                  <Button variant="primary" size="md" disabled={saving} onClick={handleSaveMusic}>
                    {saving ? 'Salvando…' : 'Salvar música MVP'}
                  </Button>
                </div>
              </div>
            )}

            {loadout && (
              <p className={styles.loadout}>
                Loadout atual: {loadout.skins.length} linhas em <code>wp_player_skins</code>,{' '}
                {loadout.gloves.length} luva(s), {loadout.agents.length} agente(s), {loadout.music.length}{' '}
                música(s).
              </p>
            )}
          </>
        )}
      </div>
    </ProtectedRoute>
  )
}
