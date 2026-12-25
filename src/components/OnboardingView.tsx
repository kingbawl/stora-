import {useState} from 'react';
import {AlertCircle, ArrowRight} from 'lucide-react';
import {StoraLogo} from './StoraLogo';
import {ThemeToggle} from './ThemeToggle';
import {CURRENCY_OPTIONS, type MessagingPlatform, type StoreProfile} from '../types';
import {
  buildSingleChannelStorePatch,
  DM_CHANNEL_OPTIONS,
  getActiveDmChannel,
  getDmChannelMeta,
  sanitizeUsername,
  validateDmLink,
} from '../utils/storeLogic';
import {storageAdapter} from '../services/storageAdapter';

interface OnboardingViewProps {
  ownerId: string;
  initialStore: StoreProfile;
  onComplete: (store: StoreProfile) => void;
}

export function OnboardingView({
  ownerId,
  initialStore,
  onComplete,
}: OnboardingViewProps) {
  const initialChannel = getActiveDmChannel(initialStore);
  const [step, setStep] = useState<1 | 2>(1);
  const [name, setName] = useState(initialStore.name);
  const [username, setUsername] = useState(initialStore.username);
  const [description, setDescription] = useState(initialStore.description);
  const [currency, setCurrency] = useState(initialStore.currency || 'USD');
  const [dmPlatform, setDmPlatform] = useState<MessagingPlatform>(
    initialChannel?.platform ?? 'whatsapp'
  );
  const [dmLink, setDmLink] = useState(initialChannel?.link ?? '');
  const [error, setError] = useState<string | null>(null);

  const selectedChannelMeta = getDmChannelMeta(dmPlatform);

  const handleNext = () => {
    const cleanUser = sanitizeUsername(username);
    if (!name.trim()) {
      setError('Please enter your store name.');
      return;
    }
    if (cleanUser.length < 3) {
      setError('Store username must be at least 3 letters or numbers.');
      return;
    }
    if (!storageAdapter.isUsernameAvailable(cleanUser, ownerId)) {
      setError('That store username is already taken. Try another one.');
      return;
    }
    setError(null);
    setUsername(cleanUser);
    setStep(2);
  };

  const handleFinish = () => {
    const linkError = validateDmLink(dmPlatform, dmLink);
    if (linkError) {
      setError(linkError);
      return;
    }
    setError(null);
    const channelPatch = buildSingleChannelStorePatch(dmPlatform, dmLink);
    onComplete({
      ...initialStore,
      name: name.trim(),
      username: sanitizeUsername(username),
      description: description.trim(),
      logoText: name.trim().slice(0, 1).toUpperCase(),
      currency,
      ...channelPatch,
    });
  };

  return (
    <div className="min-h-screen bg-[#f5f5f7] dark:bg-[#09090b] text-[#1d1d1f] dark:text-[#f5f5f7] flex flex-col px-4 py-6 sm:py-12 pt-safe pb-safe transition-colors">
      <div className="max-w-lg w-full mx-auto mb-6 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <StoraLogo size={32} />
          <span className="font-semibold text-lg tracking-tight text-[#1d1d1f] dark:text-[#f5f5f7]">
            Stora
          </span>
        </div>
        <ThemeToggle />
      </div>

      <div className="flex-1 flex flex-col items-center justify-center">
        <div className="w-full max-w-lg bg-white dark:bg-[#18181b] rounded-3xl p-7 sm:p-8 border border-black/[0.06] dark:border-white/[0.08] shadow-sm">
          <div className="flex items-center justify-between mb-6">
            <span className="text-xs font-semibold text-[#0071e3] tracking-wider">
              Step {step} of 2
            </span>
            <div className="flex gap-1.5" aria-hidden="true">
              <span className={`h-1.5 w-8 rounded-full ${step >= 1 ? 'bg-[#0071e3]' : 'bg-black/10 dark:bg-white/15'}`} />
              <span className={`h-1.5 w-8 rounded-full ${step >= 2 ? 'bg-[#0071e3]' : 'bg-black/10 dark:bg-white/15'}`} />
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-5 p-3.5 rounded-2xl bg-[#ff3b30]/10 dark:bg-[#ff3b30]/20 text-[#d70015] dark:text-[#ff6961] text-xs flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {step === 1 ? (
            <div className="space-y-4">
              <div>
                <h1 className="text-2xl font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  Set up your storefront
                </h1>
                <p className="text-sm text-[#6e6e73] dark:text-[#a1a1aa] mt-1">
                  Customers see this when they open your store link.
                </p>
              </div>

              <div>
                <label
                  htmlFor="onb-name"
                  className="block text-xs font-medium text-[#424245] dark:text-[#d4d4d8] mb-1.5"
                >
                  Store name
                </label>
                <input
                  id="onb-name"
                  value={name}
                  onChange={(e) => {
                    const next = e.target.value;
                    setName(next);
                    if (!username || username === initialStore.username) {
                      setUsername(sanitizeUsername(next));
                    }
                  }}
                  placeholder="e.g., Harbor Ceramics"
                  className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[#f5f5f7] dark:bg-[#27272a] text-[#1d1d1f] dark:text-[#f5f5f7] placeholder:text-[#86868b] text-sm outline-none focus:ring-2 focus:ring-[#0071e3]/30"
                />
              </div>

              <div>
                <label
                  htmlFor="onb-username"
                  className="block text-xs font-medium text-[#424245] dark:text-[#d4d4d8] mb-1.5"
                >
                  Store handle (public link)
                </label>
                <div className="flex items-center min-h-[46px] rounded-xl bg-[#f5f5f7] dark:bg-[#27272a] px-4 py-2.5 text-sm focus-within:ring-2 focus-within:ring-[#0071e3]/30">
                  <span className="text-[#86868b] dark:text-[#a1a1aa] shrink-0">/</span>
                  <input
                    id="onb-username"
                    value={username}
                    onChange={(e) => setUsername(sanitizeUsername(e.target.value))}
                    placeholder="harborceramics"
                    className="bg-transparent outline-none flex-1 font-medium text-[#1d1d1f] dark:text-[#f5f5f7] min-w-0"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="onb-currency"
                  className="block text-xs font-medium text-[#424245] dark:text-[#d4d4d8] mb-1.5"
                >
                  Store currency
                </label>
                <select
                  id="onb-currency"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                  className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[#f5f5f7] dark:bg-[#27272a] text-[#1d1d1f] dark:text-[#f5f5f7] text-sm outline-none focus:ring-2 focus:ring-[#0071e3]/30"
                >
                  {CURRENCY_OPTIONS.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="onb-desc"
                  className="block text-xs font-medium text-[#424245] dark:text-[#d4d4d8] mb-1.5"
                >
                  Short description (optional)
                </label>
                <textarea
                  id="onb-desc"
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Tell buyers what you sell and how delivery works."
                  className="w-full px-4 py-2.5 rounded-xl bg-[#f5f5f7] dark:bg-[#27272a] text-[#1d1d1f] dark:text-[#f5f5f7] placeholder:text-[#86868b] text-sm outline-none focus:ring-2 focus:ring-[#0071e3]/30 resize-none"
                />
              </div>

              <button
                type="button"
                onClick={handleNext}
                className="w-full min-h-[48px] py-3 rounded-full bg-[#0071e3] hover:bg-[#0077ed] text-white font-medium text-sm mt-2 inline-flex items-center justify-center gap-2 transition-colors"
              >
                Continue
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <h1 className="text-2xl font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  Connect your DM link
                </h1>
                <p className="text-sm text-[#6e6e73] dark:text-[#a1a1aa] mt-1">
                  Pick one channel where buyers will message you to place orders.
                </p>
              </div>

              <div>
                <span className="block text-xs font-medium text-[#424245] dark:text-[#d4d4d8] mb-2">
                  Choose one DM channel
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {DM_CHANNEL_OPTIONS.map((option) => {
                    const active = dmPlatform === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => {
                          setDmPlatform(option.id);
                          setDmLink('');
                          setError(null);
                        }}
                        className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-medium border transition-colors ${
                          active
                            ? 'bg-[#0071e3] border-[#0071e3] text-white shadow-sm'
                            : 'bg-[#f5f5f7] dark:bg-[#27272a] border-transparent text-[#424245] dark:text-[#d4d4d8] hover:bg-[#e8e8ed] dark:hover:bg-[#3f3f46]'
                        }`}
                      >
                        {option.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label
                  htmlFor="onb-dm-link"
                  className="block text-xs font-medium text-[#424245] dark:text-[#d4d4d8] mb-1.5"
                >
                  {selectedChannelMeta.label}
                </label>
                <input
                  id="onb-dm-link"
                  type="text"
                  inputMode="url"
                  value={dmLink}
                  onChange={(e) => {
                    setDmLink(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder={selectedChannelMeta.placeholder}
                  className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[#f5f5f7] dark:bg-[#27272a] text-[#1d1d1f] dark:text-[#f5f5f7] placeholder:text-[#86868b] text-sm outline-none focus:ring-2 focus:ring-[#0071e3]/30"
                />
                <p className="text-[11px] text-[#6e6e73] dark:text-[#a1a1aa] mt-1.5 leading-relaxed">
                  {selectedChannelMeta.helper}
                </p>
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setStep(1);
                  }}
                  className="flex-1 min-h-[48px] py-3 rounded-full bg-[#f5f5f7] hover:bg-[#e8e8ed] dark:bg-[#27272a] dark:hover:bg-[#3f3f46] text-[#1d1d1f] dark:text-[#f5f5f7] font-medium text-sm"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={handleFinish}
                  className="flex-[2] min-h-[48px] py-3 rounded-full bg-[#0071e3] hover:bg-[#0077ed] text-white font-medium text-sm"
                >
                  Launch Dashboard
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
