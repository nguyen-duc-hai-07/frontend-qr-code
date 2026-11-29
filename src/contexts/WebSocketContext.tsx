import React, { createContext, useContext, useEffect, useRef, useState, useCallback } from 'react';
import { WebSocketPayload } from '@/types/websocket';
import { useAuth } from './AuthContext';

type MessageHandler = (payload: WebSocketPayload) => void;

interface NotificationSoundOptions {
  withVoice?: boolean;
  force?: boolean;
}

interface WebSocketContextType {
  isConnected: boolean;
  onlineCount: number;
  subscribe: (handler: MessageHandler) => () => void;
  sendMessage: (data: unknown) => boolean;
  playOrderNotificationSound: (options?: NotificationSoundOptions) => void;
}

const WebSocketContext = createContext<WebSocketContextType | undefined>(undefined);

export const WebSocketProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { token } = useAuth();
  const [isConnected, setIsConnected] = useState(false);
  const [onlineCount, setOnlineCount] = useState(1);
  const socketRef = useRef<WebSocket | null>(null);
  const handlersRef = useRef<Set<MessageHandler>>(new Set());
  const reconnectTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const voiceBufferRef = useRef<AudioBuffer | null>(null);
  const voiceLoadingRef = useRef<Promise<AudioBuffer | null> | null>(null);
  const lastSoundAtRef = useRef<number>(0);

  const loadVoiceBuffer = useCallback(async (audioCtx: AudioContext): Promise<AudioBuffer | null> => {
    if (voiceBufferRef.current) return voiceBufferRef.current;
    if (voiceLoadingRef.current) return voiceLoadingRef.current;

    voiceLoadingRef.current = (async () => {
      try {
        const res = await fetch('/sounds/co-khach.mp3');
        const contentType = res.headers.get('content-type') || '';
        if (!res.ok || contentType.includes('text/html')) {
          return null;
        }
        const arrayBuffer = await res.arrayBuffer();
        const decoded = await audioCtx.decodeAudioData(arrayBuffer);
        voiceBufferRef.current = decoded;
        return decoded;
      } catch {
        return null;
      } finally {
        voiceLoadingRef.current = null;
      }
    })();

    return voiceLoadingRef.current;
  }, []);

  const playOrderNotificationSound = useCallback(
    (options?: NotificationSoundOptions) => {
      const nowMs = Date.now();
      // Tránh kêu đúp khi AdminLayout và AdminKitchenPage cùng bắt sự kiện NEW_ORDER
      if (!options?.force && nowMs - lastSoundAtRef.current < 1000) {
        return;
      }
      lastSoundAtRef.current = nowMs;

      const withVoice = options?.withVoice !== false;

      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;

        if (!audioCtxRef.current) {
          audioCtxRef.current = new AudioCtx();
        }
        const audioCtx = audioCtxRef.current;

        const triggerBellHit = (
          audioCtx: AudioContext,
          startTime: number,
          freq: number,
          duration: number,
          volume: number
        ) => {
          // Kết hợp các họa âm (partials) & lệch pha nhẹ để tạo tiếng chuông ngân vang tự nhiên thay vì tiếng bíp đơn điệu
          const partials: Array<{ ratio: number; amp: number; decay: number; type: OscillatorType }> = [
            { ratio: 1.0, amp: 0.34, decay: duration, type: 'sine' },
            { ratio: 1.003, amp: 0.16, decay: duration * 0.92, type: 'sine' },
            { ratio: 2.0, amp: 0.18, decay: duration * 0.55, type: 'sine' },
            { ratio: 3.01, amp: 0.08, decay: duration * 0.28, type: 'sine' },
            { ratio: 4.18, amp: 0.035, decay: duration * 0.1, type: 'triangle' },
          ];

          partials.forEach(({ ratio, amp, decay, type }) => {
            const osc = audioCtx.createOscillator();
            const gain = audioCtx.createGain();
            osc.type = type;
            osc.frequency.setValueAtTime(freq * ratio, startTime);

            const peak = Math.max(0.002, amp * volume);
            gain.gain.setValueAtTime(0.0001, startTime);
            gain.gain.linearRampToValueAtTime(peak, startTime + 0.005);
            gain.gain.exponentialRampToValueAtTime(0.0001, startTime + decay);

            osc.connect(gain);
            gain.connect(audioCtx.destination);
            osc.start(startTime);
            osc.stop(startTime + decay + 0.02);
          });
        };

        const triggerToneAndVoice = () => {
          const now = audioCtx.currentTime;
          // Ting 1 (G5) -> Ting 2 (C6) ngân vang rõ và ấm
          triggerBellHit(audioCtx, now, 783.99, 1.05, 0.82);
          triggerBellHit(audioCtx, now + 0.19, 1046.5, 1.45, 0.92);

          if (withVoice) {
            void loadVoiceBuffer(audioCtx).then((buffer) => {
              if (!buffer) return;
              const source = audioCtx.createBufferSource();
              source.buffer = buffer;
              source.connect(audioCtx.destination);
              const startAt = Math.max(audioCtx.currentTime, now + 0.55);
              source.start(startAt);
            });
          }
        };

        if (audioCtx.state === 'suspended') {
          void audioCtx.resume().then(triggerToneAndVoice);
        } else {
          triggerToneAndVoice();
        }
      } catch {
        // Bỏ qua nếu trình duyệt chặn phát âm thanh
      }
    },
    [loadVoiceBuffer]
  );

  useEffect(() => {
    const unlockAudio = () => {
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;

        if (!audioCtxRef.current) {
          audioCtxRef.current = new AudioCtx();
        }
        const audioCtx = audioCtxRef.current;
        if (audioCtx.state === 'suspended') {
          void audioCtx.resume();
        }
        // Tải trước file giọng nói vào AudioBuffer sau lần chạm đầu tiên
        void loadVoiceBuffer(audioCtx);
      } catch {
        // Bỏ qua lỗi unlock audio
      }
    };
    window.addEventListener('pointerdown', unlockAudio, { passive: true });
    window.addEventListener('keydown', unlockAudio, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
    };
  }, [loadVoiceBuffer]);

  const connect = useCallback(() => {
    if (socketRef.current?.readyState === WebSocket.OPEN) return;

    // Ưu tiên kết nối thẳng tới backend port (8089) để tránh phụ thuộc proxy Vite
    let url = '';
    const apiUrl = import.meta.env.VITE_API_URL;
    if (apiUrl && typeof apiUrl === 'string' && apiUrl.startsWith('http')) {
      url = apiUrl.replace(/^http/, 'ws') + '/ws';
    } else {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      url = `${protocol}//${window.location.host}/ws`;
    }

    if (token) {
      url += `?token=Bearer%20${encodeURIComponent(token)}`;
    }

    try {
      const socket = new WebSocket(url);

      socket.onopen = () => {
        setIsConnected(true);
      };

      socket.onmessage = (event) => {
        try {
          const payload: WebSocketPayload = JSON.parse(event.data);

          if (payload.action === 'ONLINE_COUNT' && 'count' in payload) {
            setOnlineCount(payload.count as number);
          }

          // Không phát chuông ở giao diện khách hàng. Chuông báo đơn chỉ phát ở Admin POS.

          // Gửi tới tất cả subscriber đang đăng ký
          handlersRef.current.forEach((handler) => handler(payload));
        } catch {
          // Bỏ qua tin nhắn không phải JSON
        }
      };

      socket.onclose = () => {
        setIsConnected(false);
        // Tự động thử kết nối lại sau 3 giây
        reconnectTimeoutRef.current = setTimeout(() => {
          connect();
        }, 3000);
      };

      socket.onerror = () => {
        socket.close();
      };

      socketRef.current = socket;
    } catch {
      reconnectTimeoutRef.current = setTimeout(connect, 3000);
    }
  }, [token, playOrderNotificationSound]);

  useEffect(() => {
    connect();

    return () => {
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
      }
      if (socketRef.current) {
        socketRef.current.close();
      }
    };
  }, [connect]);

  const subscribe = useCallback((handler: MessageHandler) => {
    handlersRef.current.add(handler);
    return () => {
      handlersRef.current.delete(handler);
    };
  }, []);

  const sendMessage = useCallback((data: unknown): boolean => {
    if (socketRef.current && socketRef.current.readyState === WebSocket.OPEN) {
      try {
        socketRef.current.send(JSON.stringify(data));
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }, []);

  return (
    <WebSocketContext.Provider
      value={{
        isConnected,
        onlineCount,
        subscribe,
        sendMessage,
        playOrderNotificationSound,
      }}
    >
      {children}
    </WebSocketContext.Provider>
  );
};

export const useWebSocket = () => {
  const context = useContext(WebSocketContext);
  if (!context) {
    throw new Error('useWebSocket must be used within a WebSocketProvider');
  }
  return context;
};
