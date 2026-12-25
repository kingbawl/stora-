import {useEffect, useState} from 'react';
import {motion} from 'framer-motion';
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  Crown,
  Info,
  Loader2,
  Lock,
  Minus,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {StoraLogo} from './StoraLogo';
import {ThemeToggle} from './ThemeToggle';
import {RevealIn, Tilt3DCard, tapSpringProps} from './AppleMotion';
import {getRemainingTrialDays} from '../utils/storeLogic';
import {
  fetchPaddleConfig,
  openPaddlePlanCheckout,
  verifyPaddleTransactionOnServer,
  type PaddlePublicConfig,
} from '../services/paddleClient';
import {PLAN_DEFINITIONS, type PlanId, type SubscriptionState} from '../types';

interface PricingViewProps {
  currentSubscription?: SubscriptionState | null;
  userId?: string;
  userEmail?: string;
  storeUsername?: string;
  isSignedIn: boolean;
  continueLabel?: string;
  onContinue?: () => void;
  onBack: () => void;
  onSelectPlan: (planId: PlanId) => void;
  onSubscriptionActivated?: (subscription: SubscriptionState) => void;
  onOpenAuth: () => void;
  onToast?: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const COMPARISON_ROWS: Array<{
  label: string;
  trial: boolean | string;
  pro: boolean | string;
  proPlus: boolean | string;
}> = [
  {label: 'Short shareable live store link', trial: true, pro: true, proPlus: true},
  {label: 'Unlimited photos, videos & review slides', trial: true, pro: true, proPlus: true},
  {label: 'Buyer cart & single DM link checkout', trial: true, pro: true, proPlus: true},
  {label: 'Live analytics globe & instant alerts', trial: true, pro: true, proPlus: true},
  {label: 'Custom domain connection & DNS check', trial: false, pro: true, proPlus: true},
  {label: 'Billing cycle', trial: '3 days', pro: 'Monthly', proPlus: 'Yearly'},
  {label: 'Priority launch & domain support', trial: false, pro: false, proPlus: true},
  {label: 'Early access to new seller tools', trial: false, pro: false, proPlus: true},
];

const FAQS = [
  {
    q: 'How are Pro and Pro Plus billed?',
    a: 'Payments are processed securely by Paddle. Choose Pro for flexible monthly billing or Pro Plus for annual billing with priority support.',
  },
  {
    q: 'Can I upgrade from Starter Trial anytime?',
    a: 'Yes. You can upgrade to Pro or Pro Plus right from this page or from your Profile tab without losing any products, categories, or store settings.',
  },
  {
    q: 'Do buyers need an account to order from my store?',
    a: 'No. Customers open your short live store link or custom domain, add items to their cart, and send their order straight to your WhatsApp, Instagram DM, or Facebook DM link.',
  },
  {
    q: 'Can I connect my own custom domain?',
    a: 'Yes. Go to My Store in your dashboard, enter your domain name, add the DNS record shown, and tap Verify DNS.',
  },
];

export function PricingView({
  currentSubscription,
  userId,
  userEmail,
  storeUsername,
  isSignedIn,
  continueLabel = 'Open Dashboard',
  onContinue,
  onBack,
  onSelectPlan,
  onSubscriptionActivated,
  onOpenAuth,
  onToast,
}: PricingViewProps) {
  const [paddleConfig, setPaddleConfig] = useState<PaddlePublicConfig | null>(null);
  const [loadingPlan, setLoadingPlan] = useState<PlanId | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void fetchPaddleConfig().then((cfg) => {
      if (active) setPaddleConfig(cfg);
    });
    return () => {
      active = false;
    };
  }, []);

  const currentPlanId: PlanId = currentSubscription?.planId ?? 'FREE_TRIAL';
  const trialDaysLeft = getRemainingTrialDays(currentSubscription?.trialEndsAt ?? null);
  const paddleReady = Boolean(paddleConfig?.configured);

  const handleChoose = async (planId: PlanId) => {
    setError(null);
    setNotice(null);

    if (planId === 'FREE_TRIAL') {
      onSelectPlan('FREE_TRIAL');
      return;
    }

    if (!isSignedIn || !userId) {
      onSelectPlan(planId);
      return;
    }

    setLoadingPlan(planId);
    try {
      const theme =
        typeof document !== 'undefined' &&
        document.documentElement.classList.contains('dark')
          ? 'dark'
          : 'light';

      const result = await openPaddlePlanCheckout({
        planId,
        ownerId: userId,
        customerEmail: userEmail,
        storeUsername,
        theme,
        onCompleted: (transactionId) => {
          void (async () => {
            if (!transactionId) {
              setLoadingPlan(null);
              onToast?.('Payment completed — syncing your upgrade…', 'info');
              return;
            }
            const verified = await verifyPaddleTransactionOnServer({
              transactionId,
              ownerId: userId,
              planId,
              storeUsername,
            });
            setLoadingPlan(null);
            if (verified.ok && verified.subscription) {
              onSubscriptionActivated?.(verified.subscription);
              onToast?.(`Upgraded to ${verified.subscription.planName}!`);
            } else {
              setNotice(
                verified.error ||
                  'Payment received — your plan will update automatically via webhook.'
              );
            }
          })();
        },
        onClosed: () => {
          setLoadingPlan(null);
        },
      });

      if (!result.ok) {
        setLoadingPlan(null);
        if (result.needsSetup) {
          setNotice(
            result.error ||
              'Paddle checkout activates once PADDLE_CLIENT_TOKEN is saved in Settings → Secrets.'
          );
        } else {
          setError(result.error || 'Could not start Paddle checkout.');
        }
      }
    } catch {
      setLoadingPlan(null);
      setError('Unable to launch checkout right now.');
    }
  };

  return (
    <div className="min-h-screen bg-[#fbfbfd] dark:bg-[#09090b] text-[#1d1d1f] dark:text-[#f5f5f7] transition-colors">
      <header className="sticky top-0 z-40 bg-[#fbfbfd]/85 dark:bg-[#09090b]/85 backdrop-blur-xl border-b border-black/[0.06] dark:border-white/[0.08] pt-safe">
        <div className="max-w-6xl mx-auto px-5 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              aria-label="Go back"
              className="p-2 -ml-2 rounded-full hover:bg-black/[0.05] dark:hover:bg-white/[0.08] text-[#1d1d1f] dark:text-[#f5f5f7] min-h-[40px] min-w-[40px] flex items-center justify-center transition-colors"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2">
              <StoraLogo size={28} />
              <span className="font-semibold text-base tracking-tight">Stora</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <ThemeToggle />
            {isSignedIn && onContinue ? (
              <button
                type="button"
                onClick={onContinue}
                className="text-sm font-medium bg-[#0071e3] hover:bg-[#0077ed] text-white px-4 py-2 min-h-[40px] rounded-full transition-colors whitespace-nowrap shrink-0"
              >
                {continueLabel}
              </button>
            ) : !isSignedIn ? (
              <button
                type="button"
                onClick={onOpenAuth}
                className="text-sm font-medium text-[#0071e3] hover:underline px-3 py-2 min-h-[40px] whitespace-nowrap"
              >
                Sign in
              </button>
            ) : null}
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-5 py-12 sm:py-16 pb-safe">
        {/* Upgrade Header */}
        <div className="text-center mb-10">
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wider text-[#0071e3] dark:text-[#66b0ff] uppercase mb-3">
            <Sparkles className="w-3.5 h-3.5" />
            Upgrade Your Store
          </p>
          <h1 className="text-4xl sm:text-5xl font-semibold tracking-tight mb-4 [text-wrap:balance]">
            Pick the plan that grows with your sales.
          </h1>
          <p className="text-base sm:text-lg text-[#6e6e73] dark:text-[#a1a1aa] max-w-xl mx-auto">
            Start free for 3 days, then upgrade to Pro or Pro Plus with secure Paddle checkout.
          </p>
        </div>

        {/* Active Plan Banner (when signed in) */}
        {isSignedIn && currentSubscription && (
          <div className="max-w-3xl mx-auto mb-10 p-5 rounded-3xl bg-white dark:bg-[#18181b] border border-black/[0.07] dark:border-white/[0.08] shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-2xl bg-[#0071e3]/12 text-[#0071e3] dark:text-[#66b0ff] flex items-center justify-center shrink-0">
                <Crown className="w-5 h-5" />
              </div>
              <div>
                <p className="text-xs font-medium text-[#6e6e73] dark:text-[#a1a1aa]">
                  Current Plan
                </p>
                <p className="text-base font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {currentSubscription.planName}
                  <span className="ml-2 text-xs font-medium text-[#248a3d] dark:text-[#34c759]">
                    {currentSubscription.status === 'active'
                      ? 'Active'
                      : currentSubscription.status === 'trial'
                        ? trialDaysLeft > 0
                          ? `${trialDaysLeft} ${trialDaysLeft === 1 ? 'day' : 'days'} left in trial`
                          : 'Trial active'
                        : currentSubscription.status.replace('_', ' ')}
                  </span>
                </p>
              </div>
            </div>
            {currentPlanId !== 'YEARLY' && (
              <button
                type="button"
                onClick={() => void handleChoose(currentPlanId === 'FREE_TRIAL' ? 'MONTHLY' : 'YEARLY')}
                className="min-h-[40px] px-5 rounded-full bg-[#1d1d1f] dark:bg-[#f5f5f7] text-white dark:text-[#09090b] text-xs font-medium inline-flex items-center justify-center gap-1.5 shrink-0 hover:opacity-90 transition-opacity"
              >
                {currentPlanId === 'FREE_TRIAL' ? 'Upgrade to Pro' : 'Upgrade to Pro Plus'}
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        {/* Inline Feedback Notices */}
        {error && (
          <div
            role="alert"
            className="max-w-3xl mx-auto mb-6 p-4 rounded-2xl bg-[#ff3b30]/10 dark:bg-[#ff3b30]/20 text-[#d70015] dark:text-[#ff6961] text-sm"
          >
            {error}
          </div>
        )}

        {notice && (
          <div className="max-w-3xl mx-auto mb-6 p-4 rounded-2xl bg-[#0071e3]/[0.08] dark:bg-[#0071e3]/15 text-[#1d1d1f] dark:text-[#e4e4e7] text-xs leading-relaxed flex items-start gap-2.5">
            <Info className="w-4 h-4 text-[#0071e3] shrink-0 mt-0.5" />
            <span>{notice}</span>
          </div>
        )}

        {/* Upgrade Plan Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {PLAN_DEFINITIONS.map((plan, idx) => {
            const isCurrent = isSignedIn && currentPlanId === plan.id;
            const isLoading = loadingPlan === plan.id;
            const isPaid = plan.id !== 'FREE_TRIAL';
            const serverPriceId =
              plan.id === 'MONTHLY'
                ? paddleConfig?.prices.MONTHLY || plan.paddlePriceId
                : plan.id === 'YEARLY'
                  ? paddleConfig?.prices.YEARLY || plan.paddlePriceId
                  : undefined;
            const isActivePaid = isCurrent && currentSubscription?.status === 'active';

            return (
              <RevealIn key={plan.id} delay={idx * 0.08} className="h-full">
                <Tilt3DCard maxTilt={5} className="h-full rounded-3xl">
                  <div
                    className={`h-full p-7 sm:p-8 rounded-3xl flex flex-col justify-between transition-shadow ${
                      plan.highlighted
                        ? 'bg-[#1d1d1f] dark:bg-[#1f1f23] text-white shadow-xl border border-transparent dark:border-[#0071e3]/45'
                        : 'bg-white dark:bg-[#18181b] border border-black/[0.08] dark:border-white/[0.08] text-[#1d1d1f] dark:text-[#f5f5f7] shadow-sm hover:shadow-lg'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 min-h-[20px]">
                        <p
                          className={`text-xs font-semibold tracking-wider ${
                            plan.highlighted ? 'text-[#2997ff]' : 'text-[#0071e3]'
                          }`}
                        >
                          {plan.name}
                        </p>
                        {isCurrent ? (
                          <span
                            className={`text-[11px] font-semibold ${
                              plan.highlighted
                                ? 'text-[#34c759]'
                                : 'text-[#248a3d] dark:text-[#34c759]'
                            }`}
                          >
                            Current Plan
                          </span>
                        ) : plan.badge ? (
                          <span
                            className={`text-[11px] font-semibold ${
                              plan.highlighted
                                ? 'text-[#2997ff]'
                                : 'text-[#6e6e73] dark:text-[#a1a1aa]'
                            }`}
                          >
                            {plan.badge}
                          </span>
                        ) : null}
                      </div>

                      <div className="mt-3 mb-2 flex items-baseline gap-1.5">
                        <span className="text-4xl font-semibold tracking-tight tabular-nums">
                          ${plan.price}
                        </span>
                        <span
                          className={`text-sm ${
                            plan.highlighted ? 'text-[#a1a1a6]' : 'text-[#6e6e73] dark:text-[#a1a1aa]'
                          }`}
                        >
                          {plan.intervalLabel}
                        </span>
                      </div>

                      {plan.savingsLabel && (
                        <p className="text-[11px] font-medium text-[#248a3d] dark:text-[#34c759] mb-2">
                          {plan.savingsLabel}
                        </p>
                      )}

                      <p
                        className={`text-sm mb-6 ${
                          plan.highlighted ? 'text-[#a1a1a6]' : 'text-[#6e6e73] dark:text-[#a1a1aa]'
                        }`}
                      >
                        {plan.description}
                      </p>

                      <ul className="space-y-3 mb-8">
                        {plan.features.map((f) => (
                          <li key={f} className="flex items-start gap-2.5 text-sm">
                            <Check
                              className={`w-4 h-4 shrink-0 mt-0.5 ${
                                plan.highlighted ? 'text-[#2997ff]' : 'text-[#0071e3]'
                              }`}
                            />
                            <span>{f}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="space-y-2.5">
                      <motion.button
                        type="button"
                        disabled={isLoading || isActivePaid}
                        {...(isLoading || isActivePaid ? {} : tapSpringProps)}
                        onClick={() => void handleChoose(plan.id)}
                        className={`w-full min-h-[48px] py-3 rounded-full text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-65 disabled:cursor-not-allowed ${
                          plan.highlighted
                            ? 'bg-[#0071e3] hover:bg-[#0077ed] text-white'
                            : isPaid
                              ? 'bg-[#1d1d1f] dark:bg-[#f5f5f7] hover:bg-black dark:hover:bg-white text-white dark:text-[#09090b]'
                              : 'bg-[#f5f5f7] hover:bg-[#e8e8ed] dark:bg-[#27272a] dark:hover:bg-[#3f3f46] text-[#1d1d1f] dark:text-[#f5f5f7]'
                        }`}
                      >
                        {isLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                        <span>
                          {isActivePaid
                            ? 'Active Plan'
                            : isCurrent && plan.id === 'FREE_TRIAL'
                              ? 'Continue Free Trial'
                              : isPaid
                                ? plan.cta
                                : 'Start Free Trial'}
                        </span>
                      </motion.button>

                      {serverPriceId && (
                        <p
                          className={`text-[11px] text-center font-mono ${
                            plan.highlighted ? 'text-[#a1a1a6]/80' : 'text-[#86868b] dark:text-[#71717a]'
                          }`}
                        >
                          Paddle ID: {serverPriceId}
                        </p>
                      )}
                    </div>
                  </div>
                </Tilt3DCard>
              </RevealIn>
            );
          })}
        </div>

        {/* Paddle Secure Billing Status */}
        <div className="mt-8 p-5 rounded-2xl bg-[#f5f5f7] dark:bg-[#18181b] border border-transparent dark:border-white/[0.06] flex items-start gap-3 max-w-3xl mx-auto">
          {paddleReady ? (
            <ShieldCheck className="w-5 h-5 text-[#248a3d] dark:text-[#34c759] shrink-0 mt-0.5" />
          ) : (
            <Lock className="w-5 h-5 text-[#0071e3] shrink-0 mt-0.5" />
          )}
          <div className="text-xs sm:text-sm text-[#424245] dark:text-[#d4d4d8] leading-relaxed">
            {paddleReady ? (
              <span>
                <strong>Secured by Paddle.</strong> Checkout verifies every payment server-side and upgrades your store immediately.
              </span>
            ) : (
              <span>
                <strong>Paddle billing is wired to your Pro &amp; Pro Plus Price IDs.</strong> Add{' '}
                <code className="font-mono text-[11px] bg-black/[0.06] dark:bg-white/[0.08] px-1.5 py-0.5 rounded">
                  PADDLE_CLIENT_TOKEN
                </code>
                ,{' '}
                <code className="font-mono text-[11px] bg-black/[0.06] dark:bg-white/[0.08] px-1.5 py-0.5 rounded">
                  PADDLE_API_KEY
                </code>
                , and{' '}
                <code className="font-mono text-[11px] bg-black/[0.06] dark:bg-white/[0.08] px-1.5 py-0.5 rounded">
                  PADDLE_WEBHOOK_SECRET
                </code>{' '}
                in <strong>Settings → Secrets</strong> to accept live charges. You can start your 3-day free trial right away.
              </span>
            )}
          </div>
        </div>

        {/* Feature Comparison Table */}
        <section className="mt-16 max-w-4xl mx-auto">
          <h2 className="text-2xl font-semibold tracking-tight text-center mb-6">
            Compare plans
          </h2>
          <div className="rounded-3xl bg-white dark:bg-[#18181b] border border-black/[0.06] dark:border-white/[0.08] overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead>
                  <tr className="border-b border-black/[0.06] dark:border-white/[0.08] text-xs font-semibold text-[#6e6e73] dark:text-[#a1a1aa] uppercase tracking-wider">
                    <th className="py-4 px-5">Feature</th>
                    <th className="py-4 px-4 text-center">Trial</th>
                    <th className="py-4 px-4 text-center text-[#0071e3]">Pro</th>
                    <th className="py-4 px-4 text-center">Pro Plus</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                  {COMPARISON_ROWS.map((row) => (
                    <tr key={row.label}>
                      <td className="py-3.5 px-5 text-[#1d1d1f] dark:text-[#f5f5f7]">
                        {row.label}
                      </td>
                      {[row.trial, row.pro, row.proPlus].map((cell, cIdx) => (
                        <td key={cIdx} className="py-3.5 px-4 text-center">
                          {typeof cell === 'string' ? (
                            <span className="text-xs font-medium text-[#424245] dark:text-[#d4d4d8]">
                              {cell}
                            </span>
                          ) : cell ? (
                            <Check className="w-4 h-4 text-[#0071e3] mx-auto" />
                          ) : (
                            <Minus className="w-4 h-4 text-[#86868b]/50 mx-auto" />
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section className="mt-16 max-w-3xl mx-auto">
          <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-center mb-8">
            Frequently asked questions
          </h2>
          <div className="divide-y divide-black/[0.08] dark:divide-white/[0.08] border-y border-black/[0.08] dark:border-white/[0.08]">
            {FAQS.map((item) => (
              <div key={item.q} className="py-6">
                <h3 className="text-base font-semibold text-[#1d1d1f] dark:text-[#f5f5f7] mb-1.5">
                  {item.q}
                </h3>
                <p className="text-sm text-[#6e6e73] dark:text-[#a1a1aa] leading-relaxed">
                  {item.a}
                </p>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
