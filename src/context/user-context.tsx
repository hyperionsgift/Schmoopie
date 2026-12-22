
'use client';

import type { ReactNode } from 'react';
import { createContext, useState, useContext, useEffect, useRef } from 'react';
import { onAuthStateChanged, type User as FirebaseUser, signOut } from 'firebase/auth';
import { auth, db } from '@/lib/firebase';
import { doc, onSnapshot } from 'firebase/firestore';
import { syncSoloItemsWithPartner } from '@/lib/partner';
import { useTheme, type SchmoopieTheme } from '@/context/theme-context';

export interface User {
    uid: string;
    name: string | null;
    email: string | null;
    phoneNumber?: string | null;
    profilePictureUrl: string | null;
    coupleId: string | null;
    partnerUid?: string | null;
    onboardingCompleted?: boolean;
    legalAcceptedVersion?: string | null;
    lastSeenReleaseVersion?: string | null;
    emailVerified: boolean;
    authProviders: string[];
    needsEmailVerification: boolean;
    preferences?: {
        enableNotifications?: boolean;
        theme?: SchmoopieTheme;
    };
}

interface UserContextType {
    user: User | null;
    setUser: (user: User | null) => void;
    isLoading: boolean;
    logout: () => Promise<void>;
    refreshAuthUser: () => Promise<boolean>;
}

const UserContext = createContext<UserContextType | undefined>(undefined);

export function UserProvider({ children }: { children: ReactNode }) {
    const [user, setUser] = useState<User | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const lastSyncedPairRef = useRef<string | null>(null);
    const hasSyncedThemeRef = useRef(false);
    const { setTheme } = useTheme();

    const logout = async () => {
        await signOut(auth);
    };

    const refreshAuthUser = async (): Promise<boolean> => {
        const current = auth.currentUser;
        if (!current) return false;
        await current.reload();
        await current.getIdToken(true);
        const refreshed = auth.currentUser;
        if (!refreshed) return false;
        const providers = refreshed.providerData.map((p) => p.providerId);
        const emailVerified = Boolean(refreshed.emailVerified);
        const needsEmailVerification = providers.includes('password') && !emailVerified;
        setUser((prev) =>
            prev
                ? {
                      ...prev,
                      email: prev.email || refreshed.email || null,
                      phoneNumber: refreshed.phoneNumber || prev.phoneNumber || null,
                      emailVerified,
                      authProviders: providers,
                      needsEmailVerification,
                  }
                : prev
        );
        return emailVerified;
    };

    useEffect(() => {
        if (!user?.uid || !user.partnerUid || !user.coupleId) {
            lastSyncedPairRef.current = null;
            return;
        }
        const pairKey = `${user.uid}:${user.partnerUid}:${user.coupleId}`;
        if (lastSyncedPairRef.current === pairKey) return;
        lastSyncedPairRef.current = pairKey;

        syncSoloItemsWithPartner(user.uid, user.partnerUid, user.coupleId).catch((err) => {
            console.warn('Background solo-item sync skipped:', err);
        });
    }, [user?.uid, user?.partnerUid, user?.coupleId]);

    useEffect(() => {
        let unsubFromUserDoc: (() => void) | null = null;

        const unsubscribeAuth = onAuthStateChanged(auth, (firebaseUser: FirebaseUser | null) => {
            if (unsubFromUserDoc) {
                unsubFromUserDoc();
                unsubFromUserDoc = null;
            }

            if (firebaseUser) {
                const userDocRef = doc(db, "users", firebaseUser.uid);

                unsubFromUserDoc = onSnapshot(userDocRef, { includeMetadataChanges: true }, (docSnap) => {
                    try {
                        if (docSnap.exists()) {
                            const userData = docSnap.data();
                            const isPendingWrite = docSnap.metadata.hasPendingWrites;
                            const cloudTheme = userData.preferences?.theme as SchmoopieTheme | undefined;
                            if (
                                !hasSyncedThemeRef.current &&
                                (cloudTheme === 'neo-glass' || cloudTheme === 'candlelit' || cloudTheme === 'boutique')
                            ) {
                                hasSyncedThemeRef.current = true;
                                setTheme(cloudTheme, false);
                            }
                            const authProviders = firebaseUser.providerData.map((p) => p.providerId);
                            const emailVerified = Boolean(firebaseUser.emailVerified);
                            const needsEmailVerification =
                                authProviders.includes('password') && !emailVerified;
                            setUser((prev) => ({
                                uid: firebaseUser.uid,
                                name: userData.name || firebaseUser.displayName || null,
                                email: userData.email || firebaseUser.email || null,
                                phoneNumber: userData.phoneNumber || firebaseUser.phoneNumber || null,
                                profilePictureUrl: userData.profilePictureUrl || firebaseUser.photoURL || null,
                                onboardingCompleted: userData.onboardingCompleted,
                                legalAcceptedVersion: userData.legalAcceptedVersion || null,
                                lastSeenReleaseVersion: userData.lastSeenReleaseVersion || null,
                                emailVerified,
                                authProviders,
                                needsEmailVerification,
                                preferences: {
                                    enableNotifications: userData.preferences?.enableNotifications,
                                    theme: cloudTheme,
                                },
                                // Wait for server confirmation on pairing/unpairing writes so partner/dates listeners don't race Firestore rules.
                                coupleId: isPendingWrite && prev ? prev.coupleId : (userData.coupleId || null),
                                partnerUid: isPendingWrite && prev ? prev.partnerUid : (userData.partnerUid || null),
                            }));
                        } else {
                            // User might exist in Auth but not Firestore yet (e.g., right after signup)
                            const authProviders = firebaseUser.providerData.map((p) => p.providerId);
                            const emailVerified = Boolean(firebaseUser.emailVerified);
                            const needsEmailVerification =
                                authProviders.includes('password') && !emailVerified;
                            setUser({
                                uid: firebaseUser.uid,
                                name: firebaseUser.displayName,
                                email: firebaseUser.email,
                                phoneNumber: firebaseUser.phoneNumber || null,
                                profilePictureUrl: firebaseUser.photoURL,
                                coupleId: null,
                                partnerUid: null,
                                legalAcceptedVersion: null,
                                lastSeenReleaseVersion: null,
                                emailVerified,
                                authProviders,
                                needsEmailVerification,
                            });
                        }
                    } catch (error) {
                        console.error("Critical error processing user data.", error);
                        setUser(null);
                    } finally {
                        setIsLoading(false);
                    }
                }, (error) => {
                    console.error("Error listening to user document:", error);
                    setUser(null);
                    setIsLoading(false);
                });
            } else {
                setUser(null);
                setIsLoading(false);
            }
        });

        return () => {
            if (unsubFromUserDoc) {
                unsubFromUserDoc();
            }
            unsubscribeAuth();
        };
    }, []);

    return (
        <UserContext.Provider value={{ user, setUser, isLoading, logout, refreshAuthUser }}>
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
