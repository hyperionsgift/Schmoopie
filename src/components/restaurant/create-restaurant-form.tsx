
"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { useRouter } from "next/navigation";
import { useState } from "react";
import Image from "next/image";
import { useUser } from "@/context/user-context";
import { db, storage } from "@/lib/firebase";
import { addDoc, collection, serverTimestamp } from "firebase/firestore";
import { ref, uploadBytes, getDownloadURL } from "firebase/storage";

import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Loader2, MapPin, Sparkles, Camera, X } from "lucide-react";
import { RestaurantSchema } from "@/lib/schemas";
import { useToast } from "@/hooks/use-toast";
import { getCityStateFromCoords } from "@/ai/flows/get-city-state-from-coords";
import { getRestaurantLocation } from "@/ai/flows/get-restaurant-location";
import { useErrorLogger } from "@/hooks/use-error-logger";
import { Slider } from "../ui/slider";
import { Textarea } from "../ui/textarea";

export function AddRestaurantForm() {
  const [isLoading, setIsLoading] = useState(false);
  const [isLocationLoading, setIsLocationLoading] = useState(false);
  const [isAiLocationLoading, setIsAiLocationLoading] = useState(false);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [photoFile, setPhotoFile] = useState<File | null>(null);

  const router = useRouter();
  const { toast } = useToast();
  const logAndToastError = useErrorLogger();
  const { user } = useUser();

  const form = useForm<z.infer<typeof RestaurantSchema>>({
    resolver: zodResolver(RestaurantSchema),
    defaultValues: {
      venueName: "",
      locationCity: "",
      locationState: "",
      rating: 3,
      notes: "",
    },
  });

  const venueNameValue = form.watch("venueName");

  const handleFetchLocation = () => {
    if (!navigator.geolocation) {
        toast({ variant: "destructive", title: "Geolocation is not supported by your browser." });
        return;
    }

    setIsLocationLoading(true);

    navigator.geolocation.getCurrentPosition(
        async (position) => {
            const { latitude, longitude } = position.coords;
            try {
                toast({ title: "Fetching location...", description: "AI is determining your city and state." });
                const result = await getCityStateFromCoords({ latitude, longitude });
                if (result.city) {
                    form.setValue("locationCity", result.city, { shouldValidate: true });
                }
                if (result.state) {
                    form.setValue("locationState", result.state, { shouldValidate: true });
                }
                toast({ title: "Location found!", description: "We've filled in your current city and state." });
            } catch (error) {
                logAndToastError(error, "handleFetchLocation:getCityState", {
                    title: "Could not determine location",
                    description: "The AI assistant failed to identify your location. Please enter it manually."
                });
            } finally {
                setIsLocationLoading(false);
            }
        },
        (error) => {
            let title = "Could not get location";
            let description = "Please ensure you have granted location permissions and try again.";
            if (error.code === error.PERMISSION_DENIED) {
                title = "Location Permission Denied";
                description = "To use this feature, please allow location access in your browser settings.";
            }
            logAndToastError(error, "handleFetchLocation:getCurrentPosition", { title, description });
            setIsLocationLoading(false);
        }
    );
  }

  const handleAiFetchLocation = async () => {
    const venueName = form.getValues("venueName");
    if (!venueName) {
      toast({ variant: 'destructive', title: "Please enter a restaurant name first."});
      return;
    }

    setIsAiLocationLoading(true);
    try {
      toast({ title: "Asking AI...", description: "Looking up location details for this restaurant."});
      const result = await getRestaurantLocation({ venueName });
      if(result) {
        form.setValue("locationCity", result.locationCity, { shouldValidate: true });
        form.setValue("locationState", result.locationState, { shouldValidate: true });
        toast({ title: "Location Found!", description: "The city and state have been filled in."});
      }
    } catch(error) {
      logAndToastError(error, "handleAiFetchLocation", {
        title: "AI Lookup Failed",
        description: "Could not find a location for that restaurant."
      });
    } finally {
      setIsAiLocationLoading(false);
    }
  }

  const handlePhotoUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setPhotoFile(file);
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => setPhotoPreview(reader.result as string);
    reader.onerror = (error) => logAndToastError(error, "handlePhotoUpload", { title: "File Error" });
  };
  
  const clearPhoto = () => {
    setPhotoPreview(null);
    setPhotoFile(null);
    const fileInput = document.getElementById('photo-upload') as HTMLInputElement;
    if (fileInput) fileInput.value = '';
  };


  async function onSubmit(values: z.infer<typeof RestaurantSchema>) {
    if (!user) {
        toast({ variant: "destructive", title: "You must be logged in to add a restaurant." });
        return;
    }
    setIsLoading(true);

    try {
        let photoUrl: string | null = null;
        if (photoFile) {
            const storagePath = `restaurants/${user.uid}/${Date.now()}-${photoFile.name}`;
            const fileRef = ref(storage, storagePath);
            await uploadBytes(fileRef, photoFile);
            photoUrl = await getDownloadURL(fileRef);
        }
        
        const visibleTo = user.partnerUid ? [user.uid, user.partnerUid] : [user.uid];
        
        const restaurantDocData = {
            venueName: values.venueName,
            locationCity: values.locationCity,
            locationState: values.locationState,
            photoUrl,
            addedBy: user.name || user.email,
            userId: user.uid,
            coupleId: user.coupleId,
            visibleTo,
            createdAt: serverTimestamp(),
            reviews: {
                [user.uid]: {
                    userName: user.name || user.email,
                    rating: values.rating,
                    notes: values.notes,
                    updatedAt: serverTimestamp()
                }
            }
        };

        const docRef = await addDoc(collection(db, "restaurants"), restaurantDocData);
        
        if (user.partnerUid) {
            await addDoc(collection(db, "notifications"), {
                recipientUid: user.partnerUid,
                senderUid: user.uid,
                senderName: user.name || user.email,
                type: "restaurant",
                message: `added a new restaurant: "${values.venueName}"`,
                link: `/dashboard/food/${docRef.id}`,
                isRead: false,
                createdAt: serverTimestamp(),
            });
        }

        toast({ title: "Restaurant Added!", description: `${values.venueName} has been logged.` });
        router.push(`/dashboard/food/${docRef.id}`);

    } catch (error) {
        logAndToastError(error, "onSubmit:addRestaurant", { title: "Error Adding Restaurant" });
    } finally {
        setIsLoading(false);
    }
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-8">
        <Card>
          <CardHeader>
            <CardTitle>Restaurant Details</CardTitle>
            <CardDescription>
              Log a new restaurant you and your partner visited.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <FormField
              control={form.control}
              name="venueName"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Venue Name</FormLabel>
                  <FormControl>
                    <Input placeholder="e.g., Alinea" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
             <div className="space-y-2">
                <FormLabel>Location</FormLabel>
                <div className="flex flex-wrap gap-2">
                    <Button type="button" variant="outline" size="sm" onClick={handleFetchLocation} disabled={isLocationLoading || isAiLocationLoading}>
                        {isLocationLoading ? <Loader2 className="animate-spin" /> : <MapPin />}
                        Use Current Location
                    </Button>
                    <Button type="button" variant="outline" size="sm" onClick={handleAiFetchLocation} disabled={!venueNameValue || isAiLocationLoading || isLocationLoading}>
                        {isAiLocationLoading ? <Loader2 className="animate-spin" /> : <Sparkles />}
                        AI Find Location
                    </Button>
                </div>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="locationCity"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>City</FormLabel>
                    <FormControl>
                      <Input placeholder="e.g., Chicago" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="locationState"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>State/Province</FormLabel>
                    <FormControl>
                      <Input placeholder="e.g., IL" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
             <FormField control={form.control} name="rating" render={({ field }) => (
                <FormItem>
                    <FormLabel>Your Rating: {field.value} / 5 ⭐</FormLabel>
                    <FormControl>
                        <Slider min={0} max={5} step={0.5} value={[field.value]} onValueChange={(vals) => field.onChange(vals[0])} />
                    </FormControl>
                    <FormMessage />
                </FormItem>
             )} />
            <FormField control={form.control} name="notes" render={({ field }) => (
                <FormItem>
                    <FormLabel>Notes (Optional)</FormLabel>
                    <FormControl><Textarea placeholder="What did you think of the place?" {...field} /></FormControl>
                    <FormMessage />
                </FormItem>
            )} />
             <FormItem>
              <FormLabel>Photo (Optional)</FormLabel>
              <FormControl>
                <div className="relative flex items-center justify-center w-full h-48 border-2 border-dashed rounded-lg">
                  {!photoPreview && (
                    <div className="text-center">
                      <Camera className="mx-auto h-12 w-12 text-muted-foreground" />
                        <Button asChild variant="link" className="mt-2">
                        <label htmlFor="photo-upload">
                            Upload Photo
                            <input id="photo-upload" type="file" accept="image/*" className="sr-only" onChange={handlePhotoUpload} />
                        </label>
                        </Button>
                    </div>
                  )}
                  {photoPreview && (
                    <>
                      <Image src={photoPreview} alt="Restaurant preview" fill className="object-contain rounded-lg p-2" />
                        <Button type="button" variant="destructive" size="icon" className="absolute -top-3 -right-3 h-7 w-7 rounded-full" onClick={clearPhoto}>
                          <X className="h-4 w-4" />
                        </Button>
                    </>
                  )}
                </div>
              </FormControl>
            </FormItem>
          </CardContent>
        </Card>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => router.push('/dashboard/food')}>Cancel</Button>
          <Button type="submit" disabled={isLoading || isLocationLoading || isAiLocationLoading}>
            {isLoading || isLocationLoading || isAiLocationLoading ? <Loader2 className="animate-spin" /> : "Save Restaurant"}
          </Button>
        </div>
      </form>
    </Form>
  );
}
