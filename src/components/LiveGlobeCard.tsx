import {useEffect, useMemo, useRef, useState} from 'react';
import {Globe2, List, MapPin, Search, TrendingUp, X} from 'lucide-react';
import {
  formatRelativeTime,
  type LiveAnalyticsOverview,
  type LiveGlobePin,
} from '../utils/storeLogic';

interface LiveGlobeCardProps {
  analytics: LiveAnalyticsOverview;
  onFilterQueryChange?: (q: string) => void;
}

// Compact simplified world continent polygons [lng, lat] for crisp offline dotted globe rendering
const CONTINENT_POLYGONS: Array<Array<[number, number]>> = [
  // North America
  [[-168, 66], [-162, 70], [-140, 70], [-125, 70], [-100, 68], [-82, 66], [-64, 60], [-55, 52], [-66, 44], [-74, 40], [-81, 31], [-80, 25], [-84, 30], [-97, 26], [-95, 19], [-88, 21], [-83, 10], [-78, 8], [-85, 12], [-92, 15], [-105, 20], [-115, 29], [-123, 38], [-125, 49], [-136, 58], [-152, 60], [-164, 55]],
  // Greenland
  [[-55, 60], [-42, 60], [-20, 70], [-22, 81], [-52, 82], [-70, 77], [-58, 68]],
  // South America
  [[-78, 9], [-62, 10], [-50, 0], [-35, -6], [-38, -14], [-42, -23], [-52, -33], [-64, -42], [-68, -55], [-74, -50], [-72, -36], [-71, -18], [-81, -5]],
  // Europe
  [[-9, 37], [-9, 43], [-2, 48], [3, 51], [9, 55], [10, 60], [5, 62], [18, 70], [30, 70], [42, 67], [58, 68], [55, 50], [40, 44], [29, 41], [23, 38], [18, 41], [13, 45], [8, 44], [3, 42], [-5, 36]],
  // UK & Ireland
  [[-6, 50], [-5, 58], [1, 53], [1, 51]],
  // Africa
  [[-17, 15], [-13, 28], [-6, 35], [10, 37], [15, 32], [25, 31], [32, 31], [43, 12], [51, 12], [41, -2], [40, -14], [35, -25], [27, -33], [18, -34], [14, -22], [12, -6], [8, 4], [-2, 5], [-12, 8]],
  // Madagascar
  [[44, -25], [47, -14], [50, -15], [47, -25]],
  // Asia
  [[28, 41], [42, 42], [45, 35], [52, 26], [59, 22], [54, 15], [44, 13], [35, 30], [37, 36], [48, 39], [60, 50], [60, 68], [90, 73], [125, 72], [170, 66], [160, 55], [142, 54], [135, 43], [129, 36], [122, 39], [120, 31], [118, 23], [108, 21], [109, 12], [102, 12], [103, 1], [98, 12], [92, 22], [86, 20], [80, 9], [77, 8], [72, 22], [66, 25], [56, 27]],
  // Japan
  [[130, 31], [135, 34], [141, 38], [145, 44], [140, 42], [136, 36]],
  // Indonesia / SE Asia islands
  [[96, 5], [105, -6], [115, -8], [106, -4], [99, 2]],
  [[110, 1], [117, 6], [119, 1], [115, -3]],
  // Philippines
  [[120, 14], [122, 18], [126, 7], [122, 7]],
  // Australia
  [[114, -22], [122, -17], [131, -12], [142, -11], [150, -21], [153, -28], [149, -37], [139, -36], [130, -32], [115, -34]],
  // New Zealand
  [[167, -46], [174, -41], [177, -37], [172, -39], [169, -45]],
];

function pointInPolygon(lng: number, lat: number, poly: Array<[number, number]>): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0];
    const yi = poly[i][1];
    const xj = poly[j][0];
    const yj = poly[j][1];
    const intersect = yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function isLand(lat: number, lng: number): boolean {
  for (const poly of CONTINENT_POLYGONS) {
    if (pointInPolygon(lng, lat, poly)) return true;
  }
  return false;
}

