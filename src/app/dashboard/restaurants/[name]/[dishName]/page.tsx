
'use client';
import { useParams, useRouter } from 'next/navigation';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useUser } from '@/context/user-context';
import { db } from '@/lib/firebase';
import { collection, query, where, onSnapshot, type Timestamp, doc, deleteDoc, getDocs, writeBatch } from 'firebase/firestore';
import { Loader2, ArrowLeft, Star, FileText, MessageSquare, Pencil, Trash2 } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { EditFoodForm } from '@/components/food/edit-food-form';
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
import { useToast } from '@/hooks/use-toast';
import { useErrorLogger } from '@/hooks/use-error-logger';


interface FoodExperience {
    id: string;
    dishName: string;
    rating: number;
    photoUrl?: string;
    createdAt: Timestamp;
    addedBy: string;
    userId: string;
    notes?: string;
    menuDescription?: string;
    locationCity?: string;
    locationState?: string;
}

export default function DishDetailPage() {
    const params = useParams();
    const router = useRouter();
    const { user, isLoading: isUserLoading } = useUser();
    const { toast } = useToast();
    const logAndToastError = useErrorLogger();
    
    const restaurantName = decodeURIComponent(params.name as string);
    const dishName = decodeURIComponent(params.dishName as string);

    const [experiences, setExperiences] = useState<FoodExperience[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [editingExperience, setEditingExperience] = useState<FoodExperience | null>(null);
    const [isDeletingDish, setIsDeletingDish] = useState(false);

    useEffect(() => {
        if (isUserLoading || !user) {
            if (!isUserLoading) setIsLoading(false);
            return;
        };

        const foodsQuery = user.coupleId
            ? query(
                collection(db, 'foods'),
                where('venueName', '==', restaurantName),
                where('dishName', '==', dishName),
                where('coupleId', '==', user.coupleId)
                )
            : query(
                collection(db, 'foods'),
                where('venueName', '==', restaurantName),
                where('dishName', '==', dishName),
                where('userId', '==', user.uid)
                );
        
        const unsubscribe = onSnapshot(foodsQuery, (snapshot) => {
            const currentExperiences = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as FoodExperience));
            
            if (snapshot.empty && experiences.length > 0 && !isLoading) {
                router.push(`/dashboard/restaurants/${encodeURIComponent(restaurantName)}`);
                return;
            }

            currentExperiences.sort((a, b) => a.addedBy.localeCompare(b.addedBy));
            setExperiences(currentExperiences);
            setIsLoading(false);
        }, (error) => {
            logAndToastError(error, "fetchDishDetails", { title: "Error fetching dish details" });
            setIsLoading(false);
        });

        return () => unsubscribe();
    }, [user, isUserLoading, restaurantName, dishName, router, experiences.length, isLoading, logAndToastError]);

    async function handleDeleteExperience(experienceId: string) {
        try {
            await deleteDoc(doc(db, 'foods', experienceId));
            toast({ title: "Review deleted" });
        } catch (error) {
            logAndToastError(error, "handleDeleteExperience", { title: "Failed to delete review" });
        }
    }

    async function handleDeleteDish() {
        if (!user) {
            toast({ variant: 'destructive', title: 'You must be logged in.' });
            return;
        }
        setIsDeletingDish(true);
    
        try {
            const foodsQuery = user.coupleId
                ? query(
                    collection(db, 'foods'),
                    where('venueName', '==', restaurantName),
                    where('dishName', '==', dishName),
                    where('coupleId', '==', user.coupleId)
                    )
                : query(
                    collection(db, 'foods'),
                    where('venueName', '==', restaurantName),
                    where('dishName', '==', dishName),
                    where('userId', '==', user.uid)
                    );
    
            const querySnapshot = await getDocs(foodsQuery);
            if (querySnapshot.empty) {
                toast({ title: "Nothing to delete."});
                router.push(`/dashboard/restaurants/${encodeURIComponent(restaurantName)}`);
                return;
            }
    
            const batch = writeBatch(db);
            querySnapshot.forEach(doc => {
                batch.delete(doc.ref);
            });
    
            await batch.commit();
    
            toast({ title: "Dish Deleted", description: `All logs for ${dishName} have been removed.`});
            router.push(`/dashboard/restaurants/${encodeURIComponent(restaurantName)}`);
    
        } catch (error) {
            logAndToastError(error, "handleDeleteDish", { title: "Failed to delete dish." });
        } finally {
            setIsDeletingDish(false);
        }
    }

    if (isLoading || isUserLoading) {
        return (
            <main className="flex-1 p-4 md:p-8 flex items-center justify-center">
                <Loader2 className="h-16 w-16 animate-spin text-primary" />
            </main>
        );
    }
    
    if (!isLoading && experiences.length === 0) {
        useEffect(() => {
             router.push(`/dashboard/restaurants/${encodeURIComponent(restaurantName)}`);
        }, [router, restaurantName]);
        return (
            <main className="flex-1 p-4 md:p-8 flex items-center justify-center">
                <p>No experiences found for this dish, redirecting...</p>
                <Loader2 className="h-16 w-16 animate-spin text-primary ml-4" />
            </main>
        );
    }
    
    const latestExperience = experiences.sort((a,b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0))[0];
    const menuDescription = latestExperience?.menuDescription;
    
    const experienceWithPhoto = experiences.find(e => e.photoUrl);
    const photoUrl = experienceWithPhoto?.photoUrl;
    
    const experienceWithLocation = experiences.find(e => e.locationCity || e.locationState);
    const locationCity = experienceWithLocation?.locationCity;
    const locationState = experienceWithLocation?.locationState;

    return (
        <main className="flex-1 p-4 md:p-8">
            <div className="flex items-center gap-4 mb-8">
                <Button asChild variant="outline" size="icon" className="h-8 w-8">
                    <Link href={`/dashboard/restaurants/${encodeURIComponent(restaurantName)}`}>
                        <ArrowLeft className="h-4 w-4" />
                        <span className="sr-only">Back to {restaurantName}</span>
                    </Link>
                </Button>
                <div className="flex-1">
                    <h1 className="font-headline text-3xl font-bold tracking-tight">{dishName}</h1>
                    <p className="text-lg text-muted-foreground">{restaurantName}</p>
                    {(locationCity || locationState) && (
                        <p className="text-sm text-muted-foreground -mt-1">
                            {locationCity}{locationCity && locationState && ', '}{locationState}
                        </p>
                    )}
                </div>
                <AlertDialog>
                    <AlertDialogTrigger asChild>
                        <Button variant="destructive" size="icon">
                            <Trash2 className="h-4 w-4" />
                            <span className="sr-only">Delete Dish</span>
                        </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                        <AlertDialogHeader>
                            <AlertDialogTitle>Delete this dish?</AlertDialogTitle>
                            <AlertDialogDescription>
                                This will permanently delete "{dishName}" and all of its reviews for you and your partner. This action cannot be undone.
                            </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                            <AlertDialogCancel>Cancel</AlertDialogCancel>
                            <AlertDialogAction onClick={handleDeleteDish} disabled={isDeletingDish}>
                                {isDeletingDish ? <Loader2 className="animate-spin" /> : "Delete Dish"}
                            </AlertDialogAction>
                        </AlertDialogFooter>
                    </AlertDialogContent>
                </AlertDialog>
            </div>

             <div className="grid md:grid-cols-3 gap-8">
                <div className="md:col-span-2 space-y-8">
                    {menuDescription && (
                         <Card>
                            <CardHeader>
                                <CardTitle className="flex items-center gap-2"><FileText className="h-5 w-5 text-primary" /> Menu Description</CardTitle>
                            </CardHeader>
                            <CardContent>
                                <p className="text-muted-foreground">{menuDescription}</p>
                            </CardContent>
                        </Card>
                    )}

                    <Card>
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2"><MessageSquare className="h-5 w-5 text-primary" /> Our Reviews</CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            {experiences.length > 0 ? (
                                experiences.map(exp => (
                                    <div key={exp.id} className="relative flex items-start gap-4 p-4 border rounded-lg bg-muted/25">
                                        <Avatar>
                                            <AvatarFallback>{(exp.addedBy || 'A').charAt(0).toUpperCase()}</AvatarFallback>
                                        </Avatar>
                                        <div className="flex-1">
                                            <p className="font-semibold">{exp.addedBy}</p>
                                            <div className="flex items-center gap-1 mt-1" title={`${exp.rating} out of 5`}>
                                                {Array.from({ length: 5 }, (_, i) => (
                                                    <Star key={i} className={`h-5 w-5 ${i < exp.rating ? "text-amber-400 fill-amber-400" : "text-gray-300"}`} />
                                                ))}
                                            </div>
                                            <p className="text-sm text-muted-foreground mt-4">{exp.notes || "No notes provided."}</p>
                                            <p className="text-xs text-muted-foreground/80 mt-2">{exp.createdAt ? exp.createdAt.toDate().toLocaleDateString() : '...'}</p>
                                        </div>
                                        {user?.uid === exp.userId && (
                                            <div className="absolute top-2 right-2 flex gap-1">
                                                <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setEditingExperience(exp)}>
                                                    <Pencil className="h-4 w-4" />
                                                    <span className="sr-only">Edit Review</span>
                                                </Button>
                                                <AlertDialog>
                                                    <AlertDialogTrigger asChild>
                                                        <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive/70 hover:text-destructive hover:bg-destructive/10">
                                                            <Trash2 className="h-4 w-4" />
                                                            <span className="sr-only">Delete Review</span>
                                                        </Button>
                                                    </AlertDialogTrigger>
                                                    <AlertDialogContent>
                                                        <AlertDialogHeader>
                                                            <AlertDialogTitle>Are you sure?</AlertDialogTitle>
                                                            <AlertDialogDescription>
                                                                This will permanently delete your review for {dishName}. This action cannot be undone.
                                                            </AlertDialogDescription>
                                                        </AlertDialogHeader>
                                                        <AlertDialogFooter>
                                                            <AlertDialogCancel>Cancel</AlertDialogCancel>
                                                            <AlertDialogAction onClick={() => handleDeleteExperience(exp.id)}>Delete</AlertDialogAction>
                                                        </AlertDialogFooter>
                                                    </AlertDialogContent>
                                                </AlertDialog>
                                            </div>
                                        )}
                                    </div>
                                ))
                            ) : (
                                <p className="text-muted-foreground text-center py-4">No reviews found for this dish.</p>
                            )}
                        </CardContent>
                    </Card>
                </div>

                <div className="md:col-span-1">
                     <Card>
                        <CardHeader>
                            <CardTitle>Photo</CardTitle>
                        </CardHeader>
                        <CardContent>
                             <div className="aspect-video relative">
                                <Image
                                    src={photoUrl || "https://placehold.co/600x400.png"}
                                    alt={`Photo of ${dishName}`}
                                    fill
                                    className="rounded-lg object-cover"
                                    data-ai-hint="food dish"
                                />
                            </div>
                        </CardContent>
                    </Card>
                </div>
            </div>
            
            <Dialog open={!!editingExperience} onOpenChange={(isOpen) => !isOpen && setEditingExperience(null)}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Edit Your Review</DialogTitle>
                        <DialogDescription>
                            Update your rating and notes for {editingExperience?.dishName}.
                        </DialogDescription>
                    </DialogHeader>
                    {editingExperience && (
                        <EditFoodForm 
                            experience={editingExperience}
                            onFinished={() => setEditingExperience(null)}
                        />
                    )}
                </DialogContent>
            </Dialog>
        </main>
    )
}
