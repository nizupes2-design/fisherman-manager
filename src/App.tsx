import React, { useEffect, useMemo, useState, useCallback, useRef } from 'react';
import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAnalytics, isSupported as isAnalyticsSupported } from 'firebase/analytics';
import {
  getFirestore,
  collection,
  doc,
  onSnapshot,
  setDoc,
  deleteDoc,
  query,
  limit,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  Fish,
  History,
  Lock,
  Play,
  RefreshCw,
  Scale,
  Store,
  Trash2,
  Truck,
  User,
  X,
  AlertTriangle,
  CheckCircle2,
  ArrowDownLeft,
  ArrowUpRight,
  FileText,
  ChevronDown,
  ChevronUp,
  Info,
} from 'lucide-react';

// ============================================================
// Firebase Configuration (User Provided)
// ============================================================
const firebaseConfig = {
  apiKey: 'AIzaSyDmuV5ruOPszhQ2oe6hADeQKdN-HKSvyxA',
  authDomain: 'fishermanstock-58048.firebaseapp.com',
  projectId: 'fishermanstock-58048',
  storageBucket: 'fishermanstock-58048.firebasestorage.app',
  messagingSenderId: '240958288150',
  appId: '1:240958288150:web:fc4ade33fca034715c6037',
  measurementId: 'G-FY4PJQ7XY5',
};

const APP_ID = 'default-fish-app';
const ENTRIES_COLLECTION_PATH = `artifacts/${APP_ID}/public/data/fish_entries`;
const SESSIONS_COLLECTION_PATH = `artifacts/${APP_ID}/public/data/fish_sessions`;
const LOGO_SRC = '/assets/aistudio/logo.jpg_e555688f.jpeg';

const firebaseApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const db = getFirestore(firebaseApp);

if (typeof window !== 'undefined') {
  isAnalyticsSupported()
    .then((supported) => {
      if (supported) {
        try {
          getAnalytics(firebaseApp);
        } catch {
          // Analytics unavailable in restricted contexts
        }
      }
    })
    .catch(() => {
      // Ignore analytics check errors
    });
}

// ============================================================
// Exact 6 Shops Configuration
// ============================================================
interface ShopConfig {
  id: string;
  name: string;
  subtitle: string;
}

const DEFAULT_SHOPS: ShopConfig[] = [
  { id: 'shop1', name: 'നെല്ലിപ്പറമ്പ്', subtitle: 'Nellipparamb' },
  { id: 'shop2', name: 'പാറക്കാവ്', subtitle: 'Parakkavu' },
  { id: 'shop3', name: 'മേലാക്കം', subtitle: 'Melakkam' },
  { id: 'shop4', name: 'നെല്ലിക്കുത്ത്', subtitle: 'Nellikkuth' },
  { id: 'shop5', name: 'കൂളിമാട്', subtitle: 'Koolimad' },
  { id: 'shop6', name: 'ചോലക്കൽ', subtitle: 'Cholakkal' },
];

// ============================================================
// Types
// ============================================================
type EntryType = 'in' | 'closing';

interface FishEntry {
  id: string;
  shopId: string;
  shopName: string;
  driverName: string;
  fishName: string;
  kg: number;
  type: EntryType;
  dateKey: string;
  timestamp: Date | null;
  timeMs: number;
  notes: string;
}

interface ShopSummarySnapshot {
  shopId: string;
  name: string;
  subtitle: string;
  totalInKg: number;
  latestClosingKg: number | null;
  deliveriesCount: number;
  entriesCount: number;
}

interface DaySession {
  id: string;
  dateKey: string;
  status: 'open' | 'closed';
  openedAt: Date | null;
  closedAt: Date | null;
  cycleStart: string;
  totalInKg: number | null;
  totalClosingKg: number | null;
  totalDeliveries: number | null;
  shopSummaries: ShopSummarySnapshot[] | null;
}

interface ShopMetrics {
  shop: ShopConfig;
  totalInKg: number;
  latestClosingKg: number | null;
  latestClosingTime: Date | null;
  deliveriesCount: number;
  entriesCount: number;
  lastEntryTime: Date | null;
  entries: FishEntry[];
}

interface ToastMessage {
  id: number;
  type: 'success' | 'error' | 'info';
  text: string;
}

// ============================================================
// Date & Formatting Helpers
// ============================================================
function getLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function shiftDateKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + deltaDays);
  return getLocalDateKey(dt);
}

function formatMalayalamDate(dateKey: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return dateKey;
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  try {
    return new Intl.DateTimeFormat('ml-IN', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      weekday: 'long',
    }).format(dt);
  } catch {
    return dateKey;
  }
}

function formatShortDate(dateKey: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return dateKey;
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  try {
    return new Intl.DateTimeFormat('ml-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(dt);
  } catch {
    return dateKey;
  }
}

function formatTime(date: Date | null): string {
  if (!date || Number.isNaN(date.getTime())) return '—';
  try {
    return new Intl.DateTimeFormat('en-IN', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(date);
  } catch {
    return '—';
  }
}

function formatKg(value: number): string {
  if (!Number.isFinite(value)) return '0';
  const rounded = Math.round(value * 100) / 100;
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: rounded % 1 === 0 ? 0 : 1,
    maximumFractionDigits: 2,
  }).format(rounded);
}

