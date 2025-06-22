
'use client';

import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import Image from "next/image";
import { Camera, Loader2, X } from "lucide-react";
import { useUser } from "@/context/user-context";
import { db, storage } from "@/lib/firebase";
import { doc, updateDoc } from "firebase/firestore";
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
import { Textarea } from "@/components/ui/textarea";
import { EditFoodExperienceSchema } from "@/lib/schemas";
import { useToast } from "@/hooks/use-toast";
import { Slider } from "@/components/ui/slider";
import { useErrorLogger } from "@/hooks/use-error-logger";

// Reusing this interface from the details page
interface FoodExperience {
    id: string;
    dishName: string;
    rating: number;
    photoUrl?: string;
    userId: string;
    notes?: string;
}

interface EditFoodFormProps {
    experience: FoodExperience;
    onFinished: () => void;
}

export function EditFoodForm({ experience, onFinished }: EditFoodFormProps) {
  const [isLoading, setIsLoading] = useState(false);
  const [photoPreview, setPhotoPreview] = useState<string | null>(experience.photoUrl ?? null);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const { user } = useUser();
  const { toast } = useToast();
  const logAndToastError = useErrorLogger();

  const form = useForm<z.infer<typeof EditFoodExperienceSchema>>({
    resolver: zodResolver(EditFoodExperienceSchema),
    defaultValues: {
      rating: experience.rating,
      notes: experience.notes ?? "",
    },
  });
  
  const clearPhoto = () => {
    setPhotoPreview(null);
    setPhotoFile(null);
    const fileInput = document.getElementById(`photo-upload-${experience.id}`) as HTMLInputElement;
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

  async function onSubmit(values: z.infer<typeof EditFoodExperienceSchema>) {
    if (!user) {
        toast({ variant: "destructive", title: "You must be logged in." });
        return;
    }
    setIsLoading(true);
    
    try {
        let photoUrl: string | undefined | null = experience.photoUrl;

        if (photoFile) {
            const storageRef = ref(storage, `foods/${user.uid}/${Date.now()}-${photoFile.name}`);
            const uploadResult = await uploadBytes(storageRef, photoFile);
            photoUrl = await getDownloadURL(uploadResult.ref);
        } else if (photoPreview === null && experience.photoUrl) {
            photoUrl = null;
        }

        const foodDocRef = doc(db, "foods", experience.id);
        
        const updatePayload: { rating: number; notes?: string; photoUrl?: string | null } = {
          rating: values.rating,
          notes: values.notes,
        };

        if (photoUrl !== experience.photoUrl) {
          updatePayload.photoUrl = photoUrl;
        }

        await updateDoc(foodDocRef, updatePayload);
        
        toast({
          title: "Review Updated!",
          description: `Your review for ${experience.dishName} has been saved.`,
        });
        
        onFinished();

    } catch (error: any) {
        let description = "Could not save your changes. Please try again.";
        if (error.code === 'storage/unauthorized') {
            description = "Photo upload failed due to a permission issue. Please check your Firebase Storage rules are set up correctly."
        }
        logAndToastError(error, "onSubmit:editFood", {
            title: "Error Updating Review",
            description: description
        });
    } finally {
        setIsLoading(false);
    }
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6 pt-4">
        <FormField control={form.control} name="rating" render={({ field }) => (
            <FormItem>
                <FormLabel>Your Rating: {field.value} / 5 ⭐</FormLabel>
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
          <FormLabel>Your Photo</FormLabel>
          <FormControl>
            <div className="relative flex items-center justify-center w-full h-48 border-2 border-dashed rounded-lg">
              {!photoPreview && (
                <div className="text-center">
                  <Camera className="mx-auto h-12 w-12 text-muted-foreground" />
                   <Button asChild variant="link" className="mt-2">
                    <label htmlFor={`photo-upload-${experience.id}`}>
                        Upload Photo
                        <input id={`photo-upload-${experience.id}`} type="file" accept="image/*" className="sr-only" onChange={handlePhotoUpload} />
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
          <FormMessage />
        </FormItem>

        <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onFinished}>Cancel</Button>
            <Button type="submit" disabled={isLoading}>
                {isLoading ? <Loader2 className="animate-spin" /> : "Save Changes"}
            </Button>
        </div>
      </form>
    </Form>
  );
}
