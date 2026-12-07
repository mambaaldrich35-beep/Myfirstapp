import React, { useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Paperclip,
  Send,
  Trash2,
  Volume2,
  VolumeX,
  X,
  Leaf,
  AlertCircle,
} from 'lucide-react';
import { apiFetch, getAuthToken } from '../api';
import type { AiMessage } from '../types';

interface EcoBotScreenProps {
  onClose: () => void;
}

const SUGGESTED_QUESTIONS = [
  'How do I segregate my garbage?',
  'Where can I report illegal dumping?',
  'When is the next garbage collection?',
  'How can I join a clean-up event?',
  'What are recyclable materials?',
];

export const EcoBotScreen: React.FC<EcoBotScreenProps> = ({ onClose }) => {
  const [messages, setMessages] = useState<AiMessage[]>([]);
  const [input, setInput] = useState('');
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [sending, setSending] = useState(false);
  const [streamingMessageId, setStreamingMessageId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ttsEnabled, setTtsEnabled] = useState(false);
  const [listening, setListening] = useState(false);
  const [attachment, setAttachment] = useState<{ base64: string; mimeType: string; previewUrl: string } | null>(null);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);

  const listEndRef = useRef<HTMLDivElement | null>(null);
  const streamAbortRef = useRef<AbortController | null>(null);

  const loadHistory = async () => {
    setLoadingHistory(true);
    try {
      const data = await apiFetch<{ messages: AiMessage[] }>('/api/ai/chat-history');
      setMessages(data.messages);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load chat history.');
    } finally {
      setLoadingHistory(false);
    }
  };

  useEffect(() => {
    loadHistory();
    return () => {
      streamAbortRef.current?.abort();
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  const speakText = (text: string) => {
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const cleaned = text.replace(/[*_`#🌿♻️]/g, '');
    const utterance = new SpeechSynthesisUtterance(cleaned);
    utterance.rate = 1.02;
    utterance.pitch = 1.0;
    window.speechSynthesis.speak(utterance);
  };

  const handleSend = async (textOverride?: string) => {
    const text = (textOverride ?? input).trim();
    if (!text || sending) return;

    setError(null);
    if (!textOverride) setInput('');

    const now = Date.now();
    const optimisticUser: AiMessage = {
      id: now,
      role: 'user',
      content: text,
      has_attachment: attachment ? 1 : 0,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUser]);
    const pendingAttachment = attachment;
    setAttachment(null);
    setSending(true);

    const abortController = new AbortController();
    streamAbortRef.current = abortController;
    const assistantId = now + 1;
    let assistantInserted = false;
    let fullReply = '';

    try {
      const token = getAuthToken();
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }

      const response = await fetch('/api/ai/chat/stream', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          message: text,
          imageBase64: pendingAttachment?.base64,
          imageMimeType: pendingAttachment?.mimeType,
        }),
        signal: abortController.signal,
      });

      if (!response.ok || !response.body) {
        const errData = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(errData.error || `Request failed (${response.status})`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let sseBuffer = '';

      const applyChunk = (chunkText: string) => {
        fullReply += chunkText;
        if (!assistantInserted) {
          assistantInserted = true;
          setStreamingMessageId(assistantId);
          setMessages((prev) => [
            ...prev,
            {
              id: assistantId,
              role: 'assistant',
              content: fullReply,
              created_at: new Date().toISOString(),
            },
          ]);
        } else {
          setMessages((prev) =>
            prev.map((m) => (m.id === assistantId ? { ...m, content: fullReply } : m))
          );
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        sseBuffer += decoder.decode(value, { stream: true });
        const events = sseBuffer.split('\n\n');
        sseBuffer = events.pop() || '';

        for (const rawEvent of events) {
          const dataLines = rawEvent
            .split('\n')
            .filter((line) => line.startsWith('data:'))
            .map((line) => line.slice(5).trim());
          if (dataLines.length === 0) continue;

          const parsed = JSON.parse(dataLines.join('\n')) as {
            type?: string;
            text?: string;
            reply?: string;
            error?: string;
          };

          if (parsed.type === 'chunk' && parsed.text) {
            applyChunk(parsed.text);
          } else if (parsed.type === 'error') {
            throw new Error(parsed.error || 'EcoBot could not reply right now.');
          } else if (parsed.type === 'done' && parsed.reply && !assistantInserted) {
            applyChunk(parsed.reply);
          }
        }
      }

      if (ttsEnabled && fullReply.trim()) {
        speakText(fullReply);
      }
    } catch (err: unknown) {
      if ((err as { name?: string })?.name !== 'AbortError') {
        setError(err instanceof Error ? err.message : 'EcoBot could not reply right now.');
      }
    } finally {
      if (streamAbortRef.current === abortController) {
        streamAbortRef.current = null;
      }
      setStreamingMessageId(null);
      setSending(false);
    }
  };

  const handleClearChat = async () => {
    try {
      streamAbortRef.current?.abort();
      await apiFetch('/api/ai/clear-history', { method: 'DELETE' });
      setClearConfirmOpen(false);
      loadHistory();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to clear chat.');
    }
  };

  const handleVoiceInput = () => {
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    if (!SpeechRec) {
      setError('Voice input is not supported in this browser. Please type your question.');
      return;
    }

    if (listening) {
      setListening(false);
      return;
    }

    interface SimpleRecognition {
      lang: string;
      interimResults: boolean;
      onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      onerror: () => void;
      onend: () => void;
      start: () => void;
    }

    const recognition = new SpeechRec() as SimpleRecognition;
    recognition.lang = 'en-PH';
    recognition.interimResults = false;
    setListening(true);
    setError(null);

    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript || '';
      if (transcript) {
        setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    recognition.onerror = () => {
      setListening(false);
      setError('Could not capture microphone audio. Please check microphone permissions.');
    };
    recognition.onend = () => {
      setListening(false);
    };
    recognition.start();
  };

  const handleAttachPhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      setError('Attached image must be under 4 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        const [prefix, base64] = reader.result.split(',');
        const mimeMatch = prefix.match(/data:(.*?);base64/);
        setAttachment({
          base64,
          mimeType: mimeMatch?.[1] || 'image/jpeg',
          previewUrl: reader.result,
        });
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="flex flex-col h-[calc(100vh-140px)] md:h-[calc(100vh-110px)] bg-white rounded-3xl border border-emerald-950/10 overflow-hidden shadow-sm">
      {/* EcoBot Header */}
      <div className="px-4 sm:px-6 py-3.5 bg-[#064E3B] text-white flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <img
            src="/src/assets/images/ecobot_avatar_1796635565098.jpg"
            alt="EcoBot AI Avatar"
            referrerPolicy="no-referrer"
            className="w-11 h-11 rounded-2xl object-cover border border-white/20 shrink-0"
          />
          <div className="min-w-0">
            <h1 className="font-display text-base font-bold truncate">EcoBot AI Assistant</h1>
            <p className="text-xs text-[#DCFCE7] truncate">
              Online · Smart Partner for a Cleaner Mindoro
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              const next = !ttsEnabled;
              setTtsEnabled(next);
              if (!next && 'speechSynthesis' in window) window.speechSynthesis.cancel();
            }}
            title={ttsEnabled ? 'Disable auto voice responses' : 'Enable voice responses'}
            aria-label="Toggle text-to-speech"
            className={`min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center transition-colors ${
              ttsEnabled ? 'bg-[#22C55E] text-[#064E3B]' : 'bg-white/10 text-white hover:bg-white/20'
            }`}
          >
            {ttsEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={() => setClearConfirmOpen(true)}
            title="Clear chat history"
            aria-label="Clear chat"
            className="min-w-[40px] min-h-[40px] rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center"
          >
            <Trash2 className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onClose}
            title="Close EcoBot Chat"
            aria-label="Close chat"
            className="min-w-[40px] min-h-[40px] rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Chat Messages Viewport */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 bg-[#F0FDF4]/60">
        {loadingHistory ? (
          <p className="text-xs text-[#64748B] text-center py-6">Loading conversation...</p>
        ) : (
          messages.map((msg) => {
            const isUser = msg.role === 'user';
            return (
              <div key={msg.id} className={`flex items-end gap-2.5 ${isUser ? 'justify-end' : 'justify-start'}`}>
                {!isUser && (
                  <img
                    src="/src/assets/images/ecobot_avatar_1796635565098.jpg"
                    alt="EcoBot"
                    referrerPolicy="no-referrer"
                    className="w-8 h-8 rounded-xl object-cover shrink-0 mb-1"
                  />
                )}
                <div
                  className={`max-w-[85%] sm:max-w-[75%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                    isUser
                      ? 'bg-[#15803D] text-white rounded-br-sm'
                      : 'bg-white border border-emerald-950/10 text-[#1F2937] rounded-bl-sm shadow-xs'
                  }`}
                >
                  {msg.has_attachment === 1 && (
                    <p className="text-[11px] opacity-80 mb-1 flex items-center gap-1">
                      <Paperclip className="w-3 h-3" />
                      <span>Photo attached</span>
                    </p>
                  )}
                  <p>{msg.content}</p>
                  {!isUser && msg.id !== streamingMessageId && (
                    <div className="mt-2 pt-1.5 border-t border-slate-100 flex items-center justify-end">
                      <button
                        type="button"
                        onClick={() => speakText(msg.content)}
                        className="inline-flex items-center gap-1 text-[11px] text-[#15803D] hover:underline font-medium"
                      >
                        <Volume2 className="w-3 h-3" />
                        <span>Listen</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}

        {sending && streamingMessageId === null && (
          <div className="flex items-end gap-2.5">
            <img
              src="/src/assets/images/ecobot_avatar_1796635565098.jpg"
              alt="EcoBot typing"
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-xl object-cover shrink-0"
            />
            <div className="bg-white border border-emerald-950/10 rounded-2xl rounded-bl-sm px-4 py-3 text-xs text-[#64748B] flex items-center gap-2">
              <Leaf className="w-3.5 h-3.5 text-[#15803D] animate-spin" />
              <span>EcoBot is thinking...</span>
            </div>
          </div>
        )}

        {error && (
          <div className="p-3 rounded-2xl bg-red-50 border border-red-200 text-xs text-[#DC2626] flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div ref={listEndRef} />
      </div>

      {/* Suggested Questions / Quick Replies */}
      <div className="px-4 py-2.5 bg-white border-t border-slate-100 flex items-center gap-2 overflow-x-auto shrink-0">
        {SUGGESTED_QUESTIONS.map((q) => (
          <button
            key={q}
            type="button"
            disabled={sending}
            onClick={() => handleSend(q)}
            className="px-3 py-1.5 rounded-xl bg-[#F0FDF4] hover:bg-[#DCFCE7] border border-emerald-950/10 text-xs font-medium text-[#064E3B] whitespace-nowrap shrink-0 min-h-[36px] transition-colors"
          >
            {q}
          </button>
        ))}
      </div>

      {/* Attachment Preview Bar */}
      {attachment && (
        <div className="px-4 py-2 bg-[#DCFCE7]/50 border-t border-emerald-200 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5">
            <img src={attachment.previewUrl} alt="Attachment preview" className="w-10 h-10 rounded-lg object-cover" />
            <span className="text-xs font-medium text-[#064E3B]">Waste photo ready for EcoBot analysis</span>
          </div>
          <button type="button" onClick={() => setAttachment(null)} className="p-1.5 text-[#64748B]">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Chat Input Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSend();
        }}
        className="p-3 sm:p-4 bg-white border-t border-slate-100 flex items-center gap-2 shrink-0"
      >
        <label
          title="Attach waste photo"
          className="min-w-[44px] min-h-[44px] rounded-xl bg-[#F0FDF4] hover:bg-[#DCFCE7] text-[#15803D] flex items-center justify-center cursor-pointer shrink-0"
        >
          <Paperclip className="w-4 h-4" />
          <input type="file" accept="image/*" onChange={handleAttachPhoto} className="hidden" />
        </label>

        <button
          type="button"
          onClick={handleVoiceInput}
          title="Voice input"
          aria-label="Voice input"
          className={`min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center shrink-0 transition-colors ${
            listening ? 'bg-[#DC2626] text-white' : 'bg-[#F0FDF4] hover:bg-[#DCFCE7] text-[#15803D]'
          }`}
        >
          {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
        </button>

        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask EcoBot about segregation, schedules, or Mindoro..."
          className="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#15803D]/30 min-h-[44px]"
        />

        <button
          type="submit"
          disabled={sending || !input.trim()}
          aria-label="Send message"
          className="min-w-[44px] min-h-[44px] px-4 rounded-xl bg-[#15803D] hover:bg-[#064E3B] text-white flex items-center justify-center shrink-0 disabled:opacity-50"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>

      {/* Clear Chat Confirmation */}
      {clearConfirmOpen && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-xl space-y-4">
            <h3 className="font-display text-lg font-bold text-[#1F2937]">Clear Chat History?</h3>
            <p className="text-sm text-[#64748B]">
              This removes your previous messages with EcoBot and starts a fresh conversation.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setClearConfirmOpen(false)}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-[#1F2937] min-h-[44px]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleClearChat}
                className="flex-1 py-2.5 rounded-xl bg-[#DC2626] text-white text-sm font-semibold min-h-[44px]"
              >
                Clear Chat
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
