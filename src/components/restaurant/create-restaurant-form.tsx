
"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { useRouter } from "next/navigation";
import { useState } from "react";
import Image from "next/image";
import { useUser } from "@/context/user-context";
import { db } from "@/lib/firebase";
import { addDoc, collection, serverTimestamp } from "firebase/firestore";
import { uploadItemPhoto } from "@/lib/photo-upload";
import { WebPhotoPicker } from "@/components/shared/web-photo-picker";
import { CameraCaptureModal } from "@/components/shared/camera-capture-modal";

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
import { Loader2, MapPin, Sparkles, Camera, Globe, X, Search } from "lucide-react";
import { RestaurantSchema } from "@/lib/schemas";
import { useToast } from "@/hooks/use-toast";
import { getCityStateFromCoords } from "@/ai/flows/get-city-state-from-coords";
import { getRestaurantLocation } from "@/ai/flows/get-restaurant-location";
import {
  searchGoogleRestaurantListings,
  enrichGooglePlaceLinks,
  type GooglePlaceListing,
} from "@/app/actions/google-places";
import { GoogleListingCard } from "@/components/restaurant/google-listing-card";
import { useErrorLogger } from "@/hooks/use-error-logger";
import { sendPartnerPushNotification } from "@/lib/notifications";
import { RatingPicker } from "@/components/shared/rating-picker";
import { Textarea } from "../ui/textarea";

