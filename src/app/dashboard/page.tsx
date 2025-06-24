
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { ArrowRight, Film, GlassWater, ListTodo, Utensils, Wine } from 'lucide-react';
import Link from 'next/link';

const dashboardItems = [
  {
    href: '/dashboard/wines',
    icon: Wine,
    title: 'Wine Catalog',
    description: 'Revisit every bottle and the memories you shared.',
  },
  {
    href: '/dashboard/cocktails',
    icon: GlassWater,
    title: 'Cocktail Log',
    description: 'Remember every cocktail and conversation.',
  },
  {
    href: '/dashboard/restaurants',
    icon: Utensils,
    title: 'Restaurant Log',
    description: 'A diary of your culinary adventures together.',
  },
  {
    href: '/dashboard/movies',
    icon: Film,
    title: 'Movie Watchlist',
    description: 'Your shared list of movies to watch next.',
  },
  {
    href: '/dashboard/todos',
    icon: ListTodo,
    title: 'Shared To-Do List',
    description: 'Tackle your goals and tasks as a team.',
  },
];

export default function DashboardPage() {
  return (
    <main className="flex-1 p-4 md:p-8">
      <div className="mb-8">
        <h1 className="font-headline text-3xl font-bold">Dashboard</h1>
        <p className="text-muted-foreground">
          Here's an overview of your shared world.
        </p>
      </div>
      <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
        {dashboardItems.map((item) => (
          <Link href={item.href} key={item.href} className="group block h-full">
            <Card className="h-full transition-all duration-200 hover:shadow-xl hover:border-primary/50 flex flex-col justify-between">
              <CardHeader>
                <div className="flex items-start justify-between">
                  <div className="space-y-1.5">
                    <CardTitle className="font-headline text-xl">
                      {item.title}
                    </CardTitle>
                    <CardDescription>{item.description}</CardDescription>
                  </div>
                  <item.icon className="h-8 w-8 text-muted-foreground" />
                </div>
              </CardHeader>
              <CardContent>
                 <div className="mt-4 flex items-center gap-2 text-sm font-semibold text-accent transition-colors group-hover:text-primary">
                    <span>View Section</span>
                    <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                </div>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>
    </main>
  );
}
