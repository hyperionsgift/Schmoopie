
'use server';
/**
 * @fileOverview A Genkit flow to handle the acceptance of a partner invitation.
 *
 * - acceptInvitation - A function that handles the pairing process when an invitation is accepted.
 * - AcceptInvitationInput - The input type for the acceptInvitation function.
 */

import {ai} from '@/ai/genkit';
import {z} from 'genkit';
import {db} from '@/lib/firebase';
import {
  doc,
  getDoc,
  writeBatch,
  collection,
  serverTimestamp,
  type DocumentData,
  deleteDoc,
} from 'firebase/firestore';

const AcceptInvitationInputSchema = z.object({
  invitationId: z.string().describe('The ID of the invitation document to accept.'),
});
export type AcceptInvitationInput = z.infer<typeof AcceptInvitationInputSchema>;

export async function acceptInvitation(input: AcceptInvitationInput): Promise<{success: boolean, message: string}> {
  return await acceptInvitationFlow(input);
}

const acceptInvitationFlow = ai.defineFlow(
  {
    name: 'acceptInvitationFlow',
    inputSchema: AcceptInvitationInputSchema,
    outputSchema: z.object({ success: z.boolean(), message: z.string() }),
  },
  async ({ invitationId }, {auth}) => {
      // All validation is now inside the flow
      if (!auth || !auth.uid || !auth.email) {
        return { success: false, message: 'Authentication is required to perform this action.' };
      }

      try {
        const userUid = auth.uid;
        const userEmail = auth.email.toLowerCase();

        const invitationRef = doc(db, 'invitations', invitationId);
        const invitationSnap = await getDoc(invitationRef);

        if (!invitationSnap.exists()) {
            return { success: false, message: 'This invitation could not be found. It may have been cancelled.' };
        }
        
        const invitation = invitationSnap.data() as DocumentData;

        if (invitation.recipientEmail.toLowerCase() !== userEmail) {
            return { success: false, message: 'You are not authorized to accept this invitation.' };
        }
        if (invitation.status !== 'pending') {
            return { success: false, message: 'This invitation is no longer valid or has already been accepted.' };
        }
        
        const senderUid = invitation.senderUid;
        
        // This is the correct check: Is the person ACCEPTING the invite already paired?
        const currentUserDocSnap = await getDoc(doc(db, 'users', userUid));
        if (currentUserDocSnap.data()?.partnerUid) {
            return { success: false, message: 'You are already paired with someone.' };
        }
        
        // This check is also correct: Is the SENDER still available?
        const senderDocSnap = await getDoc(doc(db, 'users', senderUid));
        if (!senderDocSnap.exists() || senderDocSnap.data()?.partnerUid) {
            // The sender is no longer available, so the invitation is invalid.
            await deleteDoc(invitationRef);
            return { success: false, message: 'The sender is no longer available to be paired.' };
        }

        const coupleId = doc(collection(db, "couples")).id;
        
        const batch = writeBatch(db);

        const senderRef = doc(db, "users", senderUid);
        batch.update(senderRef, { coupleId, partnerUid: userUid });

        const currentUserRef = doc(db, "users", userUid);
        batch.update(currentUserRef, { coupleId, partnerUid: senderUid });

        batch.update(invitationRef, { status: "accepted", recipientUid: userUid });
        
        const notificationRef = doc(collection(db, 'notifications'));
        batch.set(notificationRef, {
            recipientUid: senderUid,
            senderUid: userUid,
            senderName: currentUserDocSnap.data()?.name || currentUserDocSnap.data()?.email,
            type: "partner",
            message: `accepted your Schmoopie invitation! You are now paired.`,
            link: '/dashboard/account',
            isRead: false,
            createdAt: serverTimestamp(),
        });
        
        await batch.commit();
        
        return { success: true, message: `You are now connected with ${invitation.senderName}.` };
    } catch (error: any) {
        console.error("Error in acceptInvitationFlow:", error);
        return { success: false, message: `An unexpected server error occurred: ${error.message}` };
    }
  }
);
