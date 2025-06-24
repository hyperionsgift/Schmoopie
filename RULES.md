```
rules_version = '2';

service cloud.firestore {
  match /databases/{database}/documents {

    // --- Helper Functions ---
    function isSignedIn() {
      return request.auth != null;
    }
    
    function isOwner(uid) {
      return request.auth.uid == uid;
    }

    function getUserData() {
      // Use exists() to prevent errors if the user doc doesn't exist yet
      if (exists(/databases/$(database)/documents/users/$(request.auth.uid))) {
        return get(/databases/$(database)/documents/users/$(request.auth.uid)).data;
      }
      return null;
    }
    
    function isAdmin() {
      let userData = getUserData();
      return isSignedIn() && userData != null && userData.email == 'hyperions.gift@gmail.com';
    }

    // Generic rule for shared items. Checks if the current user is the owner
    // of the document, or if their partner is the owner.
    function canAccessSharedItem(doc) {
      let userData = getUserData();
      return isSignedIn() && userData != null && (
        isOwner(doc.userId) || userData.partnerUid == doc.userId
      );
    }
    
    // --- Collection Rules ---

    match /users/{userId} {
      // User can read their own doc, or their partner's doc
      allow read: if isSignedIn() && (isOwner(userId) || isOwner(getUserData().partnerUid));
      // User can create, update, or delete their own doc
      allow write: if isSignedIn() && isOwner(userId);
    }

    match /invitations/{invitationId} {
      allow read: if isSignedIn() && (isOwner(resource.data.senderUid) || isOwner(resource.data.recipientUid));
      allow create: if isSignedIn() && isOwner(request.resource.data.senderUid);
      allow update: if isSignedIn() && isOwner(resource.data.recipientUid);
      allow delete: if isSignedIn() && isOwner(resource.data.senderUid);
    }
    
    match /wines/{wineId} {
      allow read: if canAccessSharedItem(resource.data);
      allow write: if canAccessSharedItem(request.resource.data);

      match /experiences/{experienceId} {
        allow read: if canAccessSharedItem(get(/databases/$(database)/documents/wines/$(wineId)).data);
        allow write: if isSignedIn() && isOwner(experienceId);
      }
    }
    
    match /cocktails/{cocktailId} {
      allow read: if canAccessSharedItem(resource.data);
      allow write: if canAccessSharedItem(request.resource.data);

      match /experiences/{experienceId} {
        allow read: if canAccessSharedItem(get(/databases/$(database)/documents/cocktails/$(cocktailId)).data);
        allow write: if isSignedIn() && isOwner(experienceId);
      }
    }

    match /foods/{foodId} {
      allow read: if canAccessSharedItem(resource.data);
      allow write: if canAccessSharedItem(request.resource.data);
    }
    
    match /movies/{movieId} {
      allow read: if canAccessSharedItem(resource.data);
      allow write: if canAccessSharedItem(request.resource.data);
    }

    match /todos/{todoId} {
      allow read: if canAccessSharedItem(resource.data);
      allow write: if canAccessSharedItem(request.resource.data);
    }

    match /significant_dates/{dateId} {
      allow read: if isSignedIn() && getUserData().coupleId == resource.data.coupleId;
      allow write: if isSignedIn() && getUserData().coupleId == request.resource.data.coupleId;
    }

    match /notifications/{notificationId} {
      allow read, update: if isSignedIn() && isOwner(resource.data.recipientUid);
      allow create: if isSignedIn() && isOwner(request.resource.data.senderUid);
    }
    
    match /error_logs/{logId} {
      allow read, delete: if isAdmin();
      allow create: if true;
    }
  }
}
```