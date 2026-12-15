import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { ErrorAlert } from '@/components/ui/ErrorAlert'
import { skinsService } from '@/services/skinsService'
import type { ApiError } from '@/types/auth'
import type { WeaponPaintsLoadout } from '@/types/skins'
import {
  buildPatch,
  finishFromRow,
  gloveModels,
  knifeModels,
  musicName,
  paintKey,
  putSticker,
  searchAddons,
  SIDE_LABEL,
  splitName,
  type Addons,
  type Catalog,
  type Finish,
  type PickerKind,
  type Side,
  type Slot,
} from './loadout'
import styles from './SkinPicker.module.css'

export type PickerTarget = { kind: PickerKind; title: string; slot: Slot | null }

type Option = { key: string; image: string; label: string; sub: string; def: number }

type Props = {
  target: PickerTarget
  side: Side
  catalog: Catalog
  /** Stickers e chaveiros; null enquanto carrega. */
  addons: Addons | null
  /** Valor atual do agente/música do lado (modelo ou id), para marcar a escolha. */
  currentKey: string | null
  onClose: () => void
  onSaved: (loadout: WeaponPaintsLoadout, message: string) => void
}

const DEFAULT_AGENT = 'default'

/** "Sticker | Crown (Foil)" -> "Crown (Foil)". */
const addonName = (name: string) => splitName(name)[1] || name

