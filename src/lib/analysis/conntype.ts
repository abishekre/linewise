// Which kind of connection is this test running over?
//
// Browsers only *tell* us on Android Chrome (navigator.connection.type). Everywhere else we
// infer it from evidence: who owns the IP address (a mobile carrier's network means mobile
// data or a phone hotspot) and what kind of device this is. When the evidence is weak we say
// so, and the app asks once, after the test, instead of making everyone answer up front.

import type { ConnKind } from '../types';

export type ConnConfidence = 'detected' | 'you' | 'likely' | 'guess';

export interface ConnGuess {
  kind: ConnKind;
  confidence: ConnConfidence;
  why: string;
}

/** Networks that are mobile-only. Mixed ones (Jio, BSNL) can be fibre or mobile, so they're not here. */
const MOBILE_ASNS = new Set([
  'AS45609', // Bharti Airtel mobile (broadband is AS24560)
  'AS38266', // Vodafone Idea
  'AS55410', // Vodafone Idea
  'AS45271', // Idea Cellular
  'AS21928', // T-Mobile US
  'AS22394', // Verizon Wireless
  'AS6167', // Verizon Wireless (Cellco)
  'AS20057', // AT&T Mobility
  'AS12430', // Vodafone Spain mobile
]);
/** Networks that carry both home fibre and mobile traffic: the IP alone can't tell. */
const MIXED_ASNS = new Set(['AS55836' /* Reliance Jio */, 'AS9829' /* BSNL */]);
const MOBILE_WORDS = /\b(mobile|mobility|wireless|cellular|cellco|telecel|4g|5g|lte)\b/i;

export interface ConnEvidence {
  /** from navigator.connection.type, or 'unknown' */
  api: ConnKind;
  /** 'android' | 'ios' | 'windows' | 'macos' | 'linux' | ... */
  os: string;
  asn?: string;
  isp?: string;
}

export function inferConn(e: ConnEvidence): ConnGuess {
  if (e.api !== 'unknown') return { kind: e.api, confidence: 'detected', why: 'Reported by your browser' };

  const phone = e.os === 'android' || e.os === 'ios';
  const mobileNet = (e.asn && MOBILE_ASNS.has(e.asn)) || (!!e.isp && MOBILE_WORDS.test(e.isp));
  const mixed = !!e.asn && MIXED_ASNS.has(e.asn);
  const who = e.isp ? e.isp : 'your provider';

  if (mobileNet) {
    return phone
      ? { kind: 'cellular', confidence: 'likely', why: `${who} is a mobile network` }
      : { kind: 'cellular', confidence: 'likely', why: `${who} is a mobile network, so this computer is probably on a phone hotspot` };
  }
  if (!e.asn && !e.isp) return { kind: phone ? 'cellular' : 'wifi', confidence: 'guess', why: 'Network not identified yet' };
  if (phone) {
    return mixed
      ? { kind: 'wifi', confidence: 'guess', why: `${who} runs both home fibre and mobile data` }
      : { kind: 'wifi', confidence: 'likely', why: `${who} is home broadband, so this phone is on Wi-Fi` };
  }
  // A computer on home broadband: Wi-Fi or a cable. Laptops are usually Wi-Fi; we can't see which.
  return { kind: 'wifi', confidence: 'guess', why: 'Computers can be on Wi-Fi or a cable' };
}

export const connLabel: Record<ConnKind, string> = { wifi: 'Wi-Fi', cellular: 'Mobile data', ethernet: 'Cable', unknown: 'Unknown' };

/** Key a user's answer to the network it was given on. Mixed networks (fibre + mobile) key by IP. */
export function netKey(asn?: string, ip?: string): string | null {
  if (asn && !MIXED_ASNS.has(asn)) return asn;
  return ip ?? asn ?? null;
}
