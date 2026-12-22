import { useEffect, useState } from 'react';
import { Download, Smartphone } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

function isIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent);
}

export function InstallAppButton() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showInstructions, setShowInstructions] = useState(false);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const handleAppInstalled = () => {
      setInstalled(true);
      setDeferredPrompt(null);
      setShowInstructions(false);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  if (installed) {
    return null;
  }

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setInstalled(true);
      }
      setDeferredPrompt(null);
      return;
    }
    setShowInstructions((prev) => !prev);
  };

  const ios = isIosDevice();

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={() => void handleInstallClick()}
        className="no-print inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#EFE9DF] px-4 text-sm font-bold text-[#1C1917] border border-[#DDD5C7] transition hover:bg-[#E5DEC9]"
      >
        {ios ? (
          <Smartphone className="h-4 w-4 shrink-0 text-[#15803D]" />
        ) : (
          <Download className="h-4 w-4 shrink-0 text-[#15803D]" />
        )}
        <span>Install App / Add to Home Screen</span>
      </button>

      {showInstructions && (
        <p className="rounded-xl bg-[#FAF7F2] px-3.5 py-2.5 text-center text-xs font-semibold text-[#1F2937] border border-[#E6DFD3]">
          {ios
            ? 'On iPhone: tap Share → Add to Home Screen'
            : 'Open your browser menu (⋮) → Add to Home Screen / Install app'}
        </p>
      )}
    </div>
  );
}
