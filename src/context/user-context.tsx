'use client';

import type { ReactNode } from 'react';
import { createContext, useState, useContext } from 'react';

// This is a placeholder. In a real app, you'd have a more robust User type.
interface User {
    name: string;
    email: string;
    profilePictureUrl: string | null;
}

interface UserContextType {
    user: User;
    setUser: (user: User) => void;
}

const MOCK_USER_DATA: User = {
  name: 'Alex (Placeholder)',
  email: 'user@example.com',
  profilePictureUrl: null,
};


const UserContext = createContext<UserContextType | undefined>(undefined);

export function UserProvider({ children }: { children: ReactNode }) {
    const [user, setUser] = useState<User>(MOCK_USER_DATA);

    return (
        <UserContext.Provider value={{ user, setUser }}>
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
