import {useRef} from 'react';
import {motion, useScroll, useTransform} from 'framer-motion';
import {
  ArrowRight,
  Check,
  MessageCircle,
  Package,
  Store,
} from 'lucide-react';
import {StoraLogo} from './StoraLogo';
import {ThemeToggle} from './ThemeToggle';
import {PWAInstallButton} from './PWAControls';
import {StorefrontPreviewShowcase} from './StorefrontPreviewShowcase';
import {APPLE_EASE, RevealIn, Tilt3DCard, tapSpringProps} from './AppleMotion';
import {PLAN_DEFINITIONS, type PlanId} from '../types';

interface LandingViewProps {
  isSignedIn: boolean;
  onSignIn: () => void;
  onSignUp: () => void;
  onOpenPricing: () => void;
  onSelectPlan: (planId: PlanId) => void;
  onOpenDashboard: () => void;
}

export function LandingView({
  isSignedIn,
  onSignIn,
  onSignUp,
  onOpenPricing,
  onSelectPlan,
  onOpenDashboard,
}: LandingViewProps) {
  const heroRef = useRef<HTMLElement>(null);
  const {scrollYProgress: heroScroll} = useScroll({
    target: heroRef,
    offset: ['start start', 'end start'],
  });
  const headlineY = useTransform(heroScroll, [0, 1], [0, -48]);
  const headlineOpacity = useTransform(heroScroll, [0, 0.72], [1, 0.2]);
  const subtitleY = useTransform(heroScroll, [0, 1], [0, -30]);
  const ctaY = useTransform(heroScroll, [0, 1], [0, -20]);
  const ctaScale = useTransform(heroScroll, [0, 0.8], [1, 0.94]);

  return (
    <div className="min-h-screen bg-[#fbfbfd] dark:bg-[#09090b] text-[#1d1d1f] dark:text-[#f5f5f7] selection:bg-[#0071e3]/20 transition-colors overflow-x-clip">
      {/* Sticky Apple-style 3-Zone Navbar */}
      <header className="sticky top-0 z-40 bg-[#fbfbfd]/85 dark:bg-[#09090b]/85 backdrop-blur-xl border-b border-black/[0.06] dark:border-white/[0.08] pt-safe">
        <div className="max-w-6xl mx-auto px-4 sm:px-5 h-16 flex items-center justify-between gap-3 sm:gap-6">
          <motion.button
            type="button"
            whileTap={{scale: 0.95}}
            onClick={() => window.scrollTo({top: 0, behavior: 'smooth'})}
            className="flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <StoraLogo size={30} />
            <span className="font-semibold text-base sm:text-lg tracking-tight">Stora</span>
          </motion.button>

          <nav className="hidden md:flex items-center gap-8 text-sm text-[#424245] dark:text-[#a1a1aa]">
            <a
              href="#how-it-works"
              className="hover:text-[#1d1d1f] dark:hover:text-[#f5f5f7] transition-colors whitespace-nowrap shrink-0"
            >
              How it works
            </a>
            <button
              type="button"
              onClick={onOpenPricing}
              className="hover:text-[#1d1d1f] dark:hover:text-[#f5f5f7] transition-colors whitespace-nowrap shrink-0"
            >
              Pricing
            </button>
          </nav>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <ThemeToggle />
            {isSignedIn ? (
              <motion.button
                type="button"
                {...tapSpringProps}
                onClick={onOpenDashboard}
                className="text-xs sm:text-sm font-medium bg-[#0071e3] hover:bg-[#0077ed] text-white px-3.5 sm:px-4 py-2 min-h-[38px] sm:min-h-[40px] rounded-full transition-colors whitespace-nowrap shrink-0"
              >
                Open Dashboard
              </motion.button>
            ) : (
              <>
                <motion.button
                  type="button"
                  whileTap={{scale: 0.95}}
                  onClick={onSignIn}
                  className="text-xs sm:text-sm font-medium text-[#1d1d1f] dark:text-[#f5f5f7] hover:text-[#0071e3] transition-colors px-2 sm:px-3 py-2 min-h-[38px] sm:min-h-[40px] whitespace-nowrap shrink-0"
                >
                  Sign in
                </motion.button>
                <motion.button
                  type="button"
                  {...tapSpringProps}
                  onClick={onSignUp}
                  className="text-xs sm:text-sm font-medium bg-[#0071e3] hover:bg-[#0077ed] text-white px-3.5 sm:px-4 py-2 min-h-[38px] sm:min-h-[40px] rounded-full transition-colors shadow-sm whitespace-nowrap shrink-0"
                >
                  Create Store
                </motion.button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section with subtle ambient drifting glow & scroll-linked parallax */}
      <section ref={heroRef} className="relative max-w-6xl mx-auto px-5 pt-16 sm:pt-20 pb-16 text-center">
        <motion.div
          aria-hidden="true"
          animate={{x: [0, 28, -18, 0], y: [0, -18, 12, 0], scale: [1, 1.06, 0.98, 1]}}
          transition={{duration: 18, repeat: Infinity, ease: 'easeInOut'}}
          className="pointer-events-none absolute -top-12 left-1/2 -translate-x-1/2 w-[560px] h-[340px] rounded-full bg-[radial-gradient(circle,rgba(0,113,227,0.12)_0%,rgba(56,189,248,0.06)_45%,transparent_72%)] dark:bg-[radial-gradient(circle,rgba(0,113,227,0.22)_0%,rgba(139,92,246,0.12)_45%,transparent_72%)] blur-2xl"
        />

        <motion.p
          initial={{opacity: 0, y: 14}}
          animate={{opacity: 1, y: 0}}
          transition={{duration: 0.55, ease: APPLE_EASE}}
          style={{y: subtitleY}}
          className="relative text-xs font-medium text-[#6e6e73] dark:text-[#a1a1aa] tracking-wide mb-5"
        >
          Built for WhatsApp, Instagram DM, and Facebook DM Sellers
        </motion.p>
        <motion.h1
          initial={{opacity: 0, y: 26, scale: 0.96}}
          animate={{opacity: 1, y: 0, scale: 1}}
          transition={{duration: 0.72, delay: 0.06, ease: APPLE_EASE}}
          style={{y: headlineY, opacity: headlineOpacity}}
          className="relative text-4xl sm:text-6xl md:text-7xl font-semibold tracking-tight leading-[1.06] text-[#1d1d1f] dark:text-[#f5f5f7] mb-6 [text-wrap:balance] will-change-transform"
        >
          Your products deserve their own store.
        </motion.h1>
        <motion.p
          initial={{opacity: 0, y: 18}}
          animate={{opacity: 1, y: 0}}
          transition={{duration: 0.62, delay: 0.14, ease: APPLE_EASE}}
          style={{y: subtitleY}}
          className="relative text-base sm:text-xl text-[#6e6e73] dark:text-[#a1a1aa] max-w-2xl mx-auto leading-relaxed mb-9 will-change-transform"
        >
          Create your own online storefront, showcase products with photos and videos, track visitors and carts live, and take orders straight in your DM.
        </motion.p>
        <motion.div
          initial={{opacity: 0, y: 16, scale: 0.95}}
          animate={{opacity: 1, y: 0, scale: 1}}
          transition={{duration: 0.58, delay: 0.22, ease: APPLE_EASE}}
          style={{y: ctaY, scale: ctaScale}}
          className="relative flex flex-col sm:flex-row items-center justify-center gap-3.5 will-change-transform"
        >
          <motion.button
            type="button"
            {...tapSpringProps}
            onClick={isSignedIn ? onOpenDashboard : onSignUp}
            className="group w-full sm:w-auto min-h-[48px] inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-full bg-[#0071e3] hover:bg-[#0077ed] text-white font-medium text-base transition-colors shadow-[0_10px_30px_rgba(0,113,227,0.28)]"
          >
            {isSignedIn ? 'Go to Dashboard' : 'Create Your Store'}
            <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-1" />
          </motion.button>
          <div className="sm:hidden w-full max-w-[220px]">
            <PWAInstallButton />
          </div>
        </motion.div>

        {/* Interactive 3D Phone / PC Storefront Preview Showcase */}
        <StorefrontPreviewShowcase />
      </section>

      {/* How It Works */}
      <section
        id="how-it-works"
        className="max-w-6xl mx-auto px-5 py-20 border-t border-black/[0.06] dark:border-white/[0.08]"
      >
        <RevealIn className="text-center mb-14">
          <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight mb-3 [text-wrap:balance]">
            Launch in minutes.
          </h2>
          <p className="text-[#6e6e73] dark:text-[#a1a1aa] text-base sm:text-lg max-w-xl mx-auto">
            No coding. No complicated checkout. Built to turn DM inquiries into organized orders.
          </p>
        </RevealIn>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {[
            {
              step: '01',
              title: 'Create your storefront',
              desc: 'Choose your store name and handle, add your logo, and share your link in seconds.',
              icon: Store,
            },
            {
              step: '02',
              title: 'Build your catalog',
              desc: 'Upload product photos, set prices and sale prices, organize categories, and manage availability.',
              icon: Package,
            },
            {
              step: '03',
              title: 'Direct Chat to Buy',
              desc: 'Customers browse your photos, videos, and review media, then tap Chat to Buy to jump straight into your DM with instant seller alerts.',
              icon: MessageCircle,
            },
          ].map((item, idx) => {
            const Icon = item.icon;
            return (
              <RevealIn key={item.step} delay={idx * 0.08}>
                <Tilt3DCard maxTilt={6} className="h-full rounded-3xl">
                  <div className="h-full p-8 rounded-3xl bg-white dark:bg-[#18181b] border border-black/[0.06] dark:border-white/[0.08] shadow-sm transition-shadow hover:shadow-[0_18px_50px_rgba(0,0,0,0.08)] dark:hover:shadow-[0_18px_50px_rgba(0,0,0,0.45)]">
                    <div className="flex items-center justify-between mb-6">
                      <div className="w-11 h-11 rounded-2xl bg-[#0071e3]/10 dark:bg-[#0071e3]/20 text-[#0071e3] dark:text-[#2997ff] flex items-center justify-center">
                        <Icon className="w-5 h-5" />
                      </div>
                      <span className="text-xs font-semibold text-[#86868b] dark:text-[#a1a1aa] tracking-wider tabular-nums">
                        {item.step}
                      </span>
                    </div>
                    <h3 className="text-xl font-semibold mb-2">{item.title}</h3>
                    <p className="text-[#6e6e73] dark:text-[#a1a1aa] text-sm leading-relaxed">{item.desc}</p>
                  </div>
                </Tilt3DCard>
              </RevealIn>
            );
          })}
        </div>
      </section>

      {/* Pricing Summary Section */}
      <section
        id="pricing"
        className="max-w-5xl mx-auto px-5 py-20 border-t border-black/[0.06] dark:border-white/[0.08]"
      >
        <RevealIn className="text-center mb-14">
          <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight mb-3 [text-wrap:balance]">
            Simple, transparent pricing.
          </h2>
          <p className="text-[#6e6e73] dark:text-[#a1a1aa] text-base sm:text-lg">
            Start with a 3-day free trial. Upgrade or switch plans anytime.
          </p>
        </RevealIn>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {PLAN_DEFINITIONS.map((plan, idx) => (
            <RevealIn key={plan.id} delay={idx * 0.08} className="h-full">
              <Tilt3DCard maxTilt={5} className="h-full rounded-3xl">
                <div
                  className={`h-full p-8 rounded-3xl flex flex-col justify-between transition-shadow ${
                    plan.highlighted
                      ? 'bg-[#1d1d1f] dark:bg-[#1f1f23] text-white shadow-xl border border-transparent dark:border-[#0071e3]/40'
                      : 'bg-white dark:bg-[#18181b] border border-black/[0.08] dark:border-white/[0.08] text-[#1d1d1f] dark:text-[#f5f5f7] shadow-sm hover:shadow-lg'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <p
                        className={`text-xs font-semibold tracking-wider ${
                          plan.highlighted ? 'text-[#2997ff]' : 'text-[#0071e3]'
                        }`}
                      >
                        {plan.name}
                      </p>
                      {plan.badge && (
                        <span
                          className={`text-[10px] font-semibold uppercase tracking-wide ${
                            plan.highlighted
                              ? 'text-[#2997ff]'
                              : 'text-[#6e6e73] dark:text-[#a1a1aa]'
                          }`}
                        >
                          {plan.badge}
                        </span>
                      )}
                    </div>
                    <div className="mt-3 mb-2 flex items-baseline gap-1.5 flex-wrap">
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
                  <motion.button
                    type="button"
                    {...tapSpringProps}
                    onClick={() => onSelectPlan(plan.id)}
                    className={`w-full min-h-[48px] py-3 rounded-full text-sm font-medium transition-colors ${
                      plan.highlighted
                        ? 'bg-[#0071e3] hover:bg-[#0077ed] text-white'
                        : 'bg-[#f5f5f7] hover:bg-[#e8e8ed] dark:bg-[#27272a] dark:hover:bg-[#3f3f46] text-[#1d1d1f] dark:text-[#f5f5f7]'
                    }`}
                  >
                    {plan.cta}
                  </motion.button>
                </div>
              </Tilt3DCard>
            </RevealIn>
          ))}
        </div>
        <div className="text-center mt-8">
          <button
            type="button"
            onClick={onOpenPricing}
            className="text-sm font-medium text-[#0071e3] hover:underline"
          >
            Compare plans &amp; view billing FAQ
          </button>
        </div>
      </section>

      {/* Clean Footer */}
      <footer className="border-t border-black/[0.06] dark:border-white/[0.08] bg-white dark:bg-[#0c0c0f] pb-safe">
        <div className="max-w-6xl mx-auto px-5 py-10 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm text-[#6e6e73] dark:text-[#a1a1aa]">
          <div className="flex items-center gap-2 font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
            <StoraLogo size={24} />
            <span>Stora</span>
          </div>
          <p>© {new Date().getFullYear()} Stora. All rights reserved.</p>
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={onOpenPricing}
              className="hover:text-[#1d1d1f] dark:hover:text-[#f5f5f7] transition-colors"
            >
              Pricing
            </button>
            <button
              type="button"
              onClick={isSignedIn ? onOpenDashboard : onSignIn}
              className="hover:text-[#1d1d1f] dark:hover:text-[#f5f5f7] transition-colors"
            >
              {isSignedIn ? 'Dashboard' : 'Sign in'}
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
