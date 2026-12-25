# Stora Launch Guide (Android, iOS, & PC)

## 1. Connect Supabase (Google Sign-In & Cloud Database)
1. Create a project at https://supabase.com.
2. Open **SQL Editor** and run `supabase/schema.sql`.
3. Go to **Authentication → Providers → Google**, enable it, and add your Google Cloud OAuth Client ID and Client Secret.
4. Go to **Authentication → URL Configuration** and add your app's URL (e.g. `https://your-domain.com/*`) to **Redirect URLs**.
5. Set these environment variables in your deployment (and local `.env`):
   - `VITE_SUPABASE_URL` — your Supabase Project URL
   - `VITE_SUPABASE_ANON_KEY` — your Supabase anon/public key

Once these are set, the **Continue with Google** button activates automatically.

## 2. Connect a Payment Gateway (When Ready)
Paid plans (**Monthly** and **Yearly**) are intentionally disabled so buyers cannot click into a broken checkout. When you are ready to share your payment provider (Stripe, Razorpay, Lemon Squeezy, etc.), configure the checkout links or server-side checkout session endpoints and enable `isPaymentGatewayConnected()` in `src/services/storageAdapter.ts`.

## 3. Launch as a PC App (Windows / macOS / Linux)
- Stora ships as an installable Progressive Web App (PWA) with icons, offline caching, and standalone window display.
- Build and deploy with `npm run build` and `npm start`.
- Users on Chrome, Edge, Brave, or Safari (macOS) click **Install Stora** from the address bar or in-app button.

## 4. Launch on Google Play Store (Android)
Using the included `capacitor.config.ts`:
```bash
npm run build
npm install @capacitor/core @capacitor/cli @capacitor/android
npx cap add android
npx cap sync android
npx cap open android
```
In Android Studio: sign the release **Android App Bundle (.aab)** and upload it to Google Play Console.

*Alternative (TWA)*: Package your live HTTPS URL using Bubblewrap (`npx @bubblewrap/cli init --manifest https://your-domain.com/manifest.webmanifest`).

## 5. Launch on Apple App Store (iOS)
Using the included `capacitor.config.ts` (requires a Mac with Xcode):
```bash
npm run build
npm install @capacitor/core @capacitor/cli @capacitor/ios
npx cap add ios
npx cap sync ios
npx cap open ios
```
In Xcode: select your Apple Developer Team, configure signing & app icons (`public/apple-touch-icon.png`), archive, and upload to **App Store Connect**.
