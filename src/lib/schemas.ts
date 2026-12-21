
import { z } from "zod";
import { normalizePhoneNumber, parseInviteContact } from "@/lib/phone";

export const LoginSchema = z.object({
  email: z.string().email({ message: "Please enter a valid email address." }),
  password: z.string().min(1, { message: "Password is required." }),
});

export const SignUpSchema = z.object({
  name: z.string().min(2, { message: "Name must be at least 2 characters." }),
  email: z.string().email({ message: "Please enter a valid email address." }),
  password: z.string().min(8, { message: "Password must be at least 8 characters." }),
});

export const PartnerInvitationSchema = z.object({
  contact: z
    .string()
    .min(1, { message: "Please enter your partner's email or phone number." })
    .refine((val) => parseInviteContact(val) !== null, {
      message: "Enter a valid email address or phone number (e.g., 414-555-1234 or +14145551234).",
    }),
});

export const ProfileSchema = z.object({
  name: z.string().min(2, { message: "Name must be at least 2 characters long." }),
  phoneNumber: z
    .string()
    .optional()
    .refine((val) => !val || val.trim() === "" || normalizePhoneNumber(val) !== null, {
      message: "Enter a valid phone number (e.g., 414-555-1234 or +14145551234).",
    }),
});

export const SignificantDateSchema = z.object({
  title: z.string().min(2, { message: "Title must be at least 2 characters." }),
  date: z.string().min(1, "Date is required.").refine((val) => !isNaN(Date.parse(val)), {
    message: "Invalid date format. Please use a format like MM/DD/YYYY.",
  }),
});

export const WineSchema = z.object({
  wineName: z.string().min(1, 'Wine name is required'),
  winery: z.string().min(1, 'Winery is required'),
  vintage: z.string().refine(val => val === '' || /^\d{4}$/.test(val), {
    message: "Vintage must be a 4-digit year",
  }).optional(),
  price: z.coerce.number().min(0, "Price must be a valid number.").optional(),
  rating: z.coerce.number().min(0, "A rating is required.").max(5),
  notes: z.string().optional(),
  photo: z.any().optional(), // for file upload
});

export const WineExperienceSchema = z.object({
  rating: z.coerce.number().min(0, "Rating is required.").max(5),
  notes: z.string().optional(),
});

export const CocktailSchema = z.object({
  cocktailName: z.string().min(1, 'Cocktail name is required'),
  venueName: z.string().min(1, 'Venue name is required'),
  locationCity: z.string().optional(),
  locationState: z.string().optional(),
  rating: z.coerce.number().min(0, "A rating is required.").max(5),
  notes: z.string().optional(),
  photo: z.any().optional(),
});

export const CocktailExperienceSchema = z.object({
  rating: z.coerce.number().min(0, "Rating is required.").max(5),
  notes: z.string().optional(),
});

export const RestaurantSchema = z.object({
  venueName: z.string().min(1, 'Venue name is required'),
  locationCity: z.string().optional(),
  locationState: z.string().optional(),
  rating: z.coerce.number().min(0).max(5).default(0),
  notes: z.string().optional(),
  photo: z.any().optional(),
});

export const EditRestaurantSchema = z.object({
    venueName: z.string().min(1, 'Venue name is required'),
    locationCity: z.string().optional(),
    locationState: z.string().optional(),
    photo: z.any().optional(),
});

export const RestaurantReviewSchema = z.object({
    rating: z.coerce.number().min(0.5, "Rating must be at least 0.5.").max(5),
    notes: z.string().optional(),
});

export const EditDishSchema = z.object({
    name: z.string().min(1, 'Dish name is required'),
    description: z.string().optional(),
    photo: z.any().optional(),
});

export const DishReviewSchema = z.object({
    rating: z.coerce.number().min(0.5, "Rating must be at least 0.5.").max(5),
    notes: z.string().optional(),
});

export const MovieSchema = z.object({
  title: z.string().min(1, { message: "Movie title cannot be empty." }),
});

export const TodoSchema = z.object({
  task: z.string().min(1, { message: "Task cannot be empty." }),
});
