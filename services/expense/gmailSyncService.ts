import Constants from 'expo-constants';
import { Platform } from 'react-native';
import AsyncStorage from '@/utils/storage';
import { useSettingsStore } from '@/store/useSettingsStore';
import { useExpenseStore } from '@/store/useExpenseStore';
import { createPendingTransactionFromText } from '@/utils/financialParser';
import { autoApproveTransaction, findMatchingExistingTransaction, resolvePendingAccount } from '@/services/expense/autoTrackService';
import { PendingTransaction } from '@/types/expense';

const GMAIL_SESSION_KEY = '@cashveil_gmail_session_v1';
const PROCESSED_IDS_KEY = '@cashveil_gmail_processed_ids_v2';

export interface GmailSession {
  accessToken: string;
  refreshToken?: string;
  expiresAt?: number;
  clientId?: string;
  userEmail: string;
  connectedAt: number;
}

export interface GmailSyncResult {
  success: boolean;
  syncedCount: number;
  error?: string;
}

function getDefaultGoogleClientId(): string {
  const platformClientId = Platform.OS === 'android'
    ? process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID || Constants.expoConfig?.extra?.googleAndroidClientId
    : Platform.OS === 'ios'
      ? process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || Constants.expoConfig?.extra?.googleIosClientId
      : process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || Constants.expoConfig?.extra?.googleWebClientId;
  return (
    platformClientId ||
    ''
  );
}

/**
 * Stores the active Gmail OAuth session.
 * Preserves an existing refresh token if Google omits it on re-consent for the same email.
 */
export async function saveGmailSession(
  sessionData: GmailSession | string,
  userEmail?: string,
  refreshToken?: string,
  expiresAt?: number
): Promise<void> {
  const existing = await getGmailSession();
  let session: GmailSession;
  if (typeof sessionData === 'string') {
    session = {
      accessToken: sessionData,
      userEmail: userEmail || 'Bank Gmail',
      refreshToken,
      expiresAt,
      connectedAt: Date.now(),
    };
  } else {
    session = { ...sessionData };
  }

  if (
    !session.refreshToken &&
    existing?.refreshToken &&
    (!existing.userEmail || !session.userEmail || existing.userEmail.toLowerCase() === session.userEmail.toLowerCase())
  ) {
    session.refreshToken = existing.refreshToken;
  }
  if (!session.clientId) {
    session.clientId = existing?.clientId || getDefaultGoogleClientId();
  }

  await AsyncStorage.setItem(GMAIL_SESSION_KEY, JSON.stringify(session));
}

/**
 * Retrieves the stored Gmail OAuth session.
 */
export async function getGmailSession(): Promise<GmailSession | null> {
  try {
    const raw = await AsyncStorage.getItem(GMAIL_SESSION_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as GmailSession;
  } catch {
    return null;
  }
}

/**
 * Disconnects Gmail and removes all local Gmail sync state.
 * Clearing processed IDs is intentional: a later connection starts fresh.
 */
export async function disconnectGmail(): Promise<void> {
  await Promise.all([
    AsyncStorage.removeItem(GMAIL_SESSION_KEY),
    AsyncStorage.removeItem(PROCESSED_IDS_KEY),
  ]);
}

interface RefreshTokenResult {
  accessToken: string | null;
  hardRevoked: boolean;
}

/**
 * Refreshes an expired Google access token and reports whether Google permanently revoked the grant.
 */
async function refreshGmailSessionToken(session: GmailSession): Promise<RefreshTokenResult> {
  if (!session.refreshToken) {
    return { accessToken: null, hardRevoked: false };
  }
  const clientId = session.clientId || getDefaultGoogleClientId();

  try {
    const bodyParams: Record<string, string> = {
      client_id: clientId,
      grant_type: 'refresh_token',
      refresh_token: session.refreshToken,
    };

    const formBody = Object.keys(bodyParams)
      .map((k) => encodeURIComponent(k) + '=' + encodeURIComponent(bodyParams[k]))
      .join('&');

    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: formBody,
    });

    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      const errCode = typeof data?.error === 'string' ? data.error : '';
      const hardRevoked =
        errCode === 'invalid_grant' ||
        errCode === 'unauthorized_client' ||
        errCode === 'invalid_client';
      console.warn('[GmailSync] Token refresh HTTP status:', res.status, errCode || '');
      return { accessToken: null, hardRevoked };
    }

    if (data.access_token) {
      const updated: GmailSession = {
        ...session,
        clientId,
        accessToken: data.access_token,
        refreshToken: data.refresh_token || session.refreshToken,
        expiresAt: Date.now() + (data.expires_in || 3600) * 1000,
      };
      await AsyncStorage.setItem(GMAIL_SESSION_KEY, JSON.stringify(updated));
      return { accessToken: data.access_token, hardRevoked: false };
    }
  } catch (err) {
    console.warn('[GmailSync] Refresh request failed:', err);
  }
  return { accessToken: null, hardRevoked: false };
}

