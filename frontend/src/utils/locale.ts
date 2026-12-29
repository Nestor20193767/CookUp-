import type { CurrencyCode } from '../types';

export interface CurrencyMeta {
  code: CurrencyCode;
  symbol: string;
  country: string;
  labelEs: string;
  labelEn: string;
  placeholderEs: string;
  placeholderEn: string;
  zeroDecimalsWhenWhole?: boolean;
}

export const CURRENCIES: CurrencyMeta[] = [
  {
    code: 'PEN',
    symbol: 'S/',
    country: 'PE',
    labelEs: 'Soles (PE)',
    labelEn: 'Peruvian Sol (PE)',
    placeholderEs: 'Ej: 120.00 en soles',
    placeholderEn: 'e.g. 120.00 PEN',
  },
  {
    code: 'USD',
    symbol: 'US$',
    country: 'US',
    labelEs: 'Dólares (USA)',
    labelEn: 'US Dollar (USA)',
    placeholderEs: 'Ej: 35.00 en dólares',
    placeholderEn: 'e.g. 35.00 USD',
  },
  {
    code: 'COP',
    symbol: 'COP$',
    country: 'CO',
    labelEs: 'Pesos (CO)',
    labelEn: 'Colombian Peso (CO)',
    placeholderEs: 'Ej: 65000 en pesos',
    placeholderEn: 'e.g. 65000 COP',
    zeroDecimalsWhenWhole: true,
  },
  {
    code: 'MXN',
    symbol: 'MX$',
    country: 'MX',
    labelEs: 'Pesos (MX)',
    labelEn: 'Mexican Peso (MX)',
    placeholderEs: 'Ej: 450.00 en pesos',
    placeholderEn: 'e.g. 450.00 MXN',
  },
  {
    code: 'ARS',
    symbol: 'AR$',
    country: 'AR',
    labelEs: 'Pesos (AR)',
    labelEn: 'Argentine Peso (AR)',
    placeholderEs: 'Ej: 24000 en pesos',
    placeholderEn: 'e.g. 24000 ARS',
    zeroDecimalsWhenWhole: true,
  },
];

const CURRENCY_MAP: Record<string, CurrencyMeta> = Object.fromEntries(
  CURRENCIES.map((c) => [c.code, c])
);

export function isValidCurrency(val: unknown): val is CurrencyCode {
  return typeof val === 'string' && val in CURRENCY_MAP;
}

export function getCurrencyMeta(code?: string | null): CurrencyMeta {
  const key = (code || 'PEN').toUpperCase();
  return CURRENCY_MAP[key] || CURRENCY_MAP.PEN;
}

export function formatMoney(
  amount: number,
  currency?: string | null,
  compact = false
): string {
  const meta = getCurrencyMeta(currency);
  const rounded = Number.isFinite(amount) ? amount : 0;
  const isWhole = Math.abs(rounded - Math.round(rounded)) < 0.005;
  if (compact || (meta.zeroDecimalsWhenWhole && isWhole)) {
    return `${meta.symbol} ${Math.round(rounded).toLocaleString('en-US')}`;
  }
  return `${meta.symbol} ${rounded.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export interface DetectedRegion {
  countryCode: 'PE' | 'US' | 'CO' | 'MX' | 'AR';
  defaultCurrency: CurrencyCode;
  defaultCenter: [number, number];
  defaultLang: 'es' | 'en';
  timezone: string;
}

export function detectUserRegion(): DetectedRegion {
  let tz = '';
  let navLang = 'es';
  try {
    tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    navLang = (navigator.language || 'es').toLowerCase();
  } catch {
    // ignore
  }

  const defaultLang: 'es' | 'en' = navLang.startsWith('en') ? 'en' : 'es';
  const lowTz = tz.toLowerCase();

  // Colombia
  if (lowTz.includes('bogota')) {
    return {
      countryCode: 'CO',
      defaultCurrency: 'COP',
      defaultCenter: [4.711, -74.0721],
      defaultLang,
      timezone: tz,
    };
  }

  // México
  if (
    lowTz.includes('mexico') ||
    lowTz.includes('monterrey') ||
    lowTz.includes('cancun') ||
    lowTz.includes('tijuana') ||
    lowTz.includes('merida') ||
    lowTz.includes('chihuahua') ||
    lowTz.includes('mazatlan') ||
    lowTz.includes('hermosillo')
  ) {
    return {
      countryCode: 'MX',
      defaultCurrency: 'MXN',
      defaultCenter: [19.4326, -99.1332],
      defaultLang,
      timezone: tz,
    };
  }

  // Argentina
  if (lowTz.includes('argentina') || lowTz.includes('buenos_aires')) {
    return {
      countryCode: 'AR',
      defaultCurrency: 'ARS',
      defaultCenter: [-34.6037, -58.3816],
      defaultLang,
      timezone: tz,
    };
  }

  // USA
  if (
    lowTz.includes('new_york') ||
    lowTz.includes('detroit') ||
    lowTz.includes('indiana') ||
    lowTz.includes('miami') ||
    lowTz.includes('chicago') ||
    lowTz.includes('denver') ||
    lowTz.includes('phoenix') ||
    lowTz.includes('los_angeles') ||
    lowTz.includes('anchorage') ||
    lowTz.includes('honolulu') ||
    lowTz.startsWith('us/')
  ) {
    let center: [number, number] = [40.7128, -74.006]; // New York / East
    if (lowTz.includes('los_angeles')) center = [34.0522, -118.2437];
    else if (lowTz.includes('chicago')) center = [41.8781, -87.6298];
    else if (lowTz.includes('denver') || lowTz.includes('phoenix')) center = [33.4484, -112.074];
    else if (lowTz.includes('miami')) center = [25.7617, -80.1918];
    return {
      countryCode: 'US',
      defaultCurrency: 'USD',
      defaultCenter: center,
      defaultLang,
      timezone: tz,
    };
  }

  // Default: Perú (Lima)
  return {
    countryCode: 'PE',
    defaultCurrency: 'PEN',
    defaultCenter: [-12.1165, -77.0282],
    defaultLang,
    timezone: tz || 'America/Lima',
  };
}

/** Local calendar date YYYY-MM-DD (avoids UTC rollover bugs at night in Americas) */
export function getLocalIsoDate(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Local calendar year-month YYYY-MM */
export function getLocalYearMonth(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

const SHORT_MONTHS_ES = [
  'ene', 'feb', 'mar', 'abr', 'may', 'jun',
  'jul', 'ago', 'sep', 'oct', 'nov', 'dic',
];
const SHORT_MONTHS_EN = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

/** Formats YYYY-MM-DD cleanly without UTC shift (e.g. "29 dic" / "Dec 29"). */
export function formatShortDate(isoDate?: string | null, lang: 'es' | 'en' = 'es'): string {
  if (!isoDate || isoDate.length < 10) return isoDate || '';
  const [yStr, mStr, dStr] = isoDate.slice(0, 10).split('-');
  const y = Number(yStr);
  const m = Number(mStr) - 1;
  const d = Number(dStr);
  if (!Number.isFinite(y) || !Number.isFinite(m) || m < 0 || m > 11 || !Number.isFinite(d)) {
    return isoDate;
  }
  const curYear = new Date().getFullYear();
  if (lang === 'en') {
    const mon = SHORT_MONTHS_EN[m];
    return y === curYear ? `${mon} ${d}` : `${mon} ${d}, ${y}`;
  }
  const mon = SHORT_MONTHS_ES[m];
  return y === curYear ? `${d} ${mon}` : `${d} ${mon} ${y}`;
}
