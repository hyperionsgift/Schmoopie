
'use client';

import { useParams, useRouter } from 'next/navigation';
import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { useUser } from '@/context/user-context';
import { db, storage } from '@/lib/firebase';
import { collection, query, onSnapshot, type Timestamp, doc, deleteDoc, getDocs, writeBatch, serverTimestamp, setDoc, updateDoc, addDoc } from 'firebase/firestore';
import { deleteObject, ref as storageRef } from 'firebase/storage';
import { Loader2, ArrowLeft, Star, MessageSquare, Trash2, Save, Pencil, Utensils, Edit, Camera, Sparkles, PlusCircle, MapPin, Search } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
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
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { DishReviewSchema, RestaurantReviewSchema } from '@/lib/schemas';
import { useToast } from '@/hooks/use-toast';
import { useErrorLogger } from '@/hooks/use-error-logger';
import { extractMenuItems } from '@/ai/flows/extract-menu-items';
import { compressImageFileForAi } from '@/lib/image-resize';
import { CameraCaptureModal } from '@/components/shared/camera-capture-modal';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ScrollArea } from '@/components/ui/scroll-area';
import { RatingPicker } from '@/components/shared/rating-picker';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { EditDishForm } from '@/components/restaurant/edit-dish-form';
import { AddDishForm } from '@/components/restaurant/add-dish-form';
import { GoogleListingCard } from '@/components/restaurant/google-listing-card';
import {
    searchGoogleRestaurantListings,
    enrichGooglePlaceLinks,
    type GooglePlaceListing,
} from '@/app/actions/google-places';


interface RestaurantDoc {
    id: string;
    venueName: string;
    locationCity?: string;
    locationState?: string;
    photoUrl?: string;
    googlePlace?: GooglePlaceListing | null;
    createdAt: Timestamp;
    addedBy: string;
    userId: string;
    coupleId: string | null;
    visibleTo: string[];
    reviews?: {
        [key: string]: {
            userName: string;
            rating: number;
            notes?: string;
            updatedAt: Timestamp;
        }
    }
}

interface Dish {
    id: string;
    name: string;
    description?: string;
    photoUrl?: string;
    googlePlace?: GooglePlaceListing | null;
    createdAt: Timestamp;
    reviews?: {
        [key: string]: {
            userName: string;
            rating: number;
            notes?: string;
            updatedAt: Timestamp;
        }
    }
}

