import React, { useEffect, useState } from 'react';
import { 
  Radio, 
  ShieldCheck, 
  Check, 
  X, 
  Monitor, 
  Smartphone, 
  Lock, 
  Eye, 
  Sliders,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import { SessionPermissions } from '../types';
import { DeskIdDisplay } from './DeskIdDisplay';

export interface IncomingRequestData {
  requestId?: string;
  fromId: string;
  rawFromId?: string;
  requesterName: string;
  requesterDevice: string;
  mode?: 'desktop' | 'file' | 'terminal';
  requiresPassword?: boolean;
  unattendedAuthorized?: boolean;
  providedPassword?: string;
}

interface IncomingConnectionDialogProps {
  request: IncomingRequestData | null;
  onAccept: (customPermissions?: SessionPermissions) => void | Promise<void>;
  onReject: () => void;
  isRtl: boolean;
  defaultPermissions: SessionPermissions;
}

export const IncomingConnectionDialog: React.FC<IncomingConnectionDialogProps> = ({
  request,
  onAccept,
  onReject,
  isRtl,
  defaultPermissions
}) => {
  const [permissions, setPermissions] = useState<SessionPermissions>(defaultPermissions);
  const [isAccepting, setIsAccepting] = useState(false);
  const [countdown, setCountdown] = useState(45);

  const requestKey = request ? `${request.requestId || ''}:${request.fromId}:${request.mode || 'desktop'}` : '';

  useEffect(() => {
    setPermissions(defaultPermissions);
    setIsAccepting(false);
    setCountdown(45);
  }, [requestKey, defaultPermissions]);

  useEffect(() => {
    if (!request || isAccepting) return;
    const interval = setInterval(() => {
      setCountdown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);

    return () => clearInterval(interval);
  }, [requestKey, isAccepting]);

  useEffect(() => {
    if (request && !isAccepting && countdown === 0) {
      onReject();
    }
  }, [countdown, request, isAccepting, onReject]);

  if (!request) return null;

  const togglePermission = (key: keyof SessionPermissions) => {
    setPermissions((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleAcceptClick = () => {
    setIsAccepting(true);
    onAccept(permissions);
  };

  const supportsScreenShare =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices && typeof navigator.mediaDevices.getDisplayMedia === 'function');

  const modeLabel =
    request.mode === 'file'
      ? isRtl
        ? 'درخواست انتقال فایل'
        : 'File Transfer Request'
      : request.mode === 'terminal'
      ? isRtl
        ? 'درخواست ترمینال ریموت'
        : 'Remote Terminal Request'
      : isRtl
      ? 'درخواست کنترل دسکتاپ'
      : 'Remote Desktop Request';

  return (
    <div className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-200">
      <div className="bg-[#151824] border-2 border-red-500/80 rounded-3xl max-w-lg w-full shadow-2xl overflow-hidden relative text-slate-100 flex flex-col">
        {/* Animated Top Pulse Bar */}
        <div className="h-1.5 bg-gradient-to-r from-red-600 via-rose-500 to-amber-500 w-full animate-pulse" />

        <div className="p-6 sm:p-8 space-y-6">
          {/* Header & Icon */}
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 rounded-2xl bg-red-500/20 border border-red-500/40 text-red-500 flex items-center justify-center shadow-lg shadow-red-500/10 shrink-0">
                <Radio className="w-7 h-7 animate-pulse" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-red-500/20 text-red-400 border border-red-500/30">
                    {modeLabel}
                  </span>
                  <span className="text-[11px] font-mono text-slate-400">
                    {isAccepting ? (isRtl ? 'در حال تایید...' : 'Accepting...') : `${countdown}s`}
                  </span>
                </div>
                <h3 className="text-lg font-bold text-white mt-1">
                  {request.requesterName}
                </h3>
              </div>
            </div>

            <button
              onClick={onReject}
              className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Caller Details Box */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400">{isRtl ? 'شناسه ریموت درخواست‌کننده:' : 'Requester Remote ID:'}</span>
              <DeskIdDisplay id={request.rawFromId || request.fromId} className="text-red-400 font-bold tracking-wider" />
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400">{isRtl ? 'نوع دستگاه:' : 'Device Type:'}</span>
              <span className="text-slate-200 font-medium flex items-center gap-1.5">
                {request.requesterDevice.includes('Mobile') ? (
                  <Smartphone className="w-3.5 h-3.5 text-blue-400" />
                ) : (
                  <Monitor className="w-3.5 h-3.5 text-emerald-400" />
                )}
                {request.requesterDevice}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400">{isRtl ? 'پروتکل امنیتی:' : 'Security Protocol:'}</span>
              <span className="text-emerald-400 font-mono">TLS / WebRTC Direct P2P</span>
            </div>
          </div>

          {!supportsScreenShare && (!request.mode || request.mode === 'desktop') && (
            <div className="bg-amber-950/50 border border-amber-500/40 rounded-xl p-3 text-[11px] text-amber-200 leading-relaxed">
              {isRtl
                ? 'توجه (مرورگر موبایل): مرورگرهای موبایل اجازه اشتراک کامل صفحه سیستم‌عامل را نمی‌دهند. با تایید اتصال، دسترسی انتقال فایل، چت، کلیپ‌بورد و امکان اشتراک دوربین زنده گوشی برای کامپیوتر مقابل فعال می‌شود.'
                : 'Note (Mobile Browser): Mobile web browsers restrict OS screen capture. Accepting activates File Transfer, Chat, Clipboard, and optional Live Camera streaming.'}
            </div>
          )}

          {/* Permissions Controls - Directly Visible */}
          <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-200 flex items-center gap-2">
                <Sliders className="w-4 h-4 text-amber-400" />
                {isRtl ? 'دسترسی‌های اعطایی به کاربر ریموت:' : 'Granted Remote Permissions:'}
              </span>
              <span className="text-[11px] text-slate-400">
                {isRtl ? 'می‌توانید هر مورد را تغییر دهید' : 'Toggle as needed'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              <label className="flex items-center gap-3 p-2.5 rounded-xl bg-slate-800/80 hover:bg-slate-800 border border-slate-700/60 cursor-pointer transition-colors">
                <input
                  type="checkbox"
                  checked={permissions.allowMouseKeyboard}
                  onChange={() => togglePermission('allowMouseKeyboard')}
                  className="w-4 h-4 rounded accent-red-600 cursor-pointer"
                />
                <div className="flex flex-col">
                  <span className="text-xs font-semibold text-slate-100">
                    {isRtl ? 'کنترل ماوس و کیبورد' : 'Mouse & Keyboard'}
                  </span>
                  <span className="text-[10px] text-slate-400">
                    {isRtl ? 'کلیک، تایپ و اسکرول' : 'Clicks, typing & scroll'}
                  </span>
                </div>
              </label>

              <label className="flex items-center gap-3 p-2.5 rounded-xl bg-slate-800/80 hover:bg-slate-800 border border-slate-700/60 cursor-pointer transition-colors">
                <input
                  type="checkbox"
                  checked={permissions.allowClipboard}
                  onChange={() => togglePermission('allowClipboard')}
                  className="w-4 h-4 rounded accent-red-600 cursor-pointer"
                />
                <div className="flex flex-col">
                  <span className="text-xs font-semibold text-slate-100">
                    {isRtl ? 'اشتراک کلیپ‌بورد' : 'Clipboard Sync'}
                  </span>
                  <span className="text-[10px] text-slate-400">
                    {isRtl ? 'کپی و پیست دوطرفه' : 'Copy & paste text'}
                  </span>
                </div>
              </label>

              <label className="flex items-center gap-3 p-2.5 rounded-xl bg-slate-800/80 hover:bg-slate-800 border border-slate-700/60 cursor-pointer transition-colors">
                <input
                  type="checkbox"
                  checked={permissions.allowFileTransfer}
                  onChange={() => togglePermission('allowFileTransfer')}
                  className="w-4 h-4 rounded accent-red-600 cursor-pointer"
                />
                <div className="flex flex-col">
                  <span className="text-xs font-semibold text-slate-100">
                    {isRtl ? 'انتقال فایل' : 'File Transfer'}
                  </span>
                  <span className="text-[10px] text-slate-400">
                    {isRtl ? 'ارسال و دریافت پوشه/فایل' : 'Upload & download files'}
                  </span>
                </div>
              </label>

              <label className="flex items-center gap-3 p-2.5 rounded-xl bg-slate-800/80 hover:bg-slate-800 border border-slate-700/60 cursor-pointer transition-colors">
                <input
                  type="checkbox"
                  checked={permissions.allowAudio}
                  onChange={() => togglePermission('allowAudio')}
                  className="w-4 h-4 rounded accent-red-600 cursor-pointer"
                />
                <div className="flex flex-col">
                  <span className="text-xs font-semibold text-slate-100">
                    {isRtl ? 'انتقال صدا (Audio)' : 'Sound Streaming'}
                  </span>
                  <span className="text-[10px] text-slate-400">
                    {isRtl ? 'پخش صدای سیستم میزبان' : 'Stream host audio'}
                  </span>
                </div>
              </label>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-3 pt-2">
            <button
              onClick={onReject}
              className="flex-1 py-3 rounded-2xl bg-slate-800 hover:bg-rose-950/60 text-slate-300 hover:text-rose-300 border border-slate-700 hover:border-rose-500/50 text-xs font-bold transition-all flex items-center justify-center gap-2"
            >
              <X className="w-4 h-4 text-rose-500" />
              <span>{isRtl ? 'رد درخواست (Reject)' : 'Reject'}</span>
            </button>

            <button
              onClick={handleAcceptClick}
              disabled={isAccepting}
              className="flex-1 py-3 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 disabled:opacity-60 text-white text-xs font-bold shadow-xl shadow-emerald-600/30 transition-all flex items-center justify-center gap-2 active:scale-95"
            >
              <Check className="w-4 h-4 text-white" />
              <span>
                {request.mode === 'file'
                  ? isRtl
                    ? 'تایید تبادل فایل (Accept)'
                    : 'Accept File Transfer'
                  : request.mode === 'terminal'
                  ? isRtl
                    ? 'تایید دسترسی ترمینال (Accept)'
                    : 'Accept Terminal'
                  : isRtl
                  ? 'تایید و شروع اشتراک (Accept)'
                  : 'Accept & Share'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
