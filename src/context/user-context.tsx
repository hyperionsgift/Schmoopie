
'use client';

import type { ReactNode } from 'react';
import { createContext, useState, useContext, useEffect } from 'react';
import { onAuthStateChanged, type User as FirebaseUser, signOut } from 'firebase/auth';
import { auth, db } from '@/lib/firebase';
import { doc, onSnapshot } from 'firebase/firestore';

export interface User {
    uid: string;
    name: string | null;
    email: string | null;
    profilePictureUrl: string | null;
    coupleId: string | null;
    partnerUid?: string | null;
}

interface UserContextType {
    user: User | null;
    setUser: (user: User | null) => void;
    isLoading: boolean;
    logout: () => Promise<void>;
}

const UserContext = createContext<UserContextType | undefined>(undefined);

export function UserProvider({ children }: { children: ReactNode }) {
    const [user, setUser] = useState<User | null>(null);
    const [isLoading, setIsLoading] = useState(true);

    const logout = async () => {
        // By setting the user to null first, we trigger all component cleanups
        // and redirects before Firebase permissions are actually revoked.
        setUser(null);
        await signOut(auth);
    };

    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, (firebaseUser: FirebaseUser | null) => {
            if (firebaseUser) {
                const userDocRef = doc(db, "users", firebaseUser.uid);
                
                const unsubFromUserDoc = onSnapshot(userDocRef, (docSnap) => {
                    try {
                        if (docSnap.exists()) {
                            const userData = docSnap.data();
                            // Directly read partnerUid from the user's document
                            const currentUser: User = {
                                uid: firebaseUser.uid,
                                name: userData.name || null,
                                email: userData.email || null,
                                profilePictureUrl: userData.profilePictureUrl || null,
                                coupleId: userData.coupleId || null,
                                partnerUid: userData.partnerUid || null,
                            };
                            setUser(currentUser);
                        } else {
                            // User might exist in Auth but not Firestore yet (e.g., right after signup)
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
        <UserContext.Provider value={{ user, setUser, isLoading, logout }}>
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
