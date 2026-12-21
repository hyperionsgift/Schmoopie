import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { verifySuperAdmin } from '@/lib/admin-auth';
import { getAdminApp, getAdminAuth, getAdminDb } from '@/lib/firebase-admin';
import { CURRENT_LEGAL_EFFECTIVE_DATE, CURRENT_LEGAL_VERSION } from '@/lib/releases';

export const runtime = 'nodejs';

/**
 * Broadcasts a Terms of Service / Privacy Policy update notice to all users:
 * 1. Writes an in-app notification to every active user
 * 2. Sends an FCM push alert to users with registered device tokens
 * 3. If RESEND_API_KEY is configured, automatically emails every user with a verified email
 * 4. Returns all user email addresses so the admin can also open a 1-click BCC email from Gmail
 */
export async function POST(request: Request) {
  const authCheck = await verifySuperAdmin(request);
  if (!authCheck.ok) {
    return NextResponse.json({ error: authCheck.error }, { status: authCheck.status });
  }

  try {
    const body = await request.json().catch(() => ({}));
    const summary =
      typeof body?.summary === 'string' && body.summary.trim()
        ? body.summary.trim().slice(0, 400)
        : `We updated Schmoopie's Privacy Policy and Terms of Service (effective ${CURRENT_LEGAL_EFFECTIVE_DATE}). Please review them on your next visit.`;

    const adminAuth = getAdminAuth();
    const adminDb = getAdminDb();

    const authUsers = [];
    let pageToken: string | undefined;
    do {
      const page = await adminAuth.listUsers(1000, pageToken);
      authUsers.push(...page.users);
      pageToken = page.pageToken;
    } while (pageToken);

    const activeUsers = authUsers.filter((u) => !u.disabled);
    const profilesSnap = await adminDb.collection('users').get();
    const profileMap = new Map<string, Record<string, any>>();
    profilesSnap.forEach((d) => profileMap.set(d.id, d.data()));

    // 1. Write in-app notification for every active user
    let batch = adminDb.batch();
    let ops = 0;
    const allTokens: string[] = [];
    const recipientEmails = new Set<string>();

    for (const u of activeUsers) {
      const notifRef = adminDb.collection('notifications').doc();
      batch.set(notifRef, {
        recipientUid: u.uid,
        senderUid: authCheck.decoded.uid,
        senderName: 'Schmoopie Team',
        type: 'policy_update',
        message: `Updated Privacy Policy & Terms (${CURRENT_LEGAL_VERSION}): ${summary}`,
        href: '/privacy',
        read: false,
        createdAt: FieldValue.serverTimestamp(),
      });
      ops++;
      if (ops >= 400) {
        await batch.commit();
        batch = adminDb.batch();
        ops = 0;
      }

      const profile = profileMap.get(u.uid);
      if (Array.isArray(profile?.fcmTokens)) {
        profile.fcmTokens.forEach((t: unknown) => {
          if (typeof t === 'string' && t.length > 10) allTokens.push(t);
        });
      }

      const email = (u.email || profile?.email || '').trim().toLowerCase();
      if (email && email.includes('@')) {
        recipientEmails.add(email);
      }
    }
    if (ops > 0) await batch.commit();

    // 2. Send FCM push notifications to registered devices
    let pushSent = 0;
    if (allTokens.length > 0) {
      try {
        const messaging = getMessaging(getAdminApp());
        const pushRes = await messaging.sendEachForMulticast({
          tokens: allTokens.slice(0, 500),
          notification: {
            title: 'Schmoopie Policy Update',
            body: summary.slice(0, 180),
          },
          data: {
            href: '/privacy',
            title: 'Schmoopie Policy Update',
            body: summary.slice(0, 180),
          },
        });
        pushSent = pushRes.successCount;
      } catch (err) {
        console.warn('[policy-notify] Push skipped:', err);
      }
    }

    // 3. Optional automated email blast if RESEND_API_KEY is configured
    let emailsSent = 0;
    const resendApiKey = process.env.RESEND_API_KEY;
    const fromEmail = process.env.POLICY_FROM_EMAIL || 'Schmoopie <notifications@schmoopie.app>';
    if (resendApiKey && recipientEmails.size > 0) {
      for (const to of Array.from(recipientEmails)) {
        try {
          const r = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${resendApiKey}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              from: fromEmail,
              to: [to],
              subject: `Important Update to Schmoopie's Privacy Policy & Terms (${CURRENT_LEGAL_EFFECTIVE_DATE})`,
              html: `
                <div style="font-family:system-ui,sans-serif;max-width:560px;margin:0 auto;padding:24px;">
                  <h2 style="margin-bottom:8px;">Schmoopie Policy Update</h2>
                  <p style="color:#444;line-height:1.6;">${summary.replace(/</g, '&lt;')}</p>
                  <p style="margin:20px 0;">
                    <a href="https://schmoopie.app/privacy" style="color:#8B5CF6;font-weight:600;">Read Privacy Policy</a>
                    &nbsp;·&nbsp;
                    <a href="https://schmoopie.app/terms" style="color:#8B5CF6;font-weight:600;">Read Terms of Service</a>
                  </p>
                  <p style="color:#777;font-size:12px;">You will be asked to review and accept the updated terms the next time you sign in to Schmoopie.</p>
                </div>
              `,
            }),
          });
          if (r.ok) emailsSent++;
        } catch {
          // continue sending to remaining recipients
        }
      }
    }

    return NextResponse.json({
      success: true,
      inAppNotified: activeUsers.length,
      pushSent,
      emailsSent,
      emailProviderConfigured: Boolean(resendApiKey),
      recipientEmails: Array.from(recipientEmails),
    });
  } catch (error: any) {
    console.error('[admin/policy-notify] Error:', error);
    return NextResponse.json(
      { error: error?.message || 'Could not send policy update notice.' },
      { status: 500 }
    );
  }
}
