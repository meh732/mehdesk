import React from 'react';
import {
  Tv,
  Settings,
  Share2,
  Globe
} from 'lucide-react';
import { MehLogo } from './MehLogo';
import { DeskIdDisplay } from './DeskIdDisplay';

interface HeaderProps {
  activeTab: 'dashboard' | 'devices' | 'host' | 'terminal' | 'file-manager' | 'session';
  setActiveTab: (tab: any) => void;
  openSettingsModal: () => void;
  isHosting: boolean;
  localId: string;
  isRtl: boolean;
  setIsRtl: (val: boolean) => void;
  signalingStatus?: 'connected' | 'connecting' | 'disconnected' | 'server_url_required';
}

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  setActiveTab,
  openSettingsModal,
  isHosting,
  localId,
  isRtl,
  setIsRtl,
  signalingStatus = 'connecting'
}) => {
  const isHomeTab = activeTab === 'dashboard' || activeTab === 'devices';

  return (
    <header className="bg-[#161922] border-b border-slate-800/80 px-3 sm:px-4 py-2.5 flex flex-col gap-2 select-none sticky top-0 z-40 shadow-lg shadow-black/20">
      <div className="flex items-center justify-between gap-3">
        {/* Brand & Signaling Status */}
        <div className="flex items-center gap-3 min-w-0">
          <div
            onClick={() => setActiveTab('dashboard')}
            className="flex items-center gap-2.5 cursor-pointer group shrink-0"
          >
            <div className="group-hover:scale-105 transition-transform shadow-md shadow-red-600/20 rounded-xl">
              <MehLogo className="w-9 h-9" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="font-extrabold text-lg tracking-tight text-white font-['Plus_Jakarta_Sans']">
                  meh desk
                </span>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  openSettingsModal();
                }}
                className="text-[11px] text-slate-400 flex items-center gap-1.5 hover:text-slate-200 transition-colors"
                title={isRtl ? 'تنظیمات اتصال به سرور مرکزی' : 'Server Connection Settings'}
              >
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    signalingStatus === 'connected'
                      ? 'bg-emerald-500 animate-pulse ring-2 ring-emerald-500/30'
                      : signalingStatus === 'connecting'
                      ? 'bg-amber-400 animate-ping'
                      : 'bg-rose-500'
                  }`}
                ></span>
                <span className="hidden sm:inline">
                  {signalingStatus === 'connected'
                    ? isRtl
                      ? 'متصل به سرور'
                      : 'Connected'
                    : signalingStatus === 'connecting'
                    ? isRtl
                      ? 'در حال اتصال...'
                      : 'Connecting...'
                    : signalingStatus === 'server_url_required'
                    ? isRtl
                      ? 'تنظیم آدرس سرور'
                      : 'Set Server URL'
                    : isRtl
                    ? 'قطع از سرور'
                    : 'Disconnected'}
                </span>
                <span className="text-slate-600 mx-0.5 hidden sm:inline">|</span>
                <DeskIdDisplay id={localId} className="text-slate-300 font-medium" />
              </button>
            </div>
          </div>

          {/* Clean Desktop Navigation */}
          <nav className="hidden md:flex items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-800 text-xs font-medium mr-2">
            <button
              onClick={() => setActiveTab('dashboard')}
              className={`px-3.5 py-1.5 rounded-lg transition-all flex items-center gap-1.5 ${
                isHomeTab
                  ? 'bg-red-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
              }`}
            >
              <Tv className="w-3.5 h-3.5" />
              <span>{isRtl ? 'اتصال ریموت' : 'Remote Connect'}</span>
            </button>

            <button
              onClick={() => setActiveTab('host')}
              className={`px-3.5 py-1.5 rounded-lg transition-all flex items-center gap-1.5 ${
                activeTab === 'host'
                  ? 'bg-red-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
              }`}
            >
              <Share2 className="w-3.5 h-3.5" />
              <span className="relative">
                {isRtl ? 'اشتراک صفحه این سیستم' : 'Share This Screen'}
                {isHosting && (
                  <span className="absolute -top-1 -right-2 w-2 h-2 rounded-full bg-emerald-400 animate-ping"></span>
                )}
              </span>
            </button>
          </nav>
        </div>

        {/* Minimal Essential Controls: Language & Settings */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            onClick={() => {
              const nextRtl = !isRtl;
              setIsRtl(nextRtl);
              document.documentElement.setAttribute('dir', nextRtl ? 'rtl' : 'ltr');
              document.documentElement.setAttribute('lang', nextRtl ? 'fa' : 'en');
            }}
            className="px-2.5 py-2 rounded-lg bg-slate-800/80 hover:bg-slate-700/80 text-slate-300 text-xs font-medium border border-slate-700/60 transition-colors flex items-center gap-1"
            title={isRtl ? 'تغییر زبان به English' : 'Change Language to Persian'}
          >
            <Globe className="w-3.5 h-3.5 text-slate-400" />
            <span className="font-semibold hidden sm:inline">{isRtl ? 'FA' : 'EN'}</span>
          </button>

          <button
            onClick={openSettingsModal}
            className="px-2.5 py-2 rounded-lg bg-slate-800/80 hover:bg-slate-700/80 text-slate-300 text-xs font-medium border border-slate-700/60 transition-colors flex items-center gap-1.5"
            title={isRtl ? 'تنظیمات و آدرس سرور' : 'Settings & Server URL'}
          >
            <Settings className="w-4 h-4" />
            <span className="hidden sm:inline">{isRtl ? 'تنظیمات' : 'Settings'}</span>
          </button>
        </div>
      </div>

      {/* Clean Mobile Navigation Bar */}
      <nav className="grid grid-cols-2 md:hidden gap-1 bg-slate-900/90 p-1 rounded-xl border border-slate-800 text-xs font-medium">
        <button
          onClick={() => setActiveTab('dashboard')}
          className={`py-1.5 rounded-lg transition-all flex items-center justify-center gap-1.5 ${
            isHomeTab ? 'bg-red-600 text-white shadow-sm' : 'text-slate-400'
          }`}
        >
          <Tv className="w-3.5 h-3.5" />
          <span>{isRtl ? 'اتصال ریموت' : 'Connect'}</span>
        </button>
        <button
          onClick={() => setActiveTab('host')}
          className={`py-1.5 rounded-lg transition-all flex items-center justify-center gap-1.5 relative ${
            activeTab === 'host' ? 'bg-red-600 text-white shadow-sm' : 'text-slate-400'
          }`}
        >
          <Share2 className="w-3.5 h-3.5" />
          <span>{isRtl ? 'اشتراک صفحه' : 'Share Screen'}</span>
          {isHosting && <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />}
        </button>
      </nav>
    </header>
  );
};
