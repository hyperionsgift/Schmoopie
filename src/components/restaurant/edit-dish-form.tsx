
"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { useState, useEffect } from "react";
import Image from "next/image";
import { useUser } from "@/context/user-context";
import { db, storage } from "@/lib/firebase";
import { doc, updateDoc } from "firebase/firestore";
import { ref, uploadBytes, getDownloadURL, deleteObject } from "firebase/storage";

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
import { Loader2, Camera, X } from "lucide-react";
import { EditDishSchema } from "@/lib/schemas";
import { useToast } from "@/hooks/use-toast";
import { useErrorLogger } from "@/hooks/use-error-logger";
import { DialogFooter } from "@/components/ui/dialog";

interface Dish {
    id: string;
    name: string;
    description?: string;
    photoUrl?: string;
}

interface EditDishFormProps {
    dish: Dish;
    restaurantId: string;
    onFinished: () => void;
}

export function EditDishForm({ dish, restaurantId, onFinished }: EditDishFormProps) {
  const [isLoading, setIsLoading] = useState(false);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [existingPhotoUrl, setExistingPhotoUrl] = useState<string | null>(null);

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

  useEffect(() => {
    if (dish) {
        form.reset({
            name: dish.name || "",
            description: dish.description || "",
        });
        if (dish.photoUrl) {
          setPhotoPreview(dish.photoUrl);
          setExistingPhotoUrl(dish.photoUrl);
        } else {
          setPhotoPreview(null);
          setExistingPhotoUrl(null);
        }
    }
  }, [dish, form]);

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
    const fileInput = document.getElementById(`dish-photo-upload-${dish.id}`) as HTMLInputElement;
    if (fileInput) fileInput.value = '';
  };


  async function onSubmit(values: z.infer<typeof EditDishSchema>) {
    if (!user || !restaurantId || !dish.id) return;
    setIsLoading(true);

    try {
        let finalPhotoUrl: string | null = existingPhotoUrl;

        if (photoFile) {
            if (existingPhotoUrl) {
                try {
                    const oldPhotoRef = ref(storage, existingPhotoUrl);
                    await deleteObject(oldPhotoRef);
                } catch (e: any) {
                    if (e.code !== 'storage/object-not-found') {
                        console.warn("Could not delete old dish photo", e);
                    }
                }
            }
            const storagePath = `dishes/${restaurantId}/${dish.id}/${Date.now()}-${photoFile.name}`;
            const fileRef = ref(storage, storagePath);
            await uploadBytes(fileRef, photoFile);
            finalPhotoUrl = await getDownloadURL(fileRef);
        } else if (!photoPreview && existingPhotoUrl) {
             try {
                const oldPhotoRef = ref(storage, existingPhotoUrl);
                await deleteObject(oldPhotoRef);
            } catch (e: any) {
                 if (e.code !== 'storage/object-not-found') {
                    console.warn("Could not delete old dish photo", e);
                }
            }
            finalPhotoUrl = null;
        }
        
        const dishRef = doc(db, "restaurants", restaurantId, "dishes", dish.id);
        await updateDoc(dishRef, {
            name: values.name,
            description: values.description,
            photoUrl: finalPhotoUrl,
        });

        toast({ title: "Dish Updated!", description: `"${values.name}" has been updated.` });
        onFinished();
    } catch (error) {
        logAndToastError(error, "onSubmit:editDish", { title: "Error Updating Dish" });
    } finally {
        setIsLoading(false);
    }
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
                <Input {...field} />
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
                <Textarea {...field} />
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
                <div className="text-center">
                  <Camera className="mx-auto h-12 w-12 text-muted-foreground" />
                    <Button asChild variant="link" className="mt-2">
                    <label htmlFor={`dish-photo-upload-${dish.id}`}>
                        Upload Photo
                        <input id={`dish-photo-upload-${dish.id}`} type="file" accept="image/*" className="sr-only" onChange={handlePhotoUpload} />
                    </label>
                    </Button>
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
                {isLoading ? <Loader2 className="animate-spin" /> : "Save Changes"}
            </Button>
        </DialogFooter>
      </form>
    </Form>
  );
}
