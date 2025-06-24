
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
      // This helper gets the current user's document data.
      // IMPORTANT: It must only be called after an exists() check.
      return get(/databases/$(database)/documents/users/$(request.auth.uid)).data;
    }
    
    function isAdmin() {
      // The exists() check is crucial to prevent errors for new users.
      return isSignedIn() 
        && exists(/databases/$(database)/documents/users/$(request.auth.uid)) 
        && getUserData().email == 'hyperions.gift@gmail.com';
    }

    // Generic rule for shared items. Checks if the current user is the owner
    // of the document, or if their partner is the owner.
    function canAccessSharedItem(doc) {
      // The exists() check is crucial.
      return isSignedIn() 
        && exists(/databases/$(database)/documents/users/$(request.auth.uid))
        && (doc.userId == request.auth.uid || doc.userId == getUserData().partnerUid);
    }
    
    // --- Collection Rules ---

    match /users/{userId} {
      // User can read their own doc, or their partner's doc.
      allow read: if isSignedIn() && (
        isOwner(userId) || 
        (exists(/databases/$(database)/documents/users/$(request.auth.uid)) && getUserData().partnerUid == userId)
      );
      // User can create, update, or delete their own doc.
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
        // Users can read experiences if they can read the parent wine.
        allow read: if canAccessSharedItem(get(/databases/$(database)/documents/wines/$(wineId)).data);
        // Users can only write their own experience doc (experienceId == uid).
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

    match /restaurants/{restaurantId} {
      allow read: if isSignedIn() && (
        (exists(/databases/$(database)/documents/users/$(request.auth.uid)) && resource.data.coupleId != null && resource.data.coupleId == getUserData().coupleId) ||
        (resource.data.userId == request.auth.uid)
      );
      allow write: if isSignedIn() && (
        (exists(/databases/$(database)/documents/users/$(request.auth.uid)) && request.resource.data.coupleId != null && request.resource.data.coupleId == getUserData().coupleId) ||
        (request.resource.data.userId == request.auth.uid)
      );
      
      match /dishes/{dishId} {
        allow read, write: if isSignedIn() && (
            (
                exists(/databases/$(database)/documents/users/$(request.auth.uid)) &&
                get(/databases/$(database)/documents/restaurants/$(restaurantId)).data.coupleId != null &&
                get(/databases/$(database)/documents/restaurants/$(restaurantId)).data.coupleId == getUserData().coupleId
            ) ||
            (
                get(/databases/$(database)/documents/restaurants/$(restaurantId)).data.userId == request.auth.uid
            )
        );
      }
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
      // Must be part of the same couple to access dates.
      allow read: if isSignedIn() && exists(/databases/$(database)/documents/users/$(request.auth.uid)) && getUserData().coupleId == resource.data.coupleId;
      allow write: if isSignedIn() && exists(/databases/$(database)/documents/users/$(request.auth.uid)) && getUserData().coupleId == request.resource.data.coupleId;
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
