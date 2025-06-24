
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

    function isPartOfCouple(coupleId) {
        return getUserData().coupleId == coupleId;
    }
    
    // --- Rules ---
    
    match /users/{userId} {
      allow read: if isSignedIn() && (isOwner(userId) || getUserData().partnerUid == userId);
      allow update: if isSignedIn() && isOwner(userId);
    }

    match /invitations/{invitationId} {
      allow create: if isSignedIn() && request.resource.data.senderUid == request.auth.uid;
      allow read: if isSignedIn() && (resource.data.senderUid == request.auth.uid || resource.data.recipientUid == request.auth.uid);
      allow update: if isSignedIn() && resource.data.recipientUid == request.auth.uid;
      allow delete: if isSignedIn() && resource.data.senderUid == request.auth.uid;
    }
    
    match /{collection}/{docId}
      where collection in ['foods', 'movies', 'todos', 'significant_dates'] {
      
      // READ: If you are part of the couple, you can read the item.
      allow read: if isSignedIn() && resource.data.coupleId != null && isPartOfCouple(resource.data.coupleId);

      // CREATE: You can create an item if you are signed in and are the owner.
      allow create: if isSignedIn() && isOwner(request.resource.data.userId);

      // UPDATE, DELETE: Only the original creator/owner can modify or delete the item.
      allow update, delete: if isSignedIn() && isOwner(resource.data.userId);
    }

    match /wines/{wineId} {
      allow read: if isSignedIn() && resource.data.coupleId != null && isPartOfCouple(resource.data.coupleId);
      allow create: if isSignedIn() && isOwner(request.resource.data.userId);
      allow update, delete: if isSignedIn() && isOwner(resource.data.userId);
      
      match /experiences/{experienceId} {
         allow read: if isSignedIn() && get(/databases/$(database)/documents/wines/$(wineId)).data.coupleId != null && isPartOfCouple(get(/databases/$(database)/documents/wines/$(wineId)).data.coupleId);
         allow create, update, delete: if isSignedIn() && isOwner(experienceId);
      }
    }
    
    match /cocktails/{cocktailId} {
      allow read: if isSignedIn() && resource.data.coupleId != null && isPartOfCouple(resource.data.coupleId);
      allow create: if isSignedIn() && isOwner(request.resource.data.userId);
      allow update, delete: if isSignedIn() && isOwner(resource.data.userId);
      
      match /experiences/{experienceId} {
         allow read: if isSignedIn() && get(/databases/$(database)/documents/cocktails/$(cocktailId)).data.coupleId != null && isPartOfCouple(get(/databases/$(database)/documents/cocktails/$(cocktailId)).data.coupleId);
         allow create, update, delete: if isSignedIn() && isOwner(experienceId);
      }
    }

    match /error_logs/{logId} {
      allow read, write: if isSignedIn() && isAdmin();
    }
  }
}
```
