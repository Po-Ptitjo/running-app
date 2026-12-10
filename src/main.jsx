import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import BackupManager from './BackupManager.jsx'
import './index.css'
import './weekly-volume-label.css'

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <>
      <App />
      <BackupManager />
    </>
  </React.StrictMode>,
)
