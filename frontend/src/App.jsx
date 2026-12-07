import { useState, useEffect, useRef } from 'react'
import AuroraBackground from './components/AuroraBackground.jsx'
import HomePage from './components/HomePage.jsx'
import ChatPage from './components/ChatPage.jsx'
import { classifyContent, getTaxonomy, submitFeedback } from './services/api.js'

const SESSIONS_KEY = 'taxora_sessions'

function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2)
}

// Only conversations that actually have messages are ever kept in history.
function loadSessions() {
  try {
    const raw = localStorage.getItem(SESSIONS_KEY)
    const list = raw ? JSON.parse(raw) : []
    return list
      .map(s => {
        const messages = (s.messages || [])
          .filter(m => m.role !== 'thinking')
          .map(m => ({ ...m, isNew: false }))

        let title = s.title || 'New conversation'
        let hasTopicTitle = Boolean(s.hasTopicTitle)

        // Upgrade unlocked sessions: prefer AI taxonomy classification topic, or smart-stripped prompt/filename
        const _hasValidSavedTitle = s.title && !/^(?:new conversation|taxonomy consultation|untitled|dear\b|hello\b|hi\b|hey\b)/i.test(String(s.title).trim())
        if (!s.titleLocked && !_hasValidSavedTitle) {
          const lastClassMsg = [...messages].reverse().find(m => m.role === 'ai' && m.resultData?.primary?.path)
          const classTitle = lastClassMsg ? titleFromResult(lastClassMsg.resultData) : null
          if (classTitle) {
            title = classTitle
            hasTopicTitle = true
          } else {
            const topicUserMsg = messages.find(m => m.role === 'user' && ((m.content && !isGenericGreeting(m.content)) || m.file?.name))
            if (topicUserMsg) {
              title = formatSmartTitle(topicUserMsg.content, topicUserMsg.file?.name)
              hasTopicTitle = true
            } else if (isGenericGreeting(title)) {
              title = 'New conversation'
            }
          }
        }

        return {
          ...s,
          title,
          hasTopicTitle,
          messages
        }
      })
      .filter(s => s.messages.length > 0)
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
  } catch {
    return []
  }
}

function saveSessions(sessions) {
  try {
    localStorage.setItem(SESSIONS_KEY, JSON.stringify(sessions))
  } catch {
    // ignore storage errors
  }
}

function shorten(text, max) {
  return text.length > max ? text.slice(0, max) + '\u2026' : text
}

const GENERIC_CHAT_INPUTS = new Set([
  'hi', 'hello', 'hey', 'hola', 'hii', 'hiii', 'heyy', 'yo', 'sup',
  'how are you', 'how are u', 'how r u', 'how r you', 'how are you doing',
  'how are u doing', 'hows it going', 'how is it going', 'whats up',
  'good morning', 'good afternoon', 'good evening', 'greetings',
  'hi there', 'hello there', 'hey there', 'ok', 'okay', 'thanks', 'thank you'
])

function isGenericGreeting(text) {
  if (!text) return true
  const cleaned = text.trim().toLowerCase().replace(/[^\w\s]/g, '').replace(/\s+/g, ' ')
  return GENERIC_CHAT_INPUTS.has(cleaned) || cleaned.length <= 2
}


