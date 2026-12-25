import {useState} from 'react';
import {
  Check,
  ExternalLink,
  Loader2,
  Search,
  AlertCircle,
} from 'lucide-react';
import {fetchMarketPriceInsights} from '../services/aiApi';
import type {MarketInsightResult} from '../types';

interface MarketInsightPanelProps {
  productName: string;
  category?: string;
  currency: string;
}

export function MarketInsightPanel({
  productName,
  category,
  currency,
}: MarketInsightPanelProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<MarketInsightResult | null>(null);
  const [checkedName, setCheckedName] = useState('');

  const handleLookup = async () => {
    const trimmed = productName.trim();
    if (!trimmed) {
      setError('Enter a product name above first.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await fetchMarketPriceInsights({
        productName: trimmed,
        category,
        currency,
      });
      setResult(data);
      setCheckedName(trimmed);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not check market prices right now.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rounded-2xl bg-[#f5f5f7] dark:bg-[#27272a] p-3.5 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
            Market price check
          </p>
          <p className="text-[11px] text-[#6e6e73] dark:text-[#a1a1aa]">
            Look up current online prices via Google Search.
          </p>
        </div>
        <button
          type="button"
          disabled={loading || !productName.trim()}
          onClick={() => void handleLookup()}
          className="min-h-[36px] px-3.5 py-1.5 rounded-full bg-white dark:bg-[#18181b] border border-black/[0.08] dark:border-white/[0.1] hover:bg-[#fbfbfd] dark:hover:bg-[#3f3f46] disabled:opacity-50 text-xs font-medium text-[#1d1d1f] dark:text-[#f5f5f7] inline-flex items-center gap-1.5 shrink-0 transition-colors"
        >
          {loading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Search className="w-3.5 h-3.5" />
          )}
          {loading ? 'Checking…' : 'Check'}
        </button>
      </div>

      {error && (
        <div className="flex items-start gap-2 text-xs text-[#d70015] dark:text-[#ff6961] bg-[#ff3b30]/10 dark:bg-[#ff3b30]/20 rounded-xl p-2.5">
          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {result && result.summary && (
        <div className="bg-white dark:bg-[#18181b] rounded-xl p-3 border border-black/[0.06] dark:border-white/[0.08] space-y-2">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#248a3d] dark:text-[#34c759]">
            <Check className="w-3.5 h-3.5" />
            <span>Web results for “{checkedName}”</span>
          </div>
          <p className="text-xs text-[#424245] dark:text-[#d4d4d8] whitespace-pre-line leading-relaxed">
            {result.summary}
          </p>
          {result.sources.length > 0 && (
            <div className="pt-2 border-t border-black/[0.05] dark:border-white/[0.08] flex flex-wrap gap-x-3 gap-y-1">
              {result.sources.slice(0, 4).map((src) => {
                let host = src.title || src.url;
                try {
                  if (!src.title) host = new URL(src.url).hostname.replace(/^www\./, '');
                } catch {
                  // Keep fallback label
                }
                return (
                  <a
                    key={src.url}
                    href={src.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] text-[#0071e3] hover:underline max-w-[200px] truncate"
                  >
                    <ExternalLink className="w-3 h-3 shrink-0" />
                    <span className="truncate">{host}</span>
                  </a>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
