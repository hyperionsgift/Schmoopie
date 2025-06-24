
# Firestore Security Rules

You can copy the content below to paste into the Firebase Console. You can delete this file after you are done.

```
rules_version = '2';

service cloud.firestore {
  match /databases/{database}/documents {

    // --- Helper Functions ---
    function isSignedIn() {
      return request.auth != null;
    }

    function isOwner(userId) {
      return request.auth.uid == userId;
    }
    
    function getUserData() {
      return get(/databases/$(database)/documents/users/$(request.auth.uid)).data;
    }

    function isAdmin() {
      return request.auth.token.email == 'admin@example.com';
    }
    
    // --- Rules ---
    
    // USERS: A user can read and update their own document.
    // They can also read their partner's document.
    // The insecure cross-user write during pairing is NOT allowed.
    match /users/{userId} {
      allow read: if isSignedIn() && (isOwner(userId) || getUserData().partnerUid == userId);
      allow update: if isSignedIn() && isOwner(userId);
    }

    // INVITATIONS: Standard logic for an invitation system.
    match /invitations/{invitationId} {
      allow create: if isSignedIn() && request.resource.data.senderUid == request.auth.uid;
      allow read: if isSignedIn() && (resource.data.senderUid == request.auth.uid || resource.data.recipientUid == request.auth.uid);
      allow update: if isSignedIn() && resource.data.recipientUid == request.auth.uid;
      allow delete: if isSignedIn() && resource.data.senderUid == request.auth.uid;
    }
    
    // SHARED DATA COLLECTIONS:
    // This rule applies to wines, cocktails, foods, movies, todos, and significant_dates.
    // It assumes each document has a 'coupleId' and a 'userId'.
    match /{collection:(wines|cocktails|foods|movies|todos|significant_dates)}/{docId} {
      // READ: If you are part of the couple, you can read the item.
      allow read: if isSignedIn() && resource.data.coupleId != null && getUserData().coupleId == resource.data.coupleId;

      // CREATE: You can create an item if you are signed in and are the owner.
      allow create: if isSignedIn() && isOwner(request.resource.data.userId);

      // UPDATE, DELETE: Only the original creator/owner can modify or delete the item.
      allow update, delete: if isSignedIn() && isOwner(resource.data.userId);
      
      // EXPERIENCES Sub-collection (for wines/cocktails)
      match /experiences/{experienceId} {
         // READ: If you can read the parent item, you can read its experiences.
         allow read: if isSignedIn() && get(/databases/$(database)/documents/$(collection)/$(docId)).data.coupleId != null && getUserData().coupleId == get(/databases/$(database)/documents/$(collection)/$(docId)).data.coupleId;
         
         // CREATE, UPDATE, DELETE: Only the experience author can manage it. 
         // The experienceId is the author's userId.
         allow create, update, delete: if isSignedIn() && isOwner(experienceId);
      }
    }

    // ERROR LOGS: Only accessible by the admin.
    match /error_logs/{logId} {
      allow read, write: if isSignedIn() && isAdmin();
    }
  }
}
```
