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
    authPolicy: async (auth, input) => {
      if (!auth) {
        throw new Error('Authorization required.');
      }
      if (!auth.email) {
          throw new Error('User email not available for authorization.');
      }
      const invitationRef = doc(db, 'invitations', input.invitationId);
      const invitationSnap = await getDoc(invitationRef);
      // Check if invitation exists, belongs to the authenticated user's email, and is pending.
      if (!invitationSnap.exists() || invitationSnap.data().recipientEmail.toLowerCase() !== auth.email.toLowerCase()) {
          throw new Error('You are not authorized to accept this invitation.');
      }
      if (invitationSnap.data().status !== 'pending') {
          throw new Error('This invitation is no longer valid.');
      }
    },
  },
  async ({ invitationId }, {auth}) => {
      try {
        const userUid = auth!.uid; // We know auth is defined from the policy.

        const invitationRef = doc(db, 'invitations', invitationId);
        const invitationSnap = await getDoc(invitationRef);
        const invitation = invitationSnap.data() as DocumentData;
        
        const senderUid = invitation.senderUid;
        
        // Validate that neither user is already paired
        const currentUserDocSnap = await getDoc(doc(db, 'users', userUid));
        if (currentUserDocSnap.data()?.partnerUid) {
            return { success: false, message: 'You are already paired with someone.' };
        }
        const senderDocSnap = await getDoc(doc(db, 'users', senderUid));
        if (!senderDocSnap.exists() || senderDocSnap.data()?.partnerUid) {
            // Clean up the invalid invitation
            await deleteDoc(invitationRef);
            return { success: false, message: 'The sender is no longer available to be paired.' };
        }

        // Everything is valid, perform the pairing
        const coupleId = doc(collection(db, "couples")).id;
        
        const batch = writeBatch(db);

        // Update sender
        const senderRef = doc(db, "users", senderUid);
        batch.update(senderRef, { coupleId, partnerUid: userUid });

        // Update current user
        const currentUserRef = doc(db, "users", userUid);
        batch.update(currentUserRef, { coupleId, partnerUid: senderUid });

        // Update invitation status and claim it with the user's UID
        batch.update(invitationRef, { status: "accepted", recipientUid: userUid });
        
        // Create notification for sender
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
        // Return a more specific error message to help debug if needed
        return { success: false, message: `An unexpected server error occurred: ${error.message}` };
    }
  }
);
