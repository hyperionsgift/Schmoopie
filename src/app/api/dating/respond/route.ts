import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb, verifyBearerToken } from '@/lib/firebase-admin';
import { pairKeyFor } from '@/lib/couple-vault-server';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const decoded = await verifyBearerToken(request);
  if (!decoded?.uid) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const uid = decoded.uid;
    const action = String(body.action || '');

    // Enforce solo-only rule for all dating actions
    const myUserSnap = await adminDb.collection('users').doc(uid).get();
    const myUser = myUserSnap.data() || {};
    if (myUser.partnerUid) {
      await adminDb
        .collection('dating_profiles')
        .doc(uid)
        .set({ enabled: false, updatedAt: FieldValue.serverTimestamp() }, { merge: true })
        .catch(() => {});
      return NextResponse.json(
        { error: 'Find My Schmoopie is unavailable while you are paired with a partner.' },
        { status: 403 }
      );
    }

    if (action === 'interested' || action === 'pass') {
      const targetUid = String(body.targetUid || '').trim();
      if (!targetUid || targetUid === uid) {
        return NextResponse.json({ error: 'Invalid target user.' }, { status: 400 });
      }

      const interactionId = `${uid}__${targetUid}`;
      await adminDb.collection('dating_interactions').doc(interactionId).set({
        fromUid: uid,
        toUid: targetUid,
        decision: action,
        createdAt: FieldValue.serverTimestamp(),
      });

      if (action === 'pass') {
        return NextResponse.json({ success: true, matched: false });
      }

      // Check if target also clicked 'interested'
      const reverseSnap = await adminDb
        .collection('dating_interactions')
        .doc(`${targetUid}__${uid}`)
        .get();
      const isMutual = reverseSnap.exists && reverseSnap.data()?.decision === 'interested';

      if (!isMutual) {
        return NextResponse.json({ success: true, matched: false });
      }

      // Create mutual match!
      const matchId = pairKeyFor(uid, targetUid);
      const [myProfSnap, targetProfSnap, targetUserSnap] = await Promise.all([
        adminDb.collection('dating_profiles').doc(uid).get(),
        adminDb.collection('dating_profiles').doc(targetUid).get(),
        adminDb.collection('users').doc(targetUid).get(),
      ]);

      const myProf = myProfSnap.data() || {};
      const targetProf = targetProfSnap.data() || {};
      const targetUser = targetUserSnap.data() || {};

      const myFirstName =
        String(myProf.displayName || myUser.name || 'Member').trim().split(/\s+/)[0] || 'Member';
      const targetFirstName =
        String(targetProf.displayName || targetUser.name || 'Member').trim().split(/\s+/)[0] ||
        'Member';

      const myPhoto =
        (Array.isArray(myProf.showcasePhotos) && myProf.showcasePhotos[0]) ||
        (myProf.includeProfilePhoto ? myUser.profilePictureUrl : null) ||
        null;
      const targetPhoto =
        (Array.isArray(targetProf.showcasePhotos) && targetProf.showcasePhotos[0]) ||
        (targetProf.includeProfilePhoto ? targetUser.profilePictureUrl : null) ||
        null;

      await adminDb.collection('dating_matches').doc(matchId).set(
        {
          matchId,
          memberUids: [uid, targetUid].sort(),
          profiles: {
            [uid]: {
              displayName: myFirstName,
              photoUrl: myPhoto,
              coarseArea: [myProf.coarseCity, myProf.coarseState].filter(Boolean).join(', '),
            },
            [targetUid]: {
              displayName: targetFirstName,
              photoUrl: targetPhoto,
              coarseArea: [targetProf.coarseCity, targetProf.coarseState].filter(Boolean).join(', '),
            },
          },
          status: 'active',
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      // Notify both users in-app
      await Promise.all([
        adminDb.collection('notifications').add({
          recipientUid: targetUid,
          senderUid: uid,
          senderName: myFirstName,
          type: 'dating_match',
          message: `You and ${myFirstName} are a mutual match on Find My Schmoopie!`,
          link: '/dashboard/discover',
          isRead: false,
          createdAt: FieldValue.serverTimestamp(),
        }),
        adminDb.collection('notifications').add({
          recipientUid: uid,
          senderUid: targetUid,
          senderName: targetFirstName,
          type: 'dating_match',
          message: `You and ${targetFirstName} are a mutual match on Find My Schmoopie!`,
          link: '/dashboard/discover',
          isRead: false,
          createdAt: FieldValue.serverTimestamp(),
        }),
      ]).catch(() => {});

      return NextResponse.json({ success: true, matched: true, matchId });
    }

    if (action === 'unmatch') {
      const matchId = String(body.matchId || '').trim();
      if (!matchId) {
        return NextResponse.json({ error: 'Missing matchId.' }, { status: 400 });
      }
      const matchRef = adminDb.collection('dating_matches').doc(matchId);
      const matchSnap = await matchRef.get();
      if (!matchSnap.exists) {
        return NextResponse.json({ success: true });
      }
      const members: string[] = Array.isArray(matchSnap.data()?.memberUids)
        ? matchSnap.data()!.memberUids
        : [];
      if (!members.includes(uid)) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }

      const msgsSnap = await matchRef.collection('messages').get();
      for (let i = 0; i < msgsSnap.docs.length; i += 400) {
        const batch = adminDb.batch();
        msgsSnap.docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
      await matchRef.delete();
      return NextResponse.json({ success: true });
    }

    if (action === 'go_exclusive') {
      const matchId = String(body.matchId || '').trim();
      if (!matchId) {
        return NextResponse.json({ error: 'Missing matchId.' }, { status: 400 });
      }
      const matchRef = adminDb.collection('dating_matches').doc(matchId);
      const matchSnap = await matchRef.get();
      if (!matchSnap.exists) {
        return NextResponse.json({ error: 'Match not found.' }, { status: 404 });
      }
      const members: string[] = Array.isArray(matchSnap.data()?.memberUids)
        ? matchSnap.data()!.memberUids
        : [];
      if (!members.includes(uid)) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
      const otherUid = members.find((m) => m !== uid);
      if (!otherUid) {
        return NextResponse.json({ error: 'Invalid match.' }, { status: 400 });
      }

      const otherUserSnap = await adminDb.collection('users').doc(otherUid).get();
      const otherUser = otherUserSnap.data() || {};
      if (otherUser.partnerUid) {
        return NextResponse.json(
          { error: 'This user is already paired with someone.' },
          { status: 400 }
        );
      }

      const recipientEmail = otherUser.email ? String(otherUser.email).toLowerCase() : null;
      const recipientPhone = otherUser.phoneNumber ? String(otherUser.phoneNumber) : null;
      const senderEmail = myUser.email ? String(myUser.email).toLowerCase() : null;
      const senderPhone = myUser.phoneNumber ? String(myUser.phoneNumber) : null;

      if (!recipientEmail && !recipientPhone) {
        return NextResponse.json(
          { error: 'Match does not have an email or phone set for partner pairing yet.' },
          { status: 400 }
        );
      }

      const participants = Array.from(
        new Set(
          [senderEmail, senderPhone, recipientEmail, recipientPhone].filter((v): v is string =>
            Boolean(v)
          )
        )
      );

      await adminDb.collection('invitations').add({
        senderUid: uid,
        senderName: myUser.name || myUser.email || 'Your Match',
        recipientEmail,
        recipientPhone,
        recipientContact: otherUser.name || recipientEmail || recipientPhone,
        recipientUid: otherUid,
        status: 'pending',
        source: 'find_my_schmoopie',
        createdAt: FieldValue.serverTimestamp(),
        participants,
      });

      await adminDb
        .collection('notifications')
        .add({
          recipientUid: otherUid,
          senderUid: uid,
          senderName: myUser.name || 'Your Match',
          type: 'partner',
          message: 'wants to go exclusive and pair up as Schmoopies! Review the invite in Account Settings.',
          link: '/dashboard/account',
          isRead: false,
          createdAt: FieldValue.serverTimestamp(),
        })
        .catch(() => {});

      return NextResponse.json({
        success: true,
        message: 'Exclusive Schmoopie invitation sent! Once accepted, Date Mode turns off automatically for both of you.',
      });
    }

    return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 });
  } catch (error: any) {
    console.error('[api/dating/respond] Error:', error);
    return NextResponse.json(
      { error: error?.message || 'Could not process dating response.' },
      { status: 500 }
    );
  }
}
