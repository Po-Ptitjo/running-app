/**
 * Génère automatiquement un nouveau cycle en appliquant
 * des règles de progression sur le cycle précédent.
 *
 * Logique de progression :
 * VMA : 10×200 → 12×200 → 14×200 → 16×200 → 8×300 → 10×300 → 12×300 → 8×400 → 10×400 → retour 10×200 plus rapides
 * Seuil : 3×6min → 2×10min → 3×8min → 2×15min → 20-25min continu → 3×10min → retour
 * Spécifique : 4×1000 → 5×1000 → 3×1500 → 4×1500 → 3×2000 → 2×3000 → retour 4×1000
 */

// ─── Parse "10 × 200 m" ou "3 × 6 min" ──────────────────────────────────
function parseContent(content) {
  // Distance en mètres : "10 × 200 m" ou "10 × 200m"
  const distMatch = content.match(/(\d+)\s*[×x]\s*(\d+)\s*m\b/i)
  if (distMatch) {
    return {
      reps: parseInt(distMatch[1]),
      distance: parseInt(distMatch[2]),
      type: 'distance',
      raw: content,
    }
  }
  // Durée en minutes : "3 × 6 min" ou "2 × 15 min"
  const timeMatch = content.match(/(\d+)\s*[×x]\s*(\d+(?:[',.]?\d*)?)\s*(min|s|'|")?/i)
  if (timeMatch) {
    return {
      reps: parseInt(timeMatch[1]),
      duration: parseFloat(timeMatch[2].replace(',', '.')),
      unit: timeMatch[3] || 'min',
      type: 'time',
      raw: content,
    }
  }
  // Continu : "20 min" ou "25 min continu"
  const continuMatch = content.match(/(\d+)\s*(min|s)\s*(continu)?/i)
  if (continuMatch) {
    return {
      reps: 1,
      duration: parseInt(continuMatch[1]),
      unit: continuMatch[2],
      type: 'continuous',
      raw: content,
    }
  }
  return null
}

function formatRecovery(seconds) {
  if (seconds < 60) return `${seconds} s trot/marche`
  const mins = seconds / 60
  if (Number.isInteger(mins)) return `${mins} min trot`
  const m = Math.floor(mins)
  const s = (mins - m) * 60
  return `${m}'${String(s).padStart(2, '0')} trot`
}

// ─── VMA progression ─────────────────────────────────────────────────────
// Niveaux : 200m (10→16) → 300m (8→12) → 400m (8→10) → retour 200m
const VMA_LEVELS = [
  // [reps, distance, maxReps]
  { reps: 10, distance: 200, maxReps: 16 },
  { reps: 8,  distance: 300, maxReps: 12 },
  { reps: 8,  distance: 400, maxReps: 10 },
]

function progressVmaSession(session, weekType) {
  if (weekType === 'recovery') return { ...session }

  const parsed = parseContent(session.content)
  if (!parsed || parsed.type !== 'distance') return { ...session }

  const { reps, distance } = parsed
  const level = VMA_LEVELS.find(l => l.distance === distance)

  if (!level) return { ...session }

  // Augmenter les répétitions tant qu'on n'a pas atteint le max
  if (reps < level.maxReps) {
    const increment = distance === 200 ? 2 : 1
    const newReps = Math.min(reps + increment, level.maxReps)
    const timeStr = distance === 200 ? '40–42 s'
      : distance === 300 ? '60–63 s'
      : '82–86 s'
    return {
      ...session,
      content: `${newReps} × ${distance} m`,
      objective: session.objective + ' — +répétitions',
    }
  }

  // Max atteint → passer à la distance suivante
  const currentIdx = VMA_LEVELS.indexOf(level)
  if (currentIdx < VMA_LEVELS.length - 1) {
    const next = VMA_LEVELS[currentIdx + 1]
    const timeStr = next.distance === 300 ? '60–63 s' : '82–86 s'
    const paceStr = next.distance === 400
      ? "3'25–3'35/km — 82–86 s"
      : "3'20–3'30/km — 60–63 s"
    const recStr = next.distance === 400 ? "1'15 trot" : '1 min trot'
    return {
      ...session,
      content: `${next.reps} × ${next.distance} m`,
      pace: paceStr,
      recovery: recStr,
      objective: session.objective + ` — passage aux ${next.distance} m`,
    }
  }

  // Fin du cycle 400 m → retour aux 200 m légèrement plus rapides
  return {
    ...session,
    content: `10 × 200 m`,
    pace: "3'15–3'25/km — 39–41 s",
    recovery: '45 s trot/marche',
    objective: session.objective + ' — retour 200 m, allure relevée',
  }
}

// ─── Seuil progression ────────────────────────────────────────────────────
// Séquence : 3×6 → 2×10 → 3×8 → 2×15 → 20-25 min continu → 3×10 → retour 3×6
const SEUIL_SEQUENCE = [
  { reps: 3, duration: 6,  format: '3 × 6 min' },
  { reps: 2, duration: 10, format: '2 × 10 min' },
  { reps: 3, duration: 8,  format: '3 × 8 min' },
  { reps: 2, duration: 15, format: '2 × 15 min' },
  { reps: 1, duration: 22, format: '22 min continu', continuous: true },
  { reps: 3, duration: 10, format: '3 × 10 min' },
]

function matchSeuilLevel(parsed) {
  if (!parsed) return -1
  for (let i = 0; i < SEUIL_SEQUENCE.length; i++) {
    const s = SEUIL_SEQUENCE[i]
    if (s.continuous && parsed.type === 'continuous' && Math.abs(parsed.duration - s.duration) <= 4) return i
    if (!s.continuous && parsed.type === 'time' && parsed.reps === s.reps && Math.abs(parsed.duration - s.duration) < 1) return i
  }
  return -1
}

function progressSeuilSession(session, weekType) {
  if (weekType === 'recovery') return { ...session }

  const parsed = parseContent(session.content)
  if (!parsed) return { ...session }

  const idx = matchSeuilLevel(parsed)
  const nextIdx = idx >= 0 ? (idx + 1) % SEUIL_SEQUENCE.length : -1

  if (nextIdx >= 0) {
    const next = SEUIL_SEQUENCE[nextIdx]
    return {
      ...session,
      content: next.format,
      objective: session.objective + ' — volume progressé',
    }
  }

  // Fallback : allonger légèrement les blocs
  if (parsed.type === 'time' && parsed.duration < 15) {
    return { ...session, content: `${parsed.reps} × ${parsed.duration + 2} min` }
  }

  return { ...session }
}

// ─── Spécifique 10 km progression ─────────────────────────────────────────
// Séquence : 4×1000 → 5×1000 → 3×1500 → 4×1500 → 3×2000 → 2×3000 → retour 4×1000
const SPECIFIQUE_SEQUENCE = [
  { reps: 4, distance: 1000 },
  { reps: 5, distance: 1000 },
  { reps: 3, distance: 1500 },
  { reps: 4, distance: 1500 },
  { reps: 3, distance: 2000 },
  { reps: 2, distance: 3000 },
]

function formatSpecifiquePace(distance) {
  // AS10 = 4'05/km
  const secs = distance / 1000 * (4 * 60 + 5)
  const m = Math.floor(secs / 60)
  const s = Math.round(secs % 60)
  return `4'05/km — ${m}'${String(s).padStart(2, '0')} par répétition`
}

function progressSpecifiqueSession(session, weekType) {
  if (weekType === 'recovery') return { ...session }

  const parsed = parseContent(session.content)
  if (!parsed || parsed.type !== 'distance') return { ...session }

  const { reps, distance } = parsed
  const idx = SPECIFIQUE_SEQUENCE.findIndex(s => s.reps === reps && s.distance === distance)

  if (idx >= 0 && idx < SPECIFIQUE_SEQUENCE.length - 1) {
    const next = SPECIFIQUE_SEQUENCE[idx + 1]
    const recStr = next.distance >= 2000 ? "2'30 trot" : next.distance >= 1500 ? '2 min trot' : "1'30 trot"
    return {
      ...session,
      content: `${next.reps} × ${next.distance} m`,
      pace: formatSpecifiquePace(next.distance),
      recovery: recStr,
      objective: session.objective + ' — volume progressé',
    }
  }

  // Fin du cycle → retour au début avec allure légèrement améliorée
  if (idx === SPECIFIQUE_SEQUENCE.length - 1) {
    return {
      ...session,
      content: `4 × 1000 m`,
      pace: "4'02/km — 4'02 par répétition",
      recovery: "1'30 trot",
      objective: session.objective + ' — retour 1000 m, allure relevée',
    }
  }

  // Pas trouvé → +1 rep par défaut
  return {
    ...session,
    content: `${reps + 1} × ${distance} m`,
    objective: session.objective + ' — +1 répétition',
  }
}

// ─── Sortie longue progression ────────────────────────────────────────────
function progressSlSession(session, weekType) {
  if (weekType === 'recovery') return { ...session }
  const match = session.content.match(/(\d+)/)
  if (!match) return { ...session }
  const km = parseInt(match[1])
  const newKm = Math.min(km + 1, 22)
  return {
    ...session,
    content: session.content.replace(/\d+/, String(newKm)),
  }
}

// ─── Endurance fondamentale ────────────────────────────────────────────────
function progressEfSession(session, weekType) {
  if (weekType === 'recovery') return { ...session }
  const match = session.content.match(/(\d+)/)
  if (!match) return { ...session }
  const km = parseInt(match[1])
  const newKm = Math.min(km + 1, 14)
  return { ...session, content: session.content.replace(/\d+/, String(newKm)) }
}

// ─── Main progression function ───────────────────────────────────────────
export function generateNextCycle(previousCycle, allCycles, vmaKmh = null) {
  const newCycleId = previousCycle.id + 1
  const phases = ['Construction', 'Développement', 'Spécifique Performance', 'Affûtage', 'Performance']
  const colors = ['#4D9FFF', '#00D68F', '#A78BFA', '#FF6635', '#F59E0B']

  const newCycle = {
    id: newCycleId,
    name: `Cycle ${newCycleId}`,
    phase: phases[(newCycleId - 1) % phases.length] || `Performance ${Math.ceil(newCycleId / phases.length)}`,
    color: colors[(newCycleId - 1) % colors.length],
    generatedFrom: previousCycle.id,
    weeks: previousCycle.weeks.map((week) => ({
      ...week,
      sessions: week.sessions.map((session) => {
        const newId = session.id.replace(`c${previousCycle.id}`, `c${newCycleId}`)
        const base = { ...session, id: newId, status: 'pending', completedAt: null, notes: '' }

        let progressed
        switch (session.type) {
          case 'vma':        progressed = progressVmaSession(base, week.type); break
          case 'specifique': progressed = progressSpecifiqueSession(base, week.type); break
          case 'seuil':      progressed = progressSeuilSession(base, week.type); break
          case 'sl':         progressed = progressSlSession(base, week.type); break
          case 'ef':         progressed = progressEfSession(base, week.type); break
          default:           progressed = base
        }

        if (vmaKmh && week.type !== 'recovery') {
          progressed = {
            ...progressed,
            pace: progressPaceForCycle(progressed, vmaKmh, newCycleId),
          }
        }

        return progressed
      }),
    })),
  }

  return newCycle
}

// ─── Progression d'allure pour un cycle donné ─────────────────────────────
function progressPaceForCycle(session, vmaKmh, cycleId) {
  const PROGRESSION = { vma: 0.8, specifique: 0.5, seuil: 0.4, ef: 0, sl: 0 }
  const PERCENTS = {
    vma_200:    { min: 100, max: 107 },
    vma_300:    { min: 97,  max: 103 },
    vma_400:    { min: 94,  max: 100 },
    specifique: { min: 87,  max: 92  },
    seuil:      { min: 82,  max: 87  },
    ef:         { min: 63,  max: 70  },
    sl:         { min: 60,  max: 68  },
  }

  const bonus = (cycleId - 1) * (PROGRESSION[session.type] || 0)

  const paceForType = (min, max) => {
    const speedFast = vmaKmh * ((max + bonus) / 100)
    const speedSlow = vmaKmh * ((min + bonus) / 100)
    const fmt = (kmh) => {
      const secs = 3600 / kmh
      const m = Math.floor(secs / 60)
      const s = Math.round(secs % 60)
      return `${m}'${String(s).padStart(2, '0')}`
    }
    return `${fmt(speedFast)}–${fmt(speedSlow)}/km`
  }

  switch (session.type) {
    case 'vma': {
      const distMatch = session.content?.match(/(\d+)\s*m\b/i)
      const dist = distMatch ? parseInt(distMatch[1]) : 200
      const sub = dist <= 200 ? 'vma_200' : dist <= 300 ? 'vma_300' : 'vma_400'
      return paceForType(PERCENTS[sub].min, PERCENTS[sub].max)
    }
    case 'specifique': return paceForType(PERCENTS.specifique.min, PERCENTS.specifique.max)
    case 'seuil': return paceForType(PERCENTS.seuil.min, PERCENTS.seuil.max)
    case 'ef':  return paceForType(PERCENTS.ef.min, PERCENTS.ef.max)
    case 'sl':  return paceForType(PERCENTS.sl.min, PERCENTS.sl.max)
    default: return session.pace
  }
}

// ─── Weekly stats ─────────────────────────────────────────────────────────
export function getWeekStats(sessions) {
  const done = sessions.filter((s) => s.status === 'done').length
  const missed = sessions.filter((s) => s.status === 'missed').length
  const total = sessions.length
  const completion = total > 0 ? Math.round((done / total) * 100) : 0
  const totalMinutes = sessions
    .filter((s) => s.status === 'done')
    .reduce((acc, s) => acc + (s.estimatedDuration || 0), 0)

  return { done, missed, total, completion, totalMinutes }
}

// ─── Chrono estimation depuis allure 10 km ───────────────────────────────
export function estimateChronoFrom10kmPace(paceStr) {
  const match = paceStr?.match(/(\d)'(\d{2})/)
  if (!match) return null
  const minutes = parseInt(match[1]) + parseInt(match[2]) / 60
  const totalMinutes = minutes * 10
  const m = Math.floor(totalMinutes)
  const s = Math.round((totalMinutes - m) * 60)
  return `${m}:${String(s).padStart(2, '0')}`
}
