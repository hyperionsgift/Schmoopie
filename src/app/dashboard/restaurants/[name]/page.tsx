
'use client';
import { Button } from "@/components/ui/button";
import { ArrowLeft, PlusCircle, Trash2, Loader2 } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { DishList } from "@/components/restaurant/dish-list";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { useUser } from "@/context/user-context";
import { db } from "@/lib/firebase";
import { collection, query, where, getDocs, writeBatch, limit, onSnapshot } from "firebase/firestore";
import { useToast } from "@/hooks/use-toast";
import { useState, useEffect } from "react";
import { useErrorLogger } from "@/hooks/use-error-logger";

export default function RestaurantDetailPage() {
    const params = useParams();
    const router = useRouter();
    const { user, isLoading: isUserLoading } = useUser();
    const { toast } = useToast();
    const logAndToastError = useErrorLogger();
    const [isDeleting, setIsDeleting] = useState(false);
    const [location, setLocation] = useState<{ city: string; state: string } | null>(null);
    const [isLocationLoading, setIsLocationLoading] = useState(true);
    const restaurantName = decodeURIComponent(Array.isArray(params.name) ? params.name[0] : String(params.name));

    useEffect(() => {
        if (isUserLoading || !user) {
            if (!isUserLoading) setIsLocationLoading(false);
            return;
        }

        const locationQuery = user.coupleId
            ? query(
                collection(db, 'foods'),
                where('venueName', '==', restaurantName),
                where('coupleId', '==', user.coupleId),
                limit(1)
              )
            : query(
                collection(db, 'foods'),
                where('venueName', '==', restaurantName),
                where('userId', '==', user.uid),
                limit(1)
              );

        const unsubscribe = onSnapshot(locationQuery, (snapshot) => {
            try {
                if (!snapshot.empty) {
                    const docWithLocation = snapshot.docs.find(doc => doc.data().locationCity || doc.data().locationState);

                    if (docWithLocation) {
                        const foodDoc = docWithLocation.data();
                        setLocation({
                            city: foodDoc.locationCity || '',
                            state: foodDoc.locationState || '',
                        });
                    }
                }
            } catch (error) {
                logAndToastError(error, "fetchRestaurantLocation", { title: "Error fetching restaurant location" });
            } finally {
                setIsLocationLoading(false);
            }
        }, (error) => {
            logAndToastError(error, "fetchRestaurantLocationSnapshot", { title: "Error fetching restaurant location" });
            setIsLocationLoading(false);
        });

        return () => unsubscribe();
    }, [user, isUserLoading, restaurantName, logAndToastError]);

    const handleDeleteRestaurant = async () => {
        if (!user) {
            toast({ variant: 'destructive', title: 'You must be logged in.' });
            return;
        }
        setIsDeleting(true);

        try {
            const foodsQuery = user.coupleId
                ? query(
                    collection(db, 'foods'),
                    where('venueName', '==', restaurantName),
                    where('coupleId', '==', user.coupleId)
                )
                : query(
                    collection(db, 'foods'),
                    where('venueName', '==', restaurantName),
                    where('userId', '==', user.uid)
                );

            const querySnapshot = await getDocs(foodsQuery);
            if (querySnapshot.empty) {
                toast({ title: "Nothing to delete."});
                router.push('/dashboard/food');
                return;
            }

            const batch = writeBatch(db);
            querySnapshot.forEach(doc => {
                batch.delete(doc.ref);
            });

            await batch.commit();

            toast({ title: "Restaurant deleted", description: `All logs for ${restaurantName} have been removed.`});
            router.push('/dashboard/food');

        } catch (error) {
            logAndToastError(error, "handleDeleteRestaurant", { title: "Failed to delete restaurant." });
            setIsDeleting(false);
        }
    };


  return (
    <main className="flex flex-1 flex-col gap-4 p-4 md:gap-8 md:p-8">
      <div className="flex items-center gap-4">
        <Button asChild variant="outline" size="icon" className="h-8 w-8">
            <Link href="/dashboard/food">
                <ArrowLeft className="h-4 w-4" />
                <span className="sr-only">Back to Restaurants</span>
            </Link>
        </Button>
        <div className="flex-1">
            <h1 className="font-headline text-3xl font-bold">{restaurantName}</h1>
             {isUserLoading || isLocationLoading ? (
                <div className="h-5 w-32 bg-muted animate-pulse rounded-md mt-1" />
            ) : (
                location && (location.city || location.state) && (
                     <p className="text-muted-foreground">
                        {location.city}{location.city && location.state && ', '}{location.state}
                    </p>
                )
            )}
        </div>
        <div className="ml-auto flex items-center gap-2">
          <Button asChild>
            <Link href={`/dashboard/restaurants/${params.name}/add`}>
              <PlusCircle className="h-4 w-4 mr-2" />
              Add Dish
            </Link>
          </Button>
          <AlertDialog>
                <AlertDialogTrigger asChild>
                    <Button variant="destructive" size="icon" className="w-10 h-10">
                        <Trash2 className="h-4 w-4" />
                        <span className="sr-only">Delete Restaurant</span>
                    </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                    <AlertDialogHeader>
                    <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
                    <AlertDialogDescription>
                        This will permanently delete the restaurant "{restaurantName}" and all of its logged dishes for you and your partner. This action cannot be undone.
                    </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction onClick={handleDeleteRestaurant} disabled={isDeleting}>
                        {isDeleting ? <Loader2 className="animate-spin" /> : "Delete"}
                    </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
      </div>
      <DishList restaurantName={restaurantName} />
    </main>
  );
}
