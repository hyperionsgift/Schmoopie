
'use client';

import type { ReactNode } from 'react';
import { createContext, useState, useContext, useEffect } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import { auth, db } from '@/lib/firebase';
import { doc, onSnapshot, collection, query, where, getDocs, limit } from 'firebase/firestore';

export interface User {
    uid: string;
    name: string | null;
    email: string | null;
    profilePictureUrl: string | null;
    coupleId: string | null;
    partnerUid?: string | null; // Add partner UID
}

interface UserContextType {
    user: User | null;
    setUser: (user: User | null) => void;
    isLoading: boolean;
}

const UserContext = createContext<UserContextType | undefined>(undefined);

export function UserProvider({ children }: { children: ReactNode }) {
    const [user, setUser] = useState<User | null>(null);
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, (firebaseUser: FirebaseUser | null) => {
            if (firebaseUser) {
                const userDocRef = doc(db, "users", firebaseUser.uid);
                
                const unsubFromUserDoc = onSnapshot(userDocRef, async (docSnap) => {
                    try {
                        if (docSnap.exists()) {
                            const userData = docSnap.data();
                            const baseUser: User = {
                                uid: firebaseUser.uid,
                                name: userData.name,
                                email: userData.email,
                                profilePictureUrl: userData.profilePictureUrl,
                                coupleId: userData.coupleId,
                                partnerUid: null, // Default to null
                            };

                            if (userData.coupleId) {
                                try {
                                    const usersRef = collection(db, "users");
                                    const partnerQuery = query(
                                        usersRef,
                                        where("coupleId", "==", userData.coupleId),
                                        where("uid", "!=", firebaseUser.uid),
                                        limit(1)
                                    );
                                    const partnerSnap = await getDocs(partnerQuery);
                                    if (!partnerSnap.empty) {
                                        baseUser.partnerUid = partnerSnap.docs[0].id;
                                    }
                                } catch (partnerError) {
                                    console.error("Could not fetch partner details, but proceeding with login:", partnerError);
                                    // Don't throw or set user to null. The user can still log in and use the app.
                                    // The partner's data just won't be visible until the issue is resolved.
                                }
                            }
    
                            setUser(baseUser);
                        } else {
                            // This might happen right after signup before the doc is created.
                            // We should still provide a user object and stop loading.
                             setUser({
                                uid: firebaseUser.uid,
                                name: firebaseUser.displayName,
                                email: firebaseUser.email,
                                profilePictureUrl: firebaseUser.photoURL,
                                coupleId: null,
                                partnerUid: null,
                            });
                        }
                    } catch (error) {
                        console.error("Critical error processing user data. Logging out.", error);
                        setUser(null);
                    } finally {
                        setIsLoading(false);
                    }
                }, (error) => {
                    console.error("Error listening to user document:", error);
                    setUser(null);
                    setIsLoading(false);
                });

                return () => unsubFromUserDoc();
            } else {
                setUser(null);
                setIsLoading(false);
            }
        });

        return () => unsubscribe();
    }, []);

    return (
        <UserContext.Provider value={{ user, setUser, isLoading }}>
            {children}
        </UserContext.Provider>
    );
}

export function useUser() {
    const context = useContext(UserContext);
    if (context === undefined) {
        throw new Error('useUser must be used within a UserProvider');
    }
    return context;
}
