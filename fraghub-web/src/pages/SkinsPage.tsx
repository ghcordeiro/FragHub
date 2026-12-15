import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ProtectedRoute } from '@/components/ProtectedRoute'
import { Button } from '@/components/ui/Button'
import { ErrorAlert } from '@/components/ui/ErrorAlert'
import { useSession } from '@/hooks/useSession'
import { skinsService } from '@/services/skinsService'
import type { ApiError } from '@/types/auth'
import type { WeaponPaintsLoadout } from '@/types/skins'
import {
  agentFor,
  gloveSlot,
  knifeSlot,
  musicFor,
  musicName,
  SIDE_LABEL,
  splitName,
  WEAPON_GROUPS,
  weaponSlot,
  type Catalog,
  type Side,
  type Slot,
} from './skins/loadout'
import { SkinPicker, type PickerTarget } from './skins/SkinPicker'
import styles from './SkinsPage.module.css'

function loadError(e: unknown): string {
  const ae = e as ApiError
  if (ae.code === 'SKINS_DISABLED') return 'As skins estão desligadas neste servidor.'
  if (ae.statusCode === 428 || ae.code === 'STEAM_REQUIRED') {
    return 'Vincule sua conta Steam no perfil para escolher skins.'
  }
  return ae.error || 'Não deu para carregar o catálogo ou o seu loadout.'
}

/** Slot da coluna lateral (luva, faca, música). */
function GearSlot(props: {
  label: string
  name: string
  detail: string
  image: string
  onClick: () => void
}) {
  return (
    <button type="button" className={styles.gear} onClick={props.onClick}>
      <span className={styles.gearThumb}>
        {props.image && <img src={props.image} alt="" loading="lazy" />}
      </span>
      <span className={styles.gearText}>
        <span className={styles.gearLabel}>{props.label}</span>
        <span className={styles.gearName}>{props.name}</span>
        <span className={styles.gearDetail}>{props.detail}</span>
      </span>
    </button>
  )
}

function WeaponCard({ slot, onClick }: { slot: Slot; onClick: () => void }) {
  const skin = slot.custom && slot.entry ? splitName(slot.entry.paint_name)[1] : 'Padrão'
  return (
    <li>
      <button
        type="button"
        className={styles.weapon}
        data-custom={slot.custom || undefined}
        onClick={onClick}
        aria-label={`${slot.name}: ${skin}. Trocar skin`}
      >
        <span className={styles.weaponThumb}>
          {slot.entry?.image && <img src={slot.entry.image} alt="" loading="lazy" />}
        </span>
        <span className={styles.weaponName}>{slot.name}</span>
        <span className={styles.weaponSkin}>{skin}</span>
      </button>
    </li>
  )
}

function Skeleton() {
  return (
    <div className={styles.board} aria-hidden="true">
      <div className={styles.column}>
        <div className={`${styles.agent} ${styles.skeleton}`} />
        {[0, 1, 2].map((i) => (
          <div key={i} className={`${styles.gearSkeleton} ${styles.skeleton}`} />
        ))}
      </div>
      <div className={styles.groups}>
        <ul className={styles.grid}>
          {Array.from({ length: 12 }, (_, i) => (
            <li key={i} className={`${styles.weaponSkeleton} ${styles.skeleton}`} />
          ))}
        </ul>
      </div>
    </div>
  )
}