function _stripGreetingPrefix(raw, aiResponse) {
  const _isBlocked = Boolean(
    aiResponse && (
      aiResponse.rejected ||
      aiResponse.rejection_details ||
      aiResponse.guardrail_status === 'BLOCKED' ||
      aiResponse.guardrail_details?.blocked ||
      aiResponse.guardrails?.status === 'BLOCKED' ||
      aiResponse.guardrail_details?.guardrails?.status === 'BLOCKED'
    )
  )
  if (_isBlocked) {
    const g = aiResponse.guardrails || aiResponse.guardrail_details?.guardrails || {}
    const actionTitle = g.action === 'BLOCKED_PROMPT_INJECTION'
      ? 'Prompt Injection'
      : g.action === 'BLOCKED_SENSITIVE_CREDENTIALS'
        ? 'Sensitive Credentials'
        : g.action === 'BLOCKED_UNWANTED_CONTENT'
          ? 'Unsafe Request'
          : ''
    const rawAction = String(
      aiResponse.rejection_details?.title ||
      actionTitle ||
      g.triggered_rule ||
      aiResponse.guardrail_details?.reason ||
      g.action ||
      'Security Policy'
    )
      .replace(/^BLOCKED_/i, '')
      .replace(/\([^)]*\)/g, ' ')
      .replace(/\[[^\]]*\]/g, ' ')
      .replace(/[_-]+/g, ' ')
      .replace(/^(?:Security(?:\s*&\s*Credential)?|AI Safety)\s+Guardrail\s+Block:\s*/i, '')
      .replace(/[()\[\]:;,.!?/]+/g, ' ')
      .trim()
    const dangling = new Set(['a', 'an', 'the', 'of', 'for', 'with', 'and', 'or', 'in', 'on', 'to', 'by', 'at', 'from', 'as', 'is'])
    const words = rawAction.split(/\s+/).filter(Boolean).slice(0, 3)
    while (words.length > 1 && dangling.has(words[words.length - 1].toLowerCase())) words.pop()
    const cleanT = words.map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ') || 'Request'
    const out = /blocked/i.test(cleanT) ? cleanT : `${cleanT} Blocked`
    return out.split(/\s+/).slice(0, 4).join(' ')
  }
  const full = String(raw || '')
    .replace(/\s*[—–]+\s*$/g, '')
    .replace(/\s+(?:for|to|from)\s+(?:valued\s+customer|customer|client|[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\s*$/i, '')
    .trim()
  if (!full) return ''
  if (full.length > 60000) return 'Payload Too Large'
  if (/(.)\1{9,}/.test(full) || (full.length > 45 && !/\s/.test(full))) return 'Invalid Input'

  const subjMatch = full.match(/(?:^|\n)\s*(?:subject|title|topic|re)\s*:\s*([^\n]{4,60})/i)
  if (subjMatch && subjMatch[1] && !/^(?:dear|hello|hi|hey)\b/i.test(subjMatch[1].trim())) {
    return subjMatch[1]
      .trim()
      .replace(/\s+(?:for|to|from)\s+(?:valued\s+customer|customer|client|[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\s*$/i, '')
      .replace(/[,:;.!?-]+$/, '')
      .split(/\s+/)
      .slice(0, 4)
      .join(' ')
  }

  let cleaned = full.replace(/\s+/g, ' ')
  for (let i = 0; i < 4; i++) {
    const prev = cleaned
    cleaned = cleaned
      .replace(/^(?:dear|hello|hi|hey|good\s+(?:morning|afternoon|evening)|greetings|to\s+whom\s+it\s+may\s+concern)\b[^\n,.!?]*[,:.!?\n]*\s*/i, '')
      .replace(/^(?:(?:we|i)\s+hope\b[^.!?\n]*[.!?\n]*\s*)/i, '')
      .replace(/^(?:i\s+am\s+writing\s+to\s+[^.!?\n]*|please\s+find\s+(?:attached|below)\s+|thank\s+you\s+for\s+[^.!?\n]*[.!?\n]*\s*)/i, '')
      .replace(/^(?:can\s+you|please|kindly|could\s+you|would\s+you|i\s+want\s+to|i\s+need\s+to|help\s+me|make\s+this|make|rewrite|turn)\s+/i, '')
      .replace(/^(?:this|the|my|our|it|in|a|an)\s+/i, '')
      .trim()
    if (cleaned === prev) break
  }

  if (/^(?:dear|hello|hi|hey)\b/i.test(cleaned) || /hope\s+you(?:'re|\s+are)\s+doing\s+well/i.test(cleaned)) return ''

  const stop = new Set(['a', 'an', 'the', 'this', 'that', 'for', 'of', 'with', 'and', 'or', 'in', 'on', 'to', 'as', 'is', 'it', 'by', 'at', 'from'])
  const noParens = cleaned.replace(/\([^)]*\)/g, ' ').replace(/\[[^\]]*\]/g, ' ')
  const rawWords = noParens.replace(/[,:;.!?()\[\]]+/g, ' ').trim().split(/\s+/).filter(Boolean)
  const meaningful = rawWords.filter(w => !stop.has(w.toLowerCase()))
  const pick = (meaningful.length >= 2 ? meaningful : rawWords).slice(0, 4)
  while (pick.length > 1 && stop.has(pick[pick.length - 1].toLowerCase())) pick.pop()
  return pick.map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')
}

function _extractAiSemanticTitle(aiResponse) {
  if (!aiResponse || typeof aiResponse !== 'object') return ''
  if (
    aiResponse.rejected ||
    aiResponse.rejection_details ||
    aiResponse.guardrail_status === 'BLOCKED' ||
    aiResponse.guardrail_details?.blocked ||
    aiResponse.guardrails?.status === 'BLOCKED' ||
    aiResponse.guardrail_details?.guardrails?.status === 'BLOCKED'
  ) {
    return _stripGreetingPrefix('', aiResponse)
  }
  const titleFields = [
    aiResponse.redesigned_document?.title,
    aiResponse.basic?.title,
    aiResponse.omnichannel_payload?.campaign_name,
    Array.isArray(aiResponse.channels?.email?.subject_lines) ? aiResponse.channels.email.subject_lines[0] : aiResponse.channels?.email?.subject_lines,
    aiResponse.comparison_title,
    aiResponse.review_title,
    aiResponse.statement_title,
    aiResponse.migration_title,
    aiResponse.model_title,
    aiResponse.document_title,
    aiResponse.metadata?.title,
    aiResponse.dublin_core?.title,
    aiResponse.primary_category,
    aiResponse.primary_topic,
    Array.isArray(aiResponse.taxonomy) ? aiResponse.taxonomy[0]?.name : '',
    aiResponse.title,
  ]
  const prosePattern = /^(?:(?:the|this)\s+(?:document|file|text|notice|statement|message|content|draft|report)\s+(?:contains|has|shows|includes|lacks|is|presents|exhibits|reveals|requires)|there\s+are|several|multiple|overall|the\s+provided)/i
  for (const raw of titleFields) {
    if (typeof raw !== 'string' || !raw.trim()) continue
    const firstClause = raw.split(/[.!?\n—–]/)[0].trim()
    if (prosePattern.test(firstClause) || firstClause.split(/\s+/).length > 9) continue
    const clean = _stripGreetingPrefix(firstClause)
    if (clean && !prosePattern.test(clean) && clean.split(/\s+/).length >= 2) {
      return clean.split(/\s+/).slice(0, 4).join(' ')
    }
  }
  return ''
}


function formatSmartTitle(text, fileName) {
  text = _stripGreetingPrefix(text)

  // If user supplied text prompt, strip filler prefixes
  if (text && !isGenericGreeting(text)) {
    let clean = text.trim().replace(/\s+/g, ' ')
    clean = clean.replace(/^(?:can you|please|kindly|could you|would you|i want to|i need to|help me|can u|plz)\s+/i, '')
    clean = clean.replace(/^(?:classify|categorize|identify|find taxonomy|taxonomy for|tag|analyze|review)\s+(?:this|the|my|our)?\s*/i, '')
    clean = clean.replace(/^(?:document|contract|file|record|content|text|clause)\s+(?:for|on|about|regarding)?\s*/i, '')
    clean = clean.replace(/^[?:!.,-\s]+/, '')
    if (clean.length > 2) {
      const capitalized = clean.charAt(0).toUpperCase() + clean.slice(1)
      return shorten(capitalized, 42)
    }
  }

  return 'New conversation'
}

function titleFromResult(result) {
  const _aiTitle = _extractAiSemanticTitle(result)
  if (_aiTitle) return _aiTitle
  if (result && (result.rejected || result.rejection_details || result.guardrail_status === 'BLOCKED' || result.guardrail_details?.blocked || result.guardrails?.status === 'BLOCKED')) {
    return _stripGreetingPrefix('', result)
  }
  if (!result || result.type === 'chat') return null
  const docTitle = result.redesigned_document?.title
  if (docTitle && typeof docTitle === 'string' && !/^(?:dear|hello|hi|hey)\b/i.test(docTitle.trim())) {
    const cleanDoc = _stripGreetingPrefix(docTitle, result)
    if (cleanDoc && cleanDoc.split(/\s+/).length >= 2) return shorten(cleanDoc)
  }
  if (result.what_this_is_about) {
    const firstPart = result.what_this_is_about.split(/[.—]/)[0].trim()
    const clean = _stripGreetingPrefix(firstPart, result)
    if (clean && clean.split(/\s+/).length >= 2) {
      return shorten(clean)
    }
  }
  return null
}

// Automatically keeps the chat title relevant to what the conversation is about,
// unless the user manually renamed the chat.
function autoTitle(session, result, latestUserText = '', latestFileName = '') {
  const _aiTitle = _extractAiSemanticTitle(result)
  if (_aiTitle) return { title: _aiTitle, hasTopicTitle: true }
  if (result && (result.rejected || result.rejection_details || result.guardrail_status === 'BLOCKED' || result.guardrail_details?.blocked || result.guardrails?.status === 'BLOCKED')) return { title: _stripGreetingPrefix('', result), hasTopicTitle: true }
  if (session.titleLocked) return {}

  // 1. If we got a classification result, always title the chat after the classified taxonomy topic
  const classTitle = titleFromResult(result)
  if (classTitle) {
    return { title: classTitle, hasTopicTitle: true }
  }

  // 2. If it's a chat response and the session doesn't have a specific topic title yet,
  //    upgrade the title when the user asks a meaningful question or uploads a file
  if (!session.hasTopicTitle) {
    if (latestUserText && !isGenericGreeting(latestUserText)) {
      return { title: formatSmartTitle(latestUserText), hasTopicTitle: true }
    }
  }

  return {}
}

// Build conversation history & structured document memory for the API
function buildHistory(messages) {
  const result = []
  for (const msg of messages) {
    if (msg.role === 'user') {
      const textContent = msg.content || ''
      const filePrefix = msg.file ? `[Attached File: ${msg.file.name}] ` : ''
      const full = `${filePrefix}${textContent}`.trim()
      if (full) result.push({ role: 'user', content: full })
    } else if (msg.role === 'ai' && (msg.content || msg.resultData)) {
      const rd = msg.resultData
      if (rd?.primary?.path) {
        const p = rd.primary.path.join(' > ')
        const docType = rd.document_type ? ` | Document Type: ${rd.document_type}` : ''
        const topics = (rd.key_topics || []).slice(0, 5).join(', ')
        const topicsPart = topics ? ` | Key Topics: ${topics}` : ''
        const ratList = (rd.primary.level_rationales || [])
          .map(r => (typeof r === 'string' ? r : `Level ${r.level} (${r.category}): ${r.rationale}`))
          .join(' ; ')
        const ratPart = ratList ? ` | Level Rationales: ${ratList}` : ''
        const explPart = rd.primary.explanation ? ` | Overall Rationale: ${rd.primary.explanation}` : ''
        const evPart = (rd.evidence || []).length ? ` | Source Evidence: ${(rd.evidence || []).join(' | ')}` : ''
        const content = `[Classified as: ${p}]${docType}${topicsPart}${ratPart}${explPart}${evPart} Summary: ${rd.summary || msg.content}`
        result.push({ role: 'assistant', content })
      } else {
        result.push({ role: 'assistant', content: msg.content })
      }
    }
  }
  return result
}

function GuardrailAlertCard({ data, guardrails }) {
  const rd = data?.rejection_details || {};
  const g = guardrails || data?.guardrails || {};
  const action = g.action || '';
  const defaultTitle = action === 'BLOCKED_PROMPT_INJECTION'
    ? 'Prompt Injection Detected'
    : action === 'BLOCKED_SENSITIVE_CREDENTIALS'
      ? 'Sensitive Credentials Detected'
      : action === 'BLOCKED_UNWANTED_CONTENT'
        ? 'Unsafe Request Blocked'
        : 'Security Policy Violation';
  const rawTitle = rd.title || defaultTitle;
  const fname = rd.filename || data?.document?.filename || '';
  const title = fname ? `File Not Accepted — ${rawTitle}` : rawTitle;
  const code = 'BLOCKED';
  const rawReason = rd.reason || data?.message || 'This request could not be processed due to security policy.';
  const reason = String(rawReason).replace(/^(?:Security(?:\s*&\s*Credential)?|AI Safety)\s+Guardrail\s+Block:\s*/i, '').trim();
  const defaultFix = action === 'BLOCKED_PROMPT_INJECTION'
    ? 'Remove embedded system instructions, hidden overrides, or encoded prompt directives and submit a clean request.'
    : action === 'BLOCKED_SENSITIVE_CREDENTIALS'
      ? 'Remove live API keys, private keys, or cloud credentials before submitting.'
      : action === 'BLOCKED_UNWANTED_CONTENT'
        ? 'Rephrase your request to focus on legitimate business document analysis or communication.'
        : '';
  const fix = rd.how_to_fix || defaultFix;
  const sizeBytes = rd.size_bytes ?? data?.document?.size;
  const sizeLabel = typeof sizeBytes === 'number'
    ? (sizeBytes < 1024 ? `${sizeBytes} B` : sizeBytes < 1048576 ? `${(sizeBytes / 1024).toFixed(1)} KB` : `${(sizeBytes / 1048576).toFixed(2)} MB`)
    : '';

  return (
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
  );
}

export default function App() {
  const [page, setPage] = useState('home') // 'home' | 'chat'
  const [sessions, setSessions] = useState(() => loadSessions())
  // null while on the chat page = a blank draft conversation (not stored yet)
  const [currentSessionId, setCurrentSessionId] = useState(null)
  const [, setTaxonomy] = useState(null)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  useEffect(() => {
    getTaxonomy()
      .then(data => setTaxonomy(data))
      .catch(() => setTaxonomy(null))
  }, [])

  useEffect(() => {
    saveSessions(sessions)
  }, [sessions])

  // Always keep the latest list available for instant saves (delete / page close)
  const sessionsRef = useRef(sessions)
  useEffect(() => {
    sessionsRef.current = sessions
  }, [sessions])

  useEffect(() => {
    const flush = () => saveSessions(sessionsRef.current)
    window.addEventListener('pagehide', flush)
    window.addEventListener('beforeunload', flush)
    // Another tab changed the history: follow it so a stale tab never brings deleted chats back
    const onStorage = e => {
      if (e.key === SESSIONS_KEY) setSessions(loadSessions())
    }
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener('pagehide', flush)
      window.removeEventListener('beforeunload', flush)
      window.removeEventListener('storage', onStorage)
    }
  }, [])

  useEffect(() => {
    function onKey(e) {
      if (e.key === 'Escape') setSidebarOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const currentSession = sessions.find(s => s.id === currentSessionId) || null

  function updateSession(id, updater) {
    setSessions(prev => prev.map(s => (s.id === id ? updater(s) : s)))
  }

  function applyResult(sessionId, result) {
    setSessions(prev => {
      const s = prev.find(item => item.id === sessionId)
      if (!s) return prev
      let msgs = s.messages.filter(m => m.role !== 'thinking')
      if (result.document_metadata) {
        for (let i = msgs.length - 1; i >= 0; i--) {
          if (msgs[i].role === 'user' && msgs[i].file) {
            msgs[i] = {
              ...msgs[i],
              file: {
                ...msgs[i].file,
                ...result.document_metadata
              }
            }
            break
          }
        }
      }
      const lastUserMsg = [...msgs].reverse().find(m => m.role === 'user')
      const aiMsg = result.type === 'chat'
        ? { role: 'ai', content: result.message || '', rejected: result.rejected, rejection_details: result.rejection_details, document: result.document, document_metadata: result.document_metadata, guardrails: result.guardrails, memory: result.memory, isNew: true }
        : { role: 'ai', content: result.summary || '', resultData: result, document_metadata: result.document_metadata, guardrails: result.guardrails, memory: result.memory, isNew: true }
      const updated = {
        ...s,
        ...autoTitle(s, result, lastUserMsg?.content || '', lastUserMsg?.file?.name || ''),
        updatedAt: Date.now(),
        messages: [...msgs, aiMsg]
      }
      return [updated, ...prev.filter(item => item.id !== sessionId)]
    })
  }

  function applyError(sessionId, err) {
    let errText =
      err?.response?.data?.detail ||
      err?.message ||
      'Could not process your request. Please try again.'
    if (errText.toLowerCase().includes('unreadable') || errText.includes('502')) {
      errText = 'I am ready to assist. Please try rephrasing your question or uploading your file.'
    } else {
      errText = `TAXORA encountered an error: ${errText}`
    }
    setSessions(prev => prev.map(s => {
      if (s.id !== sessionId) return s
      const msgs = s.messages.filter(m => m.role !== 'thinking')
      return { ...s, messages: [...msgs, { role: 'ai', content: errText, isNew: true }] }
    }))
  }

  // Creates a stored conversation from the first message and asks the AI.
  function startNewConversation(text, file) {
    if (!text && !file) return
    const sessionId = generateId()
    const fileMeta = file ? {
      name: file.name,
      size: file.size,
      type: file.name.split('.').pop()?.toUpperCase() || 'FILE'
    } : null

    const hasTopic = Boolean((text && !isGenericGreeting(text)) || file?.name)
    const created = {
      id: sessionId,
      title: formatSmartTitle(text, file?.name),
      hasTopicTitle: hasTopic,
      messages: [
        { role: 'user', content: text || '', file: fileMeta },
        { role: 'thinking', content: '' }
      ],
      timestamp: Date.now()
    }
    setSessions(prev => [created, ...prev])
    setCurrentSessionId(sessionId)
    Promise.all([
      classifyContent(file, text, []),
      new Promise(res => setTimeout(res, 850))
    ])
      .then(([result]) => applyResult(sessionId, result))
      .catch(err => applyError(sessionId, err))
  }

  // Sends a message. A blank draft is only stored once the first message is sent.
  function sendMessage(text, file, baseMessagesOverride = null) {
    let clean = (text || '').trim()
    if (/^(?:retry|try\s+again|resend|re-?run)[\s!.,?]*$/i.test(clean) && !file && window.__lastAgentSubmit) {
      text = window.__lastAgentSubmit.text || clean
      file = window.__lastAgentSubmit.file || null
    } else if (clean || file) {
      window.__lastAgentSubmit = { text: clean, file: file || null }
    }
    if (!text && !file) return

    const existing = sessions.find(s => s.id === currentSessionId)
    if (!existing) {
      startNewConversation(text, file)
      return
    }

    const fileMeta = file ? {
      name: file.name,
      size: file.size,
      type: file.name.split('.').pop()?.toUpperCase() || 'FILE'
    } : null

    const baseMessages = baseMessagesOverride !== null ? baseMessagesOverride : existing.messages
    const history = buildHistory(baseMessages)
    const userMsg = { role: 'user', content: text || '', file: fileMeta }
    const thinkingMsg = { role: 'thinking', content: '' }
    const sessionId = existing.id

    setSessions(prev => prev.map(s => {
      if (s.id !== sessionId) return s
      let nextTitle = s.title
      let nextHasTopic = s.hasTopicTitle
      if (!s.titleLocked && !s.hasTopicTitle && ((text && !isGenericGreeting(text)) || file?.name)) {
        nextTitle = formatSmartTitle(text, file?.name)
        nextHasTopic = true
      }
      return { ...s, title: nextTitle, hasTopicTitle: nextHasTopic, messages: [...baseMessages, userMsg, thinkingMsg] }
    }))

    Promise.all([
      classifyContent(file, text, history),
      new Promise(res => setTimeout(res, 850))
    ])
      .then(([result]) => applyResult(sessionId, result))
      .catch(err => applyError(sessionId, err))
  }

  // Open an existing conversation (id) or a blank draft (id = null).
  function openChat(id, initialText, initialFile) {
    setSidebarOpen(false)
    setPage('chat')
    if (id) {
      setCurrentSessionId(id)
    } else if (initialText || initialFile) {
      startNewConversation(initialText, initialFile)
    } else {
      setCurrentSessionId(null)
    }
  }

  function newSession() {
    setCurrentSessionId(null) // blank draft, nothing stored until the user types
    setPage('chat')
    setSidebarOpen(false)
  }

  function loadSession(id) {
    setCurrentSessionId(id)
    setPage('chat')
  }

  function renameSession(id, title) {
    updateSession(id, s => ({ ...s, title, titleLocked: true }))
  }

  // Delete, then land on a blank new conversation (not the front page).
  function deleteSession(id) {
    const idx = sessionsRef.current.findIndex(s => s.id === id)
    const next = sessionsRef.current.filter(s => s.id !== id)
    sessionsRef.current = next
    saveSessions(next) // write to storage right away, don't wait for the next render
    setSessions(next)
    if (id === currentSessionId) {
      if (next.length > 0) {
        const nextSess = next[idx >= 0 && idx < next.length ? idx : next.length - 1]
        setCurrentSessionId(nextSess.id)
        setPage('chat')
        setSidebarOpen(false)
      } else {
        setCurrentSessionId(null)
        setPage('chat')
        setSidebarOpen(false)
      }
    }
  }

  function goHome() {
    setSidebarOpen(false)
    setPage('home')
  }

  function handleFeedback(action, editedPath) {
    submitFeedback(action, editedPath).catch(() => {})
  }

  function handleSuggestionClick(text) {
    sendMessage(text, null)
  }

  function handleEditMessage(msgIndex, newText) {
    const clean = String(newText || '').trim()
    if (!clean) return
    const existing = sessions.find(s => s.id === currentSessionId)
    if (!existing) return
    const truncated = existing.messages.slice(0, msgIndex)
    setSessions(prev => prev.map(s => {
      if (s.id !== currentSessionId) return s
      if (msgIndex === 0 && !s.titleLocked) {
        return {
          ...s,
          title: formatSmartTitle(clean, null),
          hasTopicTitle: !isGenericGreeting(clean),
          messages: truncated,
        }
      }
      return { ...s, messages: truncated }
    }))
    sendMessage(clean, null, truncated)
  }

  return (
    <div className="app">
      <AuroraBackground />

      {page === 'home' && (
        <HomePage
          sessions={sessions}
          onOpenChat={(id, text, file) => openChat(id, text, file)}
          onSeeMore={() => {}}
        />
      )}

      {page === 'chat' && (
        <ChatPage
          session={currentSession}
          sessions={sessions}
          sidebarOpen={sidebarOpen}
          onOpenSidebar={() => setSidebarOpen(true)}
          onCloseSidebar={() => setSidebarOpen(false)}
          onBack={goHome}
          onNew={newSession}
          onLoadSession={loadSession}
          onSend={sendMessage}
          onEditMessage={handleEditMessage}
          onFeedback={handleFeedback}
          onSuggestionClick={handleSuggestionClick}
          onRename={renameSession}
          onDelete={deleteSession}
        />
      )}
    </div>
  )
}