export function SkinPicker({ target, side, catalog, addons, currentKey, onClose, onSaved }: Props) {
  const { kind, slot } = target
  const ref = useRef<HTMLDialogElement>(null)
  const ids = useId()
  const otherSide = SIDE_LABEL[side === 2 ? 3 : 2]

  const models = useMemo(
    () =>
      kind === 'knife'
        ? knifeModels(catalog.skins)
        : kind === 'gloves'
          ? gloveModels(catalog.gloves)
          : [],
    [kind, catalog]
  )
  const [model, setModel] = useState<number | null>(slot?.def ?? models[0]?.[0] ?? null)
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<string | null>(
    currentKey ?? (slot?.entry ? paintKey(slot.def, slot.entry.paint) : null)
  )
  const [finish, setFinish] = useState<Finish>(finishFromRow(slot?.row ?? null))
  const [both, setBoth] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [addonSlot, setAddonSlot] = useState<number | 'keychain'>(0)
  const [addonQuery, setAddonQuery] = useState('')

  useEffect(() => {
    const d = ref.current
    // jsdom não implementa showModal; no navegador ele prende o foco e fecha no Esc.
    if (d && !d.open) {
      if (typeof d.showModal === 'function') d.showModal()
      else d.setAttribute('open', '')
    }
  }, [])

  const options: Option[] = useMemo(() => {
    if (kind === 'agent') {
      return [
        { key: DEFAULT_AGENT, image: '', label: 'Agente padrão', sub: 'Do jogo', def: 0 },
        ...catalog.agents
          .filter((a) => a.team === side && a.model !== 'null')
          .map((a) => {
            const [name, group] = splitName(a.agent_name)
            return { key: a.model, image: a.image, label: name, sub: group, def: 0 }
          }),
      ]
    }
    if (kind === 'music') {
      return catalog.music.map((m) => ({
        key: m.id,
        image: m.image,
        label: musicName(m.name),
        sub: `Kit ${m.id}`,
        def: 0,
      }))
    }
    const rows =
      kind === 'gloves'
        ? catalog.gloves.filter((g) => g.weapon_defindex === model)
        : catalog.skins.filter((s) => s.weapon_defindex === (kind === 'knife' ? model : slot?.def))
    return rows.map((r) => {
      const [item, skin] = splitName(r.paint_name)
      return {
        key: paintKey(r.weapon_defindex, r.paint),
        image: r.image,
        label: Number(r.paint) === 0 ? 'Padrão' : skin || item,
        sub: Number(r.paint) === 0 ? 'Sem skin' : item,
        def: r.weapon_defindex,
      }
    })
  }, [kind, catalog, side, model, slot])

  const q = query.trim().toLowerCase()
  const visible = q
    ? options.filter((o) => `${o.label} ${o.sub}`.toLowerCase().includes(q))
    : options
  const chosen = options.find((o) => o.key === selected) ?? null
  const hasFinish = kind === 'weapon' || kind === 'knife' || kind === 'gloves'
  const hasTag = kind === 'weapon' || kind === 'knife'

  const addonById = useMemo(() => {
    const m = new Map<string, Addons['stickers'][number]>()
    addons?.stickers.forEach((a) => m.set(`s${a.id}`, a))
    addons?.keychains.forEach((a) => m.set(`k${a.id}`, a))
    return m
  }, [addons])
  const onKeychain = addonSlot === 'keychain'
  const addonResults = addons
    ? searchAddons(onKeychain ? addons.keychains : addons.stickers, addonQuery)
    : []
  const currentSticker = onKeychain ? null : finish.stickers.find((s) => s.slot === addonSlot)
  const keychainAddon = finish.keychain ? addonById.get(`k${finish.keychain}`) : undefined
  const currentAddon = onKeychain
    ? keychainAddon
    : currentSticker && addonById.get(`s${currentSticker.id}`)
  const pickAddon = (id: number) =>
    setFinish(
      addonSlot === 'keychain'
        ? { ...finish, keychain: id }
        : {
            ...finish,
            stickers: putSticker(finish.stickers, {
              slot: addonSlot,
              id,
              wear: currentSticker?.wear ?? 0,
            }),
          }
    )
  const removeAddon = () =>
    setFinish(
      addonSlot === 'keychain'
        ? { ...finish, keychain: null }
        : { ...finish, stickers: finish.stickers.filter((s) => s.slot !== addonSlot) }
    )

  const save = async () => {
    if (!chosen) return
    setSaving(true)
    setError(null)
    const target2 = both ? 'both' : side
    const choice =
      kind === 'agent'
        ? { model: chosen.key }
        : kind === 'music'
          ? { musicId: chosen.key }
          : { def: chosen.def, paint: chosen.key.split(':')[1]! }
    try {
      const body =
        kind === 'agent' && chosen.key === DEFAULT_AGENT
          ? { type: 'agents' as const, team: side, index: DEFAULT_AGENT }
          : buildPatch(kind, target2, side, choice, finish)
      const loadout = await skinsService.patchLoadout(body)
      const where = both && kind !== 'agent' ? 'TR e CT' : SIDE_LABEL[side]
      onSaved(loadout, `${target.title} salvo em ${where}.`)
    } catch (e) {
      setError((e as ApiError).error || 'Não deu para salvar. Tente de novo.')
      setSaving(false)
    }
  }

  return (
    <dialog
      ref={ref}
      className={styles.drawer}
      aria-labelledby={`${ids}-title`}
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
    >
      <header className={styles.head}>
        <div>
          <p className={styles.side}>Lado {SIDE_LABEL[side]}</p>
          <h2 id={`${ids}-title`} className={styles.title}>
            {target.title}
          </h2>
        </div>
        <button type="button" className={styles.close} onClick={onClose} aria-label="Fechar">
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" fill="none" />
          </svg>
        </button>
      </header>

      <div className={styles.tools}>
        <label className={styles.field}>
          <span>Buscar</span>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={kind === 'music' ? 'Nome do kit' : 'Nome da skin'}
          />
        </label>
        {models.length > 0 && (
          <label className={styles.field}>
            <span>{kind === 'knife' ? 'Modelo da faca' : 'Modelo da luva'}</span>
            <select value={model ?? ''} onChange={(e) => setModel(Number(e.target.value))}>
              {models.map(([def, name]) => (
                <option key={def} value={def}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      <div className={styles.list}>
        {visible.length === 0 ? (
          <p className={styles.empty}>
            {options.length === 0
              ? 'O catálogo não tem itens para este slot.'
              : `Nada encontrado para “${query}”.`}
          </p>
        ) : (
          <ul className={styles.grid} aria-label="Opções">
            {visible.map((o) => (
              <li key={o.key}>
                <button
                  type="button"
                  className={styles.option}
                  aria-pressed={o.key === selected}
                  onClick={() => setSelected(o.key)}
                >
                  <span className={styles.thumb}>
                    {o.image && <img src={o.image} alt="" loading="lazy" />}
                  </span>
                  <span className={styles.optLabel}>{o.label}</span>
                  <span className={styles.optSub}>{o.sub}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <footer className={styles.foot}>
        {hasFinish && (
          <details className={styles.finish}>
            <summary>Ajustes: desgaste, seed{hasTag ? ', nametag e StatTrak' : ''}</summary>
            <div className={styles.finishGrid}>
              <label className={styles.field}>
                <span>Desgaste (float) {finish.wear.toFixed(3)}</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.001}
                  value={finish.wear}
                  onChange={(e) => setFinish({ ...finish, wear: Number(e.target.value) })}
                />
              </label>
              <label className={styles.field}>
                <span>Seed (0 a 1000)</span>
                <input
                  type="number"
                  min={0}
                  max={1000}
                  value={finish.seed}
                  onChange={(e) =>
                    setFinish({
                      ...finish,
                      seed: Math.min(1000, Math.max(0, Number.parseInt(e.target.value, 10) || 0)),
                    })
                  }
                />
              </label>
              {hasTag && (
                <>
                  <label className={styles.field}>
                    <span>Nametag</span>
                    <input
                      maxLength={128}
                      placeholder="Opcional"
                      value={finish.nametag}
                      onChange={(e) => setFinish({ ...finish, nametag: e.target.value })}
                    />
                  </label>
                  <label className={styles.check}>
                    <input
                      type="checkbox"
                      checked={finish.stattrak}
                      onChange={(e) => setFinish({ ...finish, stattrak: e.target.checked })}
                    />
                    StatTrak
                  </label>
                </>
              )}
            </div>
          </details>
        )}

        {kind === 'weapon' && (
          <details className={styles.finish}>
            <summary>
              Stickers e chaveiro ({finish.stickers.length + (finish.keychain ? 1 : 0)})
            </summary>
            {!addons ? (
              <p className={styles.note}>Carregando o catálogo de stickers…</p>
            ) : (
              <div className={styles.addons}>
                <div className={styles.addonSlots} role="group" aria-label="Slots da arma">
                  {[0, 1, 2, 3, 4].map((i) => {
                    const st = finish.stickers.find((s) => s.slot === i)
                    const a = st && addonById.get(`s${st.id}`)
                    return (
                      <button
                        key={i}
                        type="button"
                        className={styles.addonSlot}
                        aria-pressed={addonSlot === i}
                        aria-label={`Sticker ${i + 1}: ${a ? addonName(a.name) : st ? `id ${st.id}` : 'vazio'}`}
                        onClick={() => setAddonSlot(i)}
                      >
                        {a?.image ? (
                          <img src={a.image} alt="" />
                        ) : (
                          <span aria-hidden="true">+</span>
                        )}
                      </button>
                    )
                  })}
                  <button
                    type="button"
                    className={styles.addonSlot}
                    data-keychain
                    aria-pressed={onKeychain}
                    aria-label={`Chaveiro: ${keychainAddon ? addonName(keychainAddon.name) : finish.keychain ? `id ${finish.keychain}` : 'vazio'}`}
                    onClick={() => setAddonSlot('keychain')}
                  >
                    {keychainAddon?.image ? (
                      <img src={keychainAddon.image} alt="" />
                    ) : (
                      <span aria-hidden="true">Chaveiro</span>
                    )}
                  </button>
                </div>

                {(currentSticker || (onKeychain && finish.keychain)) && (
                  <div className={styles.addonCurrent}>
                    <span className={styles.addonCurrentName}>
                      {currentAddon ? addonName(currentAddon.name) : 'Item fora do catálogo'}
                    </span>
                    {currentSticker && (
                      <label className={styles.field}>
                        <span>Desgaste {(currentSticker.wear ?? 0).toFixed(2)}</span>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.05}
                          value={currentSticker.wear ?? 0}
                          onChange={(e) =>
                            setFinish({
                              ...finish,
                              stickers: putSticker(finish.stickers, {
                                ...currentSticker,
                                wear: Number(e.target.value),
                              }),
                            })
                          }
                        />
                      </label>
                    )}
                    <Button variant="ghost" size="sm" onClick={removeAddon}>
                      Remover
                    </Button>
                  </div>
                )}

                <label className={styles.field}>
                  <span>
                    {onKeychain
                      ? 'Buscar chaveiro'
                      : `Buscar sticker para o slot ${Number(addonSlot) + 1}`}
                  </span>
                  <input
                    type="search"
                    value={addonQuery}
                    onChange={(e) => setAddonQuery(e.target.value)}
                    placeholder={onKeychain ? 'Nome do chaveiro' : 'Time, jogador, campeonato…'}
                  />
                </label>
                {addonResults.length === 0 ? (
                  <p className={styles.note}>Nada encontrado.</p>
                ) : (
                  <ul
                    className={styles.addonGrid}
                    aria-label={onKeychain ? 'Chaveiros' : 'Stickers'}
                  >
                    {addonResults.map((a) => (
                      <li key={a.id}>
                        <button
                          type="button"
                          className={styles.addonOption}
                          aria-pressed={
                            onKeychain
                              ? finish.keychain === Number(a.id)
                              : currentSticker?.id === Number(a.id)
                          }
                          title={a.name}
                          onClick={() => pickAddon(Number(a.id))}
                        >
                          <img src={a.image} alt="" loading="lazy" />
                          <span>{addonName(a.name)}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </details>
        )}

        {kind === 'agent' ? (
          <p className={styles.note}>Agente é por lado: o do {otherSide} não muda.</p>
        ) : (
          <label className={styles.check}>
            <input type="checkbox" checked={both} onChange={(e) => setBoth(e.target.checked)} />
            Salvar também no lado {otherSide}
          </label>
        )}

        {error && <ErrorAlert>{error}</ErrorAlert>}

        <div className={styles.actions}>
          <p className={styles.chosen} aria-live="polite">
            {chosen ? chosen.label : 'Escolha um item'}
          </p>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={save} disabled={!chosen} isLoading={saving}>
            {both && kind !== 'agent' ? 'Salvar nos dois lados' : `Salvar no ${SIDE_LABEL[side]}`}
          </Button>
        </div>
      </footer>
    </dialog>
  )
}
