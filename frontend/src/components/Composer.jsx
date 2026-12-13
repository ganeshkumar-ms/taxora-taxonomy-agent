import { ACCEPT_ATTR, guardSingleFile, guardFileList } from '../utils/filePolicy.js'
import { useState, useRef, useEffect } from 'react'

export default function Composer({ onSend, draftEdit }) {
  const [text, setText] = useState('')
  const [file, setFile] = useState(null)
  const fileRef = useRef(null)
  const inputRef = useRef(null)

  useEffect(() => {
    const extractFiles = (dt) => {
      if (!dt) return []
      if (dt.files && dt.files.length > 0) return Array.from(dt.files)
      if (dt.items) {
        return Array.from(dt.items).filter(it => it.kind === 'file').map(it => it.getAsFile()).filter(Boolean)
      }
      return []
    }
    const onDragOver = (e) => {
      if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) e.preventDefault()
    }
    const onDrop = (e) => {
      const files = extractFiles(e.dataTransfer)
      if (files.length > 0) {
        e.preventDefault()
        const _ok = guardSingleFile(files[0]); if (_ok) setFile(_ok)
      }
    }
    const onPaste = (e) => {
      const files = extractFiles(e.clipboardData)
      if (files.length > 0) {
        e.preventDefault()
        const _ok = guardSingleFile(files[0]); if (_ok) setFile(_ok)
      }
    }
    window.addEventListener('dragover', onDragOver)
    window.addEventListener('drop', onDrop)
    window.addEventListener('paste', onPaste)
    return () => {
      window.removeEventListener('dragover', onDragOver)
      window.removeEventListener('drop', onDrop)
      window.removeEventListener('paste', onPaste)
    }
  }, [])

  useEffect(() => {
    if (draftEdit && typeof draftEdit.text === 'string') {
      setText(draftEdit.text)
      setTimeout(() => inputRef.current?.focus(), 0)
    }
  }, [draftEdit])

  function handleSubmit(e) {
    e.preventDefault()
    const trimmed = text.trim()
    if (!trimmed && !file) return
    onSend(trimmed, file)
    setText('')
    setFile(null)
    if (fileRef.current) fileRef.current.value = ''
  }

  function handleFileChange(e) {
    const f = e.target.files && e.target.files[0]
    const _ok = guardSingleFile(f); if (_ok) setFile(_ok); e.target.value = ""
  }

  return (
    <div className="composerArea">
      {file && (
        <div style={{ display: 'flex', justifyContent: 'center', width: '100%', margin: '0 auto 10px' }}>
          <div className="attachedRow composerAttached">
            <span className="attachChip">
              <span className="attachName">{file.name}</span>
              <button
                type="button"
                className="attachRemove"
                aria-label={`Remove ${file.name}`}
                onClick={() => { setFile(null); if (fileRef.current) fileRef.current.value = '' }}
              >
                ×
              </button>
            </span>
          </div>
        </div>
      )}
      <div className="composer">
        <input autoComplete="off"
          ref={fileRef}
          type="file" accept={ACCEPT_ATTR}
          style={{ display: 'none' }}
          onChange={handleFileChange}
        />
        <form onSubmit={handleSubmit}>
          <button
            className="plus"
            type="button"
            aria-label="Add file"
            title="Add file"
            onClick={() => fileRef.current?.click()}
          >
            <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="m21.4 11.6-8.9 8.9a6 6 0 0 1-8.5-8.5l9.3-9.3a4 4 0 0 1 5.7 5.7l-9.3 9.3a2 2 0 0 1-2.8-2.8l8.6-8.6"/>
            </svg>
          </button>
          <input
            ref={inputRef}
            value={text}
            onChange={e => setText(e.target.value)}
            placeholder="Message TAXORA or attach a document..."
            maxLength={1000}
            autoComplete="off"
            aria-label="Message"
          />
          <button className="chatSend" aria-label="Send">
            <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M5 12h13"/>
              <path d="m13 7 5 5-5 5"/>
            </svg>
          </button>
        </form>
      </div>
      <div className="fine">TAXORA · AI TAXONOMY EXPERT</div>
    </div>
  )
}
