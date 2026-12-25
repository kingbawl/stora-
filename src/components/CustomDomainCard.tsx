import {useEffect, useState, type FormEvent} from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Globe,
  Loader2,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import {
  buildStoreShareUrl,
  isRootDomain,
  normalizeCustomDomain,
  validateCustomDomain,
} from '../utils/storeLogic';
import {
  fetchServerConfig,
  publishStoreSnapshotToServer,
  verifyCustomDomainOnServer,
  type ServerDomainConfig,
} from '../services/storeSyncApi';
import type {Category, Product, StoreProfile} from '../types';

interface CustomDomainCardProps {
  ownerId: string;
  store: StoreProfile;
  categories: Category[];
  products: Product[];
  onUpdateStore: (patch: Partial<StoreProfile>) => void;
  onOpenStorefront: () => void;
  onToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

export function CustomDomainCard({
  ownerId,
  store,
  categories,
  products,
  onUpdateStore,
  onOpenStorefront,
  onToast,
}: CustomDomainCardProps) {
  const [domainInput, setDomainInput] = useState(store.customDomain || '');
  const [inputError, setInputError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [serverConfig, setServerConfig] = useState<ServerDomainConfig | null>(null);

  useEffect(() => {
    setDomainInput(store.customDomain || '');
  }, [store.customDomain]);

  useEffect(() => {
    let active = true;
    void fetchServerConfig().then((cfg) => {
      if (active && cfg) setServerConfig(cfg);
    });
    return () => {
      active = false;
    };
  }, []);

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://stora.app';
  const shortLiveUrl = buildStoreShareUrl(store.username, origin, {
    customDomain: store.customDomain,
    customDomainStatus: store.customDomainStatus,
    storeDomainSuffix: serverConfig?.storeDomainSuffix || undefined,
  });

  const savedDomain = normalizeCustomDomain(store.customDomain || '');
  const targetDomain = savedDomain || normalizeCustomDomain(domainInput);
  const isRoot = targetDomain ? isRootDomain(targetDomain) : true;
  const hostPrefix = targetDomain
    ? isRoot
      ? '@'
      : targetDomain.split('.')[0]
    : 'shop';
  const fallbackHost =
    typeof window !== 'undefined' ? window.location.hostname : 'stora.app';
  const cnameTarget = serverConfig?.customDomainTarget || fallbackHost;
  const ipTarget = serverConfig?.customDomainIp || 'Your hosting server IP';

  const copyText = async (key: string, value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      onToast(`${label} copied`);
      window.setTimeout(() => {
        setCopiedKey((curr) => (curr === key ? null : curr));
      }, 1800);
    } catch {
      onToast('Copy failed — please select and copy manually.', 'info');
    }
  };

  const handleSaveDomain = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeCustomDomain(domainInput);
    const err = validateCustomDomain(cleaned);
    if (err) {
      setInputError(err);
      return;
    }
    setInputError(null);
    setSaving(true);
    try {
      const nextStatus = cleaned ? (cleaned === savedDomain ? store.customDomainStatus ?? 'pending' : 'pending') : 'none';
      const nextStore: StoreProfile = {
        ...store,
        customDomain: cleaned,
        customDomainStatus: nextStatus,
        customDomainCheckedAt: cleaned === savedDomain ? store.customDomainCheckedAt : '',
        customDomainError: cleaned === savedDomain ? store.customDomainError : '',
      };

      // Sync to server first so duplicate claims and format checks run authoritatively
      const res = await fetch(`/api/stores/${encodeURIComponent(store.username)}`, {
        method: 'PUT',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          ownerId,
          store: nextStore,
          categories,
          products,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        customDomain?: string;
        customDomainStatus?: StoreProfile['customDomainStatus'];
      };
      if (!res.ok) {
        setInputError(data.error || 'Could not save domain.');
        return;
      }

      onUpdateStore({
        customDomain: data.customDomain ?? cleaned,
        customDomainStatus: data.customDomainStatus ?? nextStatus,
        customDomainCheckedAt: nextStore.customDomainCheckedAt,
        customDomainError: nextStore.customDomainError,
      });
      onToast(cleaned ? `Saved ${cleaned} — add DNS records to verify` : 'Custom domain removed');
    } catch {
      setInputError('Could not reach the server to save your domain.');
    } finally {
      setSaving(false);
    }
  };

  const handleVerifyDns = async () => {
    const cleaned = normalizeCustomDomain(domainInput || savedDomain);
    const err = validateCustomDomain(cleaned);
    if (!cleaned || err) {
      setInputError(err || 'Enter a domain name first.');
      return;
    }
    setInputError(null);
    setVerifying(true);
    try {
      // Ensure latest store snapshot exists on server before verifying
      await publishStoreSnapshotToServer({
        ownerId,
        store: {...store, customDomain: cleaned},
        categories,
        products,
      });

      const {result, error} = await verifyCustomDomainOnServer(store.username, cleaned);
      if (error || !result) {
        onToast(error || 'Verification failed.', 'error');
        return;
      }

      onUpdateStore({
        customDomain: result.domain,
        customDomainStatus: result.status,
        customDomainCheckedAt: result.checkedAt,
        customDomainError: result.status === 'verified' ? '' : result.message,
      });
      if (result.status === 'verified') {
        onToast(`${result.domain} is connected and live`);
      } else {
        onToast('DNS record not detected yet', 'info');
      }
    } finally {
      setVerifying(false);
    }
  };

  const handleRemoveDomain = async () => {
    setDomainInput('');
    setInputError(null);
    setSaving(true);
    try {
      await publishStoreSnapshotToServer({
        ownerId,
        store: {
          ...store,
          customDomain: '',
          customDomainStatus: 'none',
          customDomainCheckedAt: '',
          customDomainError: '',
        },
        categories,
        products,
      });
      onUpdateStore({
        customDomain: '',
        customDomainStatus: 'none',
        customDomainCheckedAt: '',
        customDomainError: '',
      });
      onToast('Custom domain removed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-2xl bg-white dark:bg-[#18181b] rounded-3xl p-6 sm:p-8 border border-black/[0.06] dark:border-white/[0.08] shadow-sm space-y-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-[#1d1d1f] dark:text-[#f5f5f7] flex items-center gap-2">
            <Globe className="w-5 h-5 text-[#0071e3] shrink-0" />
            <span>Store Link &amp; Custom Domain</span>
          </h2>
          <p className="text-xs text-[#6e6e73] dark:text-[#a1a1aa] mt-1">
            Share a short live link or host your catalog on your own domain name.
          </p>
        </div>
      </div>

      {/* Active Short Live Store Link */}
      <div className="p-4 rounded-2xl bg-[#f5f5f7] dark:bg-[#27272a] space-y-2.5">
        <p className="text-[11px] font-semibold tracking-wider text-[#6e6e73] dark:text-[#a1a1aa] uppercase">
          {savedDomain && store.customDomainStatus === 'verified'
            ? 'Verified Custom Domain'
            : 'Short Live Store Link'}
        </p>
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-semibold text-[#1d1d1f] dark:text-[#f5f5f7] truncate min-w-0">
            {shortLiveUrl}
          </p>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void copyText('short', shortLiveUrl, 'Store link')}
              className="h-9 px-3.5 rounded-xl bg-white dark:bg-[#18181b] hover:bg-[#e8e8ed] dark:hover:bg-[#3f3f46] text-xs font-medium text-[#1d1d1f] dark:text-[#f5f5f7] inline-flex items-center gap-1.5 shadow-sm transition-colors"
            >
              {copiedKey === 'short' ? (
                <Check className="w-3.5 h-3.5 text-[#248a3d] dark:text-[#34c759]" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedKey === 'short' ? 'Copied' : 'Copy'}</span>
            </button>
            <button
              type="button"
              onClick={onOpenStorefront}
              aria-label="Open live store"
              className="h-9 w-9 rounded-xl bg-white dark:bg-[#18181b] hover:bg-[#e8e8ed] dark:hover:bg-[#3f3f46] text-[#1d1d1f] dark:text-[#f5f5f7] inline-flex items-center justify-center shadow-sm transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Connect Your Own Domain Form */}
      <form onSubmit={(e) => void handleSaveDomain(e)} className="space-y-3">
        <label
          htmlFor="custom-domain-input"
          className="block text-xs font-medium text-[#424245] dark:text-[#d4d4d8]"
        >
          Your own domain name
        </label>
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <input
            id="custom-domain-input"
            type="text"
            inputMode="url"
            autoCapitalize="none"
            autoCorrect="off"
            value={domainInput}
            onChange={(e) => {
              setDomainInput(e.target.value);
              if (inputError) setInputError(null);
            }}
            placeholder="e.g., mybrand.store or shop.mybrand.com"
            className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-[#f5f5f7] dark:bg-[#27272a] text-sm text-[#1d1d1f] dark:text-[#f5f5f7] placeholder:text-[#86868b] outline-none focus:ring-2 focus:ring-[#0071e3]/30"
          />
          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] px-5 py-2.5 rounded-full bg-[#1d1d1f] dark:bg-[#f5f5f7] hover:bg-black dark:hover:bg-white text-white dark:text-[#09090b] text-xs font-medium inline-flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-60 transition-colors"
          >
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{savedDomain ? 'Update Domain' : 'Connect Domain'}</span>
          </button>
        </div>

        {inputError && (
          <p className="text-xs text-[#d70015] dark:text-[#ff6961] font-medium">{inputError}</p>
        )}
      </form>

      {/* Connection Status & DNS Verification */}
      {savedDomain && (
        <div className="pt-4 border-t border-black/[0.06] dark:border-white/[0.08] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              {store.customDomainStatus === 'verified' ? (
                <CheckCircle2 className="w-4 h-4 text-[#248a3d] dark:text-[#34c759] mt-0.5 shrink-0" />
              ) : (
                <Clock className="w-4 h-4 text-[#ff9500] mt-0.5 shrink-0" />
              )}
              <div className="min-w-0">
                <p
                  className={`text-sm font-semibold ${
                    store.customDomainStatus === 'verified'
                      ? 'text-[#248a3d] dark:text-[#34c759]'
                      : 'text-[#1d1d1f] dark:text-[#f5f5f7]'
                  }`}
                >
                  {store.customDomainStatus === 'verified'
                    ? `${savedDomain} is live`
                    : `${savedDomain} — waiting for DNS`}
                </p>
                {store.customDomainError && store.customDomainStatus !== 'verified' && (
                  <p className="text-xs text-[#6e6e73] dark:text-[#a1a1aa] mt-0.5 leading-relaxed">
                    {store.customDomainError}
                  </p>
                )}
                {store.customDomainCheckedAt && (
                  <p className="text-[11px] text-[#86868b] dark:text-[#a1a1aa] mt-0.5">
                    Last checked{' '}
                    {new Date(store.customDomainCheckedAt).toLocaleString()}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={verifying}
                onClick={() => void handleVerifyDns()}
                className="min-h-[38px] px-4 rounded-full bg-[#0071e3] hover:bg-[#0077ed] text-white text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-60 transition-colors"
              >
                {verifying ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                <span>Verify DNS</span>
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleRemoveDomain()}
                aria-label="Remove custom domain"
                className="min-h-[38px] px-3 rounded-full bg-[#f5f5f7] hover:bg-[#e8e8ed] dark:bg-[#27272a] dark:hover:bg-[#3f3f46] text-[#d70015] dark:text-[#ff6961] text-xs font-medium inline-flex items-center gap-1 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Remove</span>
              </button>
            </div>
          </div>

          {/* DNS Record Instructions */}
          <div className="rounded-2xl border border-black/[0.06] dark:border-white/[0.08] overflow-hidden">
            <div className="px-4 py-2.5 bg-[#f5f5f7] dark:bg-[#27272a] border-b border-black/[0.05] dark:border-white/[0.08]">
              <p className="text-xs font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                Add this DNS record at your domain registrar
              </p>
            </div>
            <div className="p-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="text-[#6e6e73] dark:text-[#a1a1aa] border-b border-black/[0.05] dark:border-white/[0.08]">
                    <th className="pb-2 pr-4 font-medium">Type</th>
                    <th className="pb-2 pr-4 font-medium">Name / Host</th>
                    <th className="pb-2 font-medium">Value / Target</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.08]">
                  <tr>
                    <td className="py-2.5 pr-4 font-semibold text-[#1d1d1f] dark:text-[#f5f5f7] whitespace-nowrap">
                      {isRoot ? 'A' : 'CNAME'}
                    </td>
                    <td className="py-2.5 pr-4 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => void copyText('host', hostPrefix, 'Host name')}
                        className="inline-flex items-center gap-1.5 font-mono text-[#1d1d1f] dark:text-[#f5f5f7] hover:text-[#0071e3]"
                      >
                        <span>{hostPrefix}</span>
                        <Copy className="w-3 h-3 text-[#86868b]" />
                      </button>
                    </td>
                    <td className="py-2.5">
                      <button
                        type="button"
                        onClick={() =>
                          void copyText(
                            'value',
                            isRoot ? ipTarget : cnameTarget,
                            'DNS target'
                          )
                        }
                        className="inline-flex items-center gap-1.5 font-mono text-[#1d1d1f] dark:text-[#f5f5f7] hover:text-[#0071e3] break-all text-left"
                      >
                        <span>{isRoot ? ipTarget : cnameTarget}</span>
                        <Copy className="w-3 h-3 text-[#86868b] shrink-0" />
                      </button>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <p className="text-[11px] text-[#86868b] dark:text-[#a1a1aa] leading-relaxed">
            Once connected, visiting <strong>https://{savedDomain}</strong> opens your storefront directly at the root address.
          </p>
        </div>
      )}
    </div>
  );
}
