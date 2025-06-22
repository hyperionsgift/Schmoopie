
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
import { collection, query, where, getDocs, writeBatch } from "firebase/firestore";
import { useToast } from "@/hooks/use-toast";
import { useState } from "react";

export default function RestaurantDetailPage() {
    const params = useParams();
    const router = useRouter();
    const { user } = useUser();
    const { toast } = useToast();
    const [isDeleting, setIsDeleting] = useState(false);
    const restaurantName = decodeURIComponent(Array.isArray(params.name) ? params.name[0] : String(params.name));

    const handleDeleteRestaurant = async () => {
        if (!user) {
            toast({ variant: 'destructive', title: 'You must be logged in.' });
            return;
        }
        setIsDeleting(true);

        try {
            const baseQueryConstraints = [
                where('venueName', '==', restaurantName),
            ];
            
            const foodsQuery = user.coupleId
                ? query(
                    collection(db, 'foods'),
                    where('coupleId', '==', user.coupleId),
                    ...baseQueryConstraints
                    )
                : query(
                    collection(db, 'foods'),
                    where('userId', '==', user.uid),
                    ...baseQueryConstraints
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
            console.error("Error deleting restaurant:", error);
            toast({ variant: 'destructive', title: 'Failed to delete restaurant.'});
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
        <h1 className="font-headline text-3xl font-bold">{restaurantName}</h1>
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
                        This will permanently delete the restaurant "{restaurantName}" and all of its logged dishes. This action cannot be undone.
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
