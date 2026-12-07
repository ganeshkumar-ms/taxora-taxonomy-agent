import axios from 'axios'

if (!axios.__friendlyInterceptorInstalled) {
  axios.__friendlyInterceptorInstalled = true;
  axios.interceptors.request.use((config) => {
    const data = config?.data;
    let bodyBytes = 0;
    if (typeof data === 'string') {
      bodyBytes = new Blob([data]).size;
    } else if (typeof FormData !== 'undefined' && data instanceof FormData) {
      for (const val of data.values()) {
        bodyBytes += (val && typeof val === 'object' && typeof val.size === 'number') ? val.size : new Blob([String(val)]).size;
      }
    } else if (data && typeof data === 'object') {
      try { bodyBytes = new Blob([JSON.stringify(data)]).size; } catch (_) {}
    }
    config.__reqBytes = bodyBytes;
    config.__hasFile = (typeof FormData !== 'undefined' && data instanceof FormData) || bodyBytes > 4 * 1024 * 1024;
    if (bodyBytes > 5.5 * 1024 * 1024) {
      const sizeErr = new Error('This file exceeds the 6 MB upload limit and cannot be accepted. Please upload a smaller file.');
      sizeErr.__isSizeLimitError = true;
      return Promise.reject(sizeErr);
    }
    return config;
  });
  axios.interceptors.response.use(
    (response) => {
      if (typeof response.data === 'string') {
        const trimmed = response.data.trim().toLowerCase();
        if (trimmed.startsWith('<!doctype') || trimmed.startsWith('<html')) {
          return Promise.reject(new Error('API gateway returned HTML instead of JSON. Check API routing or CloudFront configuration.'));
        }
      }
      return response;
    },
    (err) => {
      if (err && err.__isSizeLimitError) {
        return Promise.reject(err);
      }
      if (err && err.code === 'ECONNABORTED') {
        err.message = 'Request timed out after 60s. Try a smaller document or retry.';
        return Promise.reject(err);
      }
      if (!err || !err.response) {
        const offline = typeof navigator !== 'undefined' && !navigator.onLine;
        const isLargeFile = Boolean(err?.config?.__hasFile);
        const msg = offline
          ? 'No internet connection. Please check your network and retry.'
          : isLargeFile
          ? 'This file exceeds the 6 MB upload limit and cannot be accepted. Please upload a smaller file.'
          : 'Unable to connect right now. Please check your internet connection and try again.';
        return Promise.reject(new Error(msg));
      }
      const { status, data } = err.response;
      if (typeof data === 'string' && (data.trim().toLowerCase().startsWith('<!doctype') || data.trim().toLowerCase().startsWith('<html'))) {
        return Promise.reject(new Error(`API gateway returned HTML instead of JSON (HTTP ${status}). Check API routing.`));
      }
      if (status === 413) {
        return Promise.reject(new Error((data && data.message) || 'Payload too large (HTTP 413): File or text exceeds the 6 MB / 60,000-character safety limit.'));
      }
      if (status === 429) {
        return Promise.reject(new Error('Rate limit reached (HTTP 429): Too many rapid requests (5 RPS / 10 burst limit). Please wait a few seconds and retry.'));
      }
      if (status === 502 || status === 504) {
        return Promise.reject(new Error(`Gateway timeout / temporary backend error (HTTP ${status}): Processing exceeded the 29s API Gateway limit. Try a smaller document or retry.`));
      }
      if (data && typeof data === 'object') {
        const rd = data.rejection_details;
        if (rd && (rd.title || rd.reason)) {
          return Promise.reject(new Error(`${rd.title || 'Blocked by Guardrail'}: ${rd.reason || data.message || ''}`.trim()));
        }
        if (data.detail || data.message) {
          return Promise.reject(new Error(data.detail || data.message));
        }
      }
      return Promise.reject(new Error(`Request failed (HTTP ${status})`));
    }
  );
}

const BASE = import.meta.env.VITE_API_URL !== undefined
  ? import.meta.env.VITE_API_URL
  : (import.meta.env.DEV ? 'http://localhost:8000' : '')

async function classifyViaPresignedS3(file, text, conversationHistory = []) {
  const contentType = file.type || 'application/octet-stream'
  const urlRes = await axios.post(`${BASE}/api/upload-url`, {
    filename: file.name,
    content_type: contentType,
  })
  const { upload_url, s3_key } = urlRes.data
  await axios.put(upload_url, file, {
    headers: { 'Content-Type': contentType },
  })
  const classifyRes = await axios.post(`${BASE}/api/classify`, {
    s3_key,
    filename: file.name,
    text: text || '',
    conversation_history: conversationHistory,
  })
  return classifyRes.data
}

async function classifyViaMultipart(file, text, conversationHistory = []) {
  const form = new FormData()
  if (file) form.append('file', file)
  if (text) form.append('text', text)
  form.append('conversation_history', JSON.stringify(conversationHistory))
  const res = await axios.post(`${BASE}/api/classify`, form)
  return res.data
}

export async function classifyContent(file, text, conversationHistory = []) {
  if (file) {
    const isZipOrLarge =
      file.size > 1.8 * 1024 * 1024 ||
      file.name.toLowerCase().endsWith('.zip')

    if (isZipOrLarge) {
      try {
        return await classifyViaPresignedS3(file, text, conversationHistory)
      } catch {
        return await classifyViaMultipart(file, text, conversationHistory)
      }
    }

    try {
      return await classifyViaMultipart(file, text, conversationHistory)
    } catch (err) {
      // Fallback to S3 presigned upload if direct multipart hits a payload or network limit
      try {
        return await classifyViaPresignedS3(file, text, conversationHistory)
      } catch {
        throw err
      }
    }
  }

  return await classifyViaMultipart(null, text, conversationHistory)
}

export async function getTaxonomy() {
  const res = await axios.get(`${BASE}/api/taxonomy`)
  return res.data
}

export async function submitFeedback(action, editedPath = null) {
  const res = await axios.post(`${BASE}/api/feedback`, { action, edited_path: editedPath })
  return res.data
}

// Builds the info the document viewer needs from a file / document_metadata object.
export function toViewerDoc(meta) {
  if (!meta) return null
  const abs = u => (u ? (u.startsWith('http') ? u : `${BASE}${u}`) : null)
  return {
    name: meta.filename || meta.name || 'Document',
    viewUrl: abs(meta.view_url),
    downloadUrl: abs(meta.url),
    preview: meta.preview || '',
    rawMeta: meta
  }
}
