import { AnimatePresence, motion } from 'motion/react';
import { BellRing, Clock, LogOut, ShieldCheck } from 'lucide-react';
import { formatCountdownClock } from '../utils/inactivity';
import type { Language } from '../types/erp';

interface SessionTimeoutModalProps {
  open: boolean;
  remainingSeconds: number;
  progressRatio: number; // 1 -> 0
  language: Language;
  onStaySignedIn: () => void;
  onSignOutNow: () => void;
}

const RING_RADIUS = 44;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export function SessionTimeoutModal({
  open,
  remainingSeconds,
  progressRatio,
  language,
  onStaySignedIn,
  onSignOutNow,
}: SessionTimeoutModalProps) {
  const clampedRatio = Math.min(1, Math.max(0, progressRatio));
  const strokeDashoffset = RING_CIRCUMFERENCE * (1 - clampedRatio);
  const urgent = remainingSeconds <= 15;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="idle-timeout-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="idle-timeout-title"
          aria-describedby="idle-timeout-desc"
          className="fixed inset-0 z-[70] bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-4 no-print"
        >
          {/* Floating Top Warning Notification Strip */}
          <motion.div
            initial={{ y: -24, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -24, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 360, damping: 28 }}
            className="fixed top-4 left-1/2 -translate-x-1/2 z-[75] w-[calc(100vw-24px)] max-w-md bg-white border border-red-200 shadow-lg rounded-xl px-4 py-2.5 flex items-center gap-3"
          >
            <span className="relative flex h-3 w-3 shrink-0">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-brand-500 opacity-75" />
              <span className="relative inline-flex rounded-full h-3 w-3 bg-brand-600" />
            </span>
            <BellRing className="w-4 h-4 text-brand-600 shrink-0" />
            <span className="text-xs font-semibold text-slate-900 truncate">
              {language === 'si'
                ? `අක්‍රිය කාල සීමාව: තත්පර ${remainingSeconds} කින් ස්වයංක්‍රීයව ඉවත් වේ`
                : `Session security notice: Auto-logout in ${remainingSeconds}s`}
            </span>
          </motion.div>

          {/* Main Countdown Dialog */}
          <motion.div
            initial={{ scale: 0.94, y: 14, opacity: 0 }}
            animate={{ scale: 1, y: 0, opacity: 1 }}
            exit={{ scale: 0.95, y: 10, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 340, damping: 26 }}
            className="w-full max-w-md bg-white border border-red-100 rounded-2xl shadow-2xl shadow-red-950/15 overflow-hidden"
          >
            <div className="h-1.5 w-full bg-red-100 overflow-hidden">
              <motion.div
                className="h-full bg-brand-600"
                initial={false}
                animate={{ width: `${clampedRatio * 100}%` }}
                transition={{ duration: 0.35, ease: 'linear' }}
              />
            </div>

            <div className="p-6 sm:p-7 space-y-5 text-center">
              <div className="flex flex-col items-center gap-3">
                {/* Circular Animated SVG Countdown Ring */}
                <div className="relative w-28 h-28 flex items-center justify-center">
                  <div
                    className={`absolute inset-1 rounded-full transition-colors duration-300 ${
                      urgent ? 'bg-red-100/70 animate-pulse' : 'bg-red-50/70'
                    }`}
                  />
                  <svg className="w-28 h-28 -rotate-90 relative z-10" viewBox="0 0 104 104">
                    <circle
                      cx="52"
                      cy="52"
                      r={RING_RADIUS}
                      fill="none"
                      stroke="#fee2e2"
                      strokeWidth="7"
                    />
                    <motion.circle
                      cx="52"
                      cy="52"
                      r={RING_RADIUS}
                      fill="none"
                      stroke={urgent ? '#b91c1c' : '#ed1c24'}
                      strokeWidth="7"
                      strokeLinecap="round"
                      strokeDasharray={RING_CIRCUMFERENCE}
                      animate={{ strokeDashoffset }}
                      transition={{ duration: 0.35, ease: 'linear' }}
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center z-20">
                    <span
                      className={`text-2xl font-mono font-extrabold tabular-nums tracking-tight ${
                        urgent ? 'text-brand-700' : 'text-slate-900'
                      }`}
                    >
                      {formatCountdownClock(remainingSeconds)}
                    </span>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-brand-600 flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {remainingSeconds}s left
                    </span>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <h2 id="idle-timeout-title" className="text-lg font-bold text-slate-900">
                    {language === 'si'
                      ? 'අක්‍රියතාවය හේතුවෙන් ස්වයංක්‍රීයව ඉවත් වීම'
                      : 'Inactivity Auto-Logout Warning'}
                  </h2>
                  <p id="idle-timeout-desc" className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                    {language === 'si'
                      ? `මිනිත්තු 9ක් ක්‍රියාකාරී නොවූ බැවින් ආරක්ෂාව සඳහා තත්පර ${remainingSeconds} කින් ඔබගේ ගිණුමෙන් ස්වයංක්‍රීයව ඉවත් වනු ඇත.`
                      : `No activity detected for 9 minutes. To protect financial records, your session will automatically sign out in ${remainingSeconds} second${
                          remainingSeconds === 1 ? '' : 's'
                        }.`}
                  </p>
                </div>
              </div>

              <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={onSignOutNow}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-white hover:bg-red-50 text-slate-700 hover:text-brand-700 border border-slate-200 hover:border-red-200 text-xs font-semibold transition-colors cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span>{language === 'si' ? 'දැන් ඉවත් වන්න' : 'Sign Out Now'}</span>
                </button>
                <button
                  type="button"
                  onClick={onStaySignedIn}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold shadow-sm shadow-red-600/20 transition-colors cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>{language === 'si' ? 'දිගටම රැඳී සිටින්න' : 'Continue Working'}</span>
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
