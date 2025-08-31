import React from 'react'

const API_URL = 'http://localhost:8000'

export default function App() {
  const [question, setQuestion] = React.useState('')
  const [loading, setLoading] = React.useState(false)
  const [genImage, setGenImage] = React.useState(false)

  const [messages, setMessages] = React.useState(() => {
    try {
      const saved = localStorage?.getItem('smartlib_chat')
      return saved ? JSON.parse(saved) : []
    } catch {
      return []
    }
  })

  React.useEffect(() => {
    try { 
      localStorage?.setItem('smartlib_chat', JSON.stringify(messages)) 
    } catch {}
  }, [messages])

  React.useEffect(() => {
    function onSTT(e) {
      const data = e.detail || {}
      if (data && data.text) {
        setQuestion(prev => (prev ? prev + ' ' : '') + data.text)
      }
    }
    window.addEventListener('stt-result', onSTT)
    return () => window.removeEventListener('stt-result', onSTT)
  }, [])

  async function handleAsk() {
    const q = question.trim()
    if (!q) return
    setMessages(prev => [...prev, { role: 'user', content: q }])
    setQuestion('')
    setLoading(true)
    try {
      const r = await fetch(`${API_URL}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: q, generate_image: genImage })
      })
      if (!r.ok) throw new Error('server_not_ok')
      const data = await r.json()
      const assistantMsg = {
        role: 'assistant',
        content: data.response || '—',
        title: data.recommended_title || undefined,
        summary: data.summary || undefined,
        image_b64: data.image_b64 || undefined,
      }
      setMessages(prev => [...prev, assistantMsg])
    } catch (e) {
      setMessages(prev => [...prev, { role: 'assistant', content: 'Eroare de rețea sau server.' }])
    } finally {
      setLoading(false)
    }
  }

  function clearChat() {
    setMessages([])
    try { localStorage?.removeItem('smartlib_chat') } catch {}
  }

  const lastAssistantText =
    messages.length && messages[messages.length - 1].role === 'assistant'
      ? messages[messages.length - 1].content
      : ''

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-indigo-50 to-purple-50 flex flex-col">
      {/* Header */}
      <header className="bg-white/80 backdrop-blur-sm border-b border-gray-200/50 sticky top-0 z-10">
        <div className="max-w-4xl mx-auto px-6 py-4 flex justify-between items-center">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-gradient-to-r from-blue-600 to-purple-600 rounded-xl flex items-center justify-center text-white font-bold text-lg">
              📚
            </div>
            <div>
              <h1 className="text-2xl font-bold bg-gradient-to-r from-blue-600 to-purple-600 bg-clip-text text-transparent">
                LibrarAIan
              </h1>
              <p className="text-sm text-gray-600">Asistentul tău pentru cărți</p>
            </div>
          </div>
          <button 
            onClick={clearChat} 
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 transition-all duration-200 hover:shadow-md"
            title="Șterge conversația"
          >
            <span className="text-lg">🧹</span>
            <span className="font-medium">Reset</span>
          </button>
        </div>
      </header>

      {/* Chat Area */}
      <main className="flex-1 flex justify-center px-6 py-8">
        <div className="w-full max-w-4xl">
          <div className="bg-white/70 backdrop-blur-sm rounded-2xl shadow-xl border border-white/20 overflow-hidden">
            <div className="p-6 max-h-[60vh] overflow-y-auto">
              {messages.length === 0 ? (
                <div className="text-center py-12">
                  <div className="text-6xl mb-4">📖</div>
                  <h2 className="text-xl font-semibold text-gray-800 mb-2">
                    Bună! Cum te pot ajuta astăzi?
                  </h2>
                  <p className="text-gray-600 mb-6">
                    Începe cu o întrebare despre cărți
                  </p>
                  <div className="inline-block bg-gradient-to-r from-blue-100 to-purple-100 rounded-xl p-4">
                    <code className="text-sm text-gray-700">
                      "Vreau o carte despre prietenie și magie"
                    </code>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {messages.map((m, idx) => (
                    <ChatBubble key={idx} msg={m} />
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </main>

      {/* Input Area */}
      <footer className="bg-white/80 backdrop-blur-sm border-t border-gray-200/50 p-6">
        <div className="max-w-4xl mx-auto space-y-4">
          <div className="flex gap-3">
            <div className="flex-1 relative">
              <input
                value={question}
                onChange={e => setQuestion(e.target.value)}
                placeholder="Scrie cam ce ai dori de la o carte..."
                onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleAsk() } }}
                className="w-full px-4 py-3 pr-12 rounded-xl border border-gray-200 bg-white/80 backdrop-blur-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-all duration-200 placeholder-gray-500"
              />
              <div className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400">
                ✨
              </div>
            </div>
            <button 
              onClick={handleAsk} 
              disabled={loading || !question.trim()}
              className="px-6 py-3 rounded-xl bg-gradient-to-r from-blue-600 to-purple-600 text-white font-medium disabled:opacity-50 disabled:cursor-not-allowed hover:shadow-lg transition-all duration-200 hover:scale-105 active:scale-95"
            >
              {loading ? (
                <div className="flex items-center gap-2">
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                  Se procesează...
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <span>Trimite</span>
                  <span>🚀</span>
                </div>
              )}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-3 cursor-pointer group">
              <div className="relative">
                <input 
                  type="checkbox" 
                  checked={genImage} 
                  onChange={e => setGenImage(e.target.checked)}
                  className="sr-only"
                />
                <div className={`w-5 h-5 rounded border-2 transition-all duration-200 ${
                  genImage 
                    ? 'bg-blue-600 border-blue-600' 
                    : 'border-gray-300 group-hover:border-blue-400'
                }`}>
                  {genImage && (
                    <svg className="w-3 h-3 text-white absolute top-0.5 left-0.5" fill="currentColor" viewBox="0 0 20 20">
                      <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                    </svg>
                  )}
                </div>
              </div>
              <span className="text-gray-700 font-medium group-hover:text-blue-600 transition-colors duration-200">
                🎨 Generează și o imagine pentru carte
              </span>
            </label>

            <div className="h-6 w-px bg-gray-300"></div>

            <AudioControls
              apiUrl={API_URL}
              textToSpeak={lastAssistantText}
              onSTT={(txt) => setQuestion(prev => (prev ? prev + ' ' : '') + (txt || ''))}
            />
          </div>
        </div>
      </footer>
    </div>
  )
}

function ChatBubble({ msg }) {
  const isUser = msg.role === 'user'
  
  return (
    <div className={`flex ${isUser ? 'justify-end' : 'justify-start'} mb-4`}>
      <div className={`max-w-[80%] rounded-2xl px-4 py-3 shadow-sm ${
        isUser 
          ? 'bg-gradient-to-r from-blue-600 to-purple-600 text-white ml-12' 
          : 'bg-white/80 text-gray-800 mr-12 border border-gray-100'
      }`}>
        <div className="whitespace-pre-wrap leading-relaxed">
          {msg.content}
        </div>
        
        {msg.role === 'assistant' && (msg.title || msg.summary || msg.image_b64) && (
          <div className="mt-4 space-y-3">
            {msg.title && (
              <div className="bg-blue-50 rounded-xl p-3 border-l-4 border-blue-400">
                <div className="flex items-center gap-2 text-blue-800 font-semibold mb-1">
                  <span>📖</span>
                  <span>Recomandare</span>
                </div>
                <div className="text-blue-700">{msg.title}</div>
              </div>
            )}
            
            {msg.summary && (
              <div className="bg-purple-50 rounded-xl p-4 border border-purple-200">
                <div className="flex items-center gap-2 text-purple-800 font-semibold mb-2">
                  <span>📝</span>
                  <span>Rezumat</span>
                </div>
                <div className="text-purple-700 text-sm leading-relaxed">{msg.summary}</div>
              </div>
            )}
            
            {msg.image_b64 && (
              <div className="mt-3">
                <div className="flex items-center gap-2 text-gray-700 font-semibold mb-2">
                  <span>🎨</span>
                  <span>Ilustrație</span>
                </div>
                <div className="relative group">
                  <img 
                    alt="Ilustrație carte" 
                    src={`data:image/png;base64,${msg.image_b64}`} 
                    className="w-64 rounded-xl shadow-md group-hover:shadow-lg transition-shadow duration-200"
                  />
                  <div className="absolute inset-0 bg-black/0 group-hover:bg-black/5 rounded-xl transition-colors duration-200"></div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

function AudioControls({ apiUrl, textToSpeak, onSTT }) {
  const [recording, setRecording] = React.useState(false)
  const [recognizing, setRecognizing] = React.useState(false)
  const [mediaRecorder, setMediaRecorder] = React.useState(null)
  const [chunks, setChunks] = React.useState([])
  const [error, setError] = React.useState(null)
  const [playing, setPlaying] = React.useState(false)

  const SR = (window.SpeechRecognition || window.webkitSpeechRecognition) ?? null
  const hasWebSpeech = !!SR

  async function handleTTS() {
    setError(null)
    if (!textToSpeak || !textToSpeak.trim()) return
    setPlaying(true)
    try {
      const fd = new FormData()
      fd.append('text', textToSpeak)
      fd.append('engine', 'openai')
      const r = await fetch(`${apiUrl}/api/tts`, { method: 'POST', body: fd })
      const data = await r.json()
      if (data.audio_b64) {
        const src = `data:${data.mime};base64,${data.audio_b64}`
        const audio = new Audio(src)
        audio.onended = () => setPlaying(false)
        await audio.play()
      } else {
        setError(data.error || 'TTS a eșuat')
      }
    } catch (e) {
      setError('Eroare TTS')
    } finally {
      setPlaying(false)
    }
  }

  function startSTTWebSpeech() {
    setError(null)
    try {
      const rec = new SR()
      rec.lang = 'ro-RO'
      rec.continuous = false
      rec.interimResults = false

      rec.onstart = () => setRecognizing(true)
      rec.onend = () => setRecognizing(false)
      rec.onerror = (e) => { 
        setError(e.error || 'Eroare STT')
        setRecognizing(false) 
      }
      rec.onresult = (ev) => {
        const transcript = Array.from(ev.results).map(r => r[0].transcript).join(' ')
        onSTT?.(transcript)
      }
      rec.start()
    } catch (e) {
      setError('Browserul tău nu suportă Web Speech API')
    }
  }

  async function startRecordingFallback() {
    setError(null)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const mr = new MediaRecorder(stream)
      setChunks([])
      mr.ondataavailable = e => { 
        if (e.data && e.data.size > 0) setChunks(prev => [...prev, e.data]) 
      }
      mr.onstop = async () => {
        setRecognizing(true)
        const blob = new Blob(chunks, { type: 'audio/webm' })
        const fd = new FormData()
        fd.append('audio', blob, 'recording.webm')
        fd.append('engine', 'openai')
        try {
          const r = await fetch(`${apiUrl}/api/stt`, { method: 'POST', body: fd })
          const data = await r.json()
          if (data && data.text) onSTT?.(data.text)
          else setError(data?.error || 'Eroare STT')
        } catch (e) {
          setError('Eroare STT')
        } finally {
          setRecognizing(false)
        }
      }
      mr.start()
      setMediaRecorder(mr)
      setRecording(true)
    } catch (e) {
      setError('Nu am acces la microfon')
    }
  }

  function stopRecordingFallback() {
    if (mediaRecorder && recording) {
      mediaRecorder.stop()
      setRecording(false)
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <button 
        onClick={handleTTS} 
        disabled={!textToSpeak?.trim() || playing}
        className="flex items-center gap-2 px-4 py-2 rounded-xl bg-green-100 hover:bg-green-200 text-green-700 font-medium transition-all duration-200 hover:shadow-md disabled:opacity-50 disabled:cursor-not-allowed"
      >
        <span className={playing ? 'animate-pulse' : ''}>{playing ? '🔊' : '🔊'}</span>
        <span>{playing ? 'Se redă...' : 'Redă răspunsul'}</span>
      </button>

      {hasWebSpeech ? (
        <button 
          onClick={startSTTWebSpeech} 
          disabled={recognizing}
          className="flex items-center gap-2 px-4 py-2 rounded-xl bg-orange-100 hover:bg-orange-200 text-orange-700 font-medium transition-all duration-200 hover:shadow-md disabled:opacity-50"
        >
          <span className={recognizing ? 'animate-pulse' : ''}>🎙️</span>
          <span>{recognizing ? 'Ascult...' : 'Vorbește (RO)'}</span>
        </button>
      ) : !recording ? (
        <button 
          onClick={startRecordingFallback}
          className="flex items-center gap-2 px-4 py-2 rounded-xl bg-red-100 hover:bg-red-200 text-red-700 font-medium transition-all duration-200 hover:shadow-md"
        >
          <span>🎙️</span>
          <span>Înregistrează</span>
        </button>
      ) : (
        <button 
          onClick={stopRecordingFallback}
          className="flex items-center gap-2 px-4 py-2 rounded-xl bg-red-200 text-red-800 font-medium animate-pulse"
        >
          <span>⏹️</span>
          <span>Oprește</span>
        </button>
      )}

      {(recognizing || playing) && (
        <div className="flex items-center gap-2 text-blue-600 font-medium">
          <div className="w-2 h-2 bg-blue-600 rounded-full animate-bounce"></div>
          <div className="w-2 h-2 bg-blue-600 rounded-full animate-bounce" style={{ animationDelay: '0.1s' }}></div>
          <div className="w-2 h-2 bg-blue-600 rounded-full animate-bounce" style={{ animationDelay: '0.2s' }}></div>
          <span className="text-sm">{recognizing ? 'Transcriu...' : 'Redând...'}</span>
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 text-red-600 text-sm bg-red-50 px-3 py-2 rounded-lg">
          <span>⚠️</span>
          <span>{error}</span>
        </div>
      )}
    </div>
  )
}