function parseFirestoreDate(raw: unknown): Date | null {
  if (!raw) return null;
  if (raw instanceof Date) return Number.isNaN(raw.getTime()) ? null : raw;
  if (raw instanceof Timestamp) return raw.toDate();
  if (typeof raw === 'object' && raw !== null) {
    const maybeTs = raw as { toDate?: () => Date; seconds?: number; _seconds?: number };
    if (typeof maybeTs.toDate === 'function') {
      const d = maybeTs.toDate();
      return Number.isNaN(d.getTime()) ? null : d;
    }
    const secs =
      typeof maybeTs.seconds === 'number'
        ? maybeTs.seconds
        : typeof maybeTs._seconds === 'number'
          ? maybeTs._seconds
          : null;
    if (secs !== null) {
      return new Date(secs * 1000);
    }
  }
  if (typeof raw === 'number') {
    const ms = raw < 1e12 ? raw * 1000 : raw;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const d = new Date(trimmed);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

function normalizeEntryType(raw: unknown): EntryType {
  const s = String(raw ?? '')
    .trim()
    .toLowerCase();
  if (
    s === 'closing' ||
    s === 'close' ||
    s === 'balance' ||
    s === 'closing_balance' ||
    s === 'closingbalance' ||
    s === 'remaining' ||
    s === 'left' ||
    s === 'out' ||
    s === 'stock_out' ||
    s === 'stockout' ||
    s.includes('ക്ലോസിങ്') ||
    s.includes('ബാലൻസ്')
  ) {
    return 'closing';
  }
  return 'in';
}

function resolveShopId(rawShopId: unknown, rawShopName: unknown): string {
  const idStr = String(rawShopId ?? '').trim().toLowerCase();
  if (DEFAULT_SHOPS.some((s) => s.id === idStr)) return idStr;

  const nameStr = String(rawShopName ?? '').trim().toLowerCase();
  const matched = DEFAULT_SHOPS.find(
    (s) =>
      s.id === nameStr ||
      s.name.toLowerCase() === nameStr ||
      s.subtitle.toLowerCase() === nameStr ||
      (idStr && (s.name.toLowerCase() === idStr || s.subtitle.toLowerCase() === idStr))
  );
  return matched ? matched.id : idStr;
}

function normalizeEntry(docId: string, data: Record<string, unknown>): FishEntry {
  const ts =
    parseFirestoreDate(data.timestamp) ||
    parseFirestoreDate(data.createdAt) ||
    parseFirestoreDate(data.created_at) ||
    parseFirestoreDate(data.entryTime) ||
    parseFirestoreDate(data.updatedAt) ||
    null;

  const rawDate = data.date ?? data.dateKey ?? data.sessionDate ?? data.day;
  let dateKey = '';
  if (typeof rawDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawDate.trim())) {
    dateKey = rawDate.trim();
  } else if (ts) {
    dateKey = getLocalDateKey(ts);
  } else {
    dateKey = getLocalDateKey();
  }

  const shopId = resolveShopId(data.shopId ?? data.shop_id ?? data.shop, data.shopName);
  const matchedShop = DEFAULT_SHOPS.find((s) => s.id === shopId);

  const rawKg = data.kg ?? data.weight ?? data.weightKg ?? data.quantity ?? data.amount ?? 0;
  const parsedKg = Number(rawKg);
  const kg = Number.isFinite(parsedKg) && parsedKg >= 0 ? parsedKg : 0;

  const typeRaw = data.type ?? data.entryType ?? data.entry_type ?? data.mode ?? data.kind;
  const type = normalizeEntryType(typeRaw);

  const driverName = String(
    data.driverName ?? data.driver_name ?? data.driver ?? data.enteredBy ?? data.userName ?? 'അജ്ഞാത ഡ്രൈവർ'
  ).trim() || 'അജ്ഞാത ഡ്രൈവർ';

  const fishName = String(
    data.fishName ?? data.fish_name ?? data.fish ?? data.fishType ?? data.item ?? data.variety ?? 'മത്സ്യം'
  ).trim() || 'മത്സ്യം';

  const notes = String(data.notes ?? data.note ?? data.remark ?? data.remarks ?? '').trim();

  return {
    id: docId,
    shopId,
    shopName: matchedShop ? matchedShop.name : String(data.shopName ?? shopId),
    driverName,
    fishName,
    kg,
    type,
    dateKey,
    timestamp: ts,
    timeMs: ts ? ts.getTime() : 0,
    notes,
  };
}

function normalizeSession(docId: string, data: Record<string, unknown>): DaySession {
  const dateKeyRaw = String(data.date ?? data.dateKey ?? docId).trim();
  const dateKey = /^\d{4}-\d{2}-\d{2}$/.test(dateKeyRaw) ? dateKeyRaw : docId;

  const rawStatus = String(data.status ?? '').trim().toLowerCase();
  const isClosed =
    rawStatus === 'closed' ||
    rawStatus === 'close' ||
    data.isOpen === false ||
    (Boolean(data.closedAt) && rawStatus !== 'open' && data.isOpen !== true);

  const status: 'open' | 'closed' = isClosed ? 'closed' : 'open';

  const openedAt = parseFirestoreDate(data.openedAt ?? data.openTime ?? data.startedAt);
  const closedAt = parseFirestoreDate(data.closedAt ?? data.closeTime ?? data.endedAt);

  const totalInRaw = data.totalInKg ?? data.totalIn;
  const totalClosingRaw = data.totalClosingKg ?? data.totalClosing;
  const totalDeliveriesRaw = data.totalDeliveries;

  let shopSummaries: ShopSummarySnapshot[] | null = null;
  if (Array.isArray(data.shopSummaries)) {
    shopSummaries = data.shopSummaries
      .map((item) => {
        if (!item || typeof item !== 'object') return null;
        const obj = item as Record<string, unknown>;
        const shopId = String(obj.shopId ?? obj.id ?? '');
        const shop = DEFAULT_SHOPS.find((s) => s.id === shopId);
        return {
          shopId,
          name: String(obj.name ?? shop?.name ?? shopId),
          subtitle: String(obj.subtitle ?? shop?.subtitle ?? ''),
          totalInKg: Number(obj.totalInKg ?? obj.totalIn ?? 0) || 0,
          latestClosingKg:
            obj.latestClosingKg === null || obj.latestClosingKg === undefined
              ? null
              : Number(obj.latestClosingKg),
          deliveriesCount: Number(obj.deliveriesCount ?? obj.deliveries ?? 0) || 0,
          entriesCount: Number(obj.entriesCount ?? 0) || 0,
        };
      })
      .filter((x): x is ShopSummarySnapshot => x !== null);
  }

  return {
    id: docId,
    dateKey,
    status,
    openedAt,
    closedAt,
    cycleStart: String(data.cycleStart ?? '12:00 AM'),
    totalInKg:
      typeof totalInRaw === 'number' && Number.isFinite(totalInRaw) ? totalInRaw : null,
    totalClosingKg:
      typeof totalClosingRaw === 'number' && Number.isFinite(totalClosingRaw)
        ? totalClosingRaw
        : null,
    totalDeliveries:
      typeof totalDeliveriesRaw === 'number' && Number.isFinite(totalDeliveriesRaw)
        ? totalDeliveriesRaw
        : null,
    shopSummaries,
  };
}

function formatFirestoreErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.toLowerCase().includes('permission') || raw.includes('PERMISSION_DENIED')) {
    return 'Firestore അനുമതി ലഭ്യമല്ല (permission-denied). ദയവായി Firebase Console-ലെ Security Rules പരിശോധിക്കുക.';
  }
  if (raw.toLowerCase().includes('offline') || raw.toLowerCase().includes('network')) {
    return 'ഇന്റർനെറ്റ് കണക്ഷൻ അല്ലെങ്കിൽ Firestore സെർവർ ലഭ്യമല്ല. കണക്ഷൻ പരിശോധിച്ച് വീണ്ടും ശ്രമിക്കുക.';
  }
  if (raw.toLowerCase().includes('quota')) {
    return 'Firestore ഉപയോഗ പരിധി (Quota) അവസാനിച്ചു. ദയവായി അൽപ്പസമയത്തിന് ശേഷം ശ്രമിക്കുക.';
  }
  return `ഡാറ്റാബേസ് പിശക്: ${raw}`;
}

