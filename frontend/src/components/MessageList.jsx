import { useEffect, useRef, useState } from 'react'
import ThinkingBubble from './ThinkingBubble.jsx'
import ClassificationResult from './ClassificationResult.jsx'

function formatBytes(bytes) {
  if (!bytes) return ''
  if (bytes < 1024) return bytes + ' B'
  const kb = bytes / 1024
  if (kb < 1024) return kb.toFixed(1) + ' KB'
  return (kb / 1024).toFixed(1) + ' MB'
}

function UserBubble({ msg, msgIndex, onOpenDocument, onEditMessage }) {
  const [copied, setCopied] = useState(false)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [editSize, setEditSize] = useState(null)
  // Support both new msg.file object and legacy "[File: name.ext]" text
  let file = msg.file
  let content = msg.content || ''
  if (!file && content.startsWith('[File: ')) {
    const endIdx = content.indexOf(']')
    if (endIdx !== -1) {
      file = { name: content.slice(7, endIdx).trim() }
      content = content.slice(endIdx + 1).trim()
    }
  }

  const hasFile = Boolean(file && (file.name || file.filename))
  const fileName = file?.filename || file?.name || 'Attached file'
  const fileExt = fileName.split('.').pop()?.toUpperCase() || 'FILE'
  const sizeText = file?.size_bytes ? formatBytes(file.size_bytes) : (file?.size ? formatBytes(file.size) : fileExt)

  const hasUserText = Boolean(content && String(content).trim())

  return (
    <div className="userMsgGroup">
      <div className={`bubble user${hasFile ? ' userBubbleWithFile' : ''}`}>
        {hasFile && (
          <button
            type="button"
            className="userFileCard userFileClickable"
            onClick={() => onOpenDocument && onOpenDocument(file)}
            title="Open document"
          >
            <div className="userFileHeader">
              <div className="userFileLeft">
                <span className="userFileIcon" aria-hidden="true">📄</span>
                <div className="userFileInfo">
                  <span className="userFileName" title={fileName}>{fileName}</span>
                  <span className="userFileMeta">
                    {sizeText}
                    {file?.pages ? ` · ${file.pages} page${file.pages > 1 ? 's' : ''}` : ''}
                  </span>
                </div>
              </div>
              <span className="userFileViewBtn">Open ↗</span>
            </div>
          </button>
        )}
        {editing ? (
          <div
            className="userInlineWrap"
            style={editSize ? { minWidth: `${editSize.innerWidth}px`, minHeight: `${editSize.height}px` } : undefined}
          >
            <div className="userInlineMirror" aria-hidden="true">{draft + '\u200b'}</div>
            <textarea
              className="userInlineTextarea"
              value={draft}
              onFocus={e => {
                const len = e.currentTarget.value.length
                e.currentTarget.setSelectionRange(len, len)
              }}
              onChange={e => setDraft(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  const clean = draft.trim()
                  if (clean && onEditMessage) {
                    setEditing(false)
                    setEditSize(null)
                    onEditMessage(msgIndex, clean)
                  }
                } else if (e.key === 'Escape') {
                  setEditing(false)
                  setEditSize(null)
                }
              }}
              autoFocus
            />
          </div>
        ) : (
          hasUserText && <div className="userMessageText">{content}</div>
        )}
      </div>
      {hasUserText && (
        <div className="userMsgActions">
          {editing ? (
            <>
              <button
                type="button"
                className="userInlineCancelBtn"
                onClick={() => {
                  setEditing(false)
                  setEditSize(null)
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="userInlineSaveBtn"
                disabled={!draft.trim()}
                onClick={() => {
                  const clean = draft.trim()
                  if (clean && onEditMessage) {
                    setEditing(false)
                    setEditSize(null)
                    onEditMessage(msgIndex, clean)
                  }
                }}
              >
                Send
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className={`userMsgActionBtn${copied ? ' copied' : ''}`}
                onClick={() => {
                  const clean = String(content).trim()
                  if (!clean) return
                  navigator.clipboard?.writeText(clean).catch(() => {})
                  setCopied(true)
                  setTimeout(() => setCopied(false), 1500)
                }}
                title={copied ? 'Copied' : 'Copy'}
                aria-label="Copy"
              >
                {copied ? (
                  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                  </svg>
                )}
              </button>
              <button
                type="button"
                className="userMsgActionBtn"
                onClick={e => {
                  const grp = e.currentTarget.closest('.userMsgGroup')
                  const bubbleEl = grp?.querySelector('.bubble.user')
                  const textEl = grp?.querySelector('.userMessageText')
                  const tRect = textEl?.getBoundingClientRect()
                  setEditSize(tRect ? { innerWidth: tRect.width, height: tRect.height } : null)
                  setDraft(String(content).trim())
                  setEditing(true)
                }}
                title="Edit"
                aria-label="Edit"
              >
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 20h9" />
                  <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                </svg>
              </button>
            </>
          )}
        </div>
      )}
    </div>
  )
}

function AiChatBubble({ msg, onOpenDocument }) {
  const docMeta = msg.document_metadata
  const guardrails = msg.guardrails
  const isFraudBlocked = guardrails?.status === 'BLOCKED_FRAUD_ANOMALY'
  const isBlocked = Boolean(
    msg.rejected ||
    msg.rejection_details ||
    msg.guardrail_status === 'BLOCKED' ||
    (guardrails?.status && (guardrails.status === 'BLOCKED' || guardrails.status.startsWith('BLOCKED')))
  )
  const isRedacted = !isBlocked && (guardrails?.status === 'REDACTED' || (guardrails?.redacted_count || 0) > 0)

  if (isBlocked) {
    const rd = msg.rejection_details || {}
    const g = guardrails || {}
    const action = g.action || ''
    const defaultTitle = action === 'BLOCKED_PROMPT_INJECTION'
      ? 'Prompt Injection Detected'
      : action === 'BLOCKED_SENSITIVE_CREDENTIALS'
        ? 'Sensitive Credentials Detected'
        : action === 'BLOCKED_UNWANTED_CONTENT'
          ? 'Unsafe Request Blocked'
          : 'Security Policy Violation'
    const rawTitle = rd.title || g.triggered_rule || defaultTitle
    const fname = rd.filename || msg.document?.filename || docMeta?.filename || ''
    const title = fname ? `File Not Accepted — ${rawTitle}` : rawTitle
    const code = 'BLOCKED'
    const rawReason = rd.reason || msg.content || 'This request could not be processed due to security policy.'
    const reason = String(rawReason).replace(/^(?:Security(?:\s*&\s*Credential)?|AI Safety)\s+Guardrail\s+Block:\s*/i, '').trim()
    const defaultFix = action === 'BLOCKED_PROMPT_INJECTION'
      ? 'Remove embedded system instructions, hidden overrides, or encoded prompt directives and submit a clean request.'
      : action === 'BLOCKED_SENSITIVE_CREDENTIALS'
        ? 'Remove live API keys, private keys, or cloud credentials before submitting.'
        : action === 'BLOCKED_UNWANTED_CONTENT'
          ? 'Rephrase your request to focus on legitimate business document analysis or communication.'
          : ''
    const fix = rd.how_to_fix || defaultFix
    const sizeBytes = rd.size_bytes ?? msg.document?.size ?? docMeta?.size_bytes
    const sizeLabel = typeof sizeBytes === 'number'
      ? (sizeBytes < 1024 ? `${sizeBytes} B` : sizeBytes < 1048576 ? `${(sizeBytes / 1024).toFixed(1)} KB` : `${(sizeBytes / 1048576).toFixed(2)} MB`)
      : ''

    return (
      <div className="bubble ai">
        <div className="guardrailAlertCard" style={{
          border: '1px solid rgba(248, 113, 113, 0.42)',
          background: 'linear-gradient(135deg, rgba(127, 29, 29, 0.24), rgba(7, 24, 42, 0.95))',
          borderRadius: '14px',
          padding: '14px 16px',
          color: '#eef6ff',
          display: 'flex',
          flexDirection: 'column',
          gap: '10px',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700, fontSize: '14px', color: '#fecaca' }}>
              <span aria-hidden="true">🛡️</span>
              <span>{title}</span>
            </div>
            <span style={{
              fontSize: '10.5px',
              fontWeight: 700,
              letterSpacing: '0.04em',
              padding: '2px 8px',
              borderRadius: '999px',
              background: 'rgba(248, 113, 113, 0.16)',
              border: '1px solid rgba(248, 113, 113, 0.45)',
              color: '#fca5a5',
            }}>
              {code}
            </span>
          </div>
          {fname && (
            <div style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              alignSelf: 'flex-start',
              fontSize: '11.5px',
              padding: '3px 9px',
              borderRadius: '8px',
              background: 'rgba(15, 23, 42, 0.7)',
              border: '1px solid rgba(148, 163, 184, 0.25)',
              color: '#cbd5e1',
            }}>
              <span>📄 {fname}{sizeLabel ? ` · ${sizeLabel}` : ''}</span>
            </div>
          )}
          <div style={{ fontSize: '13px', lineHeight: 1.55, color: '#e2e8f0' }}>
            {reason}
          </div>
          {fix && (
            <div style={{
              fontSize: '12px',
              lineHeight: 1.45,
              color: '#bae6fd',
              background: 'rgba(56, 189, 248, 0.08)',
              borderLeft: '3px solid #38bdf8',
              padding: '7px 10px',
              borderRadius: '6px',
            }}>
              {fix}
            </div>
          )}
        </div>
      </div>
    )
  }

  function handleDownloadMeta() {
    const filename = docMeta?.filename || 'document'
    const baseName = filename.replace(/\.[^/.]+$/, "")
    const metaObj = {
      message: msg.content,
      document_metadata: docMeta,
      guardrails: guardrails || null,
      exported_at: new Date().toISOString()
    }
    const blob = new Blob([JSON.stringify(metaObj, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${baseName}_metadata.json`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  return (
    <div
      className="bubble ai"
      style={{
        maxWidth: 'min(88%, 720px)',
        padding: '16px 18px',
        lineHeight: '1.6',
        border: isBlocked ? '1px solid rgba(239, 68, 68, 0.65)' : undefined,
        background: isBlocked ? 'rgba(127, 29, 29, 0.25)' : undefined
      }}
    >
      {(isBlocked || isRedacted) && (
        <div style={{ marginBottom: '10px', display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
          {isBlocked && (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                fontSize: '11.5px',
                fontWeight: 700,
                padding: '4px 12px',
                borderRadius: '999px',
                background: 'rgba(239, 68, 68, 0.22)',
                color: '#f87171',
                border: '1px solid rgba(239, 68, 68, 0.65)'
              }}
            >
              {isFraudBlocked ? '🛡️ BFSI FRAUD & ANOMALY REJECTION · ' : '🛡️ GUARDRAIL BLOCK · '}
              {guardrails?.anomaly_details?.rule || guardrails?.triggered_rule || guardrails?.rejection_reason || 'Security & Privacy Policy'}
            </span>
          )}
          {isRedacted && (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                fontSize: '11.5px',
                fontWeight: 700,
                padding: '4px 12px',
                borderRadius: '999px',
                background: 'rgba(251, 191, 36, 0.16)',
                color: '#fbbf24',
                border: '1px solid rgba(251, 191, 36, 0.5)'
              }}
            >
              🛡️ BFSI PRIVACY SHIELD · {guardrails?.redacted_count || 1} Sensitive Identifier(s) Sanitized
            </span>
          )}
        </div>
      )}
      {docMeta && (
        <div style={{ marginBottom: '10px', display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="metaDocPill"
            onClick={() => onOpenDocument && onOpenDocument(docMeta)}
            style={{ cursor: 'pointer' }}
            title="Open document"
          >
            <span style={{ color: '#8c77ff' }}>📄</span>
            <span style={{ fontWeight: 600, color: '#e2e4ee' }}>{docMeta.filename}</span>
            <span style={{ color: '#8c77ff', marginLeft: '3px', fontWeight: 600 }}>Open ↗</span>
          </button>
          <button
            type="button"
            className="metaDocPill"
            onClick={handleDownloadMeta}
            style={{ cursor: 'pointer' }}
            title="Download metadata as JSON"
          >
            <span style={{ color: '#64dbff' }}>⤓</span>
            <span style={{ fontWeight: 600, color: '#e2e4ee' }}>Metadata (.json)</span>
          </button>
        </div>
      )}
      <div style={{ fontSize: '15.5px', color: '#f7f7fb', whiteSpace: 'pre-wrap' }}>
        {msg.content}
      </div>
    </div>
  )
}

export default function MessageList({ messages, onFeedback, onSuggestionClick, onOpenDocument, onEditMessage }) {
  const listRef = useRef(null)
  const prevLastRoleRef = useRef(null)

  useEffect(() => {
    const el = listRef.current
    if (!el) return
    const scrollContainer = el

    const lastMsg = messages[messages.length - 1]
    const currentLastRole = lastMsg?.role

    if (currentLastRole === 'ai') {
      // Scroll directly to the START of the latest AI reply (both new replies and loaded recent conversations)
      const timer = setTimeout(() => {
        if (!el) return
        const aiBubbles = el.querySelectorAll('.bubble.ai')
        const lastAiBubble = aiBubbles[aiBubbles.length - 1]
        if (lastAiBubble) {
          const elRect = scrollContainer.getBoundingClientRect()
          const bubbleRect = lastAiBubble.getBoundingClientRect()
          const targetTop = scrollContainer.scrollTop + (bubbleRect.top - elRect.top) - 18
          scrollContainer.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' })
        }
      }, 60)
      prevLastRoleRef.current = currentLastRole
      return () => clearTimeout(timer)
    } else {
      // For user messages or thinking bubble, scroll to bottom so the prompt and thinking state are visible
      scrollContainer.scrollTo({ top: scrollContainer.scrollHeight, behavior: 'smooth' })
    }

    prevLastRoleRef.current = currentLastRole
  }, [messages])

  return (
    <div className="messages" aria-live="polite" ref={listRef}>
      {messages.length === 0 && (
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', color: '#849bb4', maxWidth: '520px', margin: '0 auto', padding: '24px' }}>
          <div style={{ display: 'inline-flex', padding: '13px', borderRadius: '14px', background: 'rgba(7, 140, 255, 0.1)', border: '1px solid rgba(7, 140, 255, 0.25)', color: '#38bdf8', marginBottom: '14px' }}>
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="5" r="2.5" />
              <circle cx="6" cy="18" r="2.5" />
              <circle cx="18" cy="18" r="2.5" />
              <path d="M12 7.5V12m0 0-6 3.5M12 12l6 3.5" />
            </svg>
          </div>
          <b style={{ display: 'block', color: '#fff', fontSize: '18px' }}>Start a new taxonomy classification with TAXORA</b>
          <p style={{ fontSize: '14.5px', lineHeight: '1.65', marginTop: '10px', marginBottom: 0 }}>
            Upload a document from any industry or paste content below to map its 5-level enterprise taxonomy path with per-level rationales and source traceability.
          </p>
        </div>
      )}
      {messages.map((msg, i) => {
        if (msg.role === 'user') {
          return <UserBubble key={i} msg={msg} msgIndex={i} onOpenDocument={onOpenDocument} onEditMessage={onEditMessage} />
        }
        if (msg.role === 'thinking') {
          return <ThinkingBubble key={i} />
        }
        if (msg.role === 'ai') {
          if (msg.resultData) {
            return (
              <ClassificationResult
                key={i}
                data={msg.resultData}
                onFeedback={onFeedback}
                onSuggestionClick={onSuggestionClick}
                onOpenDocument={onOpenDocument}
              />
            )
          }
          return <AiChatBubble key={i} msg={msg} onOpenDocument={onOpenDocument} />
        }
        return null
      })}
    </div>
  )
}
