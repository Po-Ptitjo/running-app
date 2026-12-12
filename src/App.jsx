import { useEffect, useMemo, useState } from 'react'
import { Activity, CalendarDays, Check, ChevronDown, ClipboardList, Copy, Flag, Footprints, Flame, MoreHorizontal, Pencil, Plus, Save, Trash2, Trophy, X } from 'lucide-react'
import './session-details.css'
import './plan-matrix.css'
import './session-preview.css'
import './session-navigation.css'

const TYPES = {
  footing: { label: 'Footing', icon: Footprints, color: '#619b72' },
  longue: { label: 'Sortie longue', icon: Activity, color: '#c58a43' },
  fractionne: { label: 'Fractionné', icon: CalendarDays, color: '#8b77d1' },
  course: { label: 'Course', icon: Flag, color: '#c96f5e' },
}
const INTENSITIES = ['VMA', 'AS5', 'AS10', 'Semi', 'Marathon', 'Seuil']
const uid = () => Math.random().toString(36).slice(2, 10)
const readPlans = () => { try { return JSON.parse(localStorage.getItem('runpace-plans-v2') || '[]') } catch { return [] } }
const num = value => Number(value) || 0
const toKm = (value, unit = 'km') => num(value) * (unit === 'm' ? 0.001 : 1)
const formatKm = value => Number(value.toFixed(1)).toLocaleString('fr-FR', { maximumFractionDigits: 1 })
const distanceLabel = (value, unit = 'km') => value ? `${value} ${unit}` : ''
const makePlan = (name, weekCount, days) => ({ id: uid(), name, daysPerWeek: days, weeks: Array.from({ length: weekCount }, () => ({ days: Array.from({ length: days }, () => null), targetKm: '' })) })

