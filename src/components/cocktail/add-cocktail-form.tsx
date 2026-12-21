
"use client";

import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { Camera, Globe, Loader2, Sparkles, X } from "lucide-react";
import { useUser } from "@/context/user-context";
import { db } from "@/lib/firebase";
import { addDoc, collection, serverTimestamp, doc, setDoc } from "firebase/firestore";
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
import { CocktailSchema } from "@/lib/schemas";
import { useToast } from "@/hooks/use-toast";
import { extractMenuItems } from "@/ai/flows/extract-menu-items";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { RatingPicker } from "@/components/shared/rating-picker";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useErrorLogger } from "@/hooks/use-error-logger";
import { sendPartnerPushNotification } from "@/lib/notifications";


export function AddCocktailForm() {
  const [isLoading, setIsLoading] = useState(false);
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [webPhotoUrl, setWebPhotoUrl] = useState<string | null>(null);
  const [pickerMode, setPickerMode] = useState<'prompt-on-save' | 'pick' | null>(null);
  const [pendingValues, setPendingValues] = useState<z.infer<typeof CocktailSchema> | null>(null);
  const [cameraTarget, setCameraTarget] = useState<'menu' | 'photo' | null>(null);
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const [isSuggestionModalOpen, setIsSuggestionModalOpen] = useState(false);
  const { user } = useUser();
  const router = useRouter();
  const { toast } = useToast();
  const logAndToastError = useErrorLogger();

  const form = useForm<z.infer<typeof CocktailSchema>>({
    resolver: zodResolver(CocktailSchema),
    defaultValues: {
      cocktailName: "",
      venueName: "",
      locationCity: "",
      locationState: "",
      rating: 3,
      notes: "",
    },
  });
  
  const clearPhoto = () => {
    setPhotoPreview(null);
    setPhotoFile(null);
    setWebPhotoUrl(null);
    const fileInput = document.getElementById('photo-upload') as HTMLInputElement;
    if (fileInput) {
        fileInput.value = '';
    }
  }

  const applyPhotoFile = (file: File) => {
    setPhotoFile(file);
    setWebPhotoUrl(null);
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

  const handlePhotoUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    applyPhotoFile(file);
  };

  const processMenuFile = async (file: File) => {
    setIsAiLoading(true);
    try {
      const dataUri = await compressImageFileForAi(file, 1280, 0.82);
      toast({
        title: "Scanning menu...",
        description: "AI is looking for cocktails. This might take a moment.",
      });
      const result = await extractMenuItems({ photoDataUri: dataUri, itemType: 'cocktail' });
      if (result && result.items.length > 0) {
        setSuggestions(result.items.map(item => item.name));
        setIsSuggestionModalOpen(true);
        toast({
          title: "Suggestions found!",
          description: "We found some items on the menu. Select one to add.",
        });
      } else {
        toast({
          title: "No cocktails found",
          description: "We couldn't find any cocktail names on the menu. Please enter it manually.",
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

  const handleMenuUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    await processMenuFile(file);
  };

  const handleSuggestionSelect = (name: string) => {
    form.setValue("cocktailName", name, { shouldValidate: true });
    setIsSuggestionModalOpen(false);
  }

  async function saveCocktail(values: z.infer<typeof CocktailSchema>, chosenWebUrl: string | null) {
    if (!user) {
        toast({ variant: "destructive", title: "You must be logged in to add a cocktail." });
        return;
    }
    setIsLoading(true);
    
    try {
        let photoUrl: string | null = null;
        if (photoFile || chosenWebUrl) {
            toast({ description: "Uploading photo..." });
            photoUrl = await uploadItemPhoto({
                storageFolder: `cocktails/${user.uid}`,
                photoFile,
                webPhotoUrl: chosenWebUrl,
            });
            toast({ description: "Photo uploaded successfully." });
        }

        const visibleTo = user.partnerUid ? [user.uid, user.partnerUid] : [user.uid];

        const cocktailDocData = {
            cocktailName: values.cocktailName,
            venueName: values.venueName,
            locationCity: values.locationCity,
            locationState: values.locationState,
            photoUrl,
            addedBy: user.name || user.email,
            userId: user.uid,
            coupleId: user.coupleId,
            visibleTo,
            createdAt: serverTimestamp(),
            ratingsSummary: {
                [user.uid]: {
                    name: user.name || user.email,
                    rating: values.rating,
                }
            }
        };
        const cocktailRef = await addDoc(collection(db, "cocktails"), cocktailDocData);

        const experienceRef = doc(db, "cocktails", cocktailRef.id, "experiences", user.uid);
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
                type: "cocktail",
                message: `added a new cocktail: "${values.cocktailName}"`,
                link: `/dashboard/cocktails/${cocktailRef.id}`,
                isRead: false,
                createdAt: serverTimestamp(),
            });
            sendPartnerPushNotification({
                title: `${user.name || 'Your Schmoopie'} logged a cocktail 🍸`,
                body: `${values.cocktailName}${values.venueName ? ` at ${values.venueName}` : ''}`,
                href: `/dashboard/cocktails/${cocktailRef.id}`,
            });
        }
        
        toast({
            title: "Cocktail Logged!",
            description: `${values.cocktailName} has been added to your log.`,
        });
        
        setPickerMode(null);
        setPendingValues(null);
        router.push("/dashboard/cocktails");

    } catch (error: any) {
        let description = "Could not save the cocktail. Please try again.";
        if (error.code === 'storage/unauthorized') {
            description = "Photo upload failed due to a permission issue. Please check your Firebase Storage rules are set up correctly."
        }
        logAndToastError(error, "onSubmit:addCocktail", {
            title: "Error Logging Cocktail",
            description: description
        });
    } finally {
        setIsLoading(false);
    }
  }

  async function onSubmit(values: z.infer<typeof CocktailSchema>) {
    if (!photoFile && !webPhotoUrl) {
        setPendingValues(values);
        setPickerMode('prompt-on-save');
        return;
    }
    await saveCocktail(values, webPhotoUrl);
  }

  const buildCocktailSearchQuery = (vals?: Partial<z.infer<typeof CocktailSchema>>) => {
    const v = vals ?? form.getValues();
    return [v.cocktailName, v.venueName].filter(Boolean).join(' ').trim();
  };

  return (
    <>
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-8">
        <Card>
          <CardHeader>
            <CardTitle>AI-Powered Menu Scan</CardTitle>
            <CardDescription>Upload a photo of the cocktail menu to get suggestions for the cocktail name.</CardDescription>
          </CardHeader>
          <CardContent>
             <div className="flex flex-col items-center gap-4">
                 <div className="flex flex-wrap items-center justify-center gap-2.5 w-full sm:w-auto">
                   <Button type="button" className="schmoopie-cta" disabled={isAiLoading} onClick={() => setCameraTarget('menu')}>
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
                <CardTitle>Your Experience</CardTitle>
                <CardDescription>Fill in the details about your drink and experience.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
                <div className="grid sm:grid-cols-2 gap-4">
                    <FormField control={form.control} name="cocktailName" render={({ field }) => (
                        <FormItem>
                            <FormLabel>Cocktail Name</FormLabel>
                            <FormControl><Input placeholder="e.g., Espresso Martini" {...field} /></FormControl>
                            <FormMessage />
                        </FormItem>
                    )} />
                    <FormField control={form.control} name="venueName" render={({ field }) => (
                        <FormItem>
                            <FormLabel>Venue Name</FormLabel>
                            <FormControl><Input placeholder="e.g., The Aviary" {...field} /></FormControl>
                            <FormMessage />
                        </FormItem>
                    )} />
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
                        <FormLabel>Your Rating</FormLabel>
                        <FormControl>
                            <RatingPicker
                                variant="cocktail"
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
                        <FormControl><Textarea placeholder="What did you think?" {...field} /></FormControl>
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
                             <Button type="button" size="sm" className="schmoopie-cta" onClick={() => setCameraTarget('photo')}>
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
                          <Image src={photoPreview} alt="Cocktail preview" fill className="object-contain rounded-lg p-2" />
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
            <Button type="button" variant="outline" onClick={() => router.push('/dashboard/cocktails')}>Cancel</Button>
            <Button type="submit" disabled={isLoading || isAiLoading}>
            {isLoading ? <Loader2 className="animate-spin" /> : "Save Cocktail"}
          </Button>
        </div>
      </form>
    </Form>
    <Dialog open={isSuggestionModalOpen} onOpenChange={setIsSuggestionModalOpen}>
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle>Menu Suggestions</DialogTitle>
            <DialogDescription>
              We found these items on the menu. Select one to fill in the cocktail name.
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
      <WebPhotoPicker
        open={pickerMode !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPickerMode(null);
            setPendingValues(null);
          }
        }}
        initialQuery={buildCocktailSearchQuery(pendingValues ?? undefined)}
        category="cocktail"
        mode={pickerMode ?? 'pick'}
        isSaving={isLoading}
        onAccept={async (url) => {
          if (pickerMode === 'prompt-on-save' && pendingValues) {
            await saveCocktail(pendingValues, url);
          } else {
            setPhotoFile(null);
            setWebPhotoUrl(url);
            setPhotoPreview(url);
            setPickerMode(null);
          }
        }}
        onSkip={async () => {
          if (pendingValues) {
            await saveCocktail(pendingValues, null);
          }
        }}
      />
      <CameraCaptureModal
        open={cameraTarget !== null}
        onOpenChange={(open) => !open && setCameraTarget(null)}
        onCapture={(file) => {
          if (cameraTarget === 'menu') {
            processMenuFile(file);
          } else {
            applyPhotoFile(file);
          }
        }}
        title={cameraTarget === 'menu' ? 'Scan Cocktail Menu' : 'Take Cocktail Photo'}
        description={
          cameraTarget === 'menu'
            ? 'Snap a clear photo of the drink menu for AI suggestions.'
            : 'Take a photo of your drink.'
        }
      />
    </>
  );
}
