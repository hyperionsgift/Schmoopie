
'use client';
import { useParams } from 'next/navigation';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useUser } from '@/context/user-context';
import { db } from '@/lib/firebase';
import { collection, query, where, onSnapshot, type Timestamp } from 'firebase/firestore';
import { Loader2, ArrowLeft, Star, FileText, MessageSquare, Pencil } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { EditFoodForm } from '@/components/food/edit-food-form';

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
}

export default function DishDetailPage() {
    const params = useParams();
    const { user, isLoading: isUserLoading } = useUser();
    
    const restaurantName = decodeURIComponent(params.name as string);
    const dishName = decodeURIComponent(params.dishName as string);

    const [experiences, setExperiences] = useState<FoodExperience[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [editingExperience, setEditingExperience] = useState<FoodExperience | null>(null);

    useEffect(() => {
        if (isUserLoading || !user) return;
        
        const commonFilters = [
            where('venueName', '==', restaurantName),
            where('dishName', '==', dishName),
        ];

        const q = user.coupleId 
            ? query(
                collection(db, 'foods'),
                where('coupleId', '==', user.coupleId),
                ...commonFilters
            )
            : query(
                collection(db, 'foods'),
                where('userId', '==', user.uid),
                ...commonFilters
            );
        
        const unsubscribe = onSnapshot(q, (snapshot) => {
            const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as FoodExperience));
            data.sort((a, b) => a.addedBy.localeCompare(b.addedBy)); // Sort to keep order consistent
            setExperiences(data);
            setIsLoading(false);
        }, (error) => {
            console.error("Error fetching dish details:", error);
            setIsLoading(false);
        });

        return () => unsubscribe();
    }, [user, isUserLoading, restaurantName, dishName]);

    if (isLoading || isUserLoading) {
        return (
            <main className="flex-1 p-4 md:p-8 flex items-center justify-center">
                <Loader2 className="h-16 w-16 animate-spin text-primary" />
            </main>
        );
    }
    
    const latestExperience = experiences.sort((a,b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0))[0];
    const menuDescription = latestExperience?.menuDescription;
    const photoUrl = experiences.find(e => e.photoUrl)?.photoUrl;

    return (
        <main className="flex-1 p-4 md:p-8">
            <div className="flex items-center gap-4 mb-8">
                <Button asChild variant="outline" size="icon" className="h-8 w-8">
                    <Link href={`/dashboard/restaurants/${encodeURIComponent(restaurantName)}`}>
                        <ArrowLeft className="h-4 w-4" />
                        <span className="sr-only">Back to {restaurantName}</span>
                    </Link>
                </Button>
                <div>
                    <h1 className="font-headline text-3xl font-bold tracking-tight">{dishName}</h1>
                    <p className="text-muted-foreground">from {restaurantName}</p>
                </div>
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
                        <CardContent className="space-y-6">
                            {experiences.length > 0 ? (
                                experiences.map(exp => (
                                    <div key={exp.id} className="flex items-start gap-4">
                                        <Avatar>
                                            <AvatarFallback>{exp.addedBy?.charAt(0).toUpperCase()}</AvatarFallback>
                                        </Avatar>
                                        <div className="flex-1">
                                            <div className="flex items-center justify-between">
                                                <p className="font-semibold">{exp.addedBy}</p>
                                                <div className="flex items-center gap-2">
                                                    <div className="flex items-center gap-1" title={`${exp.rating} out of 5`}>
                                                        {Array.from({ length: 5 }, (_, i) => (
                                                            <Star key={i} className={`h-5 w-5 ${i < exp.rating ? "text-amber-400 fill-amber-400" : "text-gray-300"}`} />
                                                        ))}
                                                    </div>
                                                    {user?.uid === exp.userId && (
                                                        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setEditingExperience(exp)}>
                                                            <Pencil className="h-4 w-4" />
                                                            <span className="sr-only">Edit Review</span>
                                                        </Button>
                                                    )}
                                                </div>
                                            </div>
                                            <p className="text-sm text-muted-foreground mt-2">{exp.notes || "No notes provided."}</p>
                                            <p className="text-xs text-muted-foreground/80 mt-2">{exp.createdAt.toDate().toLocaleDateString()}</p>
                                        </div>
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