export default function RestaurantDetailPage() {
    const params = useParams();
    const router = useRouter();
    const { user, isLoading: isUserLoading } = useUser();
    const { toast } = useToast();
    const logAndToastError = useErrorLogger();
    
    const restaurantId = params.restaurantId as string;

    const [restaurant, setRestaurant] = useState<RestaurantDoc | null>(null);
    const [dishes, setDishes] = useState<Dish[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isDeleting, setIsDeleting] = useState(false);
    const isDeletingRef = useRef(false);
    const [isAiLoading, setIsAiLoading] = useState(false);
    const [isMenuCameraOpen, setIsMenuCameraOpen] = useState(false);
    const [suggestions, setSuggestions] = useState<{name: string, description?: string}[]>([]);
    const [isSuggestionModalOpen, setIsSuggestionModalOpen] = useState(false);
    const [reviewingDish, setReviewingDish] = useState<Dish | null>(null);
    const [editingDish, setEditingDish] = useState<Dish | null>(null);
    const [isReviewingRestaurant, setIsReviewingRestaurant] = useState(false);
    const [isAddingDish, setIsAddingDish] = useState(false);
    const [isRefreshingListing, setIsRefreshingListing] = useState(false);
    const [listingCandidates, setListingCandidates] = useState<GooglePlaceListing[]>([]);

    const reviewForm = useForm<z.infer<typeof DishReviewSchema>>({
        resolver: zodResolver(DishReviewSchema),
        defaultValues: { rating: 3, notes: "" },
    });
    
    const restaurantReviewForm = useForm<z.infer<typeof RestaurantReviewSchema>>({
        resolver: zodResolver(RestaurantReviewSchema),
        defaultValues: { rating: 3, notes: "" },
    });

    useEffect(() => {
        if (reviewingDish && user) {
            const currentUserReview = reviewingDish.reviews?.[user.uid];
            reviewForm.reset({
                rating: currentUserReview?.rating || 3,
                notes: currentUserReview?.notes || "",
            });
        }
    }, [reviewingDish, user, reviewForm]);

    useEffect(() => {
        if (isReviewingRestaurant && restaurant && user) {
            const currentUserReview = restaurant.reviews?.[user.uid];
            restaurantReviewForm.reset({
                rating: currentUserReview?.rating || 3,
                notes: currentUserReview?.notes || "",
            });
        }
    }, [isReviewingRestaurant, restaurant, user, restaurantReviewForm]);


    // Fetch main restaurant document
    useEffect(() => {
        if (!restaurantId) return;
        const unsub = onSnapshot(doc(db, "restaurants", restaurantId), (docSnap) => {
            if (docSnap.exists()) {
                setRestaurant({ id: docSnap.id, ...docSnap.data() } as RestaurantDoc);
            } else {
                if (!isDeletingRef.current) {
                    toast({ variant: 'destructive', title: 'Restaurant not found' });
                    router.push('/dashboard/food');
                }
            }
            setIsLoading(false);
        }, (error) => {
            if (!isDeletingRef.current) {
                logAndToastError(error, 'fetchRestaurantDoc', { title: 'Error fetching restaurant details' });
            }
            setIsLoading(false);
        });
        return () => unsub();
    }, [restaurantId, router, toast, logAndToastError]);

    // Fetch dishes subcollection
    useEffect(() => {
        if(!restaurantId) return;
        const dishesQuery = query(collection(db, "restaurants", restaurantId, "dishes"));
        const unsub = onSnapshot(dishesQuery, (snapshot) => {
            const dishData = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as Dish));
            dishData.sort((a,b) => (a.createdAt?.toMillis() ?? 0) - (b.createdAt?.toMillis() ?? 0));
            setDishes(dishData);
        }, (error) => {
            if (!isDeletingRef.current) {
                logAndToastError(error, 'fetchDishes', { title: 'Error fetching dishes' });
            }
        })
        return () => unsub();
    }, [restaurantId, logAndToastError]);

    async function handleDeleteRestaurant() {
        if (!restaurant) return;
        isDeletingRef.current = true;
        setIsDeleting(true);
        try {
            const batch = writeBatch(db);
            const dishesQuery = collection(db, "restaurants", restaurant.id, "dishes");
            const expSnapshot = await getDocs(dishesQuery);
            expSnapshot.forEach(doc => batch.delete(doc.ref));
            
            batch.delete(doc(db, "restaurants", restaurant.id));
            
            await batch.commit();

            toast({ title: "Restaurant Deleted", description: `All logs for ${restaurant.venueName} have been removed.`});
            router.push('/dashboard/food');
        } catch(error) {
            logAndToastError(error, 'handleDeleteRestaurant', { title: 'Failed to delete restaurant' });
            setIsDeleting(false);
        }
    }
    
    const processMenuPhotoFile = async (file: File) => {
        setIsAiLoading(true);
        try {
            const dataUri = await compressImageFileForAi(file, 1280, 0.82);
            toast({ title: "Scanning menu...", description: "AI is looking for dishes. This might take a moment." });
            const result = await extractMenuItems({ photoDataUri: dataUri, itemType: 'dish' });
            if (result && result.items.length > 0) {
                setSuggestions(result.items);
                setIsSuggestionModalOpen(true);
                toast({ title: "Suggestions found!", description: "Select dishes from the menu to add." });
            } else {
                toast({ title: "No dishes found", variant: "destructive", description: "We couldn't find any dishes on the menu." });
            }
        } catch (error) {
            logAndToastError(error, "handleMenuUpload:extractMenuItems", { title: "AI Scan Failed" });
        } finally {
            setIsAiLoading(false);
        }
    };

    const handleMenuUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (!file) return;
        await processMenuPhotoFile(file);
    };

    const handleAddDish = async (dish: { name: string; description?: string }) => {
        if (!restaurant) return;
        try {
            await addDoc(collection(db, "restaurants", restaurant.id, "dishes"), {
                ...dish,
                reviews: {},
                createdAt: serverTimestamp(),
            });
            toast({ title: "Dish Added", description: `"${dish.name}" has been added.` });
        } catch (error) {
            logAndToastError(error, "handleAddDish", { title: "Failed to add dish" });
        }
    };

    const onDishReviewSubmit = async (values: z.infer<typeof DishReviewSchema>) => {
        if (!restaurant || !reviewingDish || !user) return;
        const dishRef = doc(db, 'restaurants', restaurant.id, 'dishes', reviewingDish.id);
        try {
            await updateDoc(dishRef, {
                [`reviews.${user.uid}`]: {
                    userName: user.name || user.email,
                    rating: values.rating,
                    notes: values.notes,
                    updatedAt: serverTimestamp(),
                }
            });
            toast({ title: "Review Saved" });
            setReviewingDish(null);
        } catch (error) {
            logAndToastError(error, 'onDishReviewSubmit', { title: "Failed to save review" });
        }
    };
    
    const onRestaurantReviewSubmit = async (values: z.infer<typeof RestaurantReviewSchema>) => {
        if (!restaurant || !user) return;
        const restaurantRef = doc(db, 'restaurants', restaurant.id);
        try {
            await updateDoc(restaurantRef, {
                [`reviews.${user.uid}`]: {
                    userName: user.name || user.email,
                    rating: values.rating,
                    notes: values.notes,
                    updatedAt: serverTimestamp(),
                }
            });
            toast({ title: "Restaurant Review Saved" });
            setIsReviewingRestaurant(false);
        } catch (error) {
            logAndToastError(error, 'onRestaurantReviewSubmit', { title: "Failed to save review" });
        }
    };


    const handleFetchOrRefreshListing = async () => {
        if (!restaurant) return;
        setIsRefreshingListing(true);
        try {
            const result = await searchGoogleRestaurantListings({
                venueName: restaurant.venueName,
                locationCity: restaurant.locationCity,
                locationState: restaurant.locationState,
            });
            if (result.error) {
                toast({ variant: 'destructive', title: 'Google Listing Lookup Failed', description: result.error });
                return;
            }
            if (result.listings.length === 0) {
                toast({
                    title: 'No Google listing found',
                    description: 'Try editing the restaurant name or city and searching again.',
                });
                return;
            }

            if (result.listings.length > 1 && !restaurant.googlePlace) {
                setListingCandidates(result.listings);
            } else {
                setListingCandidates([]);
            }

            const matched =
                (restaurant.googlePlace
                    ? result.listings.find((l) => l.placeId === restaurant.googlePlace?.placeId)
                    : undefined) || result.listings[0];

            const finalListing =
                matched.placeId !== result.listings[0].placeId
                    ? await enrichGooglePlaceLinks(matched)
                    : matched;

            const updates: Partial<RestaurantDoc> = { googlePlace: finalListing };
            if (!restaurant.locationCity && finalListing.locationCity) {
                updates.locationCity = finalListing.locationCity;
            }
            if (!restaurant.locationState && finalListing.locationState) {
                updates.locationState = finalListing.locationState;
            }

            await updateDoc(doc(db, 'restaurants', restaurant.id), updates);
            toast({
                title: restaurant.googlePlace ? 'Google Listing Refreshed!' : 'Google Listing Embedded!',
                description: `Saved live business hours, phone & links for ${finalListing.displayName}.`,
            });
        } catch (error) {
            logAndToastError(error, 'handleFetchOrRefreshListing', {
                title: 'Could not fetch Google listing',
            });
        } finally {
            setIsRefreshingListing(false);
        }
    };

    const handlePickListingCandidate = async (candidate: GooglePlaceListing) => {
        if (!restaurant) return;
        setIsRefreshingListing(true);
        try {
            const enriched = await enrichGooglePlaceLinks(candidate);
            const updates: Partial<RestaurantDoc> = { googlePlace: enriched };
            if (enriched.locationCity) updates.locationCity = enriched.locationCity;
            if (enriched.locationState) updates.locationState = enriched.locationState;
            await updateDoc(doc(db, 'restaurants', restaurant.id), updates);
            setListingCandidates([]);
            toast({
                title: 'Google Listing Updated!',
                description: `Switched to ${enriched.displayName} (${enriched.formattedAddress || ''}).`,
            });
        } catch (error) {
            logAndToastError(error, 'handlePickListingCandidate', {
                title: 'Could not update Google listing',
            });
        } finally {
            setIsRefreshingListing(false);
        }
    };

    const handleDeleteDish = async (dish: Dish) => {
        if (!restaurant) return;

        if (dish.photoUrl) {
            const photoRef = storageRef(storage, dish.photoUrl);
            try {
                await deleteObject(photoRef);
            } catch (error: any) {
                if (error.code !== 'storage/object-not-found') {
                    console.warn("Could not delete dish photo:", error);
                }
            }
        }

        const dishRef = doc(db, 'restaurants', restaurant.id, 'dishes', dish.id);
        try {
            await deleteDoc(dishRef);
            toast({ title: 'Dish Deleted' });
        } catch (error) {
            logAndToastError(error, 'handleDeleteDish', { title: 'Failed to delete dish' });
        }
    };

    if (isLoading || isUserLoading) {
        return <main className="flex-1 p-8 flex items-center justify-center"><Loader2 className="h-16 w-16 animate-spin text-primary" /></main>;
    }
    
    if (!restaurant) {
        return <main className="flex-1 p-8 flex items-center justify-center"><p>Redirecting to your restaurant log...</p></main>;
    }
    
    const canManage = user && restaurant && restaurant.visibleTo?.includes(user.uid);
    const currentUserRestaurantReview = restaurant.reviews?.[user?.uid ?? ''];

    return (
        <main className="flex-1 p-4 md:p-8">
            <div className="flex items-center gap-4 mb-8">
                <Button asChild variant="outline" size="icon" className="h-8 w-8">
                    <Link href="/dashboard/food"><ArrowLeft className="h-4 w-4" /><span className="sr-only">Back</span></Link>
                </Button>
                <div className="flex-1">
                    <h1 className="font-headline text-3xl font-bold tracking-tight">{restaurant.venueName}</h1>
                    <p className="text-lg text-muted-foreground">{restaurant.locationCity}, {restaurant.locationState}</p>
                </div>
                { canManage && (
                    <div className="flex items-center gap-2">
                        <Button asChild variant="outline" size="sm">
                           <Link href={`/dashboard/food/${restaurant.id}/edit`}><Edit className="h-4 w-4 mr-2" />Edit</Link>
                        </Button>
                        <AlertDialog>
                            <AlertDialogTrigger asChild><Button variant="destructive" size="icon"><Trash2 className="h-4 w-4" /></Button></AlertDialogTrigger>
                            <AlertDialogContent>
                                <AlertDialogHeader>
                                    <AlertDialogTitle>Delete this restaurant log?</AlertDialogTitle>
                                    <AlertDialogDescription>This will permanently delete "{restaurant.venueName}" and all of its dishes. This cannot be undone.</AlertDialogDescription>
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
                )}
            </div>

            <div className="grid md:grid-cols-3 gap-8">
                <div className="md:col-span-2 space-y-8">
                    {restaurant.googlePlace ? (
                        <div className="space-y-3">
                            <GoogleListingCard
                                listing={restaurant.googlePlace}
                                onRefresh={canManage ? handleFetchOrRefreshListing : undefined}
                                isRefreshing={isRefreshingListing}
                            />
                            {listingCandidates.length > 1 && (
                                <div className="rounded-xl border border-border/70 bg-card/60 p-3 space-y-2">
                                    <p className="text-xs text-muted-foreground">
                                        Wrong location? Switch to another Google match:
                                    </p>
                                    <div className="flex flex-wrap gap-1.5">
                                        {listingCandidates.map((cand) => {
                                            const isPicked = restaurant.googlePlace?.placeId === cand.placeId;
                                            const shortAddr =
                                                [cand.locationCity, cand.locationState].filter(Boolean).join(', ') ||
                                                cand.formattedAddress ||
                                                cand.displayName;
                                            return (
                                                <button
                                                    key={cand.placeId}
                                                    type="button"
                                                    disabled={isRefreshingListing}
                                                    onClick={() => handlePickListingCandidate(cand)}
                                                    className={`rounded-full border px-3 py-1 text-xs transition ${
                                                        isPicked
                                                            ? 'border-primary bg-primary/15 text-primary font-semibold'
                                                            : 'border-border/80 bg-background/50 text-muted-foreground hover:border-primary/40 hover:text-foreground'
                                                    }`}
                                                >
                                                    {cand.displayName} · {shortAddr}
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                            )}
                        </div>
                    ) : canManage ? (
                        <Card className="schmoopie-glass rounded-2xl border-dashed">
                            <CardContent className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5">
                                <div className="flex items-start gap-3">
                                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
                                        <MapPin className="h-5 w-5" />
                                    </div>
                                    <div>
                                        <p className="font-headline font-semibold">Embed Google Business Info</p>
                                        <p className="text-xs text-muted-foreground mt-0.5">
                                            Pull live business hours, phone number, menu, reservations, and directions from Google.
                                        </p>
                                    </div>
                                </div>
                                <Button
                                    type="button"
                                    size="sm"
                                    className="schmoopie-cta rounded-full shrink-0"
                                    onClick={handleFetchOrRefreshListing}
                                    disabled={isRefreshingListing}
                                >
                                    {isRefreshingListing ? (
                                        <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                                    ) : (
                                        <Search className="h-4 w-4 mr-1.5" />
                                    )}
                                    Fetch Google Listing
                                </Button>
                            </CardContent>
                        </Card>
                    ) : null}

                    <Card>
                        <CardHeader className="flex flex-row items-center justify-between">
                            <CardTitle>Our Restaurant Reviews</CardTitle>
                            <Button variant="outline" size="sm" onClick={() => setIsReviewingRestaurant(true)}>
                                <Pencil className="mr-2 h-4 w-4" />
                                {currentUserRestaurantReview ? "Edit Your Review" : "Add Your Review"}
                            </Button>
                        </CardHeader>
                        <CardContent>
                            {restaurant.reviews && Object.keys(restaurant.reviews).length > 0 ? (
                                <div className="space-y-4">
                                {Object.entries(restaurant.reviews).sort((a,b) => a[0] === user?.uid ? -1 : 1).map(([uid, review]) => (
                                     <div key={uid} className="flex items-start gap-3">
                                        <Avatar className="h-8 w-8 mt-1"><AvatarFallback>{(review.userName || '?').charAt(0).toUpperCase()}</AvatarFallback></Avatar>
                                        <div className="flex-1">
                                            <div className="flex items-center gap-1" title={`${review.rating} out of 5`}>
                                                {Array.from({ length: 5 }, (_, i) => (
                                                    <Star key={i} className={`h-5 w-5 ${i < review.rating ? "text-amber-400 fill-amber-400" : "text-gray-300"}`} />
                                                ))}
                                                <span className="ml-1 text-sm font-bold text-muted-foreground">({review.rating.toFixed(1)})</span>
                                            </div>
                                            {review.notes && <p className="text-sm text-muted-foreground mt-1 border-l-2 pl-3 italic whitespace-pre-wrap">{review.notes}</p>}
                                        </div>
                                    </div>
                                ))}
                                </div>
                            ) : (
                                <p className="text-muted-foreground text-center py-4">No reviews for this restaurant yet.</p>
                            )}
                        </CardContent>
                    </Card>

                    <Card>
                        <CardHeader className="flex flex-row items-center justify-between">
                            <CardTitle className="flex items-center gap-2"><Utensils className="h-5 w-5 text-primary" /> Our Dishes</CardTitle>
                             <Button variant="outline" size="sm" onClick={() => setIsAddingDish(true)}>
                                <PlusCircle className="mr-2 h-4 w-4" />
                                Add Dish
                            </Button>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            {dishes.length > 0 ? (
                                dishes.map(dish => (
                                    <div key={dish.id} className="group relative flex flex-col gap-4 p-4 border rounded-lg bg-muted/25">
                                        <div className="flex-1 flex justify-between items-start gap-4">
                                            <div className="relative h-16 w-16 flex-shrink-0">
                                                <Image
                                                    src={dish.photoUrl || "https://placehold.co/100x100.png"}
                                                    alt={`Photo of ${dish.name}`}
                                                    fill
                                                    className="rounded-md object-cover"
                                                    data-ai-hint="food dish"
                                                />
                                            </div>
                                            <div className="flex-1">
                                                <p className="font-semibold">{dish.name}</p>
                                                {dish.description && <p className="text-sm text-muted-foreground mt-1 whitespace-pre-wrap">{dish.description}</p>}
                                            </div>
                                            <div className="flex items-center">
                                                <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-primary opacity-0 group-hover:opacity-100 transition-opacity" onClick={() => setEditingDish(dish)}>
                                                    <Edit className="h-4 w-4" />
                                                </Button>
                                                <AlertDialog>
                                                    <AlertDialogTrigger asChild>
                                                        <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive/70 hover:text-destructive opacity-0 group-hover:opacity-100 transition-opacity">
                                                            <Trash2 className="h-4 w-4" />
                                                        </Button>
                                                    </AlertDialogTrigger>
                                                    <AlertDialogContent>
                                                        <AlertDialogHeader>
                                                            <AlertDialogTitle>Delete "{dish.name}"?</AlertDialogTitle>
                                                            <AlertDialogDescription>This action cannot be undone.</AlertDialogDescription>
                                                        </AlertDialogHeader>
                                                        <AlertDialogFooter>
                                                            <AlertDialogCancel>Cancel</AlertDialogCancel>
                                                            <AlertDialogAction onClick={() => handleDeleteDish(dish)}>Delete</AlertDialogAction>
                                                        </AlertDialogFooter>
                                                    </AlertDialogContent>
                                                </AlertDialog>
                                            </div>
                                        </div>
                                        
                                        <div className="space-y-3 w-full">
                                            {dish.reviews && Object.keys(dish.reviews).length > 0 ? (
                                                Object.entries(dish.reviews).sort((a,b) => a[0] === user?.uid ? -1 : 1).map(([uid, review]) => (
                                                    <div key={uid} className="flex items-start gap-3">
                                                        <Avatar className="h-8 w-8 mt-1"><AvatarFallback>{(review.userName || '?').charAt(0).toUpperCase()}</AvatarFallback></Avatar>
                                                        <div className="flex-1">
                                                            <div className="flex items-center gap-1" title={`${review.rating} out of 5`}>
                                                                {Array.from({ length: 5 }, (_, i) => (
                                                                    <Star key={i} className={`h-5 w-5 ${i < review.rating ? "text-amber-400 fill-amber-400" : "text-gray-300"}`} />
                                                                ))}
                                                                <span className="ml-1 text-sm font-bold text-muted-foreground">({review.rating.toFixed(1)})</span>
                                                            </div>
                                                            {review.notes && <p className="text-sm text-muted-foreground mt-1 border-l-2 pl-3 italic whitespace-pre-wrap">{review.notes}</p>}
                                                        </div>
                                                    </div>
                                                ))
                                            ) : (
                                                <p className="text-xs text-muted-foreground">No reviews yet.</p>
                                            )}
                                        </div>

                                        <div className="border-t pt-3 flex justify-end">
                                            <Button variant="outline" size="sm" onClick={() => setReviewingDish(dish)}>
                                                <Pencil className="mr-2 h-4 w-4" />
                                                {dish.reviews?.[user?.uid ?? ''] ? "Edit Your Review" : "Add Your Review"}
                                            </Button>
                                        </div>
                                    </div>
                                ))
                            ) : (
                                <p className="text-muted-foreground text-center py-4">No dishes logged yet. Add one or scan a menu!</p>
                            )}
                        </CardContent>
                    </Card>

                    <Card>
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2"><Sparkles className="h-5 w-5 text-primary" /> AI Menu Scanner</CardTitle>
                            <CardDescription>Upload a photo of the menu to find dishes to add.</CardDescription>
                        </CardHeader>
                        <CardContent>
                            <div className="flex flex-col items-center gap-4">
                                <div className="flex flex-wrap items-center justify-center gap-2.5 w-full sm:w-auto">
                                    <Button type="button" className="schmoopie-cta" disabled={isAiLoading} onClick={() => setIsMenuCameraOpen(true)}>
                                        <Camera className="mr-2 h-4 w-4" />
                                        Take Menu Photo
                                    </Button>
                                    <Button asChild variant="outline" className="relative">
                                        <label htmlFor="menu-upload" className="cursor-pointer">
                                            Upload Menu Photo
                                            <input id="menu-upload" type="file" accept="image/*" className="sr-only" onChange={handleMenuUpload} disabled={isAiLoading} />
                                        </label>
                                    </Button>
                                </div>
                                {isAiLoading && <div className="flex items-center text-sm text-muted-foreground"><Loader2 className="mr-2 h-4 w-4 animate-spin" />Analyzing...</div>}
                            </div>
                        </CardContent>
                    </Card>
                </div>

                <div className="md:col-span-1 space-y-8">
                     <Card>
                        <CardHeader><CardTitle>Photo</CardTitle></CardHeader>
                        <CardContent>
                             <div className="aspect-square relative">
                                <Image src={restaurant.photoUrl || "https://placehold.co/400x400.png"} alt={`Photo of ${restaurant.venueName}`} fill className="rounded-lg object-cover" data-ai-hint="restaurant food" />
                            </div>
                        </CardContent>
                    </Card>
                </div>
            </div>

            <Dialog open={isSuggestionModalOpen} onOpenChange={setIsSuggestionModalOpen}>
                <DialogContent className="sm:max-w-[425px]">
                    <DialogHeader>
                        <DialogTitle>Menu Suggestions</DialogTitle>
                        <DialogDescription>We found these dishes on the menu. Click one to add it to your log.</DialogDescription>
                    </DialogHeader>
                    <ScrollArea className="h-72 w-full rounded-md border">
                        <div className="p-4 space-y-2">
                        {suggestions.map((item, index) => (
                            <Button key={index} variant="ghost" className="w-full justify-start h-auto text-left" onClick={() => handleAddDish(item)}>
                                <div>
                                    <p>{item.name}</p>
                                    {item.description && <p className="text-xs text-muted-foreground whitespace-normal">{item.description}</p>}
                                </div>
                            </Button>
                        ))}
                        </div>
                    </ScrollArea>
                </DialogContent>
            </Dialog>
            
            <Dialog open={isReviewingRestaurant} onOpenChange={(open) => !open && setIsReviewingRestaurant(false)}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Review: {restaurant?.venueName}</DialogTitle>
                        <DialogDescription>Rate this restaurant and add your notes.</DialogDescription>
                    </DialogHeader>
                    <Form {...restaurantReviewForm}>
                        <form onSubmit={restaurantReviewForm.handleSubmit(onRestaurantReviewSubmit)} className="space-y-4 py-4">
                            <FormField control={restaurantReviewForm.control} name="rating" render={({ field }) => (
                                <FormItem>
                                    <FormLabel>Your Rating</FormLabel>
                                    <FormControl>
                                        <RatingPicker
                                            variant="star"
                                            value={field.value || 0}
                                            onChange={field.onChange}
                                        />
                                    </FormControl>
                                    <FormMessage />
                                </FormItem>
                            )} />
                            <FormField control={restaurantReviewForm.control} name="notes" render={({ field }) => (
                                <FormItem>
                                    <FormLabel>Notes (Optional)</FormLabel>
                                    <FormControl><Textarea placeholder="What did you think of the place?" {...field} /></FormControl>
                                    <FormMessage />
                                </FormItem>
                            )} />
                            <DialogFooter>
                                <Button type="button" variant="ghost" onClick={() => setIsReviewingRestaurant(false)}>Cancel</Button>
                                <Button type="submit">Save Review</Button>
                            </DialogFooter>
                        </form>
                    </Form>
                </DialogContent>
            </Dialog>

            <Dialog open={!!reviewingDish} onOpenChange={(open) => !open && setReviewingDish(null)}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Review: {reviewingDish?.name}</DialogTitle>
                        <DialogDescription>Rate this dish and add your notes.</DialogDescription>
                    </DialogHeader>
                    <Form {...reviewForm}>
                        <form onSubmit={reviewForm.handleSubmit(onDishReviewSubmit)} className="space-y-4 py-4">
                            <FormField control={reviewForm.control} name="rating" render={({ field }) => (
                                <FormItem>
                                    <FormLabel>Your Rating</FormLabel>
                                    <FormControl>
                                        <RatingPicker
                                            variant="star"
                                            value={field.value || 0}
                                            onChange={field.onChange}
                                        />
                                    </FormControl>
                                    <FormMessage />
                                </FormItem>
                            )} />
                            <FormField control={reviewForm.control} name="notes" render={({ field }) => (
                                <FormItem>
                                    <FormLabel>Notes (Optional)</FormLabel>
                                    <FormControl><Textarea placeholder="What did you think of the dish?" {...field} /></FormControl>
                                    <FormMessage />
                                </FormItem>
                            )} />
                            <DialogFooter>
                                <Button type="button" variant="ghost" onClick={() => setReviewingDish(null)}>Cancel</Button>
                                <Button type="submit">Save Review</Button>
                            </DialogFooter>
                        </form>
                    </Form>
                </DialogContent>
            </Dialog>

            <Dialog open={!!editingDish} onOpenChange={(open) => !open && setEditingDish(null)}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Edit Dish</DialogTitle>
                        <DialogDescription>Update the details for this dish.</DialogDescription>
                    </DialogHeader>
                    {editingDish && (
                        <EditDishForm 
                            dish={editingDish}
                            restaurantId={restaurantId}
                            onFinished={() => setEditingDish(null)}
                        />
                    )}
                </DialogContent>
            </Dialog>

            <Dialog open={isAddingDish} onOpenChange={setIsAddingDish}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Add New Dish</DialogTitle>
                        <DialogDescription>
                            Manually add a dish you tried at this restaurant.
                        </DialogDescription>
                    </DialogHeader>
                    <AddDishForm 
                        restaurantId={restaurantId}
                        onFinished={() => setIsAddingDish(false)}
                    />
                </DialogContent>
            </Dialog>
            <CameraCaptureModal
                open={isMenuCameraOpen}
                onOpenChange={setIsMenuCameraOpen}
                onCapture={processMenuPhotoFile}
                title="Scan Restaurant Menu"
                description="Take a clear shot of the menu to extract dishes with AI."
            />
        </main>
    )
}
