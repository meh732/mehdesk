// Real-time WebRTC Peer Connection, Adaptive Text-Sharp Video & Ultra-Light WebP Relay Client for meh desk
import { apiUrl, getWebSocketUrl, isTauriRuntime, invokeTauri } from './serverConfig';
import { QualityPreset, RelayFrameData } from '../types';

export interface SignalingMessage {
  type: string;
  [key: string]: any;
}

export interface RealSessionStats {
  fps: number;
  latencyMs: number;
  bitrateKbps: number;
  packetLoss: number;
  codec: string;
  resolution: string;
}

export interface StreamQualityProfile {
  preset: QualityPreset;
  maxBitrate: number;
  maxFramerate: number;
  scaleResolutionDownBy: number;
  contentHint: 'text' | 'detail';
  relayMaxWidth: number;
  relayQuality: number;
  relayMinIntervalMs: number;
}

export const STREAM_QUALITY_PROFILES: Record<QualityPreset, StreamQualityProfile> = {
  auto: {
    preset: 'auto',
    maxBitrate: 900_000,
    maxFramerate: 24,
    scaleResolutionDownBy: 1.0,
    contentHint: 'text',
    relayMaxWidth: 1280,
    relayQuality: 0.56,
    relayMinIntervalMs: 140
  },
  ultra_low: {
    preset: 'ultra_low',
    maxBitrate: 220_000,
    maxFramerate: 10,
    scaleResolutionDownBy: 1.25,
    contentHint: 'text',
    relayMaxWidth: 1152,
    relayQuality: 0.48,
    relayMinIntervalMs: 220
  },
  speed: {
    preset: 'speed',
    maxBitrate: 480_000,
    maxFramerate: 18,
    scaleResolutionDownBy: 1.1,
    contentHint: 'text',
    relayMaxWidth: 1280,
    relayQuality: 0.58,
    relayMinIntervalMs: 150
  },
  balanced: {
    preset: 'balanced',
    maxBitrate: 1_100_000,
    maxFramerate: 30,
    scaleResolutionDownBy: 1.0,
    contentHint: 'detail',
    relayMaxWidth: 1366,
    relayQuality: 0.68,
    relayMinIntervalMs: 110
  },
  best: {
    preset: 'best',
    maxBitrate: 2_800_000,
    maxFramerate: 60,
    scaleResolutionDownBy: 1.0,
    contentHint: 'detail',
    relayMaxWidth: 1600,
    relayQuality: 0.78,
    relayMinIntervalMs: 85
  }
};

export function getQualityProfile(preset: QualityPreset): StreamQualityProfile {
  return STREAM_QUALITY_PROFILES[preset] || STREAM_QUALITY_PROFILES.auto;
}

export function normalizeDeskId(id: string | null | undefined): string {
  if (!id) return '';
  return id
    .toString()
    .trim()
    .replace(/[\u06F0-\u06F9]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 1728))
    .replace(/[\u0660-\u0669]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 1584))
    .replace(/[^a-zA-Z0-9]/g, '')
    .toLowerCase();
}

export function formatDeskId(id: string | null | undefined): string {
  if (!id) return '';
  const digits = normalizeDeskId(id);
  if (/^\d{9}$/.test(digits)) {
    return `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6, 9)}`;
  }
  return id.toString().trim();
}

/**
 * Wraps an ID or LTR token in Unicode Left-to-Right Isolate (LRI..PDI) so it
 * never reverses when interpolated into Persian RTL strings, alerts, or placeholders.
 */
export function bidiLtr(text: string | null | undefined): string {
  const val = (text || '').toString().trim();
  return val ? `\u2066${val}\u2069` : '';
}

export class WebRtcClient {
  private ws: WebSocket | null = null;
  private peerConnection: RTCPeerConnection | null = null;
  private dataChannel: RTCDataChannel | null = null;
  private localId: string;
  private rawLocalId: string;
  private targetId: string | null = null;
  private isHost: boolean = false;
  private localStream: MediaStream | null = null;
  private remoteMediaStream: MediaStream | null = null;
  private activeMode: 'desktop' | 'file' | 'terminal' = 'desktop';

  private onRemoteStreamCallback: ((stream: MediaStream) => void) | null = null;
  private onRelayFrameCallback: ((frame: RelayFrameData) => void) | null = null;
  private onTransportModeCallback: ((mode: 'webrtc' | 'relay') => void) | null = null;
  private onQualityChangeCallback: ((preset: QualityPreset) => void) | null = null;
  private onDataMessageCallback: ((data: any) => void) | null = null;
  private onRemoteInputCallback: ((input: any) => void) | null = null;
  private onConnectionStatusCallback: ((status: string, details?: any) => void) | null = null;
  private onIncomingRequestCallback: ((request: any) => void) | null = null;
  private onPasswordRequiredCallback: ((info: { targetId: string; alias?: string; mode?: string }) => void) | null = null;
  private onSessionEndCallback: ((info: { senderId?: string; reason?: string }) => void) | null = null;
  private onAgentStatusCallback: ((status: { id: string; active: boolean }) => void) | null = null;

