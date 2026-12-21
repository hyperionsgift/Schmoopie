
"use client";

import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { Camera, Loader2, Sparkles, X } from "lucide-react";
import { useUser } from "@/context/user-context";
import { db, storage } from "@/lib/firebase";
import { collection, addDoc, setDoc, doc, serverTimestamp } from "firebase/firestore";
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
import { WineSchema } from "@/lib/schemas";
import { useToast } from "@/hooks/use-toast";
import { preFillWineDetails } from "@/ai/flows/pre-fill-wine-details";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Slider } from "@/components/ui/slider";
import { useErrorLogger } from "@/hooks/use-error-logger";

export function AddWineForm() {
  const [isLoading, setIsLoading] = useState(false);
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const { user } = useUser();
  const router = useRouter();
  const { toast } = useToast();
  const logAndToastError = useErrorLogger();

  const form = useForm<z.infer<typeof WineSchema>>({
    resolver: zodResolver(WineSchema),
    defaultValues: {
      wineName: "",
      winery: "",
      vintage: "",
      price: undefined,
      rating: 3,
      notes: "",
    },
  });

  const handlePhotoUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setPhotoFile(file);

    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = async () => {
      const dataUri = reader.result as string;
      setPhotoPreview(dataUri);
      try {
        setIsAiLoading(true);
        toast({
          title: "Analyzing photo...",
          description: "Extracting wine details with AI. This may take a moment.",
        });
        const result = await preFillWineDetails({ photoDataUri: dataUri });
        if (result) {
          form.setValue("wineName", result.wineName || "", { shouldValidate: true });
          form.setValue("winery", result.winery || "", { shouldValidate: true });
          form.setValue("vintage", result.vintage || "", { shouldValidate: true });
          toast({
            title: "Success!",
            description: "We've pre-filled the details from your photo.",
            variant: "default"
          });
        }
      } catch (error) {
        logAndToastError(error, "handlePhotoUpload:preFillWineDetails", {
            title: "Uh oh! Something went wrong.",
            description: "We couldn't extract details from the photo. Please enter them manually.",
        });
      } finally {
        setIsAiLoading(false);
      }
    };
    reader.onerror = (error) => {
      logAndToastError(error, "handlePhotoUpload:readFile", {
        title: "File Error",
        description: "Could not read the selected file.",
      });
    };
  };

  async function onSubmit(values: z.infer<typeof WineSchema>) {
    if (!user) {
        toast({ variant: "destructive", title: "You must be logged in to add a wine." });
        return;
    }

    setIsLoading(true);
    
    try {
        let photoUrl: string | null = null;
        if (photoFile) {
            toast({ description: "Uploading photo..." });
            const storageRef = ref(storage, `wines/${user.uid}/${Date.now()}-${photoFile.name}`);
            const uploadResult = await uploadBytes(storageRef, photoFile);
            photoUrl = await getDownloadURL(uploadResult.ref);
            toast({ description: "Photo uploaded successfully." });
        }
        
        const visibleTo = user.partnerUid ? [user.uid, user.partnerUid] : [user.uid];

        const wineDocData = {
            wineName: values.wineName,
            winery: values.winery,
            vintage: values.vintage,
            ...(values.price !== undefined && !isNaN(values.price) && { price: values.price }),
            photoUrl,
            addedBy: user.name || user.email,
            userId: user.uid,
            coupleId: user.coupleId ?? null,
            visibleTo,
            createdAt: serverTimestamp(),
            ratingsSummary: {
                [user.uid]: {
                    name: user.name || user.email,
                    rating: values.rating,
                }
            }
        };
        const wineRef = await addDoc(collection(db, "wines"), wineDocData);

        const experienceRef = doc(db, "wines", wineRef.id, "experiences", user.uid);
        await setDoc(experienceRef, {
            rating: values.rating,
            notes: values.notes,
            userId: user.uid,
            userName: user.name || user.email,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
        });
        
        if (user.partnerUid) {
            await addDoc(collection(db, "notifications"), {
                recipientUid: user.partnerUid,
                senderUid: user.uid,
                senderName: user.name || user.email,
                type: "wine",
                message: `added a new wine: "${values.wineName}"`,
                link: `/dashboard/wines/${wineRef.id}`,
                isRead: false,
                createdAt: serverTimestamp(),
            });
        }
        
        toast({
            title: "Wine Added!",
            description: `${values.wineName} has been added to your catalog.`,
        });
        
        router.push("/dashboard/wines");

    } catch (error: any) {
        let description = "Could not save the wine. Please try again.";
        if (error.code === 'storage/unauthorized') {
            description = "Photo upload failed due to a permission issue. Please check your Firebase Storage rules are set up correctly."
        }
        logAndToastError(error, "onSubmit:addWine", {
            title: "Error Saving Wine",
            description: description,
        });
    } finally {
        setIsLoading(false);
    }
  }
  
  const clearPhoto = () => {
    setPhotoPreview(null);
    setPhotoFile(null);
    const fileInput = document.getElementById('photo-upload') as HTMLInputElement;
    if (fileInput) {
        fileInput.value = '';
    }
  }


  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-8">
        <Card>
          <CardHeader>
            <CardTitle>AI-Powered Entry</CardTitle>
            <CardDescription>Upload a photo of the wine bottle to automatically fill in the details.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="relative flex items-center justify-center w-full h-48 border-2 border-dashed rounded-lg">
                {!photoPreview && (
                  <div className="text-center">
                    <Camera className="mx-auto h-12 w-12 text-muted-foreground" />
                    <p className="mt-2 text-sm text-muted-foreground">Preview will appear here</p>
                  </div>
                )}
                {photoPreview && (
                  <>
                    <Image src={photoPreview} alt="Wine bottle preview" fill className="object-contain rounded-lg p-2" />
                     <Button type="button" variant="destructive" size="icon" className="absolute -top-3 -right-3 h-7 w-7 rounded-full" onClick={clearPhoto}>
                        <X className="h-4 w-4" />
                     </Button>
                  </>
                )}
              </div>
              <div className="flex flex-col justify-center gap-4">
                 <Button asChild variant="outline" className="relative">
                    <label htmlFor="photo-upload">
                        <Camera className="mr-2 h-4 w-4" />
                        Upload Photo
                        <input id="photo-upload" type="file" accept="image/*" className="sr-only" onChange={handlePhotoUpload} disabled={isAiLoading} />
                    </label>
                 </Button>

                 <Button type="button" disabled={!photoPreview || isAiLoading} onClick={() => document.getElementById('photo-upload')?.click()}>
                    {isAiLoading ? (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                        <Sparkles className="mr-2 h-4 w-4" />
                    )}
                    {isAiLoading ? "Analyzing..." : "Re-analyze Photo"}
                 </Button>
                 <p className="text-xs text-muted-foreground">The better the photo, the better the AI results. Try to get a clear, front-facing shot of the label.</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
            <CardHeader>
                <CardTitle>Your Experience</CardTitle>
                <CardDescription>Fill in the rest of the details about your experience.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
                <div className="grid sm:grid-cols-2 gap-4">
                    <FormField control={form.control} name="wineName" render={({ field }) => (
                        <FormItem>
                            <FormLabel>Wine Name</FormLabel>
                            <FormControl><Input placeholder="e.g., Chateau Montelena Chardonnay" {...field} /></FormControl>
                            <FormMessage />
                        </FormItem>
                    )} />
                    <FormField control={form.control} name="winery" render={({ field }) => (
                        <FormItem>
                            <FormLabel>Winery</FormLabel>
                            <FormControl><Input placeholder="e.g., Chateau Montelena" {...field} /></FormControl>
                            <FormMessage />
                        </FormItem>
                    )} />
                </div>
                <div className="grid sm:grid-cols-2 gap-4">
                    <FormField control={form.control} name="vintage" render={({ field }) => (
                        <FormItem>
                            <FormLabel>Vintage (Year)</FormLabel>
                            <FormControl><Input type="number" placeholder="e.g., 2021" {...field} /></FormControl>
                            <FormMessage />
                        </FormItem>
                    )} />
                     <FormField control={form.control} name="price" render={({ field }) => (
                        <FormItem>
                            <FormLabel>Price (Optional)</FormLabel>
                            <FormControl><Input type="number" placeholder="e.g., 29.99" step="0.01" {...field} value={field.value ?? ''} /></FormControl>
                            <FormMessage />
                        </FormItem>
                    )} />
                </div>

                <FormField control={form.control} name="rating" render={({ field }) => (
                    <FormItem>
                        <FormLabel>Your Rating: {field.value} / 5 🍷</FormLabel>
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
                        <FormControl><Textarea placeholder="Describe the taste, aroma, and your experience..." {...field} /></FormControl>
                        <FormMessage />
                    </FormItem>
                )} />
            </CardContent>
        </Card>

        <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => router.push('/dashboard/wines')}>Cancel</Button>
            <Button type="submit" disabled={isLoading || isAiLoading}>
            {isLoading ? <Loader2 className="animate-spin" /> : "Save Wine"}
          </Button>
        </div>
      </form>
    </Form>
  );
}
