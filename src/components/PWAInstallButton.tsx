import React, { useState } from 'react';
import { Download, WifiOff } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="flex items-center gap-1.5 h-9 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold shadow-lg transition-colors whitespace-nowrap"
      >
        <Download className="w-3.5 h-3.5" />
        Install App
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="flex items-center gap-1.5 h-9 px-3 rounded-lg bg-[#0c0f14]/85 border border-amber-400/40 text-amber-300 text-xs font-semibold whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5" />
          Install
        </button>
        {showIOSGuide && (
          <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4 cursor-auto">
            <div className="max-w-sm w-full rounded-xl bg-[#0e1218] border border-white/16 p-5 shadow-2xl space-y-3">
              <h3 className="font-display text-xl font-bold text-white">Install on iPhone / iPad</h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                1. Tap the <strong>Share</strong> button in Safari.<br />
                2. Tap <strong>Add to Home Screen</strong> to launch Bharat Drive Simulator full screen.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full py-2 rounded-lg bg-amber-500 text-slate-950 text-xs font-semibold"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-3 left-3 z-[65] flex items-center gap-2 rounded-lg bg-amber-600/95 border border-amber-300/40 px-3 py-1.5 text-xs font-medium text-white shadow-xl pointer-events-none">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      Offline — Live maps need internet
    </div>
  );
};