function sessionKm(session) {
  if (!session) return 0
  let total = toKm(session.distance, session.distanceUnit)
  if (session.type === 'fractionne') {
    if (session.blockMode === 'distance') total += num(session.reps) * toKm(session.blockDistance, session.blockDistanceUnit)
    if (session.recoveryMode === 'distance') total += Math.max(0, num(session.reps) - 1) * toKm(session.recoveryDistance, session.recoveryUnit)
    total += toKm(session.warmupDistance, session.warmupUnit) + toKm(session.cooldownDistance, session.cooldownUnit)
  }
  if (session.type === 'longue' && session.thresholdReps) {
    if (session.thresholdMode === 'distance') total += num(session.thresholdReps) * toKm(session.thresholdDistance, session.thresholdDistanceUnit)
    if (session.thresholdRecoveryMode === 'distance') total += Math.max(0, num(session.thresholdReps) - 1) * toKm(session.thresholdRecoveryDistance, session.thresholdRecoveryUnit)
  }
  return total
}
function describe(session) {
  if (!session) return ''
  const parts = []
  if (session.intensity) parts.push(session.intensity)
  if (session.type === 'fractionne' && session.reps) parts.push(`${session.reps} × ${session.blockMode === 'distance' ? distanceLabel(session.blockDistance, session.blockDistanceUnit) : `${session.blockTime} min`}`)
  if (session.type === 'longue' && session.thresholdReps) parts.push(`${session.thresholdReps} × seuil ${session.thresholdMode === 'distance' ? distanceLabel(session.thresholdDistance, session.thresholdDistanceUnit) : `${session.thresholdTime} min`}`)
  if (session.pace || session.thresholdPace) parts.push(session.pace || session.thresholdPace)
  if (session.recoveryMode === 'distance' && session.recoveryDistance) parts.push(`récup. ${distanceLabel(session.recoveryDistance, session.recoveryUnit)}`)
  else if (session.recoveryTime) parts.push(`récup. ${session.recoveryTime} min`)
  if (session.description) parts.push(session.description)
  return parts.join(' · ')
}
function targetPace(distance, unit, time) {
  const km = toKm(distance, unit), minutes = num(time)
  if (!km || !minutes) return ''
  const seconds = Math.round(minutes / km * 60)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}/km`
}

function Modal({ title, onClose, children, wide = false }) {
  return <div className="overlay" onMouseDown={event => event.target === event.currentTarget && onClose()}><section className={`modal ${wide ? 'modal-wide' : ''}`} role="dialog" aria-modal="true"><div className="modal-head"><div><span className="eyebrow">RUNPACE · PLANIFICATION</span><h2>{title}</h2></div><button className="icon-button" onClick={onClose} aria-label="Fermer"><X size={19} /></button></div>{children}</section></div>
}
function DistanceField({ label, value, unit, onValue, onUnit, placeholder = '0', step = '0.1' }) {
  return <label className="field">{label}<span className="input-suffix unit-input"><input type="number" min="0" step={step} value={value ?? ''} onChange={event => onValue(event.target.value)} placeholder={placeholder} /><select aria-label={`${label} unité`} value={unit || 'km'} onChange={event => onUnit(event.target.value)}><option value="km">km</option><option value="m">m</option></select></span></label>
}
function RecoveryFields({ prefix, form, set }) {
  const isThreshold = prefix === 'thresholdRecovery'
  const modeKey = `${prefix}Mode`, distanceKey = `${prefix}Distance`, unitKey = `${prefix}Unit`, timeKey = `${prefix}Time`
  const mode = form[modeKey] || 'time'
  return <div className="recovery-group"><span className="field-label">{isThreshold ? 'Récupération entre les blocs' : 'Récupération entre les répétitions'}</span><div className="form-row"><label className="field">Format<select value={mode} onChange={event => set(modeKey, event.target.value)}><option value="time">Temps</option><option value="distance">Distance</option></select></label>{mode === 'distance' ? <DistanceField label="Distance récup." value={form[distanceKey]} unit={form[unitKey]} onValue={value => set(distanceKey, value)} onUnit={value => set(unitKey, value)} placeholder="200" step={form[unitKey] === 'm' ? '50' : '0.1'} /> : <label className="field">Durée (min)<input type="number" min="0" step="0.5" value={form[timeKey] || ''} onChange={event => set(timeKey, event.target.value)} placeholder="1" /></label>}</div></div>
}

export default function App() {
  const [plans, setPlans] = useState(readPlans)
  const [activeId, setActiveId] = useState(() => localStorage.getItem('runpace-active-v2') || '')
  const [view, setView] = useState('plan')
  const [week, setWeek] = useState(0)
  const [sessionEditor, setSessionEditor] = useState(null)
  const [planEditor, setPlanEditor] = useState(false)
  const [menuPlan, setMenuPlan] = useState('')
  const [renaming, setRenaming] = useState(false)
  const plan = plans.find(item => item.id === activeId) || plans[0]
  const currentWeek = plan?.weeks[week]

  useEffect(() => { localStorage.setItem('runpace-plans-v2', JSON.stringify(plans)) }, [plans])
  useEffect(() => {
    if (plan && plan.id !== activeId) setActiveId(plan.id)
    else localStorage.setItem('runpace-active-v2', activeId)
  }, [plan, activeId])
  useEffect(() => { if (plan && week >= plan.weeks.length) setWeek(Math.max(0, plan.weeks.length - 1)) }, [plan, week])

  const sessions = useMemo(() => plan?.weeks.flatMap((item, weekIndex) => item.days.map((session, dayIndex) => session ? { ...session, weekIndex, dayIndex } : null)).filter(Boolean) || [], [plan])
  const volume = currentWeek?.days.reduce((sum, session) => sum + sessionKm(session), 0) || 0
  const maxDays = plan ? Math.max(0, ...plan.weeks.map(item => item.days.length)) : 0
  const editPlan = (id, update) => setPlans(all => all.map(item => item.id === id ? update(item) : item))
  const editWeek = (weekIndex, update) => editPlan(plan.id, item => ({ ...item, weeks: item.weeks.map((entry, index) => index === weekIndex ? update(entry) : entry) }))
  const saveSession = session => {
    editPlan(plan.id, item => ({ ...item, weeks: item.weeks.map((entry, weekIndex) => weekIndex === session.week ? { ...entry, days: entry.days.map((day, dayIndex) => dayIndex === session.day ? { ...session, week: undefined, day: undefined } : day) } : entry) }))
    setSessionEditor(null)
  }
  const deleteSession = (weekIndex, dayIndex) => {
    editWeek(weekIndex, item => ({ ...item, days: item.days.map((session, index) => index === dayIndex ? null : session) }))
    setSessionEditor(null)
  }
  const createPlan = ({ name, weeks: weekCount, days }) => {
    const created = makePlan(name, weekCount, days)
    setPlans(all => [...all, created]); setActiveId(created.id); setWeek(0); setView('plan'); setPlanEditor(false)
  }
  const deletePlan = id => { const remaining = plans.filter(item => item.id !== id); setPlans(remaining); if (activeId === id) setActiveId(remaining[0]?.id || ''); setMenuPlan('') }
  const duplicatePlan = item => { const copy = { ...JSON.parse(JSON.stringify(item)), id: uid(), name: `${item.name} (copie)` }; setPlans(all => [...all, copy]); setActiveId(copy.id); setMenuPlan('') }
  const toggleDone = (weekIndex, dayIndex) => editWeek(weekIndex, item => ({ ...item, days: item.days.map((session, index) => index === dayIndex && session ? { ...session, done: !session.done } : session) }))
  const openNewSession = () => setSessionEditor({ week, day: Math.max(0, currentWeek.days.findIndex(session => !session)) })
  const setDayCount = count => editPlan(plan.id, item => ({ ...item, daysPerWeek: count, weeks: item.weeks.map(entry => ({ ...entry, days: Array.from({ length: count }, (_, index) => entry.days[index] || null) })) }))

  return <div className="app-shell">
    <header className="topbar"><a className="brand" href="#" onClick={event => event.preventDefault()}><span className="brand-mark"><Activity size={18} /></span><span>run<span className="brand-light">pace</span></span></a><div className="topbar-right"><span className="autosave"><span className="save-dot" />Enregistré automatiquement</span><div className="avatar">P</div></div></header>
    <div className="app-layout">
      <aside className="sidebar"><div className="side-label">ESPACE RUNNING</div><button className={`nav-item ${view === 'plan' ? 'selected' : ''}`} onClick={() => setView('plan')}><CalendarDays size={18} /> Mon planning</button><button className={`nav-item ${view === 'summary' ? 'selected' : ''}`} onClick={() => setView('summary')}><ClipboardList size={18} /> Récapitulatif</button><button className={`nav-item ${view === 'library' ? 'selected' : ''}`} onClick={() => setView('library')}><Save size={18} /> Mes plans <span className="nav-count">{plans.length}</span></button><div className="side-divider" /><div className="side-label side-plans-label">PLANS SAUVEGARDÉS <button className="tiny-add" onClick={() => setPlanEditor(true)} aria-label="Créer un plan"><Plus size={15} /></button></div>{plans.map(item => <button key={item.id} className={`plan-shortcut ${plan?.id === item.id ? 'active-shortcut' : ''}`} onClick={() => { setActiveId(item.id); setWeek(0); setView('plan') }}><span className="shortcut-dot" />{item.name}</button>)}{!plans.length && <p className="sidebar-empty">Vos plans créés apparaîtront ici.</p>}<div className="sidebar-bottom"><div className="quote-mark">“</div><p>Un plan qui s’adapte à vous. Pas l’inverse.</p><span>VOTRE RYTHME, VOS RÈGLES</span></div></aside>
      <main className="main-content">
        {!plan ? <div className="welcome-card"><span className="welcome-icon"><Footprints size={23} /></span><div className="eyebrow">VOTRE ESPACE D’ENTRAÎNEMENT</div><h1>Chaque objectif<br />commence par un plan.</h1><p>Créez un programme à votre rythme, séance après séance. Vos plans sont sauvegardés automatiquement sur cet appareil.</p><button className="button button-primary" onClick={() => setPlanEditor(true)}><Plus size={17} /> Créer mon premier plan</button></div> : view === 'summary' ? <>
          <div className="page-heading"><div><div className="eyebrow">VOTRE ESPACE · VUE D’ENSEMBLE</div><h1>Récapitulatif<span className="heading-period">.</span></h1><p>{plan.name} · {plan.weeks.length} semaines · {maxDays} jours maximum par semaine</p></div><button className="button button-quiet" onClick={() => setView('plan')}><CalendarDays size={15} /> Retour au planning</button></div>
          <PlanMatrix plan={plan} onOpen={(weekIndex, dayIndex) => { setWeek(weekIndex); setSessionEditor({ ...plan.weeks[weekIndex].days[dayIndex], week: weekIndex, day: dayIndex }) }} />
        </> : view === 'library' ? <>
          <div className="page-heading"><div><div className="eyebrow">VOTRE ESPACE · BIBLIOTHÈQUE</div><h1>Mes plans<span className="heading-period">.</span></h1><p>Retrouvez et alternez facilement entre vos programmes.</p></div><button className="button button-primary" onClick={() => setPlanEditor(true)}><Plus size={17} /> Créer un plan</button></div>
          <div className="library-grid">{plans.map(item => <article className={`library-card ${item.id === plan.id ? 'library-current' : ''}`} key={item.id}><div className="library-top"><span className="library-symbol"><Trophy size={19} /></span><button className="icon-button" onClick={() => setMenuPlan(menuPlan === item.id ? '' : item.id)}><MoreHorizontal size={20} /></button>{menuPlan === item.id && <div className="plan-menu"><button onClick={() => duplicatePlan(item)}><Copy size={15} /> Dupliquer</button><button className="danger-action" onClick={() => deletePlan(item.id)}><Trash2 size={15} /> Supprimer</button></div>}</div><h2>{item.name}</h2><p>{item.weeks.length} semaines · {item.daysPerWeek || item.weeks[0]?.days.length || 0} jours/semaine</p><div className="library-bottom"><span>{item.weeks.flatMap(entry => entry.days).filter(Boolean).length} séances</span>{item.id === plan.id ? <span className="current-badge"><Check size={13} /> Plan actif</span> : <button className="activate-link" onClick={() => { setActiveId(item.id); setView('plan'); setWeek(0) }}>Utiliser ce plan →</button>}</div></article>)}<button className="library-create" onClick={() => setPlanEditor(true)}><span><Plus size={20} /></span><strong>Créer un nouveau plan</strong><small>Composez votre prochain objectif à votre façon.</small></button></div>
        </> : <>
          <div className="page-heading"><div><div className="eyebrow">VOTRE ESPACE · PLANIFICATION</div><h1>Mon planning<span className="heading-period">.</span></h1><p>Construisez votre progression, une séance à la fois.</p></div><div className="heading-actions"><button className="button button-quiet" onClick={() => setView('summary')}><ClipboardList size={16} /> Récapitulatif</button><button className="button button-primary" onClick={openNewSession}><Plus size={17} /> Ajouter une séance</button></div></div>
          <section className="plan-banner"><div className="plan-banner-main"><div className="plan-symbol"><Trophy size={20} /></div><div className="plan-title-wrap">{renaming ? <input autoFocus className="rename-input" defaultValue={plan.name} onBlur={event => { if (event.target.value.trim()) editPlan(plan.id, item => ({ ...item, name: event.target.value.trim() })); setRenaming(false) }} onKeyDown={event => event.key === 'Enter' && event.currentTarget.blur()} /> : <><h2>{plan.name}</h2><button className="text-edit" onClick={() => setRenaming(true)}><Pencil size={12} /> Renommer</button></>}</div></div><div className="plan-banner-stats"><div><strong>{plan.weeks.length}</strong><span>SEM.</span></div><i /><div><strong>{maxDays}</strong><span>JOURS MAX.</span></div><i /><div><strong>{sessions.length}</strong><span>SÉANCES</span></div></div><button className="banner-more icon-button" onClick={() => setMenuPlan(menuPlan === plan.id ? '' : plan.id)} aria-label="Options du plan"><MoreHorizontal size={20} /></button>{menuPlan === plan.id && <div className="plan-menu"><button onClick={() => duplicatePlan(plan)}><Copy size={15} /> Dupliquer le plan</button><button className="danger-action" onClick={() => deletePlan(plan.id)}><Trash2 size={15} /> Supprimer le plan</button></div>}</section>
          <section className="progress-section"><div className="progress-label"><span>PROGRESSION GLOBALE</span><strong>{sessions.filter(session => session.done).length}<small> / {sessions.length} séances</small></strong></div><div className="progress-track"><span style={{ width: `${sessions.length ? sessions.filter(session => session.done).length / sessions.length * 100 : 0}%` }} /></div></section>
          <section className="week-section"><div className="week-heading"><div><div className="eyebrow">VOTRE PROGRAMME</div><h2>Les semaines</h2></div><button className="button button-quiet" onClick={() => setPlanEditor(true)}><Plus size={15} /> Nouveau plan</button></div><div className="week-strip">{plan.weeks.map((item, index) => { const race = item.days.some(session => session?.type === 'course'); return <button key={index} className={`week-tab ${week === index ? 'week-active' : ''} ${race ? 'week-race' : ''}`} onClick={() => setWeek(index)} title={race ? 'Course prévue cette semaine' : undefined}><span>SEMAINE</span><strong>{String(index + 1).padStart(2, '0')}</strong>{race && <i className="race-indicator" aria-hidden="true" />}</button> })}<button className="add-week" onClick={() => editPlan(plan.id, item => ({ ...item, weeks: [...item.weeks, { days: Array.from({ length: item.daysPerWeek || maxDays }, () => null), targetKm: '' }] }))}><Plus size={17} /><span>Ajouter<br />une semaine</span></button></div></section>
          <section className="sessions-section"><div className="sessions-heading"><div><span className="week-kicker">SEMAINE {String(week + 1).padStart(2, '0')}</span><h2>Vos séances <span>· {currentWeek.days.length} jours</span></h2></div><div className="week-tools"><div className="weekly-km"><Footprints size={16} /><span><strong>{formatKm(volume)} km</strong><small>volume prévu</small></span></div><label className="days-select">Jours / semaine <select value={plan.daysPerWeek || currentWeek.days.length} onChange={event => setDayCount(Number(event.target.value))}>{Array.from({ length: 7 }, (_, index) => <option key={index} value={index + 1}>{index + 1} jours</option>)}</select><ChevronDown size={14} /></label></div></div>
            <div className="week-target-card"><div className="target-title"><span className="target-icon"><Activity size={17} /></span><span><strong>Objectif de volume</strong><small>Cible de kilomètres pour cette semaine.</small></span></div><label className="target-input"><input type="number" min="0" step="0.5" value={currentWeek.targetKm ?? ''} onChange={event => editWeek(week, item => ({ ...item, targetKm: event.target.value === '' ? '' : Number(event.target.value) }))} placeholder="Ex. 35" /><span>km</span></label>{Number(currentWeek.targetKm) > 0 && <div className="target-progress"><div className="target-progress-label"><span>Volume planifié</span><strong>{formatKm(volume)} / {formatKm(Number(currentWeek.targetKm))} km</strong></div><div className="target-track"><span style={{ width: `${Math.min(100, volume / Number(currentWeek.targetKm) * 100)}%` }} /></div><small>{volume >= Number(currentWeek.targetKm) ? 'Objectif hebdomadaire atteint' : `Encore ${formatKm(Math.max(0, Number(currentWeek.targetKm) - volume))} km à planifier`}</small></div>}</div>
            <div className="session-list">{currentWeek.days.map((session, dayIndex) => session ? <SessionCard key={`${week}-${dayIndex}`} session={session} day={dayIndex} onEdit={() => setSessionEditor({ ...session, week, day: dayIndex })} onDelete={() => editWeek(week, item => ({ ...item, days: item.days.map((entry, index) => index === dayIndex ? null : entry) }))} onDone={() => toggleDone(week, dayIndex)} /> : <button className="empty-day" key={`${week}-${dayIndex}`} onClick={() => setSessionEditor({ week, day: dayIndex })}><span className="day-number">{String(dayIndex + 1).padStart(2, '0')}</span><span className="empty-day-copy"><strong>Jour {dayIndex + 1}</strong><small>Ajouter une séance à cette journée</small></span><span className="empty-add"><Plus size={18} /></span></button>)}</div><button className="add-session-link" onClick={openNewSession}><Plus size={16} /> Ajouter une séance</button>
          </section>
        </>}
        <footer className="page-footer"><span>RUNPACE <i>·</i> VOTRE PLAN, VOTRE ALLURE</span><span>Vos données restent sur cet appareil.</span></footer>
      </main>
    </div>
    {sessionEditor && plan && <SessionModal key={`${sessionEditor.week}-${sessionEditor.day}`} initial={sessionEditor} onClose={() => setSessionEditor(null)} onSave={saveSession} onDelete={plan.weeks[sessionEditor.week]?.days[sessionEditor.day] ? () => deleteSession(sessionEditor.week, sessionEditor.day) : undefined} weeks={plan.weeks.length} daysPerWeek={plan.daysPerWeek || maxDays} />}
    {planEditor && <PlanModal onClose={() => setPlanEditor(false)} onCreate={createPlan} />}
  </div>
}

function SessionCard({ session, day, onEdit, onDelete, onDone }) {
  const type = TYPES[session.type] || TYPES.footing
  const Icon = type.icon
  const distance = sessionKm(session)
  return <article className={`session-card ${session.done ? 'session-complete' : ''}`}><div className="day-number">{String(day + 1).padStart(2, '0')}</div><div className="session-type-icon" style={{ color: type.color, background: `${type.color}20` }}><Icon size={18} /></div><div className="session-info"><div className="session-meta"><span className="type-label" style={{ color: type.color }}>{type.label}</span><span className="meta-dot" />{session.title || `Séance ${day + 1}`}</div><h3>{session.title || type.label}</h3>{describe(session) && <p className="session-description">{describe(session)}</p>}<div className="session-details">{distance > 0 && <span>{formatKm(distance)} km total</span>}{session.type === 'course' && session.distance && session.time && <span className="pace-pill">{targetPace(session.distance, session.distanceUnit, session.time)} / km</span>}</div></div><div className="session-actions"><button className={`done-button ${session.done ? 'done' : ''}`} onClick={onDone} title={session.done ? 'Marquer à faire' : 'Marquer effectuée'}><Check size={16} /></button><button className="icon-button" onClick={onEdit} aria-label="Modifier"><Pencil size={15} /></button><button className="icon-button delete-button" onClick={onDelete} aria-label="Supprimer la séance" title="Supprimer la séance"><Trash2 size={15} /></button></div></article>
}

function PlanMatrix({ plan, onOpen }) {
  const rows = Math.max(0, ...plan.weeks.map(item => item.days.length))
  return <div className="matrix-scroll"><table className="plan-matrix"><thead><tr><th className="matrix-corner">JOUR / SEMAINE</th>{plan.weeks.map((item, weekIndex) => { const total = item.days.reduce((sum, session) => sum + sessionKm(session), 0); const race = item.days.some(session => session?.type === 'course'); return <th key={weekIndex} className={race ? 'matrix-race' : ''}><span className="matrix-week-label">SEMAINE {String(weekIndex + 1).padStart(2, '0')}{race && <Flag size={12} />}</span><span className="matrix-week-volume">{formatKm(total)} km{Number(item.targetKm) > 0 && <small> / {formatKm(Number(item.targetKm))} km</small>}</span></th> })}</tr></thead><tbody>{Array.from({ length: rows }, (_, dayIndex) => <tr key={dayIndex}><th className="matrix-day">JOUR {dayIndex + 1}</th>{plan.weeks.map((item, weekIndex) => { const session = item.days[dayIndex]; const type = session ? TYPES[session.type] || TYPES.footing : null; return <td key={weekIndex} className={session?.type === 'course' ? 'matrix-course-cell' : ''}>{session ? <button className={`matrix-session ${session.done ? 'matrix-done' : ''}`} onClick={() => onOpen(weekIndex, dayIndex)} title="Ouvrir cette séance"><span className="matrix-session-top"><i style={{ background: type.color }} /><strong>{session.title || type.label}</strong><span className={`matrix-status ${session.done ? 'status-done' : ''}`}>{session.done ? '✓' : '○'}</span></span><span className="matrix-type">{type.label}{session.intensity ? ` · ${session.intensity}` : ''}</span><span className="matrix-description">{describe(session) || 'Aucun détail'}</span><span className="matrix-distance">{sessionKm(session) > 0 ? `${formatKm(sessionKm(session))} km` : ''}</span></button> : <span className="matrix-empty">—</span>}</td> })}</tr>)}<tr className="matrix-goal-row"><th className="matrix-day">OBJECTIF KM</th>{plan.weeks.map((item, index) => <td key={index}><span className="matrix-goal">{Number(item.targetKm) > 0 ? `${formatKm(Number(item.targetKm))} km` : '—'}</span></td>)}</tr></tbody></table></div>
}

function SessionModal({ initial, onClose, onSave, onDelete, weeks, daysPerWeek }) {
  const [form, setForm] = useState({ type: 'footing', title: '', description: '', distance: '', distanceUnit: 'km', time: '', intensity: '', reps: '', blockMode: 'time', blockDistance: '', blockDistanceUnit: 'm', blockTime: '', pace: '', recoveryMode: 'time', recoveryDistance: '', recoveryUnit: 'm', recoveryTime: '', warmupDistance: '', warmupUnit: 'km', cooldownDistance: '', cooldownUnit: 'km', thresholdReps: '', thresholdMode: 'time', thresholdDistance: '', thresholdDistanceUnit: 'km', thresholdTime: '', thresholdPace: '', thresholdRecoveryMode: 'time', thresholdRecoveryDistance: '', thresholdRecoveryUnit: 'm', thresholdRecoveryTime: '', ...initial })
  const set = (key, value) => setForm(previous => ({ ...previous, [key]: value }))
  const interval = form.type === 'fractionne', long = form.type === 'longue', race = form.type === 'course'
  const numericFields = ['distance', 'time', 'reps', 'blockDistance', 'blockTime', 'recoveryDistance', 'recoveryTime', 'warmupDistance', 'cooldownDistance', 'thresholdReps', 'thresholdDistance', 'thresholdTime', 'thresholdRecoveryDistance', 'thresholdRecoveryTime']
  const submit = event => { event.preventDefault(); const result = { ...form }; numericFields.forEach(key => { result[key] = result[key] === '' ? '' : Number(result[key]) }); onSave(result) }
  return <Modal title={initial.title ? 'Modifier la séance' : 'Nouvelle séance'} onClose={onClose} wide><form className="form-body" onSubmit={submit}>
    <div className="form-row"><label className="field">Semaine<select value={form.week} onChange={event => set('week', Number(event.target.value))}>{Array.from({ length: weeks }, (_, index) => <option key={index} value={index}>Semaine {index + 1}</option>)}</select></label><label className="field">Jour<select value={form.day} onChange={event => set('day', Number(event.target.value))}>{Array.from({ length: daysPerWeek }, (_, index) => <option key={index} value={index}>Jour {index + 1}</option>)}</select></label></div>
    <div className="field"><span className="field-label">Type de séance</span><div className="type-picker">{Object.entries(TYPES).map(([key, item]) => { const Icon = item.icon; return <button type="button" key={key} className={`type-option ${form.type === key ? 'type-chosen' : ''}`} style={{ '--type-color': item.color, '--type-tint': `${item.color}20` }} onClick={() => set('type', key)}><Icon size={17} /><span>{item.label}</span>{form.type === key && <Check size={14} />}</button> })}</div></div>
    {(interval || long) && <label className="field">Étiquette d'intensité<select value={form.intensity} onChange={event => set('intensity', event.target.value)}><option value="">Choisir une étiquette (facultatif)</option>{INTENSITIES.map(item => <option key={item} value={item}>{item}</option>)}</select></label>}
    <label className="field">Nom de la séance<input value={form.title} onChange={event => set('title', event.target.value)} placeholder={race ? 'Ex. 10 km — objectif personnel' : interval ? 'Ex. 8 × 400 m' : 'Ex. Footing récupération'} /></label>
    {interval && <div className="detail-panel"><strong>Fractionné · corps de séance</strong><div className="form-row"><label className="field">Nombre de répétitions<input type="number" min="1" value={form.reps} onChange={event => set('reps', event.target.value)} /></label><label className="field">Format<select value={form.blockMode} onChange={event => set('blockMode', event.target.value)}><option value="time">Durée</option><option value="distance">Distance</option></select></label></div><div className="form-row">{form.blockMode === 'distance' ? <DistanceField label="Distance / répétition" value={form.blockDistance} unit={form.blockDistanceUnit} onValue={value => set('blockDistance', value)} onUnit={value => set('blockDistanceUnit', value)} placeholder="400" step="50" /> : <label className="field">Durée / répétition (min)<input type="number" min="1" value={form.blockTime} onChange={event => set('blockTime', event.target.value)} /></label>}<label className="field">Allure<input value={form.pace} onChange={event => set('pace', event.target.value)} placeholder="4:15/km" /></label></div><RecoveryFields prefix="recovery" form={form} set={set} /></div>}
    {long && <div className="detail-panel"><strong>Sortie longue · blocs de seuil</strong><div className="form-row"><label className="field">Répétitions<input type="number" min="1" value={form.thresholdReps} onChange={event => set('thresholdReps', event.target.value)} /></label><label className="field">Format<select value={form.thresholdMode} onChange={event => set('thresholdMode', event.target.value)}><option value="time">Durée</option><option value="distance">Distance</option></select></label></div><div className="form-row">{form.thresholdMode === 'distance' ? <DistanceField label="Distance / bloc" value={form.thresholdDistance} unit={form.thresholdDistanceUnit} onValue={value => set('thresholdDistance', value)} onUnit={value => set('thresholdDistanceUnit', value)} /> : <label className="field">Durée / bloc (min)<input type="number" value={form.thresholdTime} onChange={event => set('thresholdTime', event.target.value)} /></label>}<label className="field">Allure seuil<input value={form.thresholdPace} onChange={event => set('thresholdPace', event.target.value)} placeholder="4:45/km" /></label></div><RecoveryFields prefix="thresholdRecovery" form={form} set={set} /></div>}
    {(race || long || form.type === 'footing') && <div className="form-row"><DistanceField label={long ? 'Distance hors blocs' : 'Distance'} value={form.distance} unit={form.distanceUnit} onValue={value => set('distance', value)} onUnit={value => set('distanceUnit', value)} />{race && <label className="field">Temps visé (min)<input type="number" min="1" value={form.time} onChange={event => set('time', event.target.value)} /></label>}</div>}
    {interval && <div className="detail-panel"><div className="detail-panel-title"><Flame size={16} /> Échauffement et retour au calme · inclus dans le volume</div><div className="form-row"><DistanceField label="Échauffement" value={form.warmupDistance} unit={form.warmupUnit} onValue={value => set('warmupDistance', value)} onUnit={value => set('warmupUnit', value)} /><DistanceField label="Retour au calme" value={form.cooldownDistance} unit={form.cooldownUnit} onValue={value => set('cooldownDistance', value)} onUnit={value => set('cooldownUnit', value)} /></div></div>}
    {race && <div className="pace-result pace-ready"><span>ALLURE CIBLE</span><strong>{targetPace(form.distance, form.distanceUnit, form.time) || '—:—/km'}</strong></div>}
    <label className="field">Description & spécificités<textarea rows="3" value={form.description} onChange={event => set('description', event.target.value)} placeholder="Consignes, sensations, allure, matériel…" /></label>
    <section className="session-preview" aria-label="Aperçu de la séance">
      <span className="eyebrow">APERÇU DE LA SÉANCE</span>
      <strong>{form.title || TYPES[form.type]?.label || TYPES.footing.label}</strong>
      <p>{describe(form) || 'Les détails saisis apparaîtront ici.'}</p>
      <div>
        {sessionKm(form) > 0 && <span>{formatKm(sessionKm(form))} km au total</span>}
        {race && form.distance && form.time && <span>{targetPace(form.distance, form.distanceUnit, form.time)} / km</span>}
      </div>
    </section>
    <div className="modal-actions"><button type="button" className="button button-quiet" onClick={onClose}>Annuler</button>{onDelete && <button type="button" className="button button-quiet" style={{ color: '#bd6d63', borderColor: '#ead9d6' }} onClick={onDelete}><Trash2 size={16} /> Effacer</button>}<button className="button button-primary" type="submit"><Save size={16} /> Enregistrer</button></div>
  </form></Modal>
}
function PlanModal({ onClose, onCreate }) {
  const [name, setName] = useState('Mon nouveau plan'), [weeks, setWeeks] = useState(8), [days, setDays] = useState(3)
  return <Modal title="Créer un nouveau plan" onClose={onClose}><form className="form-body" onSubmit={event => { event.preventDefault(); onCreate({ name, weeks: Number(weeks), days: Number(days) }) }}><label className="field">Nom du plan<input required value={name} onChange={event => setName(event.target.value)} /></label><div className="form-row"><label className="field">Nombre de semaines<input type="number" min="1" max="104" value={weeks} onChange={event => setWeeks(event.target.value)} /></label><label className="field">Jours par semaine<select value={days} onChange={event => setDays(event.target.value)}>{Array.from({ length: 7 }, (_, index) => <option key={index} value={index + 1}>{index + 1} jours</option>)}</select></label></div><div className="modal-actions"><button type="button" className="button button-quiet" onClick={onClose}>Annuler</button><button className="button button-primary" type="submit"><Plus size={16} /> Créer le plan</button></div></form></Modal>
}
