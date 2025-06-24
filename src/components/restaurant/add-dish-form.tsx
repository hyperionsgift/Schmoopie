
"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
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
import { Textarea } from "@/components/ui/textarea";
import { Loader2, Camera, X } from "lucide-react";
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
    const fileInput = document.getElementById('new-dish-photo-upload') as HTMLInputElement;
    if (fileInput) fileInput.value = '';
  };


  async function onSubmit(values: z.infer<typeof EditDishSchema>) {
    if (!user || !restaurantId) return;
    setIsLoading(true);

    try {
        let photoUrl: string | null = null;
        if (photoFile) {
            const storagePath = `dishes/${restaurantId}/${Date.now()}-${photoFile.name}`;
            const fileRef = ref(storage, storagePath);
            await uploadBytes(fileRef, photoFile);
            photoUrl = await getDownloadURL(fileRef);
        }
        
        await addDoc(collection(db, "restaurants", restaurantId, "dishes"), {
            name: values.name,
            description: values.description,
            photoUrl: photoUrl,
            reviews: {},
            createdAt: serverTimestamp(),
        });

        toast({ title: "Dish Added!", description: `"${values.name}" has been added.` });
        onFinished();
    } catch (error) {
        logAndToastError(error, "onSubmit:addDish", { title: "Error Adding Dish" });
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
                <div className="text-center">
                  <Camera className="mx-auto h-12 w-12 text-muted-foreground" />
                    <Button asChild variant="link" className="mt-2">
                    <label htmlFor="new-dish-photo-upload">
                        Upload Photo
                        <input id="new-dish-photo-upload" type="file" accept="image/*" className="sr-only" onChange={handlePhotoUpload} />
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
                {isLoading ? <Loader2 className="animate-spin" /> : "Save Dish"}
            </Button>
        </DialogFooter>
      </form>
    </Form>
  );
}