  private pingTimer: any = null;
  private reconnectTimer: any = null;
  private lastPongAt: number = Date.now();
  private hasSentRegister: boolean = false;
  private seenIncomingRequestIds: string[] = [];
  private lifecycleBound = false;
  private pendingSignalsQueue: any[] = [];
  private iceCandidatesQueue: RTCIceCandidateInit[] = [];
  private cachedIceServers: RTCIceServer[] = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' }
  ];
  private prevBytesReceived = 0;
  private prevStatsTimestamp = 0;
  private destroyed = false;
  private inputSeq = 0;
  private seenInputKeys: string[] = [];

  // Adaptive Quality & Lightweight WebP/JPEG Relay State
  private currentQuality: QualityPreset = 'auto';
  private transportMode: 'webrtc' | 'relay' = 'webrtc';
  private manualRelayMode = false;
  private relayActive = false;
  private relayTargetId: string | null = null;
  private relayTimer: any = null;
  private relayRetryTimer: any = null;
  private relayCapturing = false;
  private relayVideoEl: HTMLVideoElement | null = null;
  private relayCanvas: HTMLCanvasElement | null = null;
  private relayDiffCanvas: HTMLCanvasElement | null = null;
  private relayPrevSample: Uint8ClampedArray | null = null;
  private relaySeq = 0;
  private relayInFlight = false;
  private relayLastSentAt = 0;
  private relayForceNextFrame = false;
  private relayWebpSupported: boolean | null = null;
  private webrtcFallbackTimer: any = null;
  private webrtcWatchdogStartedAt = 0;
  private hasReceivedWebRtcVideo = false;

  // Viewer-side real relay stats tracking
  private relayFramesWindow: Array<{ time: number; bytes: number }> = [];
  private relayLastWidth = 0;
  private relayLastHeight = 0;
  private relayLastFormat = 'WEBP';
  private relayLastRttMs = 0;

  constructor(localId: string) {
    this.localId = normalizeDeskId(localId);
    this.rawLocalId = formatDeskId(localId);
    this.loadIceServers();
    this.bindLifecycleListeners();
    this.initWebSocket();
  }

  private handlePageWake = () => {
    if (this.destroyed) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    if (!this.ws || this.ws.readyState === WebSocket.CLOSED || this.ws.readyState === WebSocket.CLOSING) {
      this.initWebSocket();
      return;
    }
    if (this.ws.readyState === WebSocket.OPEN) {
      if (Date.now() - this.lastPongAt > 20000) {
        this.reconnectServer();
      } else {
        try {
          this.ws.send(JSON.stringify({ type: 'ping' }));
        } catch {
          this.reconnectServer();
        }
      }
    }
  };

  private bindLifecycleListeners() {
    if (this.lifecycleBound || typeof window === 'undefined') return;
    this.lifecycleBound = true;
    window.addEventListener('online', this.handlePageWake);
    window.addEventListener('focus', this.handlePageWake);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handlePageWake);
    }
  }

  private unbindLifecycleListeners() {
    if (!this.lifecycleBound || typeof window === 'undefined') return;
    this.lifecycleBound = false;
    window.removeEventListener('online', this.handlePageWake);
    window.removeEventListener('focus', this.handlePageWake);
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handlePageWake);
    }
  }

  private async loadIceServers() {
    try {
      const url = apiUrl('/api/ice-servers');
      if (!url.startsWith('http') && isTauriRuntime()) return;
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.iceServers) && data.iceServers.length > 0) {
          this.cachedIceServers = data.iceServers;
        }
      }
    } catch {
      // keep default STUN servers
    }
  }

  public getTargetId(): string | null {
    return this.targetId;
  }

  public isDataChannelOpen(): boolean {
    return Boolean(this.dataChannel && this.dataChannel.readyState === 'open');
  }

  public isSignalingConnected(): boolean {
    return Boolean(this.ws && this.ws.readyState === WebSocket.OPEN);
  }

  public reconnectServer() {
    if (this.ws) {
      try {
        this.ws.onclose = null;
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.loadIceServers();
    this.initWebSocket();
  }

  public async sendRegistration() {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const baseDeviceInfo: any = {
      os: navigator.platform || 'Web',
      name: localStorage.getItem('mehdesk_alias') || `${this.localId}@desk`,
      screenResolution: `${window.screen.width}x${window.screen.height}`,
      userAgent: navigator.userAgent
    };

    const sendPayload = (deviceInfo: any) => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      this.ws.send(
        JSON.stringify({
          type: 'register',
          id: this.localId,
          rawId: this.rawLocalId,
          alias: localStorage.getItem('mehdesk_alias') || `${this.localId}@desk`,
          isHost: this.isHost,
          isTauri: isTauriRuntime(),
          hasStream: !!this.localStream,
          unattendedPassword: localStorage.getItem('mehdesk_password') || '',
          deviceInfo
        })
      );
      this.hasSentRegister = true;
    };

    // Send immediately and synchronously so no connect_request can ever race ahead of register
    sendPayload(baseDeviceInfo);

    if (isTauriRuntime()) {
      try {
        const sys = await invokeTauri<any>('get_system_info');
        if (sys && this.ws && this.ws.readyState === WebSocket.OPEN) {
          sendPayload({
            os: sys.os,
            name: sys.hostname,
            screenResolution: `${sys.screen_width}x${sys.screen_height}`
          });
        }
      } catch {
        // fallback already registered above
      }
    }
  }

  public updateLocalId(newId: string) {
    this.localId = normalizeDeskId(newId);
    this.rawLocalId = formatDeskId(newId);
    this.sendRegistration();
  }

  private initWebSocket() {
    if (this.destroyed) return;
    this.hasSentRegister = false;
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    const wsUrl = getWebSocketUrl();
    if (!wsUrl) {
      this.onConnectionStatusCallback?.('server_url_required');
      return;
    }

    try {
      this.onConnectionStatusCallback?.('connecting_to_signaling');
      const socket = new WebSocket(wsUrl);
      this.ws = socket;

      socket.onopen = () => {
        if (this.ws !== socket || this.destroyed) return;
        this.lastPongAt = Date.now();
        this.sendRegistration();
        this.onConnectionStatusCallback?.('connected_to_signaling');

        while (this.pendingSignalsQueue.length > 0) {
          const item = this.pendingSignalsQueue.shift();
          this.sendSignal(item);
        }

        this.pingTimer = setInterval(() => {
          if (this.ws !== socket || this.destroyed) return;
          if (socket.readyState === WebSocket.OPEN) {
            if (Date.now() - this.lastPongAt > 24000) {
              console.warn('[WebRTC] Signaling pong timeout (>24s), forcing clean reconnect...');
              this.reconnectServer();
              return;
            }
            try {
              socket.send(JSON.stringify({ type: 'ping' }));
            } catch {
              this.reconnectServer();
            }
          }
        }, 9000);
      };

      socket.onmessage = async (event) => {
        if (this.ws !== socket || this.destroyed) return;
        this.lastPongAt = Date.now();
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'pong') return;
          await this.handleSignalingMessage(msg);
        } catch (e) {
          console.error('[WebRTC] WS message parse error:', e);
        }
      };

      socket.onclose = () => {
        if (this.ws !== socket) return;
        this.hasSentRegister = false;
        if (this.pingTimer) {
          clearInterval(this.pingTimer);
          this.pingTimer = null;
        }
        this.onConnectionStatusCallback?.('disconnected_from_signaling');
        if (!this.destroyed) {
          this.reconnectTimer = setTimeout(() => this.initWebSocket(), 2000);
        }
      };

      socket.onerror = (err) => {
        if (this.ws !== socket) return;
        console.warn('[WebRTC] WS signaling socket error:', err);
      };
    } catch (err) {
      console.error('[WebRTC] WebSocket connection setup failed:', err);
      this.onConnectionStatusCallback?.('disconnected_from_signaling');
    }
  }

  private createPeerConnection(): RTCPeerConnection {
    const pc = new RTCPeerConnection({
      iceServers: this.cachedIceServers
    });

    this.remoteMediaStream = new MediaStream();

    pc.onicecandidate = (event) => {
      if (event.candidate && this.targetId) {
        this.sendSignal({
          type: 'signal_ice',
          targetId: this.targetId,
          candidate: event.candidate
        });
      }
    };

    pc.ontrack = (event) => {
      // CRITICAL: Do NOT mark hasReceivedWebRtcVideo=true or cancel the relay fallback watchdog here!
      // Per WebRTC spec, pc.ontrack fires immediately on setRemoteDescription(answer) from SDP headers
      // even when UDP is 100% blocked (4G CGNAT / VPN / strict firewall) and 0 video frames ever arrive.
      // Real frame reception is verified via notifyWebRtcVideoFrameRendered() + pc.getStats() framesDecoded > 0.
      if (event.streams && event.streams[0]) {
        this.remoteMediaStream = event.streams[0];
        this.onRemoteStreamCallback?.(event.streams[0]);
      } else if (event.track) {
        if (!this.remoteMediaStream) {
          this.remoteMediaStream = new MediaStream();
        }
        const alreadyHas = this.remoteMediaStream.getTracks().some((t) => t.id === event.track.id);
        if (!alreadyHas) {
          this.remoteMediaStream.addTrack(event.track);
        }
        this.onRemoteStreamCallback?.(new MediaStream(this.remoteMediaStream.getTracks()));
      }
    };

    pc.ondatachannel = (event) => {
      this.dataChannel = event.channel;
      this.setupDataChannelEvents();
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') {
        this.onConnectionStatusCallback?.('connected');
      } else if (pc.connectionState === 'failed') {
        try {
          pc.restartIce();
        } catch {
          // ignore
        }
        if (!this.isHost && this.activeMode === 'desktop' && this.targetId) {
          this.activateRelayFallback('ultra_low');
        }
        this.onConnectionStatusCallback?.('connecting', 'نت ناپایدار یا UDP مسدود است — فعال‌سازی حالت فوق‌سبک...');
      } else if (pc.connectionState === 'disconnected') {
        if (!this.isHost && this.activeMode === 'desktop' && this.targetId && !this.hasReceivedWebRtcVideo) {
          this.activateRelayFallback('ultra_low');
        }
        this.onConnectionStatusCallback?.('connecting', 'اتصال موقتاً ناپایدار شد، در حال بازیابی...');
      }
    };

    pc.oniceconnectionstatechange = () => {
      if (pc.iceConnectionState === 'failed') {
        try {
          pc.restartIce();
        } catch {
          // ignore
        }
        if (!this.isHost && this.activeMode === 'desktop' && this.targetId) {
          this.activateRelayFallback('ultra_low');
        }
      }
    };

    return pc;
  }

  private setupDataChannelEvents() {
    if (!this.dataChannel) return;
    this.dataChannel.bufferedAmountLowThreshold = 256 * 1024;
    this.dataChannel.onopen = () => {
      this.onConnectionStatusCallback?.('datachannel_open');
    };
    this.dataChannel.onmessage = (event) => {
      try {
        const parsed = JSON.parse(event.data);
        if (parsed.type === 'remote_input') {
          this.dispatchRemoteInput(parsed);
        }
        this.onDataMessageCallback?.(parsed);
      } catch {
        this.onDataMessageCallback?.(event.data);
      }
    };
  }

  private dispatchRemoteInput(msg: any) {
    if (msg && msg._seq != null) {
      const key = `${msg.senderId || ''}:${msg._seq}`;
      if (this.seenInputKeys.includes(key)) {
        return;
      }
      this.seenInputKeys.push(key);
      if (this.seenInputKeys.length > 200) {
        this.seenInputKeys.shift();
      }
    }
    // Wake up lightweight frame relay immediately when user clicks or types so UI feels snappy
    if (this.relayActive) {
      this.relayForceNextFrame = true;
    }
    const input = msg && typeof msg.event === 'object' && msg.event ? msg.event : msg;
    this.onRemoteInputCallback?.(input);
  }

  private async flushIceCandidatesQueue() {
    if (!this.peerConnection || !this.peerConnection.remoteDescription) return;
    while (this.iceCandidatesQueue.length > 0) {
      const candidate = this.iceCandidatesQueue.shift();
      if (candidate) {
        try {
          await this.peerConnection.addIceCandidate(new RTCIceCandidate(candidate));
        } catch (e) {
          console.warn('Error adding queued ICE candidate:', e);
        }
      }
    }
  }

  private async handleSignalingMessage(msg: any) {
    switch (msg.type) {
      case 'registered': {
        this.onConnectionStatusCallback?.('registered', msg);
        break;
      }

      case 'incoming_connection':
      case 'incoming_connection_request': {
        // Immediately acknowledge delivery back to signaling server before UI side-effects
        if (msg.requestId) {
          this.sendSignal({
            type: 'incoming_connection_ack',
            requestId: msg.requestId,
            fromId: msg.fromId || msg.senderId || msg.rawFromId
          });
          // Deduplicate retries of the exact same requestId
          if (this.seenIncomingRequestIds.includes(String(msg.requestId))) {
            break;
          }
          this.seenIncomingRequestIds.push(String(msg.requestId));
          if (this.seenIncomingRequestIds.length > 50) {
            this.seenIncomingRequestIds.shift();
          }
        }

        this.onIncomingRequestCallback?.({
          requestId: msg.requestId,
          fromId: msg.fromId || msg.senderId || msg.rawFromId,
          rawFromId: msg.rawFromId || msg.fromId,
          requesterName: msg.fromAlias || msg.requesterName || `Client (${msg.fromId || msg.senderId})`,
          requesterDevice: msg.fromDevice || msg.requesterDevice || 'Remote Client',
          mode: msg.mode || 'desktop',
          requiresPassword: !!msg.requiresPassword,
          unattendedAuthorized: !!msg.unattendedAuthorized,
          providedPassword: msg.providedPassword
        });
        break;
      }

      case 'connect_request_delivered': {
        this.onConnectionStatusCallback?.('request_delivered', msg);
        break;
      }

      case 'password_required': {
        this.onPasswordRequiredCallback?.({
          targetId: msg.targetId,
          alias: msg.alias,
          mode: msg.mode
        });
        break;
      }

      case 'connection_result': {
        if (msg.accepted) {
          this.targetId = normalizeDeskId(msg.hostId || this.targetId);
          this.activeMode = msg.mode || this.activeMode;
          this.hasReceivedWebRtcVideo = false;
          this.onConnectionStatusCallback?.('accepted', {
            permissions: msg.permissions,
            mode: msg.mode || 'desktop',
            hostIsTauri: !!msg.hostIsTauri,
            hostHasStream: !!msg.hostHasStream,
            hostCanShareScreen: msg.hostCanShareScreen !== false,
            hostPlatform: msg.hostPlatform || 'web'
          });
          await this.createOffer(msg.mode || 'desktop');

          // Auto-fallback watchdog: if WebRTC UDP is blocked or too slow on poor networks, switch seamlessly to lightweight WebP relay
          if ((msg.mode || 'desktop') === 'desktop' && msg.hostCanShareScreen !== false) {
            this.startWebRtcFallbackWatchdog();
          }
          // Sync initial quality preset to host immediately
          if (this.targetId) {
            this.sendSignal({
              type: 'stream_quality',
              targetId: this.targetId,
              preset: this.currentQuality
            });
            if (this.manualRelayMode) {
              this.sendSignal({
                type: 'relay_mode',
                targetId: this.targetId,
                enabled: true,
                preset: this.currentQuality
              });
            }
          }
        } else {
          this.onConnectionStatusCallback?.('rejected', msg.reason || 'درخواست اتصال توسط کاربر مقصد رد شد.');
        }
        break;
      }

      case 'connect_error': {
        this.onConnectionStatusCallback?.('error', msg.message);
        break;
      }

      case 'session_end':
      case 'viewer_disconnected': {
        this.stopRelayCapture();
        this.clearWebRtcFallbackWatchdog();
        if (this.peerConnection) {
          this.peerConnection.close();
          this.peerConnection = null;
        }
        if (this.dataChannel) {
          this.dataChannel.close();
          this.dataChannel = null;
        }
        this.onSessionEndCallback?.({
          senderId: msg.senderId || msg.viewerId,
          reason: msg.reason || 'disconnected'
        });
        break;
      }

      case 'agent_status': {
        this.onAgentStatusCallback?.({
          id: msg.id,
          active: !!msg.active
        });
        break;
      }

      case 'signal_offer': {
        const incomingSender = normalizeDeskId(msg.senderId);
        const peerChanged = this.targetId && this.targetId !== incomingSender;
        this.targetId = incomingSender;

        const needsFreshPc =
          !this.peerConnection ||
          peerChanged ||
          this.peerConnection.connectionState === 'closed' ||
          this.peerConnection.connectionState === 'failed' ||
          this.peerConnection.connectionState === 'disconnected';

        if (needsFreshPc) {
          if (this.peerConnection) {
            try {
              this.peerConnection.close();
            } catch {
              // ignore
            }
          }
          this.iceCandidatesQueue = [];
          this.peerConnection = this.createPeerConnection();
        }

        // Unified Plan CRITICAL ORDER: setRemoteDescription FIRST so transceivers from offer exist
        await this.peerConnection.setRemoteDescription(new RTCSessionDescription(msg.offer));
        await this.flushIceCandidatesQueue();

        // Bind localStream tracks directly onto matching offer transceivers (flips recvonly -> sendonly cleanly)
        if (this.localStream) {
          const transceivers = this.peerConnection.getTransceivers();
          for (const track of this.localStream.getTracks()) {
            const matching = transceivers.find(
              (t) =>
                (t.receiver?.track?.kind === track.kind || t.sender?.track?.kind === track.kind) &&
                t.direction !== 'stopped'
            );
            if (matching) {
              if (matching.direction === 'recvonly' || matching.direction === 'inactive') {
                matching.direction = 'sendonly';
              }
              if (typeof (matching.sender as any).setStreams === 'function') {
                (matching.sender as any).setStreams(this.localStream);
              }
              await matching.sender.replaceTrack(track);
            } else {
              this.peerConnection.addTrack(track, this.localStream);
            }
          }
        }

        const answer = await this.peerConnection.createAnswer();
        await this.peerConnection.setLocalDescription(answer);

        // Apply crisp-text / low-bandwidth encoding parameters immediately
        this.applyLocalStreamQuality(this.currentQuality).catch(() => {});

        this.sendSignal({
          type: 'signal_answer',
          targetId: this.targetId,
          answer
        });
        break;
      }

      case 'signal_answer': {
        if (this.peerConnection) {
          await this.peerConnection.setRemoteDescription(new RTCSessionDescription(msg.answer));
          await this.flushIceCandidatesQueue();
        }
        break;
      }

      case 'signal_ice': {
        if (msg.candidate) {
          if (this.peerConnection && this.peerConnection.remoteDescription && this.peerConnection.remoteDescription.type) {
            try {
              await this.peerConnection.addIceCandidate(new RTCIceCandidate(msg.candidate));
            } catch (e) {
              console.warn('Error adding ICE candidate:', e);
            }
          } else {
            this.iceCandidatesQueue.push(msg.candidate);
          }
        }
        break;
      }

      case 'remote_input': {
        this.dispatchRemoteInput(msg);
        this.onDataMessageCallback?.(msg);
        break;
      }

      case 'stream_quality': {
        if (msg.preset) {
          this.currentQuality = msg.preset as QualityPreset;
          this.onQualityChangeCallback?.(this.currentQuality);
          await this.applyLocalStreamQuality(this.currentQuality);
        }
        break;
      }

      case 'relay_mode': {
        if (msg.senderId) {
          const cleanSender = normalizeDeskId(msg.senderId);
          this.targetId = cleanSender;
          this.relayTargetId = cleanSender;
        }
        if (msg.preset) {
          this.currentQuality = msg.preset as QualityPreset;
          this.onQualityChangeCallback?.(this.currentQuality);
        }
        if (msg.enabled) {
          this.setTransportMode('relay');
          this.startRelayCapture();
        } else {
          this.stopRelayCapture();
          this.setTransportMode('webrtc');
        }
        break;
      }

      case 'screen_frame': {
        if (typeof msg.data === 'string' && msg.data.startsWith('data:image/')) {
          this.clearRelayRetryTimer();
          const now = Date.now();
          const byteSize = Number(msg.byteSize) || Math.round(msg.data.length * 0.75);
          this.relayFramesWindow.push({ time: now, bytes: byteSize });
          const cutoff = now - 3000;
          while (this.relayFramesWindow.length > 0 && this.relayFramesWindow[0].time < cutoff) {
            this.relayFramesWindow.shift();
          }
          this.relayLastWidth = Number(msg.w) || this.relayLastWidth;
          this.relayLastHeight = Number(msg.h) || this.relayLastHeight;
          this.relayLastFormat = String(msg.format || 'WEBP').toUpperCase();
          if (this.transportMode !== 'relay') {
            this.setTransportMode('relay');
          }
          this.onConnectionStatusCallback?.('connected');
          this.onRelayFrameCallback?.({
            dataUrl: msg.data,
            width: this.relayLastWidth,
            height: this.relayLastHeight,
            byteSize,
            format: this.relayLastFormat,
            seq: Number(msg.seq) || 0,
            ts: Number(msg.ts) || now
          });
          // Send immediate lightweight ACK so host adapts frame rate smoothly to real link speed
          const sender = normalizeDeskId(msg.senderId || this.targetId || '');
          if (sender) {
            this.sendSignal({
              type: 'screen_frame_ack',
              targetId: sender,
              seq: msg.seq,
              ts: msg.ts
            });
          }
        }
        break;
      }

      case 'screen_frame_ack': {
        this.relayInFlight = false;
        if (typeof msg.ts === 'number') {
          this.relayLastRttMs = Math.max(1, Math.min(5000, Date.now() - msg.ts));
        }
        break;
      }

      case 'clipboard_sync':
      case 'file_list_request':
      case 'file_list_response':
      case 'file_download_request':
      case 'file_meta':
      case 'file_chunk':
      case 'file_complete':
      case 'file_cancel':
      case 'terminal_exec':
      case 'terminal_output':
      case 'whiteboard_draw':
      case 'chat_message':
      case 'permissions_update':
      case 'session_control': {
        this.onDataMessageCallback?.(msg);
        break;
      }
    }
  }

  public async connectToHost(
    targetId: string,
    password?: string,
    mode: 'desktop' | 'file' | 'terminal' = 'desktop',
    manualApproval?: boolean
  ) {
    this.targetId = normalizeDeskId(targetId);
    this.isHost = false;
    this.activeMode = mode;

    this.sendSignal({
      type: 'connect_request',
      fromId: this.localId,
      toId: this.targetId,
      targetId: this.targetId,
      mode,
      requesterName: localStorage.getItem('mehdesk_alias') || `Client (${this.localId})`,
      requesterDevice: isTauriRuntime()
        ? 'MehDesk Desktop App'
        : /Mobi|Android|iPhone/i.test(navigator.userAgent)
        ? 'Mobile Web'
        : 'Desktop Browser',
      providedPassword: password,
      manualApproval: !!manualApproval
    });
  }

  public respondToRequest(
    requesterId: string,
    accepted: boolean,
    permissions?: any,
    mode: 'desktop' | 'file' | 'terminal' = 'desktop',
    reason?: string,
    hostMeta?: { hostHasStream?: boolean; hostCanShareScreen?: boolean; hostPlatform?: string }
  ) {
    const cleanRequester = normalizeDeskId(requesterId);
    if (accepted) {
      this.targetId = cleanRequester;
    }
    this.sendSignal({
      type: 'connect_response',
      hostId: this.localId,
      toId: cleanRequester,
      targetId: cleanRequester,
      accepted,
      permissions,
      mode,
      reason,
      hostHasStream: hostMeta?.hostHasStream ?? !!this.localStream,
      hostCanShareScreen: hostMeta?.hostCanShareScreen ?? true,
      hostPlatform: hostMeta?.hostPlatform || (isTauriRuntime() ? 'tauri' : 'web')
    });
  }

  public async setLocalStream(stream: MediaStream | null) {
    this.localStream = stream;
    this.isHost = !!stream;

    if (!stream) {
      this.stopRelayCapture();
    }

    if (stream) {
      // Prioritize text sharpness from frame 1 (like AnyDesk DeskRT)
      const profile = getQualityProfile(this.currentQuality);
      stream.getVideoTracks().forEach((track) => {
        try {
          if ('contentHint' in track) {
            (track as any).contentHint = profile.contentHint;
          }
        } catch {
          // ignore
        }
      });
    }

    if (this.peerConnection && stream) {
      const transceivers = this.peerConnection.getTransceivers();
      for (const track of stream.getTracks()) {
        const matching = transceivers.find(
          (t) =>
            (t.receiver?.track?.kind === track.kind || t.sender?.track?.kind === track.kind) &&
            t.direction !== 'stopped'
        );
        if (matching) {
          if (matching.direction === 'recvonly' || matching.direction === 'inactive') {
            matching.direction = 'sendonly';
          }
          if (typeof (matching.sender as any).setStreams === 'function') {
            (matching.sender as any).setStreams(stream);
          }
          await matching.sender.replaceTrack(track);
        } else {
          this.peerConnection.addTrack(track, stream);
        }
      }

      await this.applyLocalStreamQuality(this.currentQuality);

      if (this.targetId && this.peerConnection.signalingState === 'stable') {
        try {
          const offer = await this.peerConnection.createOffer();
          await this.peerConnection.setLocalDescription(offer);
          this.sendSignal({
            type: 'signal_offer',
            targetId: this.targetId,
            offer
          });
        } catch (err) {
          console.warn('[WebRTC] Renegotiation offer failed:', err);
        }
      }
    }

    // If relay mode was already requested before stream started, begin streaming lightweight frames now
    if (stream && this.relayActive) {
      this.startRelayCapture();
    }

    await this.sendRegistration();
  }

  // Real WebRTC encoder tuning: bitrate cap, FPS cap, text contentHint, maintain-resolution
  public async applyLocalStreamQuality(preset: QualityPreset) {
    this.currentQuality = preset;
    const profile = getQualityProfile(preset);

    if (this.localStream) {
      this.localStream.getVideoTracks().forEach((track) => {
        try {
          if ('contentHint' in track) {
            (track as any).contentHint = profile.contentHint;
          }
        } catch {
          // ignore
        }
      });
    }

    if (this.peerConnection) {
      const senders = this.peerConnection.getSenders();
      for (const sender of senders) {
        if (sender.track && sender.track.kind === 'video') {
          try {
            const params = sender.getParameters();
            if (!params.encodings || params.encodings.length === 0) {
              params.encodings = [{}];
            }
            params.encodings[0].maxBitrate = profile.maxBitrate;
            params.encodings[0].maxFramerate = profile.maxFramerate;
            params.encodings[0].scaleResolutionDownBy = profile.scaleResolutionDownBy;
            // CRITICAL for readable UI/text on low bandwidth: keep resolution crisp, drop FPS instead of blurring text
            (params as any).degradationPreference = 'maintain-resolution';
            await sender.setParameters(params);
          } catch {
            try {
              const params = sender.getParameters();
              if (!params.encodings || params.encodings.length === 0) {
                params.encodings = [{}];
              }
              params.encodings[0].maxBitrate = profile.maxBitrate;
              params.encodings[0].maxFramerate = profile.maxFramerate;
              await sender.setParameters(params);
            } catch {
              // ignore
            }
          }
        }
      }
    }

    if (this.relayActive) {
      this.relayForceNextFrame = true;
    }
  }

  public requestStreamQuality(preset: QualityPreset) {
    this.currentQuality = preset;
    if (this.targetId) {
      this.sendSignal({
        type: 'stream_quality',
        targetId: this.targetId,
        preset
      });
    }
  }

  /**
   * Called by RemoteViewer ONLY when the WebRTC <video> element actually decodes and renders
   * real non-zero video pixels (videoWidth > 0 && videoHeight > 0).
   */
  public notifyWebRtcVideoFrameRendered() {
    this.hasReceivedWebRtcVideo = true;
    this.clearWebRtcFallbackWatchdog();
  }

  public requestRelayMode(enabled: boolean, preset?: QualityPreset) {
    this.manualRelayMode = enabled;
    if (preset) {
      this.currentQuality = preset;
    }
    this.setTransportMode(enabled ? 'relay' : 'webrtc');
    if (enabled) {
      this.clearWebRtcFallbackWatchdog();
      this.scheduleRelayRetry();
    } else {
      this.clearRelayRetryTimer();
    }
    if (this.targetId) {
      this.sendSignal({
        type: 'relay_mode',
        targetId: this.targetId,
        enabled,
        preset: this.currentQuality
      });
    }
  }

  private activateRelayFallback(preset: QualityPreset = 'ultra_low') {
    if (!this.targetId) return;
    this.clearWebRtcFallbackWatchdog();
    this.setTransportMode('relay');
    this.sendSignal({
      type: 'relay_mode',
      targetId: this.targetId,
      enabled: true,
      preset
    });
    this.scheduleRelayRetry(preset);
  }

  private scheduleRelayRetry(preset?: QualityPreset) {
    this.clearRelayRetryTimer();
    this.relayRetryTimer = setTimeout(() => {
      if (this.destroyed || this.isHost || this.transportMode !== 'relay' || !this.targetId) return;
      if (this.relayFramesWindow.length === 0) {
        this.sendSignal({
          type: 'relay_mode',
          targetId: this.targetId,
          enabled: true,
          preset: preset || this.currentQuality
        });
      }
    }, 2500);
  }

  private clearRelayRetryTimer() {
    if (this.relayRetryTimer) {
      clearTimeout(this.relayRetryTimer);
      this.relayRetryTimer = null;
    }
  }

  private setTransportMode(mode: 'webrtc' | 'relay') {
    if (mode === 'webrtc') {
      this.clearRelayRetryTimer();
    }
    if (this.transportMode !== mode) {
      this.transportMode = mode;
      this.onTransportModeCallback?.(mode);
    }
  }

  private async hasDecodedWebRtcVideoFrames(): Promise<boolean> {
    if (this.hasReceivedWebRtcVideo) return true;
    if (!this.peerConnection || typeof this.peerConnection.getStats !== 'function') return false;
    try {
      const report = await this.peerConnection.getStats();
      let decoded = false;
      report.forEach((stat: any) => {
        if (stat.type === 'inbound-rtp' && (stat.kind === 'video' || stat.mediaType === 'video')) {
          if ((stat.framesDecoded && stat.framesDecoded > 0) || (stat.bytesReceived && stat.bytesReceived > 4096)) {
            decoded = true;
          }
        }
      });
      if (decoded) {
        this.hasReceivedWebRtcVideo = true;
      }
      return decoded;
    } catch {
      return false;
    }
  }

  private startWebRtcFallbackWatchdog() {
    this.clearWebRtcFallbackWatchdog();
    this.webrtcWatchdogStartedAt = Date.now();

    const check = async () => {
      if (this.destroyed || this.isHost || this.activeMode !== 'desktop') {
        this.clearWebRtcFallbackWatchdog();
        return;
      }
      if (this.transportMode === 'relay') {
        this.clearWebRtcFallbackWatchdog();
        return;
      }
      if (await this.hasDecodedWebRtcVideoFrames()) {
        this.clearWebRtcFallbackWatchdog();
        return;
      }

      const elapsed = Date.now() - this.webrtcWatchdogStartedAt;
      const pcFailed =
        this.peerConnection &&
        (this.peerConnection.iceConnectionState === 'failed' ||
          this.peerConnection.connectionState === 'failed');

      if ((pcFailed || elapsed >= 3000) && this.targetId) {
        const fallbackPreset: QualityPreset =
          this.currentQuality === 'best' || this.currentQuality === 'balanced'
            ? 'speed'
            : this.currentQuality;
        console.info(
          `[WebRTC] No decoded P2P video frames after ${elapsed}ms (failed=${!!pcFailed}) — engaging automatic ultra-light WebP relay over WSS.`
        );
        this.activateRelayFallback(fallbackPreset);
      }
    };

    this.webrtcFallbackTimer = setInterval(() => {
      void check();
    }, 600);
  }

  private clearWebRtcFallbackWatchdog() {
    if (this.webrtcFallbackTimer) {
      clearInterval(this.webrtcFallbackTimer);
      this.webrtcFallbackTimer = null;
    }
  }

  private checkWebpSupport(): boolean {
    if (this.relayWebpSupported !== null) return this.relayWebpSupported;
    try {
      const c = document.createElement('canvas');
      c.width = 4;
      c.height = 4;
      this.relayWebpSupported = c.toDataURL('image/webp', 0.5).startsWith('data:image/webp');
    } catch {
      this.relayWebpSupported = false;
    }
    return this.relayWebpSupported;
  }

  private startRelayCapture() {
    this.relayActive = true;
    if (this.targetId) {
      this.relayTargetId = this.targetId;
    }
    this.relayInFlight = false;
    this.relayCapturing = false;
    this.relayPrevSample = null;
    this.relayForceNextFrame = true;

    if (!this.localStream) return;

    if (typeof document !== 'undefined') {
      if (!this.relayVideoEl) {
        const v = document.createElement('video');
        v.muted = true;
        v.playsInline = true;
        v.autoplay = true;
        // Attach invisibly to DOM so Chrome/Edge does not throttle frame decoding when tab is backgrounded
        v.style.position = 'fixed';
        v.style.left = '-9999px';
        v.style.top = '-9999px';
        v.style.width = '2px';
        v.style.height = '2px';
        v.style.opacity = '0.001';
        v.style.pointerEvents = 'none';
        v.style.zIndex = '-1';
        v.onloadeddata = () => {
          this.relayForceNextFrame = true;
        };
        if (document.body) {
          document.body.appendChild(v);
        }
        this.relayVideoEl = v;
      }
      if (this.relayVideoEl.srcObject !== this.localStream) {
        this.relayVideoEl.srcObject = this.localStream;
        this.relayVideoEl.play().catch(() => {});
      }

      if (!this.relayCanvas) {
        this.relayCanvas = document.createElement('canvas');
      }
      if (!this.relayDiffCanvas) {
        this.relayDiffCanvas = document.createElement('canvas');
        this.relayDiffCanvas.width = 32;
        this.relayDiffCanvas.height = 18;
      }
    }

    if (this.relayTimer) {
      clearTimeout(this.relayTimer);
      this.relayTimer = null;
    }

    const tick = async () => {
      const destId = this.relayTargetId || this.targetId;
      if (!this.relayActive || this.destroyed || !this.localStream || !destId) return;
      const profile = getQualityProfile(this.currentQuality);
      try {
        await this.captureAndSendRelayFrame(profile, destId);
      } catch {
        // never let a single frame error halt relay streaming
      }
      if (!this.relayActive || this.destroyed) return;
      const nextDelay = this.relayForceNextFrame ? 40 : profile.relayMinIntervalMs;
      this.relayTimer = setTimeout(tick, nextDelay);
    };

    this.relayTimer = setTimeout(tick, 20);
  }

  private stopRelayCapture() {
    this.relayActive = false;
    this.relayTargetId = null;
    this.relayInFlight = false;
    this.relayCapturing = false;
    this.relayPrevSample = null;
    if (this.relayTimer) {
      clearTimeout(this.relayTimer);
      this.relayTimer = null;
    }
    if (this.relayVideoEl) {
      try {
        this.relayVideoEl.pause();
        this.relayVideoEl.srcObject = null;
        if (this.relayVideoEl.parentNode) {
          this.relayVideoEl.parentNode.removeChild(this.relayVideoEl);
        }
      } catch {
        // ignore
      }
      this.relayVideoEl = null;
    }
  }

  private async captureAndSendRelayFrame(profile: StreamQualityProfile, destTargetId: string) {
    if (this.relayCapturing) return;
    const video = this.relayVideoEl;
    const canvas = this.relayCanvas;
    const diffCanvas = this.relayDiffCanvas;
    if (!canvas || !diffCanvas || !destTargetId) return;

    const now = Date.now();
    // Respect TCP/WS backpressure and viewer ACK so slow links never lag behind
    if (this.ws && this.ws.bufferedAmount > 192 * 1024) return;
    if (this.relayInFlight && now - this.relayLastSentAt < 900) return;

    this.relayCapturing = true;
    let grabbedBitmap: ImageBitmap | null = null;
    try {
      let frameSource: CanvasImageSource | null = null;
      let srcW = 0;
      let srcH = 0;

      if (video && video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
        frameSource = video;
        srcW = video.videoWidth;
        srcH = video.videoHeight;
      } else if (this.localStream && typeof (globalThis as any).ImageCapture === 'function') {
        // Background-tab fallback: grab real frame directly from the live video track
        const videoTrack = this.localStream.getVideoTracks()[0];
        if (videoTrack && videoTrack.readyState === 'live') {
          try {
            const ic = new (globalThis as any).ImageCapture(videoTrack);
            grabbedBitmap = await ic.grabFrame();
            if (grabbedBitmap && grabbedBitmap.width > 0 && grabbedBitmap.height > 0) {
              frameSource = grabbedBitmap;
              srcW = grabbedBitmap.width;
              srcH = grabbedBitmap.height;
            }
          } catch {
            // video element will become ready on next tick
          }
        }
      }

      if (!frameSource || srcW === 0 || srcH === 0) return;

      // Fast 32x18 frame-diff check: if screen hasn't changed, send 0 bytes (like AnyDesk idle suppression)
      const diffCtx = diffCanvas.getContext('2d', { willReadFrequently: true });
      let changed = this.relayForceNextFrame || !this.relayPrevSample || now - this.relayLastSentAt > 3500;
      if (diffCtx) {
        diffCtx.drawImage(frameSource, 0, 0, 32, 18);
        const sample = diffCtx.getImageData(0, 0, 32, 18).data;
        if (!changed && this.relayPrevSample) {
          let diffSum = 0;
          for (let i = 0; i < sample.length; i += 4) {
            diffSum +=
              Math.abs(sample[i] - this.relayPrevSample[i]) +
              Math.abs(sample[i + 1] - this.relayPrevSample[i + 1]) +
              Math.abs(sample[i + 2] - this.relayPrevSample[i + 2]);
          }
          const avgDiff = diffSum / (32 * 18 * 3);
          if (avgDiff > 1.35) {
            changed = true;
          }
        }
        if (changed) {
          this.relayPrevSample = new Uint8ClampedArray(sample);
        }
      }

      if (!changed) return;

      // Scale smartly to keep text sharp while drastically cutting byte size
      const scale = srcW > profile.relayMaxWidth ? profile.relayMaxWidth / srcW : 1;
      const outW = Math.max(320, Math.round((srcW * scale) / 2) * 2);
      const outH = Math.max(180, Math.round((srcH * scale) / 2) * 2);

      if (canvas.width !== outW || canvas.height !== outH) {
        canvas.width = outW;
        canvas.height = outH;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(frameSource, 0, 0, outW, outH);

      const useWebp = this.checkWebpSupport();
      const mime = useWebp ? 'image/webp' : 'image/jpeg';
      const dataUrl = canvas.toDataURL(mime, profile.relayQuality);
      const byteSize = Math.round(dataUrl.length * 0.75);

      this.relaySeq += 1;
      this.relayInFlight = true;
      this.relayLastSentAt = now;
      this.relayForceNextFrame = false;

      this.sendSignal({
        type: 'screen_frame',
        targetId: destTargetId,
        seq: this.relaySeq,
        ts: now,
        w: outW,
        h: outH,
        format: useWebp ? 'WEBP' : 'JPEG',
        byteSize,
        data: dataUrl
      });
    } finally {
      if (grabbedBitmap && typeof grabbedBitmap.close === 'function') {
        try {
          grabbedBitmap.close();
        } catch {
          // ignore
        }
      }
      this.relayCapturing = false;
    }
  }

  private async createOffer(mode: 'desktop' | 'file' | 'terminal' = 'desktop') {
    if (this.peerConnection) {
      try {
        this.peerConnection.close();
      } catch {
        // ignore
      }
    }
    this.iceCandidatesQueue = [];
    this.peerConnection = this.createPeerConnection();

    if (mode === 'desktop') {
      try {
        this.peerConnection.addTransceiver('video', { direction: 'recvonly' });
        this.peerConnection.addTransceiver('audio', { direction: 'recvonly' });
      } catch (e) {
        console.warn('Transceiver setup fallback:', e);
      }
    }

    this.dataChannel = this.peerConnection.createDataChannel('mehdesk_data', { ordered: true });
    this.setupDataChannelEvents();

    const offer = await this.peerConnection.createOffer({
      offerToReceiveVideo: mode === 'desktop',
      offerToReceiveAudio: mode === 'desktop'
    });
    await this.peerConnection.setLocalDescription(offer);

    this.sendSignal({
      type: 'signal_offer',
      targetId: this.targetId,
      offer
    });
  }

  // Unified P2P DataChannel with automatic WebSocket signaling fallback
  public sendPeerMessage(payload: Record<string, any>, targetOverride?: string): boolean {
    const dest = normalizeDeskId(targetOverride || this.targetId || '');
    const packet = { ...payload, senderId: this.localId, targetId: dest };

    if (this.dataChannel && this.dataChannel.readyState === 'open' && (!targetOverride || dest === this.targetId)) {
      try {
        this.dataChannel.send(JSON.stringify(packet));
        return true;
      } catch {
        // fallback to WS below
      }
    }

    if (dest && this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.sendSignal(packet);
      return true;
    }
    return false;
  }

  // Wait for DataChannel buffer drain when streaming large files
  public async sendPeerMessageWithBackpressure(payload: Record<string, any>, targetOverride?: string): Promise<boolean> {
    if (this.dataChannel && this.dataChannel.readyState === 'open' && (!targetOverride || normalizeDeskId(targetOverride) === this.targetId)) {
      const MAX_BUFFER = 512 * 1024;
      if (this.dataChannel.bufferedAmount > MAX_BUFFER) {
        await new Promise<void>((resolve) => {
          const dc = this.dataChannel;
          if (!dc || dc.readyState !== 'open') {
            resolve();
            return;
          }
          const onLow = () => {
            dc.removeEventListener('bufferedamountlow', onLow);
            resolve();
          };
          dc.addEventListener('bufferedamountlow', onLow);
          setTimeout(() => {
            dc.removeEventListener('bufferedamountlow', onLow);
            resolve();
          }, 500);
        });
      }
    }
    return this.sendPeerMessage(payload, targetOverride);
  }

  public sendInputEvent(eventData: any) {
    const seq = ++this.inputSeq;
    const envelope = {
      type: 'remote_input',
      _seq: seq,
      senderId: this.localId,
      event: eventData
    };
    if (this.dataChannel && this.dataChannel.readyState === 'open') {
      try {
        this.dataChannel.send(JSON.stringify(envelope));
      } catch {
        // ignore
      }
    }
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.targetId) {
      this.sendSignal({
        targetId: this.targetId,
        ...envelope
      });
    }
  }

  public async getRealStats(): Promise<RealSessionStats | null> {
    if (this.transportMode === 'relay') {
      const now = Date.now();
      const cutoff = now - 3000;
      const recent = this.relayFramesWindow.filter((f) => f.time >= cutoff);
      const totalBytes = recent.reduce((acc, f) => acc + f.bytes, 0);
      const spanSec = recent.length > 1 ? Math.max(0.5, (now - recent[0].time) / 1000) : 1;
      const fps = Math.round(recent.length / spanSec);
      const bitrateKbps = Math.round((totalBytes * 8) / spanSec / 1000);
      return {
        fps,
        latencyMs: this.relayLastRttMs,
        bitrateKbps,
        packetLoss: 0,
        codec: `${this.relayLastFormat}-LIGHT`,
        resolution: this.relayLastWidth > 0 && this.relayLastHeight > 0 ? `${this.relayLastWidth}x${this.relayLastHeight}` : '-'
      };
    }

    if (!this.peerConnection) return null;
    try {
      const report = await this.peerConnection.getStats();
      let fps = 0;
      let width = 0;
      let height = 0;
      let packetsLost = 0;
      let bytesReceived = 0;
      let rttMs = 0;
      let codecName = 'WebRTC VP8/H264';

      report.forEach((stat: any) => {
        if (stat.type === 'inbound-rtp' && stat.kind === 'video') {
          fps = Math.round(stat.framesPerSecond || 0);
          width = stat.frameWidth || 0;
          height = stat.frameHeight || 0;
          packetsLost = stat.packetsLost || 0;
          bytesReceived = stat.bytesReceived || 0;
        }
        if (stat.type === 'candidate-pair' && stat.state === 'succeeded' && stat.currentRoundTripTime) {
          rttMs = Math.round(stat.currentRoundTripTime * 1000);
        }
        if (stat.type === 'codec' && stat.mimeType && stat.mimeType.startsWith('video/')) {
          codecName = stat.mimeType.replace('video/', '').toUpperCase();
        }
      });

      const now = Date.now();
      let bitrateKbps = 0;
      if (this.prevStatsTimestamp > 0 && bytesReceived >= this.prevBytesReceived) {
        const dt = (now - this.prevStatsTimestamp) / 1000;
        if (dt > 0) {
          bitrateKbps = Math.round(((bytesReceived - this.prevBytesReceived) * 8) / dt / 1000);
        }
      }
      this.prevBytesReceived = bytesReceived;
      this.prevStatsTimestamp = now;

      return {
        fps,
        latencyMs: rttMs,
        bitrateKbps,
        packetLoss: packetsLost,
        codec: codecName,
        resolution: width > 0 && height > 0 ? `${width}x${height}` : '-'
      };
    } catch {
      return null;
    }
  }

  public onAgentStatus(cb: (status: { id: string; active: boolean }) => void) {
    this.onAgentStatusCallback = cb;
  }

  public queryAgentStatus(targetHostId?: string) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify({
          type: 'agent_status_query',
          id: normalizeDeskId(targetHostId || this.localId)
        })
      );
    }
  }

  public sendSignal(data: any) {
    const packet = { senderId: this.localId, ...data };
    if (this.ws && this.ws.readyState === WebSocket.OPEN && (this.hasSentRegister || data.type === 'register')) {
      this.ws.send(JSON.stringify(packet));
    } else {
      this.pendingSignalsQueue.push(packet);
    }
  }

  public onRemoteStream(cb: (stream: MediaStream) => void) {
    this.onRemoteStreamCallback = cb;
  }

  public onRelayFrame(cb: (frame: RelayFrameData) => void) {
    this.onRelayFrameCallback = cb;
  }

  public onTransportModeChange(cb: (mode: 'webrtc' | 'relay') => void) {
    this.onTransportModeCallback = cb;
  }

  public onQualityChange(cb: (preset: QualityPreset) => void) {
    this.onQualityChangeCallback = cb;
  }

  public onDataMessage(cb: (data: any) => void) {
    this.onDataMessageCallback = cb;
  }

  public onRemoteInput(cb: (input: any) => void) {
    this.onRemoteInputCallback = cb;
  }

  public onConnectionStatus(cb: (status: string, details?: any) => void) {
    this.onConnectionStatusCallback = cb;
  }

  public onIncomingRequest(cb: (request: any) => void) {
    this.onIncomingRequestCallback = cb;
  }

  public onPasswordRequired(cb: (info: { targetId: string; alias?: string; mode?: string }) => void) {
    this.onPasswordRequiredCallback = cb;
  }

  public onSessionEnd(cb: (info: { senderId?: string; reason?: string }) => void) {
    this.onSessionEndCallback = cb;
  }

  public endSession(notifyPeer: boolean = true) {
    this.stopRelayCapture();
    this.clearWebRtcFallbackWatchdog();
    this.clearRelayRetryTimer();
    this.manualRelayMode = false;
    this.hasReceivedWebRtcVideo = false;
    this.relayFramesWindow = [];
    this.setTransportMode('webrtc');

    if (notifyPeer && this.targetId) {
      this.sendSignal({
        type: 'session_end',
        targetId: this.targetId,
        reason: 'user_disconnected'
      });
    }
    if (this.peerConnection) {
      this.peerConnection.close();
      this.peerConnection = null;
    }
    if (this.dataChannel) {
      this.dataChannel.close();
      this.dataChannel = null;
    }
    this.remoteMediaStream = null;
    this.targetId = null;
    this.iceCandidatesQueue = [];
  }

  public disconnect() {
    this.destroyed = true;
    this.unbindLifecycleListeners();
    this.endSession(true);
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.onclose = null;
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
  }
}
