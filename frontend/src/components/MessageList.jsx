import { useEffect, useRef } from 'react'
import ThinkingBubble from './ThinkingBubble.jsx'
import ClassificationResult from './ClassificationResult.jsx'

function formatBytes(bytes) {
  if (!bytes) return ''
  if (bytes < 1024) return bytes + ' B'
  const kb = bytes / 1024
  if (kb < 1024) return kb.toFixed(1) + ' KB'
  return (kb / 1024).toFixed(1) + ' MB'
}

function UserBubble({ msg, onOpenDocument }) {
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

  return (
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
      {content && <div className="userMessageText">{content}</div>}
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
    (guardrails?.status && (guardrails.status === 'BLOCKED' || guardrails.status.startsWith('BLOCKED'))) ||
    (typeof msg.content === 'string' && msg.content.includes('File Not Accepted'))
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
    const fname = rd.filename || docMeta?.filename || ''
    const isFileRejection = Boolean(fname || rd.title || msg.rejected)
    const pillLabel = isFileRejection ? 'FILE REJECTED' : 'REQUEST BLOCKED'
    const rawReason = rd.reason || msg.content || 'This request could not be processed due to security policy.'
    const reason = String(rawReason)
      .replace(/^(?:Security(?:\s*&\s*Credential)?|AI Safety)\s+Guardrail\s+Block:\s*/i, '')
      .replace(/^File Not Accepted\s*[—–-]\s*/i, '')
      .trim()
    const isSecurity = /credential|secret|access key|password|token|injection|malware|antivirus|virus|zip|traversal|policy|guardrail/i.test(rawTitle + ' ' + reason)
    const reasonLabel = isSecurity ? 'SECURITY & POLICY VIOLATION' : 'REASON FOR REJECTION'
    const technicalDetail = rd.technical_detail || rd.technical_details || ''
    const defaultFix = action === 'BLOCKED_PROMPT_INJECTION'
      ? 'Remove embedded system instructions, hidden overrides, or encoded prompt directives and submit a clean request.'
      : action === 'BLOCKED_SENSITIVE_CREDENTIALS'
        ? 'Remove live API keys, private keys, or cloud credentials before submitting.'
        : action === 'BLOCKED_UNWANTED_CONTENT'
          ? 'Rephrase your request to focus on legitimate business document analysis or communication.'
          : ''
    const fix = rd.how_to_fix || defaultFix
    const sizeBytes = rd.size_bytes ?? docMeta?.size_bytes
    const sizeLabel = typeof sizeBytes === 'number'
      ? (sizeBytes < 1024 ? `${sizeBytes} B` : sizeBytes < 1048576 ? `${(sizeBytes / 1024).toFixed(1)} KB` : `${(sizeBytes / 1048576).toFixed(2)} MB`)
      : ''

    return (
      <div className="bubble ai" style={{ maxWidth: 'min(92%, 760px)', padding: 0, background: 'transparent', border: 'none', boxShadow: 'none' }}>
        <div style={{
          background: 'linear-gradient(180deg, rgba(32, 10, 16, 0.96) 0%, rgba(18, 5, 9, 0.98) 100%)',
          border: '1.5px solid rgba(239, 68, 68, 0.65)',
          borderRadius: '16px',
          padding: '20px 22px',
          display: 'flex',
          flexDirection: 'column',
          gap: '16px',
          boxShadow: '0 12px 40px rgba(239, 68, 68, 0.18), inset 0 1px 0 rgba(255, 255, 255, 0.08)',
          width: '100%',
          boxSizing: 'border-box',
          color: '#f1f5f9',
        }}>
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '12px',
            paddingBottom: '14px',
            borderBottom: '1px solid rgba(239, 68, 68, 0.25)',
          }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <div style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                width: 'fit-content',
                padding: '4px 12px',
                borderRadius: '999px',
                fontSize: '11px',
                fontWeight: 800,
                letterSpacing: '0.8px',
                background: '#ef4444',
                color: '#ffffff',
                textTransform: 'uppercase',
                boxShadow: '0 0 14px rgba(239, 68, 68, 0.55)',
              }}>
                <span style={{ width: '7px', height: '7px', borderRadius: '50%', background: '#ffffff', boxShadow: '0 0 6px #ffffff', display: 'inline-block' }} />
                <span>{pillLabel}</span>
              </div>
              <h4 style={{ margin: 0, fontSize: '15px', fontWeight: 700, color: '#fca5a5', letterSpacing: '0.2px' }}>
                {rawTitle}
              </h4>
            </div>
            <div style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              fontSize: '12px',
              color: '#f1f5f9',
              background: 'rgba(0, 0, 0, 0.45)',
              border: '1px solid rgba(239, 68, 68, 0.35)',
              padding: '5px 12px',
              borderRadius: '8px',
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
            }}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="15" height="15" aria-hidden="true">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                <polyline points="14 2 14 8 20 8" />
              </svg>
              <span>{fname || 'Submitted Input'}{sizeLabel ? ` (${sizeLabel})` : ''}</span>
              <span style={{ fontSize: '10px', fontWeight: 800, color: '#ffffff', background: '#ef4444', padding: '2px 6px', borderRadius: '4px', letterSpacing: '0.5px' }}>
                BLOCKED
              </span>
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <span style={{ fontSize: '11px', fontWeight: 750, color: '#f87171', letterSpacing: '0.7px', textTransform: 'uppercase' }}>
                {reasonLabel}
              </span>
              <p style={{ margin: 0, fontSize: '13.5px', lineHeight: 1.55, color: '#f1f5f9' }}>{reason}</p>
            </div>
            {technicalDetail && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <span style={{ fontSize: '11px', fontWeight: 750, color: '#f87171', letterSpacing: '0.7px', textTransform: 'uppercase' }}>
                  TECHNICAL DETAILS
                </span>
                <p style={{ margin: 0, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace', fontSize: '12px', color: '#fca5a5', background: 'rgba(0, 0, 0, 0.4)', padding: '8px 12px', borderRadius: '6px', border: '1px solid rgba(239, 68, 68, 0.25)' }}>
                  {technicalDetail}
                </p>
              </div>
            )}
            {fix && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', background: 'rgba(7, 140, 255, 0.08)', border: '1px solid rgba(7, 140, 255, 0.22)', padding: '10px 14px', borderRadius: '8px' }}>
                <span style={{ fontSize: '11px', fontWeight: 750, color: '#38bdf8', letterSpacing: '0.7px', textTransform: 'uppercase' }}>
                  HOW TO FIX &amp; RE-UPLOAD
                </span>
                <p style={{ margin: 0, fontSize: '13.5px', lineHeight: 1.55, color: '#f1f5f9' }}>{fix}</p>
              </div>
            )}
          </div>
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

export default function MessageList({ messages, onFeedback, onSuggestionClick, onOpenDocument }) {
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
          return <UserBubble key={i} msg={msg} onOpenDocument={onOpenDocument} />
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
