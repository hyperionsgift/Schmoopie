
'use client';
import { useParams, useRouter } from 'next/navigation';
import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { useUser } from '@/context/user-context';
import { db } from '@/lib/firebase';
import { collection, query, onSnapshot, type Timestamp, doc, deleteDoc, getDocs, writeBatch, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { Loader2, ArrowLeft, Star, MessageSquare, Trash2, Save, Pencil } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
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
import { Textarea } from '@/components/ui/textarea';
import { RatingPicker } from '@/components/shared/rating-picker';
import { WineExperienceSchema } from '@/lib/schemas';
import { useToast } from '@/hooks/use-toast';
import { useErrorLogger } from '@/hooks/use-error-logger';


interface WineDoc {
    id: string;
    wineName: string;
    winery: string;
    vintage: string;
    price?: number;
    photoUrl?: string;
    createdAt: Timestamp;
    addedBy: string;
    userId: string;
    coupleId: string | null;
    visibleTo: string[];
}

interface WineExperience {
    id: string; // This will be the user's UID
    rating: number;
    notes?: string;
    userName: string;
    updatedAt: Timestamp;
}

export default function WineDetailPage() {
    const params = useParams();
    const router = useRouter();
    const { user, isLoading: isUserLoading } = useUser();
    const { toast } = useToast();
    const logAndToastError = useErrorLogger();
    
    const wineId = params.wineId as string;

    const [wine, setWine] = useState<WineDoc | null>(null);
    const [experiences, setExperiences] = useState<WineExperience[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isDeleting, setIsDeleting] = useState(false);
    const isDeletingRef = useRef(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    
    const currentUserExperience = experiences.find(exp => exp.id === user?.uid);

    const form = useForm<z.infer<typeof WineExperienceSchema>>({
        resolver: zodResolver(WineExperienceSchema),
        defaultValues: {
            rating: 3,
            notes: "",
        },
    });

    useEffect(() => {
        if (currentUserExperience) {
            form.reset({
                rating: currentUserExperience.rating,
                notes: currentUserExperience.notes,
            });
        } else {
            form.reset({
                rating: 3,
                notes: "",
            })
        }
    }, [currentUserExperience, form]);
    

    // Fetch main wine document
    useEffect(() => {
        if (!wineId) return;
        const unsub = onSnapshot(doc(db, "wines", wineId), (docSnap) => {
            if (docSnap.exists()) {
                setWine({ id: docSnap.id, ...docSnap.data() } as WineDoc);
                setIsLoading(false);
            } else {
                // Only show error and redirect if we are NOT in the middle of deleting.
                // This prevents a race condition where the snapshot listener fires after
                // deletion is initiated but before navigation completes.
                if (!isDeletingRef.current) {
                    toast({ variant: 'destructive', title: 'Wine not found' });
                    router.push('/dashboard/wines');
                }
            }
        }, (error) => {
            // Also prevent error toast on delete
            if (!isDeletingRef.current) {
                logAndToastError(error, 'fetchWineDoc', { title: 'Error fetching wine details' });
            }
            setIsLoading(false);
        });
        return () => unsub();
    }, [wineId, router, toast, logAndToastError]);

    // Fetch experiences subcollection
    useEffect(() => {
        if(!wineId) return;
        const experiencesQuery = query(collection(db, "wines", wineId, "experiences"));
        const unsub = onSnapshot(experiencesQuery, (snapshot) => {
            const expData = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as WineExperience));
            expData.sort((a,b) => a.userName.localeCompare(b.userName));
            setExperiences(expData);
        }, (error) => {
            // Prevent toast error on delete
            if (!isDeletingRef.current) {
                logAndToastError(error, 'fetchWineExperiences', { title: 'Error fetching wine experiences' });
            }
        })
        return () => unsub();
    }, [wineId, logAndToastError]);

    async function handleDeleteWine() {
        if (!wine) return;
        isDeletingRef.current = true;
        setIsDeleting(true);
        try {
            // Firestore doesn't support deleting subcollections directly from the client.
            // We need to query the documents and delete them in a batch.
            const experiencesQuery = collection(db, "wines", wine.id, "experiences");
            const expSnapshot = await getDocs(experiencesQuery);
            const batch = writeBatch(db);
            expSnapshot.forEach(doc => batch.delete(doc.ref));
            
            // Delete the main wine document
            batch.delete(doc(db, "wines", wine.id));
            
            await batch.commit();

            toast({ title: "Wine Deleted", description: `All logs for ${wine.wineName} have been removed.`});
            router.push('/dashboard/wines');
        } catch(error) {
            logAndToastError(error, 'handleDeleteWine', { title: 'Failed to delete wine' });
        } finally {
            setIsDeleting(false);
        }
    }
    
    async function onExperienceSubmit(values: z.infer<typeof WineExperienceSchema>) {
        if (!user || !wine) return;

        setIsSubmitting(true);
        try {
            const experienceRef = doc(db, 'wines', wine.id, 'experiences', user.uid);
            await setDoc(experienceRef, {
                ...values,
                userId: user.uid,
                userName: user.name || user.email,
                updatedAt: serverTimestamp()
            }, { merge: true });

            // Also update the summary on the parent document for quick display on the list.
            const wineRef = doc(db, 'wines', wine.id);
            await updateDoc(wineRef, {
                [`ratingsSummary.${user.uid}`]: {
                    name: user.name || user.email,
                    rating: values.rating,
                }
            });

            toast({ title: 'Review Saved!', description: 'Your experience has been updated.' });
            router.push('/dashboard/wines');

        } catch (error) {
            logAndToastError(error, 'onExperienceSubmit', { title: 'Failed to save review' });
        } finally {
            setIsSubmitting(false);
        }
    }


    if (isLoading || isUserLoading) {
        return (
            <main className="flex-1 p-4 md:p-8 flex items-center justify-center">
                <Loader2 className="h-16 w-16 animate-spin text-primary" />
            </main>
        );
    }
    
    if (!wine) {
        return (
             <main className="flex-1 p-4 md:p-8 flex items-center justify-center">
                <p>Redirecting to your wine catalog...</p>
            </main>
        )
    }
    
    const canDelete = user && wine && wine.visibleTo?.includes(user.uid);

    return (
        <main className="flex-1 p-4 md:p-8">
            <div className="flex items-center gap-4 mb-8">
                <Button asChild variant="outline" size="icon" className="h-8 w-8">
                    <Link href="/dashboard/wines">
                        <ArrowLeft className="h-4 w-4" />
                        <span className="sr-only">Back to Wine Catalog</span>
                    </Link>
                </Button>
                <div className="flex-1">
                    <h1 className="font-headline text-3xl font-bold tracking-tight">{wine.wineName}</h1>
                    <p className="text-lg text-muted-foreground">
                        {wine.winery}
                        {wine.vintage && !wine.wineName.includes(String(wine.vintage)) ? ` · ${wine.vintage}` : ''}
                    </p>
                    {wine.price && (
                        <p className="text-sm text-muted-foreground -mt-1">
                            ${wine.price.toFixed(2)}
                        </p>
                    )}
                </div>
                { canDelete && (
                    <AlertDialog>
                        <AlertDialogTrigger asChild>
                            <Button variant="destructive" size="icon">
                                <Trash2 className="h-4 w-4" />
                                <span className="sr-only">Delete Wine</span>
                            </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                            <AlertDialogHeader>
                                <AlertDialogTitle>Delete this wine log?</AlertDialogTitle>
                                <AlertDialogDescription>
                                    This will permanently delete "{wine.wineName}" and all of its reviews for you and your partner. This action cannot be undone.
                                </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                                <AlertDialogCancel>Cancel</AlertDialogCancel>
                                <AlertDialogAction onClick={handleDeleteWine} disabled={isDeleting}>
                                    {isDeleting ? <Loader2 className="animate-spin" /> : "Delete Wine Log"}
                                </AlertDialogAction>
                            </AlertDialogFooter>
                        </AlertDialogContent>
                    </AlertDialog>
                )}
            </div>

             <div className="grid md:grid-cols-3 gap-8">
                <div className="md:col-span-2 space-y-8">
                    <Card>
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2"><MessageSquare className="h-5 w-5 text-primary" /> Our Experiences</CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            {experiences.length > 0 ? (
                                experiences.map(exp => (
                                    <div key={exp.id} className="relative flex items-start gap-4 p-4 border rounded-lg bg-muted/25">
                                        <Avatar>
                                            <AvatarFallback>{(exp.userName || 'A').charAt(0).toUpperCase()}</AvatarFallback>
                                        </Avatar>
                                        <div className="flex-1">
                                            <p className="font-semibold">{exp.userName}</p>
                                            <div className="flex items-center gap-1 mt-1" title={`${exp.rating} out of 5`}>
                                                {Array.from({ length: 5 }, (_, i) => (
                                                    <Star key={i} className={`h-5 w-5 ${i < exp.rating ? "text-amber-400 fill-amber-400" : "text-gray-300"}`} />
                                                ))}
                                                <span className="ml-1 text-sm font-bold text-muted-foreground">({exp.rating.toFixed(1)})</span>
                                            </div>
                                            {exp.notes && <p className="text-sm text-muted-foreground mt-4 whitespace-pre-wrap">{exp.notes}</p>}
                                            <p className="text-xs text-muted-foreground/80 mt-2">Last updated: {exp.updatedAt ? exp.updatedAt.toDate().toLocaleDateString() : '...'}</p>
                                        </div>
                                    </div>
                                ))
                            ) : (
                                <p className="text-muted-foreground text-center py-4">No reviews yet. Be the first to add one!</p>
                            )}
                        </CardContent>
                    </Card>

                     <Card>
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2">
                                <Pencil className="h-5 w-5 text-primary" /> 
                                {currentUserExperience ? "Update Your Review" : "Add Your Review"}
                            </CardTitle>
                            <CardDescription>
                                {currentUserExperience ? "Change your mind? Update your rating or notes here." : "Share your thoughts on this wine."}
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                             <Form {...form}>
                                <form onSubmit={form.handleSubmit(onExperienceSubmit)} className="space-y-6">
                                    <FormField control={form.control} name="rating" render={({ field }) => (
                                        <FormItem>
                                            <FormLabel>Your Rating</FormLabel>
                                            <FormControl>
                                                <RatingPicker
                                                    variant="wine"
                                                    value={field.value || 0}
                                                    onChange={field.onChange}
                                                    disabled={isSubmitting}
                                                />
                                            </FormControl>
                                            <FormMessage />
                                        </FormItem>
                                    )} />
                                    <FormField control={form.control} name="notes" render={({ field }) => (
                                        <FormItem>
                                            <FormLabel>Your Notes</FormLabel>
                                            <FormControl><Textarea placeholder="What did you think of this wine?" {...field} /></FormControl>
                                            <FormMessage />
                                        </FormItem>
                                    )} />
                                    <div className='flex justify-end'>
                                        <Button type="submit" disabled={isSubmitting}>
                                            {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                            <Save className="mr-2 h-4 w-4" />
                                            Save My Review
                                        </Button>
                                    </div>
                                </form>
                            </Form>
                        </CardContent>
                    </Card>

                </div>

                <div className="md:col-span-1">
                     <Card>
                        <CardHeader>
                            <CardTitle>Bottle</CardTitle>
                        </CardHeader>
                        <CardContent>
                             <div className="aspect-[2/3] relative">
                                <Image
                                    src={wine.photoUrl || "https://placehold.co/400x600.png"}
                                    alt={`Photo of ${wine.wineName}`}
                                    fill
                                    className="rounded-lg object-cover"
                                    data-ai-hint="wine bottle"
                                />
                            </div>
                        </CardContent>
                    </Card>
                </div>
            </div>
        </main>
    )
}