export function SkinsPage() {
  const { user } = useSession()
  const [side, setSide] = useState<Side>(3)
  const [catalog, setCatalog] = useState<Catalog | null>(null)
  const [loadout, setLoadout] = useState<WeaponPaintsLoadout | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  const [picker, setPicker] = useState<PickerTarget | null>(null)

  useEffect(() => {
    let alive = true
    Promise.all([
      skinsService.getSkinsEn(),
      skinsService.getGlovesEn(),
      skinsService.getAgentsEn(),
      skinsService.getMusicEn(),
      skinsService.getLoadout(),
    ])
      .then(([skins, gloves, agents, music, lo]) => {
        if (!alive) return
        setCatalog({ skins, gloves, agents, music })
        setLoadout(lo)
      })
      .catch((e: unknown) => alive && setError(loadError(e)))
    return () => {
      alive = false
    }
  }, [])

  const steamLinked = !!(user?.steamId && String(user.steamId).length >= 17)
  const ready = catalog && loadout
  const sideName = SIDE_LABEL[side]

  const agent = ready ? agentFor(catalog, loadout, side) : null
  const knife = ready ? knifeSlot(catalog, loadout, side) : null
  const glove = ready ? gloveSlot(catalog, loadout, side) : null
  const music = ready ? musicFor(catalog, loadout, side) : null

  return (
    <ProtectedRoute>
      <div className={styles.page} data-side={sideName}>
        <header className={styles.head}>
          <div>
            <h1 className={styles.title}>Loadout</h1>
            <p className={styles.sub}>
              Suas skins valem em todos os servidores do FragHub. Depois de salvar, digite{' '}
              <code>!wp</code> no chat do jogo.
            </p>
          </div>
          <fieldset className={styles.sides}>
            <legend className={styles.srOnly}>Lado do loadout</legend>
            {([2, 3] as const).map((s) => (
              <label key={s} className={styles.sideOption} data-side={SIDE_LABEL[s]}>
                <input
                  type="radio"
                  name="side"
                  checked={side === s}
                  onChange={() => {
                    setSide(s)
                    setInfo(null)
                  }}
                />
                <span>{SIDE_LABEL[s]}</span>
              </label>
            ))}
          </fieldset>
        </header>

        {!steamLinked && (
          <p className={styles.notice}>
            Sua conta Steam ainda não está vinculada.{' '}
            <Link to="/players/me">Vincule no perfil</Link> para salvar skins.
          </p>
        )}

        <p className={styles.toast} role="status">
          {info}
        </p>

        {error ? (
          <div className={styles.errorBox}>
            <ErrorAlert>{error}</ErrorAlert>
            {error.includes('Steam') && (
              <Link to="/players/me">
                <Button variant="ghost">Abrir perfil</Button>
              </Link>
            )}
          </div>
        ) : !ready ? (
          <Skeleton />
        ) : catalog.skins.length === 0 ? (
          <p className={styles.notice}>
            O catálogo de skins ainda não chegou neste servidor. Peça ao admin para conferir o
            WeaponPaints.
          </p>
        ) : (
          <div className={styles.board}>
            <aside className={styles.column} aria-label={`Personagem e equipamento ${sideName}`}>
              <button
                type="button"
                className={styles.agent}
                onClick={() => setPicker({ kind: 'agent', title: 'Agente', slot: null })}
                aria-label={`Agente ${sideName}: ${agent ? splitName(agent.agent_name)[0] : 'padrão'}. Trocar agente`}
              >
                {agent?.image && <img src={agent.image} alt="" />}
                <span className={styles.agentText}>
                  <span className={styles.gearLabel}>Agente {sideName}</span>
                  <span className={styles.agentName}>
                    {agent ? splitName(agent.agent_name)[0] : 'Padrão do jogo'}
                  </span>
                  {agent && (
                    <span className={styles.gearDetail}>{splitName(agent.agent_name)[1]}</span>
                  )}
                </span>
              </button>
              <GearSlot
                label="Luvas"
                name={glove?.name ?? 'Padrão'}
                detail={glove?.entry ? splitName(glove.entry.paint_name)[1] : 'Sem luvas'}
                image={glove?.entry?.image ?? ''}
                onClick={() => setPicker({ kind: 'gloves', title: 'Luvas', slot: glove })}
              />
              <GearSlot
                label="Faca"
                name={knife?.name ?? 'Padrão'}
                detail={
                  knife?.row && knife.entry && Number(knife.entry.paint) !== 0
                    ? splitName(knife.entry.paint_name)[1]
                    : knife
                      ? 'Sem skin'
                      : 'Faca do jogo'
                }
                image={knife?.entry?.image ?? ''}
                onClick={() => setPicker({ kind: 'knife', title: 'Faca', slot: knife })}
              />
              <GearSlot
                label="Música MVP"
                name={music ? musicName(music.name) : 'Padrão'}
                detail={music ? `Kit ${music.id}` : 'Música do jogo'}
                image={music?.image ?? ''}
                onClick={() => setPicker({ kind: 'music', title: 'Música MVP', slot: null })}
              />
            </aside>

            <div className={styles.groups}>
              {WEAPON_GROUPS[side].map((g) => (
                <section key={g.id} aria-labelledby={`grp-${g.id}`}>
                  <h2 id={`grp-${g.id}`} className={styles.groupTitle}>
                    {g.label}
                  </h2>
                  <ul className={styles.grid}>
                    {g.defs.map((def) => {
                      const slot = weaponSlot(catalog, loadout, side, def)
                      return (
                        <WeaponCard
                          key={def}
                          slot={slot}
                          onClick={() => setPicker({ kind: 'weapon', title: slot.name, slot })}
                        />
                      )
                    })}
                  </ul>
                </section>
              ))}
            </div>
          </div>
        )}

        {picker && ready && (
          <SkinPicker
            target={picker}
            side={side}
            catalog={catalog}
            currentKey={
              picker.kind === 'agent'
                ? (agent?.model ?? 'default')
                : picker.kind === 'music'
                  ? (music?.id ?? null)
                  : null
            }
            onClose={() => setPicker(null)}
            onSaved={(lo, message) => {
              setLoadout(lo)
              setPicker(null)
              setInfo(`${message} No jogo, digite !wp no chat para aplicar.`)
            }}
          />
        )}
      </div>
    </ProtectedRoute>
  )
}
