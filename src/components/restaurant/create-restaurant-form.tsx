
"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { useRouter } from "next/navigation";
import { useState } from "react";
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
import { Loader2, MapPin, Sparkles } from "lucide-react";
import { CreateRestaurantSchema } from "@/lib/schemas";
import { useToast } from "@/hooks/use-toast";
import { getCityStateFromCoords } from "@/ai/flows/get-city-state-from-coords";
import { getRestaurantLocation } from "@/ai/flows/get-restaurant-location";
import { useErrorLogger } from "@/hooks/use-error-logger";

export function CreateRestaurantForm() {
  const [isLoading, setIsLoading] = useState(false);
  const [isLocationLoading, setIsLocationLoading] = useState(false);
  const [isAiLocationLoading, setIsAiLocationLoading] = useState(false);
  const router = useRouter();
  const { toast } = useToast();
  const logAndToastError = useErrorLogger();

  const form = useForm<z.infer<typeof CreateRestaurantSchema>>({
    resolver: zodResolver(CreateRestaurantSchema),
    defaultValues: {
      venueName: "",
      locationCity: "",
      locationState: "",
    },
  });

  const venueNameValue = form.watch("venueName");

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
                logAndToastError(error, "handleFetchLocation:getCityState", {
                    title: "Could not determine location",
                    description: "The AI assistant failed to identify your location. Please enter it manually."
                });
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
            logAndToastError(error, "handleFetchLocation:getCurrentPosition", { title, description });
            setIsLocationLoading(false);
        }
    );
  }

  const handleAiFetchLocation = async () => {
    const venueName = form.getValues("venueName");
    if (!venueName) {
      toast({ variant: 'destructive', title: "Please enter a restaurant name first."});
      return;
    }

    setIsAiLocationLoading(true);
    try {
      toast({ title: "Asking AI...", description: "Looking up location details for this restaurant."});
      const result = await getRestaurantLocation({ venueName });
      if(result) {
        form.setValue("locationCity", result.locationCity, { shouldValidate: true });
        form.setValue("locationState", result.locationState, { shouldValidate: true });
        toast({ title: "Location Found!", description: "The city and state have been filled in."});
      }
    } catch(error) {
      logAndToastError(error, "handleAiFetchLocation", {
        title: "AI Lookup Failed",
        description: "Could not find a location for that restaurant."
      });
    } finally {
      setIsAiLocationLoading(false);
    }
  }

  function onSubmit(values: z.infer<typeof CreateRestaurantSchema>) {
    setIsLoading(true);
    const encodedVenueName = encodeURIComponent(values.venueName);
    const searchParams = new URLSearchParams();
    if (values.locationCity) searchParams.append("city", values.locationCity);
    if (values.locationState) searchParams.append("state", values.locationState);

    const queryString = searchParams.toString();
    router.push(`/dashboard/restaurants/${encodedVenueName}/add${queryString ? `?${queryString}` : ''}`);
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-8">
        <Card>
          <CardHeader>
            <CardTitle>Restaurant Details</CardTitle>
            <CardDescription>
              First, let's get the restaurant's information. You'll add the first dish on the next step.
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
                    <Input placeholder="e.g., Alinea" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
             <div className="space-y-2">
                <FormLabel>Location</FormLabel>
                <div className="flex flex-wrap gap-2">
                    <Button type="button" variant="outline" size="sm" onClick={handleFetchLocation} disabled={isLocationLoading || isAiLocationLoading}>
                        {isLocationLoading ? <Loader2 className="animate-spin" /> : <MapPin />}
                        Use Current Location
                    </Button>
                    <Button type="button" variant="outline" size="sm" onClick={handleAiFetchLocation} disabled={!venueNameValue || isAiLocationLoading || isLocationLoading}>
                        {isAiLocationLoading ? <Loader2 className="animate-spin" /> : <Sparkles />}
                        AI Find Location
                    </Button>
                </div>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="locationCity"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>City</FormLabel>
                    <FormControl>
                      <Input placeholder="e.g., Chicago" {...field} />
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
                      <Input placeholder="e.g., IL" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
          </CardContent>
        </Card>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => router.push('/dashboard/food')}>Cancel</Button>
          <Button type="submit" disabled={isLoading || isLocationLoading || isAiLocationLoading}>
            {isLoading || isLocationLoading || isAiLocationLoading ? <Loader2 className="animate-spin" /> : "Next: Add Dish"}
          </Button>
        </div>
      </form>
    </Form>
  );
}
