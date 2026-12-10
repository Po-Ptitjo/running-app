import React, { useRef, useState } from 'react'
import { Download, HardDrive, Upload, X } from 'lucide-react'
import './backup-manager.css'

const PLANS_KEY = 'runpace-plans-v2'
const ACTIVE_KEY = 'runpace-active-v2'

export default function BackupManager() {
  const [open, setOpen] = useState(false)
  const [message, setMessage] = useState('')
  const inputRef = useRef(null)

  const exportBackup = () => {
    let plans
    try {
      plans = JSON.parse(localStorage.getItem(PLANS_KEY) || '[]')
    } catch {
      setMessage('Impossible de lire les plans enregistrés dans ce navigateur.')
      return
    }
    const backup = {
      format: 'runpace-backup',
      version: 1,
      exportedAt: new Date().toISOString(),
      activePlanId: localStorage.getItem(ACTIVE_KEY) || '',
      plans,
    }
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `runpace-sauvegarde-${new Date().toISOString().slice(0, 10)}.json`
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
    setMessage('Sauvegarde téléchargée. Conservez ce fichier hors du navigateur.')
  }

  const importBackup = async event => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    try {
      const backup = JSON.parse(await file.text())
      if (backup?.format !== 'runpace-backup' || !Array.isArray(backup.plans) || !backup.plans.every(plan => plan && typeof plan.id === 'string' && Array.isArray(plan.weeks))) {
        throw new Error('Ce fichier ne semble pas être une sauvegarde RunPace valide.')
      }
      if (!window.confirm(`Restaurer ${backup.plans.length} plan(s) depuis cette sauvegarde ? Les plans actuellement présents dans ce navigateur seront remplacés.`)) return
      localStorage.setItem(PLANS_KEY, JSON.stringify(backup.plans))
      const activeId = backup.plans.some(plan => plan.id === backup.activePlanId) ? backup.activePlanId : (backup.plans[0]?.id || '')
      localStorage.setItem(ACTIVE_KEY, activeId)
      window.location.reload()
    } catch (error) {
      setMessage(error instanceof SyntaxError ? 'Le fichier choisi n’est pas un JSON valide.' : error.message || 'Impossible de restaurer cette sauvegarde.')
    }
  }

  return <div className="backup-widget">
    {open && <section className="backup-panel" aria-label="Sauvegarde des plans">
      <div className="backup-panel-header"><span className="backup-icon"><HardDrive size={17} /></span><div><strong>Sauvegarde locale</strong><small>Un fichier à conserver sur votre appareil</small></div><button className="backup-close" onClick={() => { setOpen(false); setMessage('') }} aria-label="Fermer"><X size={16} /></button></div>
      <p className="backup-explanation">Les plans sont enregistrés dans le navigateur. Téléchargez régulièrement une copie pour pouvoir les récupérer après avoir effacé ses données.</p>
      <button className="backup-action backup-download" onClick={exportBackup}><Download size={16} /> Télécharger une sauvegarde</button>
      <button className="backup-action backup-restore" onClick={() => inputRef.current?.click()}><Upload size={16} /> Restaurer depuis un fichier</button>
      <input ref={inputRef} className="backup-file-input" type="file" accept=".json,application/json" onChange={importBackup} />
      {message && <p className="backup-message" role="status">{message}</p>}
    </section>}
    <button className="backup-launcher" onClick={() => setOpen(value => !value)} aria-expanded={open}><HardDrive size={17} /><span>Sauvegarde</span></button>
  </div>
}
