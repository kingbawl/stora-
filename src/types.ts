export type AppView =
  | 'landing'
  | 'pricing'
  | 'auth'
  | 'onboarding'
  | 'dashboard'
  | 'storefront';

export type DashboardTab =
  | 'overview'
  | 'store'
  | 'products'
  | 'categories'
  | 'carts'
  | 'profile';

export type MessagingPlatform = 'whatsapp' | 'instagram' | 'messenger';

export type PlanId = 'FREE_TRIAL' | 'MONTHLY' | 'YEARLY';

export interface PlanDefinition {
  id: PlanId;
  name: string;
  price: number;
  intervalLabel: string;
  description: string;
  features: string[];
  cta: string;
  highlighted?: boolean;
  badge?: string;
  savingsLabel?: string;
  paddlePriceId?: string;
}

export interface UserAccount {
  id: string;
  fullName: string;
  email: string;
  passwordHash: string;
  createdAt: string;
}

export interface SubscriptionState {
  planId: PlanId;
  planName: string;
  price: number;
  status: 'trial' | 'active' | 'pending_payment' | 'past_due' | 'canceled';
  startedAt: string;
  trialEndsAt: string | null;
  nextBillingDate: string | null;
  paymentProviderConnected: boolean;
  paddlePriceId?: string;
  paddleSubscriptionId?: string;
  paddleTransactionId?: string;
  paddleCustomerId?: string;
}

export type DomainVerificationStatus = 'none' | 'pending' | 'verified' | 'error';

export interface StoreProfile {
  id: string;
  ownerId: string;
  name: string;
  username: string;
  description: string;
  logoText: string;
  logoUrl: string;
  bannerColor: string;
  accentColor: string;
  currency: string;
  layout: 'grid' | 'list';
  isPublished: boolean;
  whatsapp: string;
  instagram: string;
  messenger: string;
  businessHours: string;
  location: string;
  defaultPlatform: MessagingPlatform;
  customDomain?: string;
  customDomainStatus?: DomainVerificationStatus;
  customDomainCheckedAt?: string;
  customDomainError?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Category {
  id: string;
  name: string;
  createdAt: string;
}

export interface MediaItem {
  id: string;
  type: 'image' | 'video';
  url: string;
  caption?: string;
}

export interface Product {
  id: string;
  name: string;
  price: number;
  salePrice: number | null;
  category: string;
  available: boolean;
  stockQty: number | null;
  sku: string;
  description: string;
  image: string;
  media?: MediaItem[];
  reviewMedia?: MediaItem[];
  views: number;
  clicks: number;
  createdAt: string;
  updatedAt: string;
}

export interface CartItem {
  productId: string;
  name: string;
  unitPrice: number;
  originalPrice: number;
  image: string;
  category: string;
  quantity: number;
}

export type OrderStatus = 'pending' | 'confirmed' | 'completed' | 'cancelled';

export interface OrderRecord {
  id: string;
  orderNumber: string;
  storeUsername: string;
  items: CartItem[];
  subtotal: number;
  currency: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  note: string;
  platform: MessagingPlatform;
  status: OrderStatus;
  createdAt: string;
}

export type AnalyticsEventType =
  | 'store_visit'
  | 'product_view'
  | 'cart_add'
  | 'chat_click'
  | 'order_sent';

export interface AnalyticsEvent {
  id: string;
  type: AnalyticsEventType;
  productId?: string;
  productName?: string;
  platform?: MessagingPlatform;
  country?: string;
  city?: string;
  lat?: number;
  lng?: number;
  device?: string;
  source?: string;
  approxGeo?: boolean;
  timestamp: string;
}

export type CartSessionStatus =
  | 'active'
  | 'sent'
  | 'completed'
  | 'cleared'
  | 'cancelled';

export interface CartActivityEntry {
  action: string;
  at: string;
}

export interface BuyerProfile {
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  note: string;
}

export interface TrackedCart {
  id: string;
  storeUsername: string;
  orderNumber?: string;
  buyerLabel: string;
  items: CartItem[];
  subtotal: number;
  totalQuantity: number;
  currency: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  buyerLocation?: string;
  buyerDevice?: string;
  buyerSource?: string;
  note: string;
  platform?: MessagingPlatform;
  status: CartSessionStatus;
  lastAction: string;
  activityLog?: CartActivityEntry[];
  unread: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PublicStoreSnapshot {
  ownerId: string;
  store: StoreProfile;
  categories: Category[];
  products: Product[];
  updatedAt: string;
}

export interface SellerWorkspaceData {
  ownerId: string;
  store: StoreProfile;
  categories: Category[];
  products: Product[];
  orders: OrderRecord[];
  trackedCarts?: TrackedCart[];
  analyticsEvents: AnalyticsEvent[];
  subscription: SubscriptionState;
  onboardingCompleted: boolean;
}

export interface SemanticSearchResult {
  id: string;
  score: number;
}

export interface MarketInsightSource {
  url: string;
  title?: string;
}

export interface MarketInsightResult {
  summary: string;
  sources: MarketInsightSource[];
  model: string;
}

export const CURRENCY_OPTIONS = [
  {code: 'USD', symbol: '$', label: 'USD ($)'},
  {code: 'INR', symbol: '₹', label: 'INR (₹)'},
  {code: 'EUR', symbol: '€', label: 'EUR (€)'},
  {code: 'GBP', symbol: '£', label: 'GBP (£)'},
  {code: 'PHP', symbol: '₱', label: 'PHP (₱)'},
  {code: 'IDR', symbol: 'Rp', label: 'IDR (Rp)'},
  {code: 'NGN', symbol: '₦', label: 'NGN (₦)'},
  {code: 'MYR', symbol: 'RM', label: 'MYR (RM)'},
  {code: 'SGD', symbol: 'S$', label: 'SGD (S$)'},
  {code: 'AED', symbol: 'AED ', label: 'AED'},
] as const;

export const PLAN_DEFINITIONS: PlanDefinition[] = [
  {
    id: 'FREE_TRIAL',
    name: 'STARTER TRIAL',
    price: 0,
    intervalLabel: '3 days free',
    description: 'Launch and test your live storefront before upgrading.',
    features: [
      'Short shareable storefront link',
      'Product catalog with photo & video gallery',
      'Category organization & stock status',
      'Buyer cart & single DM link checkout',
      'Live analytics globe & instant alerts',
    ],
    cta: 'Start Free Trial',
  },
  {
    id: 'MONTHLY',
    name: 'PRO',
    price: 20,
    intervalLabel: 'per month',
    description: 'Everything growing sellers need to convert DM traffic daily.',
    badge: 'Most Popular',
    features: [
      'Unlimited products, photos & videos',
      'Custom storefront colors & layout',
      'Custom domain connection & DNS check',
      'Live buyer cart tracking & instant alerts',
      'Full analytics globe & click tracking',
    ],
    cta: 'Upgrade to Pro',
    highlighted: true,
    paddlePriceId: 'pri_01manc3wz3x91kj6j77jpkvdjv',
  },
  {
    id: 'YEARLY',
    name: 'PRO PLUS',
    price: 240,
    intervalLabel: 'per year',
    description: 'Built for established brands scaling across social channels.',
    badge: 'Best Value',
    savingsLabel: 'Annual billing · Priority tier',
    features: [
      'Everything in Pro',
      'Priority custom domain & launch support',
      'Full year of uninterrupted storefront hosting',
      'Early access to new seller tools',
      'Dedicated upgrade protection & billing history',
    ],
    cta: 'Upgrade to Pro Plus',
    paddlePriceId: 'pri_01manc65r8rj88zexvkmzf0tsk',
  },
];