// Precompute dotted world points once at module load
const GLOBE_LAND_DOTS: Array<{lat: number; lng: number; latRad: number; lngRad: number}> = (() => {
  const dots: Array<{lat: number; lng: number; latRad: number; lngRad: number}> = [];
  const stepLat = 3.2;
  for (let lat = -58; lat <= 80; lat += stepLat) {
    const cosLat = Math.max(0.28, Math.cos((lat * Math.PI) / 180));
    const stepLng = stepLat / cosLat;
    for (let lng = -180; lng < 180; lng += stepLng) {
      if (isLand(lat, lng)) {
        dots.push({
          lat,
          lng,
          latRad: (lat * Math.PI) / 180,
          lngRad: (lng * Math.PI) / 180,
        });
      }
    }
  }
  return dots;
})();

function project3D(
  latDeg: number,
  lngDeg: number,
  rotLng: number,
  rotLat: number,
  radius: number,
  cx: number,
  cy: number
): {x: number; y: number; z: number} {
  const lat = (latDeg * Math.PI) / 180;
  const lng = (lngDeg * Math.PI) / 180 - rotLng;
  const cosLat = Math.cos(lat);
  const x0 = cosLat * Math.sin(lng);
  const y0 = Math.sin(lat);
  const z0 = cosLat * Math.cos(lng);

  const cosR = Math.cos(rotLat);
  const sinR = Math.sin(rotLat);
  const y1 = y0 * cosR - z0 * sinR;
  const z1 = y0 * sinR + z0 * cosR;

  return {
    x: cx + x0 * radius,
    y: cy - y1 * radius,
    z: z1,
  };
}

function getIsDark(): boolean {
  if (typeof document === 'undefined') return false;
  return document.documentElement.classList.contains('dark');
}

