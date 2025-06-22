"use client";

import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { Camera, Loader2, Sparkles, X, MapPin } from "lucide-react";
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
import { Textarea } from "@/components/ui/textarea";
import { FoodSchema } from "@/lib/schemas";
import { useToast } from "@/hooks/use-toast";
import { extractMenuItems } from "@/ai/flows/extract-menu-items";
import { getCityStateFromCoords } from "@/ai/flows/get-city-state-from-coords";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Slider } from "@/components/ui/slider";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";


export function AddFoodForm({ venueName }: { venueName: string }) {
  const [isLoading, setIsLoading] = useState(false);
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [isLocationLoading, setIsLocationLoading] = useState(false);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [isSuggestionModalOpen, setIsSuggestionModalOpen] = useState(false);
  const { user } = useUser();
  const router = useRouter();
  const { toast } = useToast();

  const form = useForm<z.infer<typeof FoodSchema>>({
    resolver: zodResolver(FoodSchema),
    defaultValues: {
      dishName: "",
      venueName: venueName,
      locationCity: "",
      locationState: "",
      rating: 3,
      notes: "",
    },
  });
  
  const clearPhoto = () => {
    setPhotoPreview(null);
    setPhotoFile(null);
    const fileInput = document.getElementById('photo-upload') as HTMLInputElement;
    if (fileInput) {
        fileInput.value = '';
    }
  }

  const handlePhotoUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setPhotoFile(file);
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => {
      const dataUri = reader.result as string;
      setPhotoPreview(dataUri);
    };
    reader.onerror = () => {
      toast({
        title: "File Error",
        description: "Could not read the selected file.",
        variant: "destructive",
      });
    };
  };

  const handleMenuUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setIsAiLoading(true);
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = async () => {
      const dataUri = reader.result as string;
      try {
        toast({
          title: "Scanning menu...",
          description: "AI is looking for dishes. This might take a moment.",
        });
        const result = await extractMenuItems({ photoDataUri: dataUri, itemType: 'food' });
        if (result && result.items.length > 0) {
          setSuggestions(result.items);
          setIsSuggestionModalOpen(true);
          toast({
            title: "Suggestions found!",
            description: "We found some items on the menu. Select one to add.",
          });
        } else {
           toast({
            title: "No dishes found",
            description: "We couldn't find any dish names on the menu. Please enter it manually.",
            variant: "destructive"
          });
        }
      } catch (error) {
        console.error("AI menu extraction error:", error);
        toast({
          title: "Uh oh! Something went wrong.",
          description: "We couldn't extract details from the menu photo. Please enter them manually.",
          variant: "destructive",
        });
      } finally {
        setIsAiLoading(false);
      }
    };
    reader.onerror = () => {
      toast({
        title: "File Error",
        description: "Could not read the selected file.",
        variant: "destructive",
      });
      setIsAiLoading(false);
    };
  };

  const handleSuggestionSelect = (name: string) => {
    form.setValue("dishName", name, { shouldValidate: true });
    setIsSuggestionModalOpen(false);
  }
  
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
                console.error("Error fetching location from coords:", error);
                toast({ variant: "destructive", title: "Could not determine location", description: "The AI assistant failed to identify your location. Please enter it manually." });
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
            toast({ variant: "destructive", title, description });
            setIsLocationLoading(false);
        }
    );
  }

  async function onSubmit(values: z.infer<typeof FoodSchema>) {
    if (!user) {
        toast({ variant: "destructive", title: "You must be logged in to add a dish." });
        return;
    }
    setIsLoading(true);
    
    try {
        let photoUrl: string | null = null;
        if (photoFile) {
            const storageRef = ref(storage, `foods/${user.uid}/${Date.now()}-${photoFile.name}`);
            const uploadResult = await uploadBytes(storageRef, photoFile);
            photoUrl = await getDownloadURL(uploadResult.ref);
        }

        await addDoc(collection(db, "foods"), {
            ...values,
            photoUrl,
            userId: user.uid,
            coupleId: user.coupleId,
            createdAt: serverTimestamp(),
        });
        
        toast({
          title: "Dish Logged!",
          description: `${values.dishName} has been added to your log.`,
        });
        
        router.push("/dashboard/food");

    } catch (error) {
        console.error("Error adding dish: ", error);
        toast({
            variant: "destructive",
            title: "Error",
            description: "Could not save the dish. Please try again."
        });
    } finally {
        setIsLoading(false);
    }
  }

  return (
    <>
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-8">
        <Card>
          <CardHeader>
            <CardTitle>AI-Powered Menu Scan</CardTitle>
            <CardDescription>Upload a photo of the food menu to get suggestions for the dish name.</CardDescription>
          </CardHeader>
          <CardContent>
             <div className="flex flex-col items-center gap-4">
                 <Button asChild variant="outline" className="relative w-full sm:w-auto">
                    <label htmlFor="menu-upload">
                        <Camera className="mr-2 h-4 w-4" />
                        Upload Menu Photo
                        <input id="menu-upload" type="file" accept="image/*" className="sr-only" onChange={handleMenuUpload} disabled={isAiLoading} />
                    </label>
                 </Button>
                 {isAiLoading && (
                    <div className="flex items-center text-sm text-muted-foreground">
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Analyzing...
                    </div>
                 )}
                 <p className="text-xs text-muted-foreground text-center">Take a clear picture of the menu for best results.</p>
              </div>
          </CardContent>
        </Card>

        <Card>
            <CardHeader>
                <CardTitle>Food Details</CardTitle>
                <CardDescription>Fill in the details about your dish and experience.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
                <div className="grid sm:grid-cols-2 gap-4">
                    <FormField control={form.control} name="dishName" render={({ field }) => (
                        <FormItem>
                            <FormLabel>Dish Name</FormLabel>
                            <FormControl><Input placeholder="e.g., Edible Helium Balloon" {...field} /></FormControl>
                            <FormMessage />
                        </FormItem>
                    )} />
                    <FormField control={form.control} name="venueName" render={({ field }) => (
                        <FormItem>
                            <FormLabel>Venue Name</FormLabel>
                            <FormControl><Input placeholder="e.g., Alinea" {...field} readOnly /></FormControl>
                            <FormMessage />
                        </FormItem>
                    )} />
                </div>
                <div className="space-y-2">
                  <FormLabel>Location</FormLabel>
                   <Button type="button" variant="outline" size="sm" onClick={handleFetchLocation} disabled={isLocationLoading}>
                    {isLocationLoading ? <Loader2 className="animate-spin" /> : <MapPin />}
                    Use Current Location
                  </Button>
                </div>
                <div className="grid sm:grid-cols-2 gap-4">
                    <FormField control={form.control} name="locationCity" render={({ field }) => (
                        <FormItem>
                            <FormLabel>City</FormLabel>
                            <FormControl><Input placeholder="e.g., Chicago" {...field} /></FormControl>
                            <FormMessage />
                        </FormItem>
                    )} />
                    <FormField control={form.control} name="locationState" render={({ field }) => (
                        <FormItem>
                            <FormLabel>State/Province</FormLabel>
                            <FormControl><Input placeholder="e.g., IL" {...field} /></FormControl>
                            <FormMessage />
                        </FormItem>
                    )} />
                </div>

                <FormField control={form.control} name="rating" render={({ field }) => (
                    <FormItem>
                        <FormLabel>Rating: {field.value} / 5 ⭐</FormLabel>
                        <FormControl>
                            <Slider
                                min={0}
                                max={5}
                                step={0.5}
                                value={[field.value]}
                                onValueChange={(vals) => field.onChange(vals[0])}
                            />
                        </FormControl>
                        <FormMessage />
                    </FormItem>
                 )} />

                <FormField control={form.control} name="notes" render={({ field }) => (
                    <FormItem>
                        <FormLabel>Notes</FormLabel>
                        <FormControl><Textarea placeholder="What did you think?" {...field} /></FormControl>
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
                          <Image src={photoPreview} alt="Food preview" fill className="object-contain rounded-lg p-2" />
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
            <Button type="submit" disabled={isLoading || isAiLoading || isLocationLoading}>
            {isLoading ? <Loader2 className="animate-spin" /> : "Save Dish"}
          </Button>
        </div>
      </form>
    </Form>
    <Dialog open={isSuggestionModalOpen} onOpenChange={setIsSuggestionModalOpen}>
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle>Menu Suggestions</DialogTitle>
            <DialogDescription>
              We found these items on the menu. Select one to fill in the dish name.
            </DialogDescription>
          </DialogHeader>
          <ScrollArea className="h-72 w-full rounded-md border">
            <div className="p-4 space-y-2">
              {suggestions.map((item, index) => (
                <Button key={index} variant="ghost" className="w-full justify-start" onClick={() => handleSuggestionSelect(item)}>
                  {item}
                </Button>
              ))}
            </div>
          </ScrollArea>
        </DialogContent>
      </Dialog>
    </>
  );
}
