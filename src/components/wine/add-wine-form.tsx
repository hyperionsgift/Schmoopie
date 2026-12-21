
"use client";

import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { Camera, Globe, ImagePlus, Loader2, Sparkles, X } from "lucide-react";
import { useUser } from "@/context/user-context";
import { db } from "@/lib/firebase";
import { collection, addDoc, setDoc, doc, serverTimestamp } from "firebase/firestore";
import { uploadItemPhoto } from "@/lib/photo-upload";
import { compressImageFileForAi } from "@/lib/image-resize";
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
import { Textarea } from "@/components/ui/textarea";
import { WineSchema } from "@/lib/schemas";
import { useToast } from "@/hooks/use-toast";
import { preFillWineDetails } from "@/ai/flows/pre-fill-wine-details";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { RatingPicker } from "@/components/shared/rating-picker";
import { useErrorLogger } from "@/hooks/use-error-logger";
import { sendPartnerPushNotification } from "@/lib/notifications";

export function AddWineForm() {
  const [isLoading, setIsLoading] = useState(false);
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [webPhotoUrl, setWebPhotoUrl] = useState<string | null>(null);
  const [pickerMode, setPickerMode] = useState<'prompt-on-save' | 'pick' | null>(null);
  const [pendingValues, setPendingValues] = useState<z.infer<typeof WineSchema> | null>(null);
  const [isCameraOpen, setIsCameraOpen] = useState(false);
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

  const processWinePhotoFile = async (file: File) => {
    setPhotoFile(file);
    setWebPhotoUrl(null);

    try {
      const aiDataUri = await compressImageFileForAi(file, 1280, 0.82);
      setPhotoPreview(aiDataUri);
      setIsAiLoading(true);
      toast({
        title: "Analyzing photo...",
        description: "Extracting wine details with AI. This may take a moment.",
      });
      const result = await preFillWineDetails({ photoDataUri: aiDataUri });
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

  const handlePhotoUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    await processWinePhotoFile(file);
  };

  async function saveWine(values: z.infer<typeof WineSchema>, chosenWebUrl: string | null) {
    if (!user) {
        toast({ variant: "destructive", title: "You must be logged in to add a wine." });
        return;
    }

    setIsLoading(true);
    
    try {
        let photoUrl: string | null = null;
        if (photoFile || chosenWebUrl) {
            toast({ description: "Uploading photo..." });
            photoUrl = await uploadItemPhoto({
                storageFolder: `wines/${user.uid}`,
                photoFile,
                webPhotoUrl: chosenWebUrl,
            });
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
            sendPartnerPushNotification({
                title: `${user.name || 'Your Schmoopie'} logged a wine 🍷`,
                body: `${values.wineName}${values.winery ? ` (${values.winery})` : ''}`,
                href: `/dashboard/wines/${wineRef.id}`,
            });
        }
        
        toast({
            title: "Wine Added!",
            description: `${values.wineName} has been added to your catalog.`,
        });
        
        setPickerMode(null);
        setPendingValues(null);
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

  async function onSubmit(values: z.infer<typeof WineSchema>) {
    if (!photoFile && !webPhotoUrl) {
        setPendingValues(values);
        setPickerMode('prompt-on-save');
        return;
    }
    await saveWine(values, webPhotoUrl);
  }
  
  const clearPhoto = () => {
    setPhotoPreview(null);
    setPhotoFile(null);
    setWebPhotoUrl(null);
    const fileInput = document.getElementById('photo-upload') as HTMLInputElement;
    if (fileInput) {
        fileInput.value = '';
    }
  }

  const buildWineSearchQuery = (vals?: Partial<z.infer<typeof WineSchema>>) => {
    const v = vals ?? form.getValues();
    const wineName = (v.wineName || '').trim();
    const winery = (v.winery || '').trim();
    const firstWineryWord = winery.split(/\s+/)[0]?.toLowerCase() || '';
    const nameIncludesWinery =
      firstWineryWord.length >= 3 && wineName.toLowerCase().includes(firstWineryWord);
    return (nameIncludesWinery ? wineName : [winery, wineName].filter(Boolean).join(' ')).trim();
  };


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
              <div className="flex flex-col justify-center gap-3">
                 <Button type="button" className="schmoopie-cta" disabled={isAiLoading} onClick={() => setIsCameraOpen(true)}>
                    <Camera className="mr-2 h-4 w-4" />
                    Take Photo of Label
                 </Button>

                 <Button asChild variant="outline" className="relative">
                    <label htmlFor="photo-upload" className="cursor-pointer">
                        <ImagePlus className="mr-2 h-4 w-4" />
                        Upload from Library
                        <input id="photo-upload" type="file" accept="image/*" className="sr-only" onChange={handlePhotoUpload} disabled={isAiLoading} />
                    </label>
                 </Button>

                 <Button type="button" variant="outline" disabled={isAiLoading} onClick={() => setPickerMode('pick')}>
                    <Globe className="mr-2 h-4 w-4" />
                    Find Photo on Web
                 </Button>

                 <Button type="button" variant="secondary" disabled={!photoFile || isAiLoading} onClick={() => photoFile && processWinePhotoFile(photoFile)}>
                    {isAiLoading ? (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                        <Sparkles className="mr-2 h-4 w-4" />
                    )}
                    {isAiLoading ? "Analyzing..." : "Re-analyze Photo"}
                 </Button>
                 <p className="text-xs text-muted-foreground">Snap a clear, front-facing photo of the label for automatic AI wine extraction.</p>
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
                        <FormLabel>Your Rating</FormLabel>
                        <FormControl>
                            <RatingPicker
                                variant="wine"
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
      <WebPhotoPicker
        open={pickerMode !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPickerMode(null);
            setPendingValues(null);
          }
        }}
        initialQuery={buildWineSearchQuery(pendingValues ?? undefined)}
        category="wine"
        mode={pickerMode ?? 'pick'}
        isSaving={isLoading}
        onAccept={async (url) => {
          if (pickerMode === 'prompt-on-save' && pendingValues) {
            await saveWine(pendingValues, url);
          } else {
            setPhotoFile(null);
            setWebPhotoUrl(url);
            setPhotoPreview(url);
            setPickerMode(null);
          }
        }}
        onSkip={async () => {
          if (pendingValues) {
            await saveWine(pendingValues, null);
          }
        }}
      />
      <CameraCaptureModal
        open={isCameraOpen}
        onOpenChange={setIsCameraOpen}
        onCapture={processWinePhotoFile}
        title="Scan Wine Label"
        description="Snap a clear photo of the bottle label to auto-fill wine details."
      />
    </Form>
  );
}