export function AddRestaurantForm() {
  const [isLoading, setIsLoading] = useState(false);
  const [isLocationLoading, setIsLocationLoading] = useState(false);
  const [isAiLocationLoading, setIsAiLocationLoading] = useState(false);
  const [isListingLoading, setIsListingLoading] = useState(false);
  const [listingCandidates, setListingCandidates] = useState<GooglePlaceListing[]>([]);
  const [selectedListing, setSelectedListing] = useState<GooglePlaceListing | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [webPhotoUrl, setWebPhotoUrl] = useState<string | null>(null);
  const [pickerMode, setPickerMode] = useState<'prompt-on-save' | 'pick' | null>(null);
  const [pendingValues, setPendingValues] = useState<z.infer<typeof RestaurantSchema> | null>(null);
  const [isCameraOpen, setIsCameraOpen] = useState(false);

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
        },
        { enableHighAccuracy: false, timeout: 10000 }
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

  const handleFindGoogleListing = async () => {
    const venueName = form.getValues("venueName");
    if (!venueName?.trim()) {
      toast({ variant: "destructive", title: "Please enter a restaurant name first." });
      return;
    }

    setIsListingLoading(true);
    try {
      const result = await searchGoogleRestaurantListings({
        venueName: venueName.trim(),
        locationCity: form.getValues("locationCity") || undefined,
        locationState: form.getValues("locationState") || undefined,
      });

      if (result.error) {
        toast({ variant: "destructive", title: "Google Listing Lookup Failed", description: result.error });
        return;
      }

      if (result.listings.length === 0) {
        toast({
          title: "No Google listing found",
          description: "Try adding the city or double-checking the restaurant name.",
        });
        setListingCandidates([]);
        return;
      }

      const best = result.listings[0];
      setListingCandidates(result.listings);
      setSelectedListing(best);

      if (best.locationCity) {
        form.setValue("locationCity", best.locationCity, { shouldValidate: true });
      }
      if (best.locationState) {
        form.setValue("locationState", best.locationState, { shouldValidate: true });
      }

      toast({
        title: "Google Listing Found!",
        description: `Embedded hours, phone & links for ${best.displayName}.`,
      });
    } catch (error) {
      logAndToastError(error, "handleFindGoogleListing", {
        title: "Google Listing Lookup Failed",
      });
    } finally {
      setIsListingLoading(false);
    }
  };

  const handleSelectCandidate = async (candidate: GooglePlaceListing) => {
    setSelectedListing(candidate);
    if (candidate.locationCity) {
      form.setValue("locationCity", candidate.locationCity, { shouldValidate: true });
    }
    if (candidate.locationState) {
      form.setValue("locationState", candidate.locationState, { shouldValidate: true });
    }

    if (candidate.websiteUri && !candidate.menuUrl && !candidate.reservationUrl) {
      setIsListingLoading(true);
      try {
        const enriched = await enrichGooglePlaceLinks(candidate);
        setSelectedListing(enriched);
        setListingCandidates((prev) =>
          prev.map((item) => (item.placeId === enriched.placeId ? enriched : item))
        );
      } finally {
        setIsListingLoading(false);
      }
    }
  };

  const applyPhotoFile = (file: File) => {
    setPhotoFile(file);
    setWebPhotoUrl(null);
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => setPhotoPreview(reader.result as string);
    reader.onerror = (error) => logAndToastError(error, "handlePhotoUpload", { title: "File Error" });
  };

  const handlePhotoUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    applyPhotoFile(file);
  };
  
  const clearPhoto = () => {
    setPhotoPreview(null);
    setPhotoFile(null);
    setWebPhotoUrl(null);
    const fileInput = document.getElementById('photo-upload') as HTMLInputElement;
    if (fileInput) fileInput.value = '';
  };

  const buildRestaurantSearchQuery = (vals?: Partial<z.infer<typeof RestaurantSchema>>) => {
    const v = vals ?? form.getValues();
    return [v.venueName, v.locationCity].filter(Boolean).join(' ').trim();
  };

  async function saveRestaurant(values: z.infer<typeof RestaurantSchema>, chosenWebUrl: string | null) {
    if (!user) {
        toast({ variant: "destructive", title: "You must be logged in to add a restaurant." });
        return;
    }
    setIsLoading(true);

    try {
        const photoUrl = await uploadItemPhoto({
            storageFolder: `restaurants/${user.uid}`,
            photoFile,
            webPhotoUrl: chosenWebUrl,
        });
        
        const visibleTo = user.partnerUid ? [user.uid, user.partnerUid] : [user.uid];
        
        const restaurantDocData = {
            venueName: values.venueName,
            locationCity: values.locationCity,
            locationState: values.locationState,
            photoUrl,
            ...(selectedListing ? { googlePlace: selectedListing } : {}),
            addedBy: user.name || user.email,
            userId: user.uid,
            coupleId: user.coupleId ?? null,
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
            sendPartnerPushNotification({
                title: `${user.name || 'Your Schmoopie'} logged a restaurant 🍽️`,
                body: `${values.venueName}${values.locationCity ? ` · ${values.locationCity}` : ''}`,
                href: `/dashboard/food/${docRef.id}`,
            });
        }

        toast({ title: "Restaurant Added!", description: `${values.venueName} has been logged.` });
        setPickerMode(null);
        setPendingValues(null);
        router.push(`/dashboard/food/${docRef.id}`);

    } catch (error) {
        logAndToastError(error, "onSubmit:addRestaurant", { title: "Error Adding Restaurant" });
    } finally {
        setIsLoading(false);
    }
  }

  async function onSubmit(values: z.infer<typeof RestaurantSchema>) {
    if (!photoFile && !webPhotoUrl) {
        setPendingValues(values);
        setPickerMode('prompt-on-save');
        return;
    }
    await saveRestaurant(values, webPhotoUrl);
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
             <div className="space-y-3">
                <FormLabel>Google Listing &amp; Location</FormLabel>
                <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="default"
                      size="sm"
                      className="schmoopie-cta rounded-full"
                      onClick={handleFindGoogleListing}
                      disabled={!venueNameValue || isListingLoading || isAiLocationLoading || isLocationLoading}
                    >
                        {isListingLoading ? <Loader2 className="h-4 w-4 animate-spin mr-1.5" /> : <Search className="h-4 w-4 mr-1.5" />}
                        Find Google Listing
                    </Button>
                    <Button type="button" variant="outline" size="sm" className="rounded-full" onClick={handleFetchLocation} disabled={isLocationLoading || isAiLocationLoading || isListingLoading}>
                        {isLocationLoading ? <Loader2 className="h-4 w-4 animate-spin mr-1.5" /> : <MapPin className="h-4 w-4 mr-1.5" />}
                        Use Current Location
                    </Button>
                    <Button type="button" variant="outline" size="sm" className="rounded-full" onClick={handleAiFetchLocation} disabled={!venueNameValue || isAiLocationLoading || isLocationLoading || isListingLoading}>
                        {isAiLocationLoading ? <Loader2 className="h-4 w-4 animate-spin mr-1.5" /> : <Sparkles className="h-4 w-4 mr-1.5" />}
                        AI Find Location
                    </Button>
                </div>

                {listingCandidates.length > 1 && (
                  <div className="space-y-1.5">
                    <p className="text-xs text-muted-foreground">
                      Multiple locations found—pick the right one:
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {listingCandidates.map((cand) => {
                        const isPicked = selectedListing?.placeId === cand.placeId;
                        const shortAddr =
                          [cand.locationCity, cand.locationState].filter(Boolean).join(", ") ||
                          cand.formattedAddress ||
                          cand.displayName;
                        return (
                          <button
                            key={cand.placeId}
                            type="button"
                            onClick={() => handleSelectCandidate(cand)}
                            className={`rounded-full border px-3 py-1 text-xs transition ${
                              isPicked
                                ? "border-primary bg-primary/15 text-primary font-semibold"
                                : "border-border/80 bg-background/50 text-muted-foreground hover:border-primary/40 hover:text-foreground"
                            }`}
                          >
                            {cand.displayName} · {shortAddr}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {selectedListing && (
                  <div className="space-y-2 pt-1">
                    <GoogleListingCard listing={selectedListing} compact />
                    <div className="flex justify-end">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 text-xs text-muted-foreground hover:text-destructive"
                        onClick={() => {
                          setSelectedListing(null);
                          setListingCandidates([]);
                        }}
                      >
                        <X className="h-3.5 w-3.5 mr-1" />
                        Remove Google Listing
                      </Button>
                    </div>
                  </div>
                )}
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
                    <FormLabel>Your Rating</FormLabel>
                    <FormControl>
                        <RatingPicker
                            variant="star"
                            value={field.value}
                            onChange={field.onChange}
                            disabled={isLoading}
                        />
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
                    <div className="text-center space-y-2">
                      <Camera className="mx-auto h-12 w-12 text-muted-foreground" />
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        <Button type="button" size="sm" className="schmoopie-cta" onClick={() => setIsCameraOpen(true)}>
                          <Camera className="mr-1.5 h-4 w-4" />
                          Take Photo
                        </Button>
                        <Button asChild variant="outline" size="sm">
                          <label htmlFor="photo-upload" className="cursor-pointer">
                              Upload Photo
                              <input id="photo-upload" type="file" accept="image/*" className="sr-only" onChange={handlePhotoUpload} />
                          </label>
                        </Button>
                        <Button type="button" variant="outline" size="sm" onClick={() => setPickerMode('pick')}>
                          <Globe className="mr-1.5 h-4 w-4" />
                          Find Photo on Web
                        </Button>
                      </div>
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
      <WebPhotoPicker
        open={pickerMode !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPickerMode(null);
            setPendingValues(null);
          }
        }}
        initialQuery={buildRestaurantSearchQuery(pendingValues ?? undefined)}
        category="restaurant"
        mode={pickerMode ?? 'pick'}
        isSaving={isLoading}
        onAccept={async (url) => {
          if (pickerMode === 'prompt-on-save' && pendingValues) {
            await saveRestaurant(pendingValues, url);
          } else {
            setPhotoFile(null);
            setWebPhotoUrl(url);
            setPhotoPreview(url);
            setPickerMode(null);
          }
        }}
        onSkip={async () => {
          if (pendingValues) {
            await saveRestaurant(pendingValues, null);
          }
        }}
      />
      <CameraCaptureModal
        open={isCameraOpen}
        onOpenChange={setIsCameraOpen}
        onCapture={applyPhotoFile}
        title="Take Restaurant Photo"
        description="Snap a photo of the restaurant, ambiance, or patio."
      />
    </Form>
  );
}