export function LiveGlobeCard({analytics, onFilterQueryChange}: LiveGlobeCardProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rotRef = useRef<{lng: number; lat: number}>({
    lng: (-82 * Math.PI) / 180, // Center near Atlantic/Americas by default like Shopify Live View
    lat: (22 * Math.PI) / 180,
  });
  const dragRef = useRef<{active: boolean; startX: number; startY: number; startLng: number; startLat: number}>({
    active: false,
    startX: 0,
    startY: 0,
    startLng: 0,
    startLat: 0,
  });
  const focusedRef = useRef(false);

  const [viewMode, setViewMode] = useState<'globe' | 'list'>('globe');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPin, setSelectedPin] = useState<LiveGlobePin | null>(null);

  const filteredPins = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return analytics.pins;
    return analytics.pins.filter(
      (pin) =>
        pin.label.toLowerCase().includes(q) ||
        (pin.productName || '').toLowerCase().includes(q) ||
        (pin.platform || '').toLowerCase().includes(q)
    );
  }, [analytics.pins, searchQuery]);

  const filteredLocations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return analytics.topLocations;
    return analytics.topLocations.filter((loc) => loc.label.toLowerCase().includes(q));
  }, [analytics.topLocations, searchQuery]);

  // Smoothly center on the latest real click pin when new pins arrive
  useEffect(() => {
    const latest = filteredPins[0];
    if (latest && !focusedRef.current) {
      rotRef.current = {
        lng: (latest.lng * Math.PI) / 180,
        lat: (Math.max(-35, Math.min(45, latest.lat)) * Math.PI) / 180,
      };
      focusedRef.current = true;
    }
  }, [filteredPins]);

  useEffect(() => {
    if (viewMode !== 'globe') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let tick = 0;

    const render = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(220, Math.round(rect.width));
      const h = Math.max(220, Math.round(rect.height));
      if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
        canvas.width = w * dpr;
        canvas.height = h * dpr;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, w, h);

      const dark = getIsDark();
      const cx = w / 2;
      const cy = h / 2;
      const radius = Math.min(w, h) * 0.44;

      if (!dragRef.current.active) {
        rotRef.current.lng += 0.0022;
      }
      tick += 0.04;

      // Subtle outer atmospheric halo
      const halo = ctx.createRadialGradient(cx, cy, radius * 0.85, cx, cy, radius * 1.14);
      if (dark) {
        halo.addColorStop(0, 'rgba(56, 189, 248, 0.18)');
        halo.addColorStop(1, 'rgba(56, 189, 248, 0)');
      } else {
        halo.addColorStop(0, 'rgba(125, 211, 252, 0.32)');
        halo.addColorStop(1, 'rgba(224, 242, 254, 0)');
      }
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, radius * 1.14, 0, Math.PI * 2);
      ctx.fill();

      // Soft icy-blue sphere body matching the Shopify Live View globe
      const sphereGrad = ctx.createRadialGradient(
        cx - radius * 0.25,
        cy - radius * 0.25,
        radius * 0.08,
        cx,
        cy,
        radius
      );
      if (dark) {
        sphereGrad.addColorStop(0, '#1e293b');
        sphereGrad.addColorStop(0.65, '#132033');
        sphereGrad.addColorStop(1, '#0c1524');
      } else {
        sphereGrad.addColorStop(0, '#f2fbff');
        sphereGrad.addColorStop(0.6, '#def3ff');
        sphereGrad.addColorStop(1, '#cbe7fc');
      }
      ctx.fillStyle = sphereGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fill();

      // Subtle sphere rim
      ctx.strokeStyle = dark ? 'rgba(125, 211, 252, 0.14)' : 'rgba(147, 197, 253, 0.45)';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Clip dots strictly to globe disk
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, radius - 0.5, 0, Math.PI * 2);
      ctx.clip();

      const dotBase = Math.max(1.75, radius * 0.0155);
      const {lng: rLng, lat: rLat} = rotRef.current;

      for (let i = 0; i < GLOBE_LAND_DOTS.length; i++) {
        const d = GLOBE_LAND_DOTS[i];
        const p = project3D(d.lat, d.lng, rLng, rLat, radius, cx, cy);
        if (p.z <= 0) continue;

        const shade = Math.min(1, p.z);
        const t = Math.max(0, Math.min(1, (d.lat + 50) / 115));
        if (dark) {
          const r = Math.round(52 + (78 - 52) * t);
          const g = Math.round(182 + (214 - 182) * t);
          const b = Math.round(218 + (192 - 218) * t);
          ctx.fillStyle = `rgba(${r},${g},${b},${(0.28 + 0.62 * shade).toFixed(2)})`;
        } else {
          // Soft teal-mint north to cool sky-periwinkle south gradient matching Shopify reference
          const r = Math.round(122 + (90 - 122) * t);
          const g = Math.round(170 + (214 - 170) * t);
          const b = Math.round(232 + (198 - 232) * t);
          ctx.fillStyle = `rgba(${r},${g},${b},${(0.42 + 0.52 * shade).toFixed(2)})`;
        }
        const sz = dotBase * (0.72 + 0.34 * shade);
        ctx.beginPath();
        ctx.arc(p.x, p.y, sz, 0, Math.PI * 2);
        ctx.fill();
      }

      // Draw real recorded click & visitor pins on visible hemisphere
      const pulse = (Math.sin(tick * 2) + 1) / 2;
      for (const pin of filteredPins) {
        const p = project3D(pin.lat, pin.lng, rLng, rLat, radius, cx, cy);
        if (p.z <= 0.05) continue;

        const isClick = pin.kind === 'chat_click';
        const color = isClick ? '#8b5cf6' : '#0ea5e9';
        const haloRadius = (isClick ? 8 : 6) + pulse * 6;

        ctx.fillStyle = isClick
          ? `rgba(139, 92, 246, ${(0.28 - pulse * 0.14).toFixed(2)})`
          : `rgba(56, 189, 248, ${(0.3 - pulse * 0.14).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, haloRadius, 0, Math.PI * 2);
        ctx.fill();

        if (isClick) {
          // Subtle teardrop pin for Chat to Buy clicks
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(p.x, p.y - 5, 4.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.moveTo(p.x - 3.6, p.y - 3.5);
          ctx.lineTo(p.x + 3.6, p.y - 3.5);
          ctx.lineTo(p.x, p.y + 1.5);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(p.x, p.y - 5, 1.7, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = '#38bdf8';
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }

      ctx.restore();
      ctx.restore();
      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);
    return () => window.cancelAnimationFrame(rafId);
  }, [viewMode, filteredPins]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      startLng: rotRef.current.lng,
      startLat: rotRef.current.lat,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    rotRef.current.lng = dragRef.current.startLng - dx * 0.008;
    rotRef.current.lat = Math.max(
      -1.0,
      Math.min(1.0, dragRef.current.startLat + dy * 0.006)
    );
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const moved =
      Math.hypot(
        e.clientX - dragRef.current.startX,
        e.clientY - dragRef.current.startY
      ) > 5;
    dragRef.current.active = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (!moved && canvasRef.current) {
      // Check if user tapped a visible pin
      const rect = canvasRef.current.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const radius = Math.min(rect.width, rect.height) * 0.44;
      let nearest: LiveGlobePin | null = null;
      let bestDist = 20;
      for (const pin of filteredPins) {
        const pt = project3D(
          pin.lat,
          pin.lng,
          rotRef.current.lng,
          rotRef.current.lat,
          radius,
          rect.width / 2,
          rect.height / 2
        );
        if (pt.z <= 0.05) continue;
        const dist = Math.hypot(px - pt.x, py - pt.y);
        if (dist < bestDist) {
          bestDist = dist;
          nearest = pin;
        }
      }
      setSelectedPin(nearest);
    }
  };

  const handleSearchUpdate = (val: string) => {
    setSearchQuery(val);
    onFilterQueryChange?.(val);
  };

  const renderDelta = (pct: number | null) => {
    if (pct === null) return null;
    const positive = pct >= 0;
    return (
      <span
        className={`text-xs font-semibold tabular-nums inline-flex items-center gap-0.5 ${
          positive ? 'text-[#16a34a] dark:text-[#4ade80]' : 'text-[#dc2626] dark:text-[#f87171]'
        }`}
      >
        <TrendingUp className={`w-3 h-3 ${positive ? '' : 'rotate-180'}`} />
        {Math.abs(pct)}%
      </span>
    );
  };

  return (
    <section className="space-y-4">
      {/* Shopify Live View Globe Stage */}
      <div className="bg-[#f6f6f7] dark:bg-[#121215] rounded-3xl p-4 sm:p-6 border border-black/[0.06] dark:border-white/[0.08] overflow-hidden">
        {/* Legend & Action Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 mb-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="h-8 px-3 rounded-full bg-white dark:bg-[#1f1f24] border border-black/[0.06] dark:border-white/[0.08] shadow-[0_1px_2px_rgba(0,0,0,0.04)] text-xs font-medium text-[#1d1d1f] dark:text-[#f5f5f7] inline-flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-[#8b5cf6] ring-2 ring-[#8b5cf6]/25" />
              Chat to Buy
            </span>
            <span className="h-8 px-3 rounded-full bg-white dark:bg-[#1f1f24] border border-black/[0.06] dark:border-white/[0.08] shadow-[0_1px_2px_rgba(0,0,0,0.04)] text-xs font-medium text-[#1d1d1f] dark:text-[#f5f5f7] inline-flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-[#38bdf8] ring-2 ring-[#38bdf8]/25" />
              Visitors right now
              <span className="tabular-nums text-[#6e6e73] dark:text-[#a1a1aa]">
                {analytics.visitorsNow}
              </span>
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {searchOpen ? (
              <div className="flex items-center h-9 px-3 rounded-full bg-white dark:bg-[#1f1f24] border border-black/[0.08] dark:border-white/[0.12] shadow-sm">
                <Search className="w-3.5 h-3.5 text-[#86868b] shrink-0" />
                <input
                  value={searchQuery}
                  onChange={(e) => handleSearchUpdate(e.target.value)}
                  placeholder="Filter city or product"
                  aria-label="Filter locations or products"
                  className="w-32 sm:w-40 px-2 bg-transparent text-xs text-[#1d1d1f] dark:text-[#f5f5f7] outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    handleSearchUpdate('');
                    setSearchOpen(false);
                  }}
                  aria-label="Close location search"
                  className="text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                aria-label="Search locations"
                className="w-9 h-9 rounded-full bg-white dark:bg-[#1f1f24] border border-black/[0.06] dark:border-white/[0.08] shadow-[0_1px_2px_rgba(0,0,0,0.04)] text-[#1d1d1f] dark:text-[#f5f5f7] flex items-center justify-center hover:bg-[#fbfbfd] dark:hover:bg-[#27272a] transition-colors"
              >
                <Search className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setViewMode((m) => (m === 'globe' ? 'list' : 'globe'))}
              aria-label={viewMode === 'globe' ? 'Switch to locations list' : 'Switch to globe view'}
              className="w-9 h-9 rounded-full bg-white dark:bg-[#1f1f24] border border-black/[0.06] dark:border-white/[0.08] shadow-[0_1px_2px_rgba(0,0,0,0.04)] text-[#1d1d1f] dark:text-[#f5f5f7] flex items-center justify-center hover:bg-[#fbfbfd] dark:hover:bg-[#27272a] transition-colors"
            >
              {viewMode === 'globe' ? (
                <List className="w-4 h-4" />
              ) : (
                <Globe2 className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>

        {/* Interactive Dotted Globe OR Locations Breakdown */}
        {viewMode === 'globe' ? (
          <div className="relative flex flex-col items-center">
            <canvas
              ref={canvasRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              aria-label="Interactive live visitor and Chat to Buy globe"
              className="w-full max-w-[360px] h-[270px] sm:h-[310px] cursor-grab active:cursor-grabbing touch-none select-none"
            />
            {selectedPin ? (
              <div className="mt-1 px-3.5 py-2 rounded-2xl bg-white dark:bg-[#1f1f24] border border-black/[0.08] dark:border-white/[0.1] shadow-sm flex items-center gap-2.5 text-xs max-w-full">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{
                    backgroundColor:
                      selectedPin.kind === 'chat_click' ? '#8b5cf6' : '#38bdf8',
                  }}
                />
                <span className="font-medium text-[#1d1d1f] dark:text-[#f5f5f7] truncate">
                  {selectedPin.kind === 'chat_click'
                    ? selectedPin.productName
                      ? `Chat to Buy · ${selectedPin.productName}`
                      : 'Chat to Buy click'
                    : 'Store visit'}
                </span>
                <span className="text-[#6e6e73] dark:text-[#a1a1aa] truncate">
                  {selectedPin.label}
                  {selectedPin.approxGeo ? ' (region)' : ''} ·{' '}
                  {formatRelativeTime(selectedPin.timestamp)}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedPin(null)}
                  aria-label="Dismiss pin detail"
                  className="text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-white shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <p className="text-[11px] text-[#6e6e73] dark:text-[#a1a1aa] mt-1 text-center">
                {filteredPins.length > 0
                  ? `Showing ${filteredPins.length} live ${filteredPins.length === 1 ? 'pin' : 'pins'} · Drag to rotate, tap a pin for details`
                  : 'Drag to rotate · Visitor & Chat to Buy pins appear automatically when shoppers open your store'}
              </p>
            )}
          </div>
        ) : (
          <div className="py-3 space-y-2 max-h-[290px] overflow-y-auto">
            {filteredLocations.length === 0 ? (
              <div className="py-12 text-center">
                <MapPin className="w-7 h-7 text-[#86868b] mx-auto mb-2 stroke-[1.5]" />
                <p className="text-sm font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                  No buyer locations recorded yet
                </p>
                <p className="text-xs text-[#6e6e73] dark:text-[#a1a1aa] mt-1">
                  Share your store link to track where visitors click from.
                </p>
              </div>
            ) : (
              filteredLocations.map((loc) => (
                <div
                  key={loc.label}
                  className="flex items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-white dark:bg-[#1f1f24] border border-black/[0.06] dark:border-white/[0.08]"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-8 h-8 rounded-xl bg-[#e0f2fe] dark:bg-[#0ea5e9]/20 text-[#0284c7] dark:text-[#38bdf8] flex items-center justify-center shrink-0">
                      <MapPin className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#1d1d1f] dark:text-[#f5f5f7] truncate">
                        {loc.label}
                      </p>
                      <p className="text-[11px] text-[#6e6e73] dark:text-[#a1a1aa] tabular-nums">
                        Last seen {formatRelativeTime(loc.lastAt)}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-sm font-semibold text-[#1d1d1f] dark:text-[#f5f5f7] tabular-nums">
                      {loc.count} {loc.count === 1 ? 'visit' : 'visits'}
                    </p>
                    <p className="text-[11px] text-[#8b5cf6] dark:text-[#a78bfa] font-medium tabular-nums">
                      {loc.chatClicks} Chat to Buy
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Shopify Live View 2x2 KPI Cards with dotted label underlines */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4">
        {[
          {
            label: 'Visitors right now',
            value: analytics.visitorsNow.toLocaleString(),
            delta: null,
          },
          {
            label: 'Chat to Buy clicks',
            value: analytics.chatClicks.toLocaleString(),
            delta: analytics.clickDeltaPct,
          },
          {
            label: 'Sessions',
            value: analytics.totalVisits.toLocaleString(),
            delta: analytics.visitDeltaPct,
          },
          {
            label: 'Inquiry rate',
            value: `${analytics.inquiryRate}%`,
            delta: analytics.viewDeltaPct,
          },
        ].map((card) => (
          <div
            key={card.label}
            className="bg-white dark:bg-[#18181b] rounded-2xl p-4 sm:p-5 border border-black/[0.06] dark:border-white/[0.08] shadow-sm"
          >
            <span className="inline-block text-xs sm:text-[13px] font-medium text-[#1d1d1f] dark:text-[#e4e4e7] border-b border-dotted border-black/30 dark:border-white/30 pb-0.5">
              {card.label}
            </span>
            <div className="mt-2.5 flex items-baseline gap-2 flex-wrap">
              <span className="text-2xl sm:text-[28px] font-semibold tracking-tight text-[#1d1d1f] dark:text-[#f5f5f7] tabular-nums leading-none">
                {card.value}
              </span>
              {renderDelta(card.delta)}
            </div>
          </div>
        ))}
      </div>

      {/* Customer Behavior 3-column Summary Card */}
      <div className="bg-white dark:bg-[#18181b] rounded-2xl p-4 sm:p-5 border border-black/[0.06] dark:border-white/[0.08] shadow-sm">
        <span className="inline-block text-sm font-semibold text-[#1d1d1f] dark:text-[#f5f5f7] border-b border-dotted border-black/30 dark:border-white/30 pb-0.5 mb-3.5">
          Customer behavior
        </span>
        <div className="grid grid-cols-3 divide-x divide-black/[0.06] dark:divide-white/[0.08]">
          {[
            {label: 'Store visits', value: analytics.totalVisits},
            {label: 'Product views', value: analytics.productViews},
            {label: 'Chat to Buy', value: analytics.chatClicks},
          ].map((col, idx) => (
            <div key={col.label} className={idx === 0 ? 'pr-3' : 'px-3'}>
              <p className="text-[11px] sm:text-xs text-[#6e6e73] dark:text-[#a1a1aa] truncate">
                {col.label}
              </p>
              <p className="text-lg sm:text-xl font-semibold text-[#1d1d1f] dark:text-[#f5f5f7] tabular-nums mt-1">
                {col.value.toLocaleString()}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
