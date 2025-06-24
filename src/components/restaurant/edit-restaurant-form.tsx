
"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { useRouter, useParams } from "next/navigation";
import { useState, useEffect } from "react";
import Image from "next/image";
import { useUser } from "@/context/user-context";
import { db, storage } from "@/lib/firebase";
import { doc, updateDoc, getDoc } from "firebase/firestore";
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
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Loader2, Camera, X } from "lucide-react";
import { RestaurantSchema } from "@/lib/schemas";
import { useToast } from "@/hooks/use-toast";
import { useErrorLogger } from "@/hooks/use-error-logger";
import { Slider } from "../ui/slider";
import { Textarea } from "../ui/textarea";

export function EditRestaurantForm() {
  const [isLoading, setIsLoading] = useState(false);
  const [isFetching, setIsFetching] = useState(true);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [photoFile, setPhotoFile] = useState<File | null>(null);

  const router = useRouter();
  const params = useParams();
  const restaurantId = params.restaurantId as string;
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

  useEffect(() => {
    if (!restaurantId) return;

    const fetchRestaurant = async () => {
      const docRef = doc(db, 'restaurants', restaurantId);
      const docSnap = await getDoc(docRef);

      if (docSnap.exists()) {
        const data = docSnap.data();
        form.reset({
          venueName: data.venueName,
          locationCity: data.locationCity || "",
          locationState: data.locationState || "",
          rating: data.rating,
          notes: data.notes || "",
        });
        if (data.photoUrl) {
          setPhotoPreview(data.photoUrl);
        }
      } else {
        toast({ variant: 'destructive', title: 'Restaurant not found' });
        router.push('/dashboard/food');
      }
      setIsFetching(false);
    };

    fetchRestaurant();
  }, [restaurantId, form, router, toast]);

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
    const fileInput = document.getElementById('photo-upload') as HTMLInputElement;
    if (fileInput) fileInput.value = '';
  };


  async function onSubmit(values: z.infer<typeof RestaurantSchema>) {
    if (!user || !restaurantId) return;
    setIsLoading(true);

    try {
        let finalPhotoUrl: string | null = photoPreview;

        if (photoFile) {
            const storagePath = `restaurants/${user.uid}/${Date.now()}-${photoFile.name}`;
            const fileRef = ref(storage, storagePath);
            await uploadBytes(fileRef, photoFile);
            finalPhotoUrl = await getDownloadURL(fileRef);
        }
        
        const restaurantRef = doc(db, "restaurants", restaurantId);
        await updateDoc(restaurantRef, {
            ...values,
            photoUrl: finalPhotoUrl,
        });

        toast({ title: "Restaurant Updated!", description: `${values.venueName} has been updated.` });
        router.push(`/dashboard/food/${restaurantId}`);

    } catch (error) {
        logAndToastError(error, "onSubmit:editRestaurant", { title: "Error Updating Restaurant" });
    } finally {
        setIsLoading(false);
    }
  }

  if (isFetching) {
    return <div className="flex justify-center p-8"><Loader2 className="h-8 w-8 animate-spin" /></div>;
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-8">
        <Card>
          <CardHeader>
            <CardTitle>Restaurant Details</CardTitle>
            <CardDescription>
              Update the details for this restaurant.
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
                    <Input {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <div className="grid sm:grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="locationCity"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>City</FormLabel>
                    <FormControl>
                      <Input {...field} />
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
                      <Input {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
             <FormField control={form.control} name="rating" render={({ field }) => (
                <FormItem>
                    <FormLabel>Your Rating: {field.value} / 5 ⭐</FormLabel>
                    <FormControl>
                        <Slider min={0} max={5} step={0.5} value={[field.value]} onValueChange={(vals) => field.onChange(vals[0])} />
                    </FormControl>
                    <FormMessage />
                </FormItem>
             )} />
            <FormField control={form.control} name="notes" render={({ field }) => (
                <FormItem>
                    <FormLabel>Notes (Optional)</FormLabel>
                    <FormControl><Textarea {...field} /></FormControl>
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
          <Button type="button" variant="outline" onClick={() => router.push(`/dashboard/food/${restaurantId}`)}>Cancel</Button>
          <Button type="submit" disabled={isLoading}>
            {isLoading ? <Loader2 className="animate-spin" /> : "Save Changes"}
          </Button>
        </div>
      </form>
    </Form>
  );
}
