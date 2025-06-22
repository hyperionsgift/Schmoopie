'use client';
import { AddFoodForm } from "@/components/food/add-food-form";
import { ArrowLeft, Loader2 } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useParams, useSearchParams } from "next/navigation";
import { useState, useEffect } from 'react';
import { useUser } from '@/context/user-context';
import { db } from '@/lib/firebase';
import { collection, query, where, getDocs, limit } from 'firebase/firestore';

export default function AddDishToRestaurantPage() {
    const params = useParams();
    const searchParams = useSearchParams();
    const { user, isLoading: isUserLoading } = useUser();
    
    const restaurantName = Array.isArray(params.name) ? params.name[0] : String(params.name);
    const decodedName = decodeURIComponent(restaurantName);

    const [location, setLocation] = useState<{ city: string; state: string } | null>(null);
    const [isLocationLoading, setIsLocationLoading] = useState(true);

    useEffect(() => {
        if (isUserLoading) return;

        const cityFromQuery = searchParams.get('city');
        const stateFromQuery = searchParams.get('state');

        // Case 1: Location is in the URL query params (from creating a new restaurant).
        if (cityFromQuery !== null || stateFromQuery !== null) {
            setLocation({ city: cityFromQuery ?? '', state: stateFromQuery ?? '' });
            setIsLocationLoading(false);
            return;
        }

        // Case 2: No location in query params, so it's an existing restaurant.
        if (!user) {
            setLocation({ city: '', state: '' });
            setIsLocationLoading(false);
            return;
        }

        const fetchLocation = async () => {
            const foodsRef = collection(db, 'foods');
            
            const q = user.coupleId 
                ? query(
                    foodsRef,
                    where('venueName', '==', decodedName),
                    where('coupleId', '==', user.coupleId),
                    limit(1)
                )
                : query(
                    foodsRef,
                    where('venueName', '==', decodedName),
                    where('userId', '==', user.uid),
                    limit(1)
                );

            try {
                const querySnapshot = await getDocs(q);
                if (!querySnapshot.empty) {
                    const foodDoc = querySnapshot.docs[0].data();
                    setLocation({
                        city: foodDoc.locationCity || '',
                        state: foodDoc.locationState || '',
                    });
                } else {
                    setLocation({ city: '', state: '' });
                }
            } catch (error) {
                console.error("Error fetching restaurant location:", error);
                setLocation({ city: '', state: '' });
            } finally {
                setIsLocationLoading(false);
            }
        };

        fetchLocation();

    }, [searchParams, decodedName, user, isUserLoading]);

    if (isUserLoading || isLocationLoading) {
        return (
            <main className="flex-1 p-4 md:p-8 flex items-center justify-center">
                <Loader2 className="h-16 w-16 animate-spin text-primary" />
            </main>
        );
    }
  
  return (
    <main className="flex-1 p-4 md:p-8">
      <div className="flex items-center gap-4 mb-8">
        <Button asChild variant="outline" size="icon" className="h-8 w-8">
            <Link href="/dashboard/food">
                <ArrowLeft className="h-4 w-4" />
                <span className="sr-only">Back</span>
            </Link>
        </Button>
        <h1 className="font-headline text-3xl font-bold tracking-tight">Add Dish to {decodedName}</h1>
      </div>
      <div className="max-w-3xl mx-auto">
        <AddFoodForm 
          venueName={decodedName} 
          locationCity={location?.city ?? ''}
          locationState={location?.state ?? ''}
        />
      </div>
    </main>
  );
}
