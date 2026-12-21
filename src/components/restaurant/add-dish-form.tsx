
"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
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
import { Textarea } from "@/components/ui/textarea";
import { Loader2, Camera, Globe, X } from "lucide-react";
import { EditDishSchema } from "@/lib/schemas";
import { useToast } from "@/hooks/use-toast";
import { useErrorLogger } from "@/hooks/use-error-logger";
import { DialogFooter } from "@/components/ui/dialog";

interface AddDishFormProps {
    restaurantId: string;
    onFinished: () => void;
}

export function AddDishForm({ restaurantId, onFinished }: AddDishFormProps) {
  const [isLoading, setIsLoading] = useState(false);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [webPhotoUrl, setWebPhotoUrl] = useState<string | null>(null);
  const [pickerMode, setPickerMode] = useState<'prompt-on-save' | 'pick' | null>(null);
  const [pendingValues, setPendingValues] = useState<z.infer<typeof EditDishSchema> | null>(null);
  const [isCameraOpen, setIsCameraOpen] = useState(false);

  const { toast } = useToast();
  const logAndToastError = useErrorLogger();
  const { user } = useUser();

  const form = useForm<z.infer<typeof EditDishSchema>>({
    resolver: zodResolver(EditDishSchema),
    defaultValues: {
      name: "",
      description: "",
    },
  });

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
    const fileInput = document.getElementById('new-dish-photo-upload') as HTMLInputElement;
    if (fileInput) fileInput.value = '';
  };

  async function saveDish(values: z.infer<typeof EditDishSchema>, chosenWebUrl: string | null) {
    if (!user || !restaurantId) return;
    setIsLoading(true);

    try {
        const photoUrl = await uploadItemPhoto({
            storageFolder: `dishes/${restaurantId}`,
            photoFile,
            webPhotoUrl: chosenWebUrl,
        });
        
        await addDoc(collection(db, "restaurants", restaurantId, "dishes"), {
            name: values.name,
            description: values.description,
            photoUrl: photoUrl,
            reviews: {},
            createdAt: serverTimestamp(),
        });

        toast({ title: "Dish Added!", description: `"${values.name}" has been added.` });
        setPickerMode(null);
        setPendingValues(null);
        onFinished();
    } catch (error) {
        logAndToastError(error, "onSubmit:addDish", { title: "Error Adding Dish" });
    } finally {
        setIsLoading(false);
    }
  }

  async function onSubmit(values: z.infer<typeof EditDishSchema>) {
    if (!photoFile && !webPhotoUrl) {
        setPendingValues(values);
        setPickerMode('prompt-on-save');
        return;
    }
    await saveDish(values, webPhotoUrl);
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 py-4">
        <FormField
          control={form.control}
          name="name"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Dish Name</FormLabel>
              <FormControl>
                <Input placeholder="e.g. Cacio e Pepe" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="description"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Description (Optional)</FormLabel>
              <FormControl>
                <Textarea placeholder="e.g. House-made tonnarelli, pecorino romano, black pepper" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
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
                      <label htmlFor="new-dish-photo-upload" className="cursor-pointer">
                          Upload Photo
                          <input id="new-dish-photo-upload" type="file" accept="image/*" className="sr-only" onChange={handlePhotoUpload} />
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
                  <Image src={photoPreview} alt="Dish preview" fill className="object-contain rounded-lg p-2" data-ai-hint="food dish" />
                    <Button type="button" variant="destructive" size="icon" className="absolute -top-3 -right-3 h-7 w-7 rounded-full" onClick={clearPhoto}>
                      <X className="h-4 w-4" />
                    </Button>
                </>
              )}
            </div>
          </FormControl>
        </FormItem>
        <DialogFooter>
            <Button type="button" variant="ghost" onClick={onFinished}>Cancel</Button>
            <Button type="submit" disabled={isLoading}>
                {isLoading ? <Loader2 className="animate-spin" /> : "Save Dish"}
            </Button>
        </DialogFooter>
      </form>
      <WebPhotoPicker
        open={pickerMode !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPickerMode(null);
            setPendingValues(null);
          }
        }}
        initialQuery={(pendingValues?.name ?? form.getValues('name') ?? '').trim()}
        category="dish"
        mode={pickerMode ?? 'pick'}
        isSaving={isLoading}
        onAccept={async (url) => {
          if (pickerMode === 'prompt-on-save' && pendingValues) {
            await saveDish(pendingValues, url);
          } else {
            setPhotoFile(null);
            setWebPhotoUrl(url);
            setPhotoPreview(url);
            setPickerMode(null);
          }
        }}
        onSkip={async () => {
          if (pendingValues) {
            await saveDish(pendingValues, null);
          }
        }}
      />
      <CameraCaptureModal
        open={isCameraOpen}
        onOpenChange={setIsCameraOpen}
        onCapture={applyPhotoFile}
        title="Take Dish Photo"
        description="Snap a mouthwatering shot of your dish."
      />
    </Form>
  );
}