// ============================================================
// Brand Logo Component (with safe fallback)
// ============================================================
function BrandLogo({ className = 'h-10 w-auto' }: { className?: string }) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div className={`inline-flex items-center gap-2 font-bold text-stone-900 ${className}`}>
        <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-gradient-to-br from-orange-500 to-amber-500 text-white shadow-sm">
          <Fish className="h-5 w-5" />
        </div>
        <span className="font-display tracking-tight text-lg">FISHERMAN</span>
      </div>
    );
  }

  return (
    <img
      src={LOGO_SRC}
      alt="FISHERMAN"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-contain mix-blend-multiply select-none ${className}`}
    />
  );
}

// ============================================================
// Main Application
// ============================================================
export default function App() {
  const todayKey = useMemo(() => getLocalDateKey(), []);
  const [selectedDate, setSelectedDate] = useState<string>(todayKey);

  // Firestore real-time state (no localStorage demo mode)
  const [allEntries, setAllEntries] = useState<FishEntry[]>([]);
  const [allSessions, setAllSessions] = useState<DaySession[]>([]);
  const [entriesLoaded, setEntriesLoaded] = useState(false);
  const [sessionsLoaded, setSessionsLoaded] = useState(false);
  const [dbError, setDbError] = useState<string | null>(null);
  const [retryCounter, setRetryCounter] = useState(0);

  // UI state
  const [selectedShopId, setSelectedShopId] = useState<string | null>(null);
  const [shopGridFilter, setShopGridFilter] = useState<'all' | 'in' | 'closing'>('all');
  const [drawerFilter, setDrawerFilter] = useState<'all' | 'in' | 'closing'>('all');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [expandedHistoryDate, setExpandedHistoryDate] = useState<string | null>(null);
  const [confirmCloseOpen, setConfirmCloseOpen] = useState(false);
  const [entryToDelete, setEntryToDelete] = useState<FishEntry | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const dateInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((type: ToastMessage['type'], text: string) => {
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ id: Date.now(), type, text });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 3500);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // Keyboard Escape handler for overlays
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (entryToDelete) {
          setEntryToDelete(null);
        } else if (confirmCloseOpen) {
          setConfirmCloseOpen(false);
        } else if (historyOpen) {
          setHistoryOpen(false);
        } else if (selectedShopId) {
          setSelectedShopId(null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [entryToDelete, confirmCloseOpen, historyOpen, selectedShopId]);

  // Real-time Firestore listener: fish_entries
  useEffect(() => {
    setDbError(null);
    const entriesQuery = query(collection(db, ENTRIES_COLLECTION_PATH), limit(1500));

    const unsubscribe = onSnapshot(
      entriesQuery,
      (snapshot) => {
        const parsed: FishEntry[] = [];
        snapshot.forEach((docSnap) => {
          parsed.push(normalizeEntry(docSnap.id, docSnap.data() as Record<string, unknown>));
        });
        parsed.sort((a, b) => b.timeMs - a.timeMs);
        setAllEntries(parsed);
        setEntriesLoaded(true);
        setDbError(null);
      },
      (error) => {
        console.error('Firestore entries listener error:', error);
        setDbError(formatFirestoreErrorMessage(error));
        setEntriesLoaded(true);
      }
    );

    return () => unsubscribe();
  }, [retryCounter]);

  // Real-time Firestore listener: fish_sessions
  useEffect(() => {
    const sessionsQuery = query(collection(db, SESSIONS_COLLECTION_PATH), limit(300));

    const unsubscribe = onSnapshot(
      sessionsQuery,
      (snapshot) => {
        const parsed: DaySession[] = [];
        snapshot.forEach((docSnap) => {
          parsed.push(normalizeSession(docSnap.id, docSnap.data() as Record<string, unknown>));
        });
        parsed.sort((a, b) => b.dateKey.localeCompare(a.dateKey));
        setAllSessions(parsed);
        setSessionsLoaded(true);
      },
      (error) => {
        console.error('Firestore sessions listener error:', error);
        setDbError((prev) => prev || formatFirestoreErrorMessage(error));
        setSessionsLoaded(true);
      }
    );

    return () => unsubscribe();
  }, [retryCounter]);

  // Entries strictly for selected date
  const entriesForDate = useMemo(() => {
    return allEntries.filter((entry) => entry.dateKey === selectedDate);
  }, [allEntries, selectedDate]);

  // Session for selected date
  const currentSession = useMemo(() => {
    return allSessions.find((s) => s.dateKey === selectedDate) ?? null;
  }, [allSessions, selectedDate]);

  // Compute metrics for all 6 shops
  const shopMetricsList: ShopMetrics[] = useMemo(() => {
    return DEFAULT_SHOPS.map((shop) => {
      const shopEntries = entriesForDate
        .filter((e) => e.shopId === shop.id)
        .sort((a, b) => b.timeMs - a.timeMs);

      const inEntries = shopEntries.filter((e) => e.type === 'in');
      const closingEntries = shopEntries.filter((e) => e.type === 'closing');

      const totalInKg = inEntries.reduce((sum, e) => sum + e.kg, 0);
      const latestClosing = closingEntries.length > 0 ? closingEntries[0] : null;
      const lastEntry = shopEntries.length > 0 ? shopEntries[0] : null;

      return {
        shop,
        totalInKg,
        latestClosingKg: latestClosing ? latestClosing.kg : null,
        latestClosingTime: latestClosing ? latestClosing.timestamp : null,
        deliveriesCount: inEntries.length,
        entriesCount: shopEntries.length,
        lastEntryTime: lastEntry ? lastEntry.timestamp : null,
        entries: shopEntries,
      };
    });
  }, [entriesForDate]);

  // Aggregate KPI totals for selected date
  const kpiTotals = useMemo(() => {
    let totalInKg = 0;
    let totalClosingKg = 0;
    let totalDeliveries = 0;
    let shopsWithClosing = 0;

    shopMetricsList.forEach((m) => {
      totalInKg += m.totalInKg;
      totalDeliveries += m.deliveriesCount;
      if (m.latestClosingKg !== null) {
        totalClosingKg += m.latestClosingKg;
        shopsWithClosing += 1;
      }
    });

    return {
      totalInKg,
      totalClosingKg,
      totalDeliveries,
      shopsWithClosing,
    };
  }, [shopMetricsList]);

  // Max shop In kg for relative visual bar
  const maxShopInKg = useMemo(() => {
    return shopMetricsList.reduce((max, m) => Math.max(max, m.totalInKg), 0);
  }, [shopMetricsList]);

  // Filtered shops for the overview grid
  const visibleShops = useMemo(() => {
    if (shopGridFilter === 'in') {
      return shopMetricsList.filter((m) => m.deliveriesCount > 0);
    }
    if (shopGridFilter === 'closing') {
      return shopMetricsList.filter((m) => m.latestClosingKg !== null);
    }
    return shopMetricsList;
  }, [shopMetricsList, shopGridFilter]);

  // Active drawer shop metrics
  const selectedShopMetrics = useMemo(() => {
    if (!selectedShopId) return null;
    return shopMetricsList.find((m) => m.shop.id === selectedShopId) ?? null;
  }, [selectedShopId, shopMetricsList]);

  const drawerEntries = useMemo(() => {
    if (!selectedShopMetrics) return [];
    if (drawerFilter === 'all') return selectedShopMetrics.entries;
    return selectedShopMetrics.entries.filter((e) => e.type === drawerFilter);
  }, [selectedShopMetrics, drawerFilter]);

  // Historical closed daily reports (compute live totals from entries if snapshot missing)
  const historyReports = useMemo(() => {
    const mapByDate = new Map<string, DaySession>();
    allSessions.forEach((s) => {
      mapByDate.set(s.dateKey, s);
    });

    return Array.from(mapByDate.values())
      .filter((s) => s.status === 'closed')
      .sort((a, b) => b.dateKey.localeCompare(a.dateKey))
      .map((session) => {
        const dayEntries = allEntries.filter((e) => e.dateKey === session.dateKey);
        const computedShops: ShopSummarySnapshot[] = DEFAULT_SHOPS.map((shop) => {
          const se = dayEntries
            .filter((e) => e.shopId === shop.id)
            .sort((a, b) => b.timeMs - a.timeMs);
          const inList = se.filter((e) => e.type === 'in');
          const closingList = se.filter((e) => e.type === 'closing');
          return {
            shopId: shop.id,
            name: shop.name,
            subtitle: shop.subtitle,
            totalInKg: inList.reduce((acc, e) => acc + e.kg, 0),
            latestClosingKg: closingList.length > 0 ? closingList[0].kg : null,
            deliveriesCount: inList.length,
            entriesCount: se.length,
          };
        });

        const hasLiveEntries = dayEntries.length > 0;
        const shopSummaries = hasLiveEntries
          ? computedShops
          : session.shopSummaries || computedShops;

        const totalInKg = hasLiveEntries
          ? computedShops.reduce((acc, s) => acc + s.totalInKg, 0)
          : session.totalInKg ?? 0;

        const totalClosingKg = hasLiveEntries
          ? computedShops.reduce((acc, s) => acc + (s.latestClosingKg ?? 0), 0)
          : session.totalClosingKg ?? 0;

        const totalDeliveries = hasLiveEntries
          ? computedShops.reduce((acc, s) => acc + s.deliveriesCount, 0)
          : session.totalDeliveries ?? 0;

        return {
          session,
          totalInKg,
          totalClosingKg,
          totalDeliveries,
          shopSummaries,
        };
      });
  }, [allSessions, allEntries]);

  // ============================================================
  // Firestore Mutations
  // ============================================================
  const handleOpenDay = async () => {
    setActionLoading(true);
    try {
      const sessionRef = doc(db, SESSIONS_COLLECTION_PATH, selectedDate);
      await setDoc(
        sessionRef,
        {
          date: selectedDate,
          dateKey: selectedDate,
          status: 'open',
          isOpen: true,
          openedAt: serverTimestamp(),
          closedAt: null,
          cycleStart: '12:00 AM',
          openedBy: 'മാനേജർ',
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      showToast('success', `${formatShortDate(selectedDate)} - ദിവസം വിജയകരമായി തുറന്നു.`);
    } catch (error) {
      console.error('Open day error:', error);
      showToast('error', formatFirestoreErrorMessage(error));
    } finally {
      setActionLoading(false);
    }
  };

  const handleCloseDayConfirmed = async () => {
    setActionLoading(true);
    try {
      const sessionRef = doc(db, SESSIONS_COLLECTION_PATH, selectedDate);
      const shopSummaries: ShopSummarySnapshot[] = shopMetricsList.map((m) => ({
        shopId: m.shop.id,
        name: m.shop.name,
        subtitle: m.shop.subtitle,
        totalInKg: m.totalInKg,
        latestClosingKg: m.latestClosingKg,
        deliveriesCount: m.deliveriesCount,
        entriesCount: m.entriesCount,
      }));

      await setDoc(
        sessionRef,
        {
          date: selectedDate,
          dateKey: selectedDate,
          status: 'closed',
          isOpen: false,
          closedAt: serverTimestamp(),
          cycleStart: '12:00 AM',
          closedBy: 'മാനേജർ',
          totalInKg: kpiTotals.totalInKg,
          totalClosingKg: kpiTotals.totalClosingKg,
          totalDeliveries: kpiTotals.totalDeliveries,
          shopSummaries,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      setConfirmCloseOpen(false);
      showToast('success', `${formatShortDate(selectedDate)} - ദിവസം അവസാനിപ്പിച്ച് റിപ്പോർട്ട് സേവ് ചെയ്തു.`);
    } catch (error) {
      console.error('Close day error:', error);
      showToast('error', formatFirestoreErrorMessage(error));
    } finally {
      setActionLoading(false);
    }
  };

  const handleDeleteEntryConfirmed = async () => {
    if (!entryToDelete) return;
    setActionLoading(true);
    try {
      await deleteDoc(doc(db, ENTRIES_COLLECTION_PATH, entryToDelete.id));
      showToast('success', `${entryToDelete.fishName} (${formatKg(entryToDelete.kg)} kg) എൻട്രി നീക്കം ചെയ്തു.`);
      setEntryToDelete(null);
    } catch (error) {
      console.error('Delete entry error:', error);
      showToast('error', formatFirestoreErrorMessage(error));
    } finally {
      setActionLoading(false);
    }
  };

  const isLoading = !entriesLoaded || !sessionsLoaded;
  const isDayOpen = currentSession?.status === 'open';
  const isDayClosed = currentSession?.status === 'closed';
  const isToday = selectedDate === todayKey;

  // ============================================================
  // Loading Screen (with FISHERMAN logo)
  // ============================================================
  if (isLoading) {
    return (
      <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden px-6">
        <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
          <div className="animate-float-slow absolute -top-24 -left-24 h-80 w-80 rounded-full bg-orange-300/35 blur-3xl" />
          <div className="animate-float-reverse absolute right-[-60px] bottom-[-60px] h-96 w-96 rounded-full bg-amber-300/30 blur-3xl" />
        </div>

        <div className="animate-scale-in flex w-full max-w-sm flex-col items-center rounded-3xl border border-white/80 bg-white/75 p-10 text-center shadow-[0_20px_60px_rgba(234,88,12,0.10),inset_0_1px_0_rgba(255,255,255,0.95)] backdrop-blur-xl">
          <BrandLogo className="mb-6 h-24 w-auto" />
          <div className="mb-4 h-1.5 w-36 overflow-hidden rounded-full bg-orange-100">
            <div className="h-full w-1/2 animate-[pulse_1.2s_ease-in-out_infinite] rounded-full bg-gradient-to-r from-orange-500 to-amber-400" />
          </div>
          <h1 className="text-base font-bold text-stone-900">മാനേജർ ഡാഷ്ബോർഡ്</h1>
          <p className="mt-1 text-sm text-stone-500">തത്സമയ വിവരങ്ങൾ ലോഡ് ചെയ്യുന്നു...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="relative min-h-screen pb-14">
      {/* Ambient Liquid Glass Background Blur Circles */}
      <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden" aria-hidden="true">
        <div className="animate-float-slow absolute -top-28 -left-24 h-[420px] w-[420px] rounded-full bg-orange-300/30 blur-3xl" />
        <div className="animate-float-reverse absolute top-24 -right-32 h-[460px] w-[460px] rounded-full bg-amber-200/40 blur-3xl" />
        <div className="animate-float-slow absolute bottom-[-120px] left-1/3 h-[380px] w-[380px] rounded-full bg-orange-200/35 blur-3xl" />
      </div>

      {/* ============================================================
          Sticky Header (Compact & Liquid Glass)
          ============================================================ */}
      <header className="sticky top-0 z-30 border-b border-orange-100/80 bg-white/75 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-2.5 sm:px-6 lg:px-8">
          {/* Brand Zone */}
          <button
            type="button"
            onClick={() => {
              setSelectedDate(todayKey);
              setSelectedShopId(null);
            }}
            className="flex items-center gap-3 rounded-2xl py-1 pr-2 text-left transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 shrink-0"
            title="ഇന്നത്തെ ഡാഷ്ബോർഡിലേക്ക് മടങ്ങുക"
          >
            <BrandLogo className="h-9 sm:h-11 w-auto" />
            <div className="hidden sm:block border-l border-orange-200/80 pl-3">
              <div className="text-sm font-bold leading-tight text-stone-900 whitespace-nowrap">
                മാനേജർ ഡാഷ്ബോർഡ്
              </div>
              <div className="text-[11px] font-medium text-stone-500 whitespace-nowrap">
                6 കടകളുടെ തത്സമയ വിവരങ്ങൾ
              </div>
            </div>
          </button>

          {/* Right Controls: Date Switcher + History Modal */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <div className="hidden md:flex items-center gap-1 rounded-2xl border border-orange-100 bg-white/70 p-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.9)]">
              <button
                type="button"
                onClick={() => setSelectedDate((prev) => shiftDateKey(prev, -1))}
                aria-label="മുൻ ദിവസം"
                className="flex h-8 w-8 items-center justify-center rounded-xl text-stone-600 transition-colors hover:bg-orange-50 hover:text-orange-600 focus-visible:outline-2 focus-visible:outline-orange-500"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  const input = dateInputRef.current;
                  if (!input) return;
                  if (typeof input.showPicker === 'function') {
                    input.showPicker();
                  } else {
                    input.focus();
                  }
                }}
                className="relative flex items-center gap-1.5 rounded-xl px-2.5 py-1 text-xs font-semibold text-stone-800 transition-colors hover:bg-orange-50 whitespace-nowrap"
              >
                <Calendar className="h-3.5 w-3.5 text-orange-500" />
                <span className="tabular-nums">{isToday ? 'ഇന്ന്' : formatShortDate(selectedDate)}</span>
                <input
                  ref={dateInputRef}
                  type="date"
                  value={selectedDate}
                  onChange={(e) => {
                    if (e.target.value) setSelectedDate(e.target.value);
                  }}
                  aria-label="തീയതി തിരഞ്ഞെടുക്കുക"
                  className="absolute inset-0 h-full w-full opacity-0"
                />
              </button>
              <button
                type="button"
                onClick={() => setSelectedDate((prev) => shiftDateKey(prev, 1))}
                aria-label="അടുത്ത ദിവസം"
                className="flex h-8 w-8 items-center justify-center rounded-xl text-stone-600 transition-colors hover:bg-orange-50 hover:text-orange-600 focus-visible:outline-2 focus-visible:outline-orange-500"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setHistoryOpen(true)}
              className="flex min-h-[40px] items-center gap-2 rounded-2xl border border-orange-200/80 bg-gradient-to-b from-white to-orange-50/80 px-3.5 py-2 text-xs font-semibold text-orange-700 shadow-[0_4px_14px_rgba(234,88,12,0.08)] transition-all hover:border-orange-300 hover:shadow-[0_6px_18px_rgba(234,88,12,0.14)] active:scale-[0.98] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-orange-500"
            >
              <History className="h-4 w-4" />
              <span>ചരിത്രം</span>
              {historyReports.length > 0 && (
                <span className="ml-0.5 font-display text-[11px] font-bold text-orange-600 tabular-nums">
                  ({historyReports.length})
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 pt-5 sm:px-6 sm:pt-7 lg:px-8">
        {/* Error Banner (Firestore Permission / Network Errors) */}
        {dbError && (
          <div className="animate-fade-in flex flex-col gap-3 rounded-3xl border border-red-200/90 bg-red-50/90 p-5 text-red-900 shadow-sm backdrop-blur-xl sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
              <div>
                <p className="text-sm font-bold">കണക്ഷൻ / അനുമതി പ്രശ്നം</p>
                <p className="mt-0.5 text-xs leading-relaxed text-red-800">{dbError}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setRetryCounter((c) => c + 1)}
              className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-2xl bg-red-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-700 shrink-0 whitespace-nowrap"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>വീണ്ടും ശ്രമിക്കുക</span>
            </button>
          </div>
        )}

        {/* Mobile Date Picker Bar */}
        <div className="flex md:hidden items-center justify-between gap-2 rounded-2xl border border-white/80 bg-white/75 p-2 shadow-[0_6px_24px_rgba(234,88,12,0.06)] backdrop-blur-xl">
          <button
            type="button"
            onClick={() => setSelectedDate((prev) => shiftDateKey(prev, -1))}
            aria-label="മുൻ ദിവസം"
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-orange-50/80 text-orange-700 active:scale-95"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <label className="relative flex flex-1 items-center justify-center gap-2 rounded-xl px-2 py-2 text-sm font-bold text-stone-800">
            <Calendar className="h-4 w-4 text-orange-500 shrink-0" />
            <span className="truncate">{isToday ? 'ഇന്ന്' : formatShortDate(selectedDate)}</span>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => {
                if (e.target.value) setSelectedDate(e.target.value);
              }}
              aria-label="തീയതി തിരഞ്ഞെടുക്കുക"
              className="absolute inset-0 h-full w-full opacity-0"
            />
          </label>
          <button
            type="button"
            onClick={() => setSelectedDate((prev) => shiftDateKey(prev, 1))}
            aria-label="അടുത്ത ദിവസം"
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-orange-50/80 text-orange-700 active:scale-95"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>

        {/* ============================================================
            Section 1: Day Session Control Card (Open / Close Day)
            ============================================================ */}
        <section className="rounded-3xl border border-white/85 bg-white/75 p-5 shadow-[0_12px_40px_rgba(234,88,12,0.07),inset_0_1px_0_rgba(255,255,255,0.95)] backdrop-blur-xl sm:p-7">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
            {/* Left: Date, Cycle & Live Session Status */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-3 text-xs font-medium text-stone-600">
                <span className="inline-flex items-center gap-1.5 font-semibold text-stone-900">
                  {isDayOpen ? (
                    <>
                      <span className="inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500 shadow-[0_0_0_4px_rgba(16,185,129,0.18)]" />
                      <span>ദിവസം സജീവം (Open)</span>
                    </>
                  ) : isDayClosed ? (
                    <>
                      <Lock className="h-3.5 w-3.5 text-orange-600" />
                      <span>ദിവസം അവസാനിപ്പിച്ചു (Closed)</span>
                    </>
                  ) : (
                    <>
                      <Clock className="h-3.5 w-3.5 text-amber-600" />
                      <span>ആരംഭിച്ചിട്ടില്ല</span>
                    </>
                  )}
                </span>
                <span aria-hidden="true" className="text-stone-300">·</span>
                <span>12:00 AM സൈക്കിൾ</span>
                {!isToday && (
                  <>
                    <span aria-hidden="true" className="text-stone-300">·</span>
                    <button
                      type="button"
                      onClick={() => setSelectedDate(todayKey)}
                      className="font-semibold text-orange-600 underline-offset-4 hover:underline"
                    >
                      ഇന്നത്തേക്ക് മടങ്ങുക
                    </button>
                  </>
                )}
              </div>

              <div>
                <h1 className="text-2xl font-extrabold tracking-tight text-stone-900 sm:text-3xl text-balance">
                  {formatMalayalamDate(selectedDate)}
                </h1>
                <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-stone-600 sm:text-sm">
                  <span className="inline-flex items-center gap-1.5 tabular-nums">
                    <Play className="h-3.5 w-3.5 text-emerald-600" />
                    <span className="text-stone-500">തുറന്ന സമയം:</span>
                    <strong className="font-semibold text-stone-800">
                      {currentSession?.openedAt ? formatTime(currentSession.openedAt) : '—'}
                    </strong>
                  </span>
                  <span className="inline-flex items-center gap-1.5 tabular-nums">
                    <Lock className="h-3.5 w-3.5 text-orange-600" />
                    <span className="text-stone-500">അവസാനിപ്പിച്ച സമയം:</span>
                    <strong className="font-semibold text-stone-800">
                      {currentSession?.closedAt ? formatTime(currentSession.closedAt) : '—'}
                    </strong>
                  </span>
                </div>
              </div>
            </div>

            {/* Right: Prominent Open / Close Day Buttons */}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center shrink-0">
              <button
                type="button"
                disabled={actionLoading || isDayOpen}
                onClick={handleOpenDay}
                className={`inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl px-6 py-3 text-sm font-bold transition-all active:scale-[0.98] whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 ${
                  isDayOpen
                    ? 'cursor-not-allowed border border-emerald-200 bg-emerald-50/80 text-emerald-700'
                    : 'bg-gradient-to-r from-orange-500 via-orange-500 to-amber-500 text-white shadow-[0_10px_24px_rgba(234,88,12,0.28)] hover:brightness-105'
                }`}
              >
                {isDayOpen ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                ) : (
                  <Play className="h-4 w-4 shrink-0 fill-current" />
                )}
                <span>ദിവസം തുടങ്ങുക (Open Day)</span>
              </button>

              <button
                type="button"
                disabled={actionLoading || isDayClosed}
                onClick={() => setConfirmCloseOpen(true)}
                className={`inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl px-6 py-3 text-sm font-bold transition-all active:scale-[0.98] whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 ${
                  isDayClosed
                    ? 'cursor-not-allowed border border-orange-200 bg-orange-50/80 text-orange-700'
                    : 'border border-stone-200 bg-white text-stone-800 shadow-[0_6px_18px_rgba(28,25,23,0.06)] hover:border-orange-300 hover:bg-orange-50/70 hover:text-orange-700'
                }`}
              >
                <Lock className="h-4 w-4 shrink-0" />
                <span>ദിവസം അവസാനിപ്പിക്കുക (Close Day)</span>
              </button>
            </div>
          </div>
        </section>

        {/* ============================================================
            Section 2: Summary KPI Cards (3 Core Metrics)
            ============================================================ */}
        <section
          aria-label="ഇന്നത്തെ സംഗ്രഹം"
          className="grid grid-cols-1 gap-4 sm:grid-cols-3 sm:gap-5"
        >
          {/* KPI 1: Total In kg */}
          <div className="group relative overflow-hidden rounded-3xl border border-white/85 bg-white/75 p-6 shadow-[0_10px_32px_rgba(234,88,12,0.06),inset_0_1px_0_rgba(255,255,255,0.95)] backdrop-blur-xl transition-transform duration-200 hover:-translate-y-0.5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-stone-500 sm:text-sm">
                  ആകെ കയറിയ മീൻ
                </p>
                <div className="mt-2 flex items-baseline gap-1.5">
                  <span className="font-display text-3xl font-extrabold tracking-tight text-stone-900 tabular-nums sm:text-4xl">
                    {formatKg(kpiTotals.totalInKg)}
                  </span>
                  <span className="text-sm font-bold text-orange-600">kg</span>
                </div>
              </div>
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-orange-500 to-amber-400 text-white shadow-[0_8px_18px_rgba(234,88,12,0.25)]">
                <ArrowDownLeft className="h-6 w-6" />
              </div>
            </div>
            <p className="mt-3 text-xs text-stone-500">
              തിരഞ്ഞെടുത്ത ദിവസത്തെ ആകെ സ്റ്റോക്ക് ഇൻ
            </p>
          </div>

          {/* KPI 2: Total Closing Balance kg */}
          <div className="group relative overflow-hidden rounded-3xl border border-white/85 bg-white/75 p-6 shadow-[0_10px_32px_rgba(234,88,12,0.06),inset_0_1px_0_rgba(255,255,255,0.95)] backdrop-blur-xl transition-transform duration-200 hover:-translate-y-0.5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-stone-500 sm:text-sm">
                  ആകെ ക്ലോസിങ് ബാലൻസ്
                </p>
                <div className="mt-2 flex items-baseline gap-1.5">
                  <span className="font-display text-3xl font-extrabold tracking-tight text-stone-900 tabular-nums sm:text-4xl">
                    {formatKg(kpiTotals.totalClosingKg)}
                  </span>
                  <span className="text-sm font-bold text-amber-600">kg</span>
                </div>
              </div>
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-500 to-yellow-400 text-white shadow-[0_8px_18px_rgba(217,119,6,0.24)]">
                <Scale className="h-6 w-6" />
              </div>
            </div>
            <p className="mt-3 text-xs text-stone-500 tabular-nums">
              {kpiTotals.shopsWithClosing} / {DEFAULT_SHOPS.length} കടകളിൽ ക്ലോസിങ് രേഖപ്പെടുത്തി
            </p>
          </div>

          {/* KPI 3: Total Deliveries */}
          <div className="group relative overflow-hidden rounded-3xl border border-white/85 bg-white/75 p-6 shadow-[0_10px_32px_rgba(234,88,12,0.06),inset_0_1px_0_rgba(255,255,255,0.95)] backdrop-blur-xl transition-transform duration-200 hover:-translate-y-0.5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-stone-500 sm:text-sm">
                  മൊത്തം ഡെലിവറികൾ
                </p>
                <div className="mt-2 flex items-baseline gap-1.5">
                  <span className="font-display text-3xl font-extrabold tracking-tight text-stone-900 tabular-nums sm:text-4xl">
                    {kpiTotals.totalDeliveries}
                  </span>
                  <span className="text-sm font-semibold text-stone-500">എണ്ണം</span>
                </div>
              </div>
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-stone-800 to-stone-700 text-white shadow-[0_8px_18px_rgba(28,25,23,0.18)]">
                <Truck className="h-6 w-6" />
              </div>
            </div>
            <p className="mt-3 text-xs text-stone-500 tabular-nums">
              ആകെ {entriesForDate.length} എൻട്രികൾ (ഇൻ &amp; ക്ലോസിങ്)
            </p>
          </div>
        </section>

        {/* ============================================================
            Section 3: 6 Shops Overview Grid
            ============================================================ */}
        <section aria-label="6 കടകളുടെ വിവരങ്ങൾ" className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-lg font-extrabold text-stone-900 sm:text-xl">
                കടകൾ (6 എണ്ണം)
              </h2>
              <p className="text-xs text-stone-500 sm:text-sm">
                വിശദമായ എൻട്രികൾ കാണാൻ ഏതെങ്കിലും കടയിൽ ക്ലിക്ക് ചെയ്യുക
              </p>
            </div>

            {/* Interactive Filter Segmented Control */}
            <div
              role="group"
              aria-label="കടകൾ ഫിൽട്ടർ ചെയ്യുക"
              className="inline-flex self-start rounded-2xl border border-white/80 bg-white/70 p-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.9)] backdrop-blur-xl sm:self-auto"
            >
              {[
                { key: 'all' as const, label: 'എല്ലാ കടകളും' },
                { key: 'in' as const, label: 'കയറിയവ' },
                { key: 'closing' as const, label: 'ക്ലോസിങ് ഉള്ളവ' },
              ].map((tab) => {
                const active = shopGridFilter === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setShopGridFilter(tab.key)}
                    className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-all whitespace-nowrap focus-visible:outline-2 focus-visible:outline-orange-500 ${
                      active
                        ? 'bg-gradient-to-r from-orange-500 to-amber-500 text-white shadow-sm'
                        : 'text-stone-600 hover:text-orange-700'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          {visibleShops.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-3xl border border-white/85 bg-white/70 px-6 py-14 text-center backdrop-blur-xl">
              <Store className="h-10 w-10 text-orange-300" />
              <p className="mt-3 text-sm font-bold text-stone-800">
                ഈ ഫിൽട്ടറിൽ കടകളൊന്നും ലഭ്യമല്ല
              </p>
              <p className="mt-1 text-xs text-stone-500">
                തിരഞ്ഞെടുത്ത തീയതിയിൽ ഇതുവരെ വിവരങ്ങൾ രേഖപ്പെടുത്തിയിട്ടില്ല.
              </p>
              <button
                type="button"
                onClick={() => setShopGridFilter('all')}
                className="mt-4 rounded-2xl bg-orange-50 px-4 py-2 text-xs font-semibold text-orange-700 transition-colors hover:bg-orange-100"
              >
                എല്ലാ കടകളും കാണിക്കുക
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 sm:gap-5">
              {visibleShops.map((metrics, index) => {
                const { shop, totalInKg, latestClosingKg, deliveriesCount, lastEntryTime } =
                  metrics;
                const progressPct =
                  maxShopInKg > 0 ? Math.min(100, Math.round((totalInKg / maxShopInKg) * 100)) : 0;

                return (
                  <button
                    key={shop.id}
                    type="button"
                    onClick={() => {
                      setSelectedShopId(shop.id);
                      setDrawerFilter('all');
                    }}
                    className="group flex flex-col justify-between rounded-3xl border border-white/85 bg-white/75 p-6 text-left shadow-[0_10px_32px_rgba(234,88,12,0.06),inset_0_1px_0_rgba(255,255,255,0.95)] backdrop-blur-xl transition-all duration-200 hover:-translate-y-1 hover:border-orange-200 hover:bg-white/90 hover:shadow-[0_18px_40px_rgba(234,88,12,0.12)] active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500"
                  >
                    {/* Card Header */}
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="text-xs font-medium text-stone-400 tabular-nums">
                            0{index + 1} · {shop.subtitle}
                          </div>
                          <h3 className="mt-0.5 text-xl font-extrabold text-stone-900 transition-colors group-hover:text-orange-600">
                            {shop.name}
                          </h3>
                        </div>
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-orange-50 text-orange-600 transition-colors group-hover:bg-orange-500 group-hover:text-white">
                          <Store className="h-5 w-5" />
                        </div>
                      </div>

                      {/* Divider */}
                      <div className="my-5 h-px bg-gradient-to-r from-orange-100 via-orange-200/60 to-transparent" />

                      {/* Two Key Metrics */}
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <div className="text-xs font-medium text-stone-500">കയറിയ മീൻ</div>
                          <div className="mt-1 flex items-baseline gap-1">
                            <span className="font-display text-2xl font-extrabold text-stone-900 tabular-nums">
                              {formatKg(totalInKg)}
                            </span>
                            <span className="text-xs font-bold text-orange-600">kg</span>
                          </div>
                        </div>

                        <div>
                          <div className="text-xs font-medium text-stone-500">ലാസ്റ്റ് ബാലൻസ്</div>
                          <div className="mt-1 flex items-baseline gap-1">
                            {latestClosingKg !== null ? (
                              <>
                                <span className="font-display text-2xl font-extrabold text-amber-700 tabular-nums">
                                  {formatKg(latestClosingKg)}
                                </span>
                                <span className="text-xs font-bold text-amber-600">kg</span>
                              </>
                            ) : (
                              <span className="text-sm font-semibold text-stone-400">
                                രേഖപ്പെടുത്തിയിട്ടില്ല
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Proportional Orange Bar */}
                      <div className="mt-5 h-1.5 w-full overflow-hidden rounded-full bg-orange-100/80">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-orange-500 to-amber-400 transition-all duration-300"
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                    </div>

                    {/* Footer Meta */}
                    <div className="mt-4 flex items-center justify-between gap-2 text-xs text-stone-500">
                      <span className="tabular-nums">
                        {deliveriesCount} ഡെലിവറി
                        {lastEntryTime && (
                          <>
                            <span className="mx-1.5 text-stone-300">·</span>
                            {formatTime(lastEntryTime)}
                          </>
                        )}
                      </span>
                      <span className="inline-flex items-center gap-1 font-semibold text-orange-600 transition-transform group-hover:translate-x-0.5 whitespace-nowrap">
                        വിവരങ്ങൾ
                        <ChevronRight className="h-3.5 w-3.5" />
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Quiet Footer */}
        <footer className="pt-4 text-center text-xs text-stone-400">
          FISHERMAN · മാനേജർ ഡാഷ്ബോർഡ് · തത്സമയ ഡാറ്റാ സിങ്ക് ({APP_ID})
        </footer>
      </main>

      {/* ============================================================
          Shop Detail Side Drawer
          ============================================================ */}
      {selectedShopMetrics && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label={`${selectedShopMetrics.shop.name} വിശദവിവരങ്ങൾ`}
        >
          {/* Backdrop */}
          <div
            onClick={() => setSelectedShopId(null)}
            className="animate-fade-in fixed inset-0 bg-stone-900/35 backdrop-blur-sm"
          />

          {/* Glass Side Panel */}
          <aside className="animate-drawer-in relative z-10 flex h-full w-full max-w-lg flex-col border-l border-white/80 bg-[#fffaf5]/95 shadow-[-20px_0_60px_rgba(28,25,23,0.16)] backdrop-blur-2xl">
            {/* Drawer Header */}
            <div className="flex items-start justify-between gap-4 border-b border-orange-100/90 bg-white/75 px-6 py-5 backdrop-blur-xl">
              <div>
                <div className="text-xs font-medium text-stone-500">
                  {selectedShopMetrics.shop.subtitle} · {formatShortDate(selectedDate)}
                </div>
                <h2 className="mt-0.5 text-2xl font-extrabold text-stone-900">
                  {selectedShopMetrics.shop.name}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedShopId(null)}
                aria-label="അടയ്ക്കുക"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-orange-50 text-stone-600 transition-colors hover:bg-orange-100 hover:text-orange-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Shop Summary Strip */}
            <div className="grid grid-cols-3 divide-x divide-orange-100 border-b border-orange-100/90 bg-white/60 px-2 py-4 text-center">
              <div className="px-2">
                <div className="text-[11px] font-medium text-stone-500">കയറിയ മീൻ</div>
                <div className="mt-0.5 font-display text-lg font-extrabold text-stone-900 tabular-nums">
                  {formatKg(selectedShopMetrics.totalInKg)}
                  <span className="ml-0.5 text-xs font-bold text-orange-600">kg</span>
                </div>
              </div>
              <div className="px-2">
                <div className="text-[11px] font-medium text-stone-500">ലാസ്റ്റ് ബാലൻസ്</div>
                <div className="mt-0.5 font-display text-lg font-extrabold text-amber-700 tabular-nums">
                  {selectedShopMetrics.latestClosingKg !== null ? (
                    <>
                      {formatKg(selectedShopMetrics.latestClosingKg)}
                      <span className="ml-0.5 text-xs font-bold text-amber-600">kg</span>
                    </>
                  ) : (
                    '—'
                  )}
                </div>
              </div>
              <div className="px-2">
                <div className="text-[11px] font-medium text-stone-500">എൻട്രികൾ</div>
                <div className="mt-0.5 font-display text-lg font-extrabold text-stone-900 tabular-nums">
                  {selectedShopMetrics.entriesCount}
                </div>
              </div>
            </div>

            {/* Filter Tabs */}
            <div className="px-6 pt-4">
              <div className="grid grid-cols-3 gap-1 rounded-2xl border border-orange-100/80 bg-white/75 p-1">
                {[
                  { key: 'all' as const, label: 'എല്ലാം' },
                  { key: 'in' as const, label: 'സ്റ്റോക്ക് ഇൻ' },
                  { key: 'closing' as const, label: 'ക്ലോസിങ്' },
                ].map((tab) => {
                  const active = drawerFilter === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setDrawerFilter(tab.key)}
                      className={`rounded-xl py-2 text-xs font-semibold transition-all whitespace-nowrap ${
                        active
                          ? 'bg-gradient-to-r from-orange-500 to-amber-500 text-white shadow-sm'
                          : 'text-stone-600 hover:text-orange-700'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Entries List */}
            <div className="flex-1 overflow-y-auto px-6 py-4">
              {drawerEntries.length === 0 ? (
                <div className="flex h-full min-h-[260px] flex-col items-center justify-center rounded-3xl border border-dashed border-orange-200 bg-white/50 p-8 text-center">
                  <Fish className="h-10 w-10 text-orange-300" />
                  <p className="mt-3 text-sm font-bold text-stone-800">
                    ഈ ദിവസം എൻട്രികളൊന്നുമില്ല
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-stone-500">
                    ഡ്രൈവർ ആപ്പിൽ നിന്ന് എൻട്രികൾ ചേർക്കുമ്പോൾ ഇവിടെ തത്സമയം കാണാവുന്നതാണ്.
                  </p>
                </div>
              ) : (
                <ul className="space-y-3">
                  {drawerEntries.map((entry) => {
                    const isClosing = entry.type === 'closing';
                    return (
                      <li
                        key={entry.id}
                        className="rounded-2xl border border-white/90 bg-white/85 p-4 shadow-[0_6px_20px_rgba(234,88,12,0.05)] transition-colors hover:border-orange-200"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-bold ${
                                  isClosing
                                    ? 'bg-amber-100 text-amber-800'
                                    : 'bg-orange-100 text-orange-800'
                                }`}
                              >
                                {isClosing ? (
                                  <ArrowUpRight className="h-3 w-3" />
                                ) : (
                                  <ArrowDownLeft className="h-3 w-3" />
                                )}
                                {isClosing ? 'ക്ലോസിങ്' : 'സ്റ്റോക്ക് ഇൻ'}
                              </span>
                              <span className="text-xs font-medium text-stone-500 tabular-nums">
                                {formatTime(entry.timestamp)}
                              </span>
                            </div>

                            <div className="mt-2 flex items-baseline justify-between gap-3">
                              <h4 className="truncate text-base font-bold text-stone-900">
                                {entry.fishName}
                              </h4>
                              <div className="shrink-0 font-display text-lg font-extrabold text-stone-900 tabular-nums">
                                {formatKg(entry.kg)}
                                <span
                                  className={`ml-0.5 text-xs font-bold ${
                                    isClosing ? 'text-amber-600' : 'text-orange-600'
                                  }`}
                                >
                                  kg
                                </span>
                              </div>
                            </div>

                            <div className="mt-1.5 flex items-center gap-1.5 text-xs text-stone-600">
                              <User className="h-3.5 w-3.5 text-stone-400 shrink-0" />
                              <span className="truncate">{entry.driverName}</span>
                            </div>

                            {entry.notes && (
                              <p className="mt-2 flex items-start gap-1.5 rounded-xl bg-orange-50/70 px-2.5 py-1.5 text-xs text-stone-600">
                                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-orange-500" />
                                <span>{entry.notes}</span>
                              </p>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() => setEntryToDelete(entry)}
                            aria-label="എൻട്രി നീക്കം ചെയ്യുക"
                            title="എൻട്രി നീക്കം ചെയ്യുക"
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-stone-400 transition-colors hover:bg-red-50 hover:text-red-600 focus-visible:outline-2 focus-visible:outline-red-500"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* ============================================================
          History Modal (Closed Daily Reports)
          ============================================================ */}
      {historyOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="മുൻകാല റിപ്പോർട്ടുകൾ"
        >
          <div
            onClick={() => setHistoryOpen(false)}
            className="animate-fade-in fixed inset-0 bg-stone-900/35 backdrop-blur-sm"
          />

          <div className="animate-scale-in relative z-10 flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-white/85 bg-[#fffaf5]/95 shadow-[0_24px_80px_rgba(28,25,23,0.22)] backdrop-blur-2xl">
            {/* Modal Header */}
            <div className="flex items-center justify-between gap-4 border-b border-orange-100 bg-white/80 px-6 py-5">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-orange-500 to-amber-500 text-white shadow-sm">
                  <FileText className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-lg font-extrabold text-stone-900 sm:text-xl">
                    ദിവസേന റിപ്പോർട്ട് ചരിത്രം
                  </h2>
                  <p className="text-xs text-stone-500">
                    അവസാനിപ്പിച്ച മുൻകാല ദിവസങ്ങളുടെ സമ്പൂർണ്ണ കണക്കുകൾ
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setHistoryOpen(false)}
                aria-label="അടയ്ക്കുക"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-orange-50 text-stone-600 hover:bg-orange-100 hover:text-orange-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Quick Date Picker inside History Modal */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-orange-100/80 bg-white/50 px-6 py-3">
              <span className="text-xs font-semibold text-stone-600">
                ഏതെങ്കിലും തീയതി നേരിട്ട് തുറക്കുക:
              </span>
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => {
                    if (e.target.value) {
                      setSelectedDate(e.target.value);
                      setHistoryOpen(false);
                    }
                  }}
                  aria-label="റിപ്പോർട്ട് തീയതി തിരഞ്ഞെടുക്കുക"
                  className="rounded-xl border border-orange-200 bg-white px-3 py-1.5 text-xs font-semibold text-stone-800 outline-none focus:border-orange-500"
                />
                <button
                  type="button"
                  onClick={() => {
                    setSelectedDate(shiftDateKey(todayKey, -1));
                    setHistoryOpen(false);
                  }}
                  className="rounded-xl bg-orange-50 px-3 py-1.5 text-xs font-semibold text-orange-700 hover:bg-orange-100 whitespace-nowrap"
                >
                  ഇന്നലെ
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedDate(todayKey);
                    setHistoryOpen(false);
                  }}
                  className="rounded-xl bg-orange-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-orange-600 whitespace-nowrap"
                >
                  ഇന്ന്
                </button>
              </div>
            </div>

            {/* Reports List */}
            <div className="flex-1 overflow-y-auto p-6">
              {historyReports.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-orange-200 bg-white/60 px-6 py-14 text-center">
                  <History className="h-10 w-10 text-orange-300" />
                  <p className="mt-3 text-sm font-bold text-stone-800">
                    അവസാനിപ്പിച്ച റിപ്പോർട്ടുകളൊന്നും ഇതുവരെയില്ല
                  </p>
                  <p className="mt-1 max-w-sm text-xs leading-relaxed text-stone-500">
                    &quot;ദിവസം അവസാനിപ്പിക്കുക (Close Day)&quot; അമർത്തുമ്പോൾ ആ ദിവസത്തെ പൂർണ്ണ റിപ്പോർട്ട് ഇവിടെ സൂക്ഷിക്കപ്പെടും.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {historyReports.map((report) => {
                    const expanded = expandedHistoryDate === report.session.dateKey;
                    return (
                      <div
                        key={report.session.dateKey}
                        className="overflow-hidden rounded-3xl border border-white/90 bg-white/85 shadow-[0_8px_28px_rgba(234,88,12,0.06)]"
                      >
                        <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="text-base font-extrabold text-stone-900">
                                {formatMalayalamDate(report.session.dateKey)}
                              </h3>
                              <span className="inline-flex items-center gap-1 rounded-lg bg-orange-100 px-2 py-0.5 text-[11px] font-bold text-orange-800">
                                <Lock className="h-3 w-3" />
                                അവസാനിപ്പിച്ചു
                              </span>
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-500 tabular-nums">
                              <span>
                                തുറന്നത്: {formatTime(report.session.openedAt)}
                              </span>
                              <span>·</span>
                              <span>
                                അടച്ചത്: {formatTime(report.session.closedAt)}
                              </span>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-4">
                            <div className="text-right">
                              <div className="text-[11px] text-stone-500">ആകെ ഇൻ</div>
                              <div className="font-display text-base font-extrabold text-stone-900 tabular-nums">
                                {formatKg(report.totalInKg)} kg
                              </div>
                            </div>
                            <div className="text-right">
                              <div className="text-[11px] text-stone-500">ക്ലോസിങ്</div>
                              <div className="font-display text-base font-extrabold text-amber-700 tabular-nums">
                                {formatKg(report.totalClosingKg)} kg
                              </div>
                            </div>
                            <div className="text-right">
                              <div className="text-[11px] text-stone-500">ഡെലിവറി</div>
                              <div className="font-display text-base font-extrabold text-stone-900 tabular-nums">
                                {report.totalDeliveries}
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Actions Bar */}
                        <div className="flex items-center justify-between gap-2 border-t border-orange-100/80 bg-orange-50/40 px-5 py-2.5">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedHistoryDate(expanded ? null : report.session.dateKey)
                            }
                            className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-700 hover:text-orange-700"
                          >
                            {expanded ? (
                              <ChevronUp className="h-4 w-4" />
                            ) : (
                              <ChevronDown className="h-4 w-4" />
                            )}
                            {expanded ? 'വിവരങ്ങൾ ചുരുക്കുക' : '6 കടകളുടെ വിവരങ്ങൾ കാണുക'}
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setSelectedDate(report.session.dateKey);
                              setHistoryOpen(false);
                            }}
                            className="text-xs font-bold text-orange-600 hover:text-orange-700 hover:underline underline-offset-4"
                          >
                            ഡാഷ്ബോർഡിൽ തുറക്കുക
                          </button>
                        </div>

                        {/* Expandable 6-Shop Breakdown */}
                        {expanded && (
                          <div className="border-t border-orange-100/80 bg-white/70 p-4">
                            <div className="overflow-x-auto">
                              <table className="w-full text-left text-xs">
                                <thead>
                                  <tr className="border-b border-orange-100 text-stone-500">
                                    <th className="py-2 pr-3 font-semibold">കട</th>
                                    <th className="py-2 px-3 text-right font-semibold">
                                      കയറിയ മീൻ (kg)
                                    </th>
                                    <th className="py-2 px-3 text-right font-semibold">
                                      ക്ലോസിങ് (kg)
                                    </th>
                                    <th className="py-2 pl-3 text-right font-semibold">
                                      ഡെലിവറി
                                    </th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-orange-50">
                                  {report.shopSummaries.map((shopRow) => (
                                    <tr key={shopRow.shopId}>
                                      <td className="py-2.5 pr-3">
                                        <span className="font-bold text-stone-800">
                                          {shopRow.name}
                                        </span>
                                        <span className="ml-1.5 text-[11px] text-stone-400">
                                          {shopRow.subtitle}
                                        </span>
                                      </td>
                                      <td className="py-2.5 px-3 text-right font-display font-bold text-stone-900 tabular-nums">
                                        {formatKg(shopRow.totalInKg)}
                                      </td>
                                      <td className="py-2.5 px-3 text-right font-display font-bold text-amber-700 tabular-nums">
                                        {shopRow.latestClosingKg !== null
                                          ? formatKg(shopRow.latestClosingKg)
                                          : '—'}
                                      </td>
                                      <td className="py-2.5 pl-3 text-right font-display font-semibold text-stone-600 tabular-nums">
                                        {shopRow.deliveriesCount}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ============================================================
          Confirm Close Day Modal
          ============================================================ */}
      {confirmCloseOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="ദിവസം അവസാനിപ്പിക്കുക സ്ഥിരീകരണം"
        >
          <div
            onClick={() => !actionLoading && setConfirmCloseOpen(false)}
            className="animate-fade-in fixed inset-0 bg-stone-900/40 backdrop-blur-sm"
          />

          <div className="animate-scale-in relative z-10 w-full max-w-md rounded-3xl border border-white/85 bg-[#fffaf5]/95 p-6 shadow-[0_24px_80px_rgba(28,25,23,0.22)] backdrop-blur-2xl">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-orange-100 text-orange-600">
                <Lock className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-lg font-extrabold text-stone-900">
                  ദിവസം അവസാനിപ്പിക്കണോ?
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-stone-600">
                  {formatMalayalamDate(selectedDate)} എന്ന ദിവസത്തെ റിപ്പോർട്ട് ക്ലോസ് ചെയ്ത് ചരിത്രത്തിൽ സേവ് ചെയ്യും.
                </p>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-3 gap-3 rounded-2xl border border-orange-100 bg-white/80 p-4 text-center">
              <div>
                <div className="text-[11px] text-stone-500">ആകെ ഇൻ</div>
                <div className="mt-0.5 font-display text-base font-extrabold text-stone-900 tabular-nums">
                  {formatKg(kpiTotals.totalInKg)} kg
                </div>
              </div>
              <div>
                <div className="text-[11px] text-stone-500">ക്ലോസിങ്</div>
                <div className="mt-0.5 font-display text-base font-extrabold text-amber-700 tabular-nums">
                  {formatKg(kpiTotals.totalClosingKg)} kg
                </div>
              </div>
              <div>
                <div className="text-[11px] text-stone-500">ഡെലിവറി</div>
                <div className="mt-0.5 font-display text-base font-extrabold text-stone-900 tabular-nums">
                  {kpiTotals.totalDeliveries}
                </div>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={actionLoading}
                onClick={() => setConfirmCloseOpen(false)}
                className="min-h-[44px] rounded-2xl border border-stone-200 bg-white px-5 py-2.5 text-sm font-semibold text-stone-700 hover:bg-stone-50"
              >
                റദ്ദാക്കുക
              </button>
              <button
                type="button"
                disabled={actionLoading}
                onClick={handleCloseDayConfirmed}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-orange-500 to-amber-500 px-5 py-2.5 text-sm font-bold text-white shadow-[0_8px_20px_rgba(234,88,12,0.28)] hover:brightness-105 disabled:opacity-60"
              >
                <Lock className="h-4 w-4" />
                <span>{actionLoading ? 'സേവ് ചെയ്യുന്നു...' : 'അവസാനിപ്പിക്കുക'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================
          Confirm Delete Entry Modal
          ============================================================ */}
      {entryToDelete && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="എൻട്രി നീക്കം ചെയ്യൽ സ്ഥിരീകരണം"
        >
          <div
            onClick={() => !actionLoading && setEntryToDelete(null)}
            className="animate-fade-in fixed inset-0 bg-stone-900/45 backdrop-blur-sm"
          />

          <div className="animate-scale-in relative z-10 w-full max-w-sm rounded-3xl border border-white/85 bg-[#fffaf5]/95 p-6 shadow-[0_24px_80px_rgba(28,25,23,0.25)] backdrop-blur-2xl">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-red-100 text-red-600">
                <Trash2 className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-stone-900">
                  എൻട്രി നീക്കം ചെയ്യണോ?
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-stone-600">
                  <strong>{entryToDelete.fishName}</strong> ({formatKg(entryToDelete.kg)} kg) —{' '}
                  {entryToDelete.driverName}. ഇത് ഡാറ്റാബേസിൽ നിന്ന് സ്ഥിരമായി നീക്കം ചെയ്യപ്പെടും.
                </p>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={actionLoading}
                onClick={() => setEntryToDelete(null)}
                className="min-h-[42px] rounded-2xl border border-stone-200 bg-white px-4 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50"
              >
                റദ്ദാക്കുക
              </button>
              <button
                type="button"
                disabled={actionLoading}
                onClick={handleDeleteEntryConfirmed}
                className="min-h-[42px] rounded-2xl bg-red-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-red-700 disabled:opacity-60"
              >
                {actionLoading ? 'നീക്കം ചെയ്യുന്നു...' : 'നീക്കം ചെയ്യുക'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================
          Floating Liquid Glass Toast
          ============================================================ */}
      {toast && (
        <div
          key={toast.id}
          role="status"
          aria-live="polite"
          className={`animate-toast-up fixed bottom-6 left-1/2 z-[70] flex max-w-[92vw] items-center gap-2.5 rounded-2xl border px-4 py-3 text-xs font-semibold shadow-[0_14px_40px_rgba(28,25,23,0.16)] backdrop-blur-xl sm:text-sm ${
            toast.type === 'error'
              ? 'border-red-200 bg-red-50/95 text-red-800'
              : toast.type === 'success'
                ? 'border-emerald-200 bg-white/95 text-emerald-800'
                : 'border-orange-200 bg-white/95 text-stone-800'
          }`}
        >
          {toast.type === 'error' ? (
            <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          )}
          <span>{toast.text}</span>
        </div>
      )}
    </div>
  );
}
