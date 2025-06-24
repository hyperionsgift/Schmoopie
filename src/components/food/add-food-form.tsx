
"use client";

import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { Camera, Loader2, Sparkles, X, Utensils } from "lucide-react";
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
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Slider } from "@/components/ui/slider";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useErrorLogger } from "@/hooks/use-error-logger";

type MenuItemSuggestion = {
  name: string;
  description?: string;
};

export function AddFoodForm({ venueName, locationCity, locationState }: { venueName: string, locationCity: string, locationState: string }) {
  const [isLoading, setIsLoading] = useState(false);
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [suggestions, setSuggestions] = useState<MenuItemSuggestion[]>([]);
  const [isSuggestionModalOpen, setIsSuggestionModalOpen] = useState(false);
  const { user } = useUser();
  const router = useRouter();
  const { toast } = useToast();
  const logAndToastError = useErrorLogger();

  const form = useForm<z.infer<typeof FoodSchema>>({
    resolver: zodResolver(FoodSchema),
    defaultValues: {
      dishName: "",
      venueName: venueName,
      locationCity: locationCity,
      locationState: locationState,
      rating: 3,
      menuDescription: "",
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
    reader.onerror = (error) => {
      logAndToastError(error, "handlePhotoUpload", {
        title: "File Error",
        description: "Could not read the selected file.",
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
          description: "AI is looking for dishes and descriptions. This might take a moment.",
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
        logAndToastError(error, "handleMenuUpload:extractMenuItems", {
          title: "Uh oh! Something went wrong.",
          description: "We couldn't extract details from the menu photo. Please enter them manually.",
        });
      } finally {
        setIsAiLoading(false);
      }
    };
    reader.onerror = (error) => {
      logAndToastError(error, "handleMenuUpload:readFile", {
        title: "File Error",
        description: "Could not read the selected file.",
      });
      setIsAiLoading(false);
    };
  };

  const handleSuggestionSelect = (item: MenuItemSuggestion) => {
    form.setValue("dishName", item.name, { shouldValidate: true });
    if(item.description){
        form.setValue("menuDescription", item.description, { shouldValidate: true });
    }
    setIsSuggestionModalOpen(false);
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
            addedBy: user.name || user.email || "Anonymous",
            userId: user.uid,
            coupleId: user.coupleId,
            createdAt: serverTimestamp(),
        });
        
        if (user.partnerUid) {
            await addDoc(collection(db, "notifications"), {
                recipientUid: user.partnerUid,
                senderUid: user.uid,
                senderName: user.name || user.email,
                type: "food",
                message: `added a new dish: "${values.dishName}" from ${values.venueName}`,
                link: `/dashboard/restaurants/${encodeURIComponent(values.venueName)}/${encodeURIComponent(values.dishName)}`,
                isRead: false,
                createdAt: serverTimestamp(),
            });
        }
        
        toast({
          title: "Dish Logged!",
          description: `${values.dishName} has been added to your log.`,
        });
        
        router.push(`/dashboard/restaurants/${encodeURIComponent(values.venueName)}`);

    } catch (error: any) {
        let description = "Could not save the dish. Please try again.";
        if (error.code === 'storage/unauthorized') {
            description = "Photo upload failed due to a permission issue. Please check your Firebase Storage rules are set up correctly."
        }
        logAndToastError(error, "onSubmit:addFood", {
            title: "Error Logging Dish",
            description: description,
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
            <CardDescription>Upload a photo of the food menu to get suggestions for the dish name and description.</CardDescription>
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
                <div className="p-4 border rounded-lg bg-muted/50 flex items-start gap-4">
                    <Utensils className="h-6 w-6 text-primary mt-1 flex-shrink-0" />
                    <div>
                        <p className="font-bold text-lg">{venueName}</p>
                        <p className="text-sm text-muted-foreground">{locationCity}{locationState && `, ${locationState}`}</p>
                    </div>
                </div>

                <FormField control={form.control} name="dishName" render={({ field }) => (
                    <FormItem>
                        <FormLabel>Dish Name</FormLabel>
                        <FormControl><Input placeholder="e.g., Edible Helium Balloon" {...field} /></FormControl>
                        <FormMessage />
                    </FormItem>
                )} />

                <FormField control={form.control} name="menuDescription" render={({ field }) => (
                    <FormItem>
                        <FormLabel>Description</FormLabel>
                        <FormControl>
                            <Textarea
                                placeholder="e.g., Angus beef with swiss and american cheese, lettuce, tomato, and a toasted brioche bun."
                                {...field}
                            />
                        </FormControl>
                        <FormMessage />
                    </FormItem>
                )} />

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
                        <FormLabel>Your Notes</FormLabel>
                        <FormControl><Textarea placeholder="e.g., Was delicious, but next time try without the tomato." {...field} /></FormControl>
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
            <Button type="submit" disabled={isLoading || isAiLoading}>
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
              We found these items on the menu. Select one to automatically fill in the dish name and its description.
            </DialogDescription>
          </DialogHeader>
          <ScrollArea className="h-72 w-full rounded-md border">
            <div className="p-4 space-y-2">
              {suggestions.map((item, index) => (
                <Button key={index} variant="ghost" className="w-full justify-start h-auto text-left" onClick={() => handleSuggestionSelect(item)}>
                  <div>
                    <p className="font-semibold">{item.name}</p>
                    {item.description && <p className="text-xs text-muted-foreground whitespace-normal">{item.description}</p>}
                  </div>
                </Button>
              ))}
            </div>
          </ScrollArea>
        </DialogContent>
      </Dialog>
    </>
  );
}