/**
 * Refreshes an expired Google access token using the stored refresh token.
 */
export async function refreshGmailAccessToken(session: GmailSession): Promise<string | null> {
  const result = await refreshGmailSessionToken(session);
  return result.accessToken;
}

/**
 * Fetches user profile email from Google API using access token.
 */
export async function fetchGoogleUserEmail(accessToken: string): Promise<string | null> {
  try {
    const res = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data.email || null;
  } catch {
    return null;
  }
}

/**
 * Decodes Gmail's URL-safe base64 string to plain text.
 */
function decodeBase64Url(data: string): string {
  try {
    const base64 = data.replace(/-/g, '+').replace(/_/g, '/');
    if (typeof atob === 'function') {
      return decodeURIComponent(
        Array.prototype.map
          .call(atob(base64), (c: string) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
          .join('')
      );
    }
  } catch {
    try {
      return atob(data.replace(/-/g, '+').replace(/_/g, '/'));
    } catch {
      return '';
    }
  }
  return '';
}

function cleanHtmlMarkup(html: string): string {
  return html
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Collects plain-text and HTML bodies separately so we don't duplicate multipart emails.
 */
function collectPayloadText(payload: any, acc: { plain: string[]; html: string[] }): void {
  if (!payload) return;

  if (payload.body?.data) {
    const decoded = decodeBase64Url(payload.body.data);
    if (payload.mimeType === 'text/html') {
      acc.html.push(decoded);
    } else {
      acc.plain.push(decoded);
    }
  }

  if (Array.isArray(payload.parts)) {
    for (const part of payload.parts) {
      if (part.mimeType === 'text/plain' && part.body?.data) {
        acc.plain.push(decodeBase64Url(part.body.data));
      } else if (part.mimeType === 'text/html' && part.body?.data) {
        acc.html.push(decodeBase64Url(part.body.data));
      } else if (part.parts) {
        collectPayloadText(part, acc);
      }
    }
  }
}

/**
 * Extracts plain text content from a Gmail API message payload.
 * Prefers text/plain when present and falls back to stripped text/html.
 */
function extractMessageBody(payload: any): string {
  if (!payload) return '';
  const acc = { plain: [] as string[], html: [] as string[] };
  collectPayloadText(payload, acc);

  const plainCombined = acc.plain.join(' ').replace(/\s+/g, ' ').trim();
  if (plainCombined) {
    return cleanHtmlMarkup(plainCombined);
  }

  const htmlCombined = acc.html.join(' ').trim();
  return htmlCombined ? cleanHtmlMarkup(htmlCombined) : '';
}

/**
 * Queries Gmail for recent bank transaction alerts and logs or stages them.
 */
export async function syncGmailTransactions(forceFresh: boolean = false): Promise<GmailSyncResult> {
  let session = await getGmailSession();
  if (!session || !session.accessToken) {
    return { success: false, syncedCount: 0, error: 'Gmail is not connected' };
  }

  let refreshHardRevoked = false;

  // Pre-emptively refresh access token if within 2 minutes of expiration
  if (session.refreshToken && session.expiresAt && Date.now() > session.expiresAt - 120000) {
    const refreshRes = await refreshGmailSessionToken(session);
    refreshHardRevoked = refreshRes.hardRevoked;
    if (refreshRes.accessToken) {
      session = (await getGmailSession()) || session;
    }
  }

  const {
    autoTrackAutoApprove,
    addPendingTransaction,
    pendingTransactions,
    dismissedPendingIds,
    dismissPendingTransaction,
  } = useSettingsStore.getState();

  try {
    // 1. Load previously processed message IDs and permanently dismissed pending IDs
    const rawProcessed = await AsyncStorage.getItem(PROCESSED_IDS_KEY);
    const processedIds: Set<string> = new Set(rawProcessed ? JSON.parse(rawProcessed) : []);
    const dismissedSet = new Set<string>(dismissedPendingIds || []);

    // Clean up legacy broken unparsed items without clearing the user's dismissed history
    for (const item of pendingTransactions || []) {
      if (
        item.source === 'email' &&
        (item.merchant === 'Unknown Merchant' ||
          !item.merchant ||
          item.merchant.toLowerCase().includes('transaction of'))
      ) {
        await dismissPendingTransaction(item.id, { remember: false });
      }
    }

    if (forceFresh) {
      processedIds.clear();
      await AsyncStorage.removeItem(PROCESSED_IDS_KEY);
    }

    // 2. Search Gmail for bank transaction keywords while excluding promo/marketing noise
    const query = encodeURIComponent(
      '((debited OR spent OR credited OR charged OR withdrawn OR "transaction alert" OR "paid to" OR "payment of" OR "purchase of" OR "auto-debit" OR refund) -category:promotions -subject:("credit limit" OR "apply now" OR "pre-approved" OR newsletter))'
    );
    const searchUrl = `https://gmail.googleapis.com/gmail/v1/users/me/messages?q=${query}&maxResults=35`;

    let listRes = await fetch(searchUrl, {
      headers: { Authorization: `Bearer ${session.accessToken}` },
    });

    if (listRes.status === 401 && session.refreshToken && !refreshHardRevoked) {
      const refreshRes = await refreshGmailSessionToken(session);
      refreshHardRevoked = refreshRes.hardRevoked;
      if (refreshRes.accessToken) {
        session = (await getGmailSession()) || { ...session, accessToken: refreshRes.accessToken };
        listRes = await fetch(searchUrl, {
          headers: { Authorization: `Bearer ${refreshRes.accessToken}` },
        });
      }
    }

    if (listRes.status === 401) {
      if (!session.refreshToken || refreshHardRevoked) {
        await disconnectGmail();
        return { success: false, syncedCount: 0, error: 'Session expired. Please reconnect Gmail.' };
      }
      return {
        success: false,
        syncedCount: 0,
        error: 'Could not refresh Gmail token right now. Please check your connection and try again.',
      };
    }

    if (!listRes.ok) {
      let detail = '';
      try {
        const errJson = await listRes.json();
        detail = errJson?.error?.message || '';
      } catch {}
      return {
        success: false,
        syncedCount: 0,
        error: detail
          ? `Gmail API error (${listRes.status}): ${detail}`
          : `Gmail API error (${listRes.status})`,
      };
    }

    const listData = await listRes.json();
    const messages = listData.messages;

    if (!Array.isArray(messages) || messages.length === 0) {
      return { success: true, syncedCount: 0 };
    }

    let syncedCount = 0;

    // 3. Process each message
    for (const msg of messages) {
      if (!msg.id) continue;
      const pendingId = `gmail_${msg.id}`;
      if (processedIds.has(msg.id) || dismissedSet.has(pendingId)) {
        processedIds.add(msg.id);
        continue;
      }

      try {
        const msgUrl = `https://gmail.googleapis.com/gmail/v1/users/me/messages/${msg.id}?format=full`;
        const msgRes = await fetch(msgUrl, {
          headers: { Authorization: `Bearer ${session.accessToken}` },
        });

        if (!msgRes.ok) continue;

        const msgData = await msgRes.json();
        const snippet = msgData.snippet || '';
        const body = extractMessageBody(msgData.payload);

        // Extract sender, subject, and date headers
        const headers: Array<{ name: string; value: string }> = msgData.payload?.headers || [];
        const fromHeader = headers.find((h) => h.name.toLowerCase() === 'from')?.value || 'Bank Email';
        const subjectHeader = headers.find((h) => h.name.toLowerCase() === 'subject')?.value || '';
        const dateHeader = headers.find((h) => h.name.toLowerCase() === 'date')?.value;
        const receivedTimestamp = dateHeader ? new Date(dateHeader).getTime() : Number(msgData.internalDate) || Date.now();

        // Avoid repeating snippet when body already covers it
        const primaryBody = body || snippet;
        const fullContent = subjectHeader
          ? `${subjectHeader}. ${primaryBody}`.trim()
          : primaryBody.trim();

        // Parse with local financial parser
        const pendingTx = createPendingTransactionFromText(
          fullContent,
          fromHeader,
          'email',
          receivedTimestamp
        );

        if (pendingTx) {
          // Use unique Gmail message ID so same-amount transactions on the same day never collide
          pendingTx.id = pendingId;

          const expenseState = useExpenseStore.getState();
          const existingMatch = findMatchingExistingTransaction(pendingTx, expenseState.transactions);

          if (autoTrackAutoApprove) {
            if (existingMatch) {
              console.log(`[GmailSync] Skipped auto-approving duplicate of existing transaction ${existingMatch.id}`);
            } else {
              // Intelligently detects account from email content without forcing a single default account
              await autoApproveTransaction(pendingTx, null);
              syncedCount++;
            }
          } else {
            // Pre-resolve suggested account & category from email text so review screen shows exact matches
            const matchedAcc = resolvePendingAccount(pendingTx, null, expenseState.accounts);
            pendingTx.suggestedAccountId = matchedAcc?.id;
            await addPendingTransaction(pendingTx);
            syncedCount++;
          }
        }

        // Mark this message ID as processed
        processedIds.add(msg.id);
      } catch (err) {
        console.warn(`[GmailSync] Error parsing message ${msg.id}:`, err);
      }
    }

    // 4. Save updated processed message IDs (capped at 500)
    const trimmedIds = Array.from(processedIds).slice(-500);
    await AsyncStorage.setItem(PROCESSED_IDS_KEY, JSON.stringify(trimmedIds));

    return { success: true, syncedCount };
  } catch (err: any) {
    console.error('[GmailSync] Sync error:', err);
    return { success: false, syncedCount: 0, error: err?.message || 'Sync failed' };
  }
}
