"use client";
import Link from 'next/link';
import {
  Wine,
  GlassWater,
  Utensils,
  Film,
  ListTodo,
  Settings,
  Menu,
} from 'lucide-react';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';
import { useState } from 'react';

const navItems = [
    { href: "/dashboard/wines", icon: Wine, label: "Wines" },
    { href: "/dashboard/cocktails", icon: GlassWater, label: "Cocktails" },
    { href: "/dashboard/food", icon: Utensils, label: "Restaurants" },
    { href: "/dashboard/movies", icon: Film, label: "Movies" },
    { href: "/dashboard/todos", icon: ListTodo, label: "To-Dos" },
  ];

export function AppHeader() {
    const pathname = usePathname();
    const [isSheetOpen, setIsSheetOpen] = useState(false);

    return (
        <header className="flex h-14 items-center justify-between border-b bg-background px-4 sm:hidden">
            <Sheet open={isSheetOpen} onOpenChange={setIsSheetOpen}>
                <SheetTrigger asChild>
                    <Button
                        variant="outline"
                        size="icon"
                        className="shrink-0"
                    >
                        <Menu className="h-5 w-5" />
                        <span className="sr-only">Toggle navigation menu</span>
                    </Button>
                </SheetTrigger>
                <SheetContent side="left" className="flex flex-col">
                    <SheetHeader>
                        <SheetTitle className="sr-only">Navigation Menu</SheetTitle>
                    </SheetHeader>
                    <nav className="grid gap-2 text-lg font-medium">
                        <Link
                          href="/dashboard"
                          className="flex items-center gap-2 text-lg font-semibold mb-4"
                          onClick={() => setIsSheetOpen(false)}
                        >
                          <Wine className="h-6 w-6 text-primary" />
                          <span className="font-headline">Schmoopie</span>
                        </Link>
                        {navItems.map((item) => (
                            <Link
                                key={item.href}
                                href={item.href}
                                onClick={() => setIsSheetOpen(false)}
                                className={cn(
                                    "flex items-center gap-3 rounded-lg px-3 py-2 text-muted-foreground transition-all hover:text-primary",
                                    (pathname.startsWith(item.href) || (item.href === '/dashboard/food' && pathname.startsWith('/dashboard/restaurants'))) && "bg-muted text-primary"
                                )}
                            >
                                <item.icon className="h-4 w-4" />
                                {item.label}
                            </Link>
                        ))}
                    </nav>
                    <nav className="mt-auto grid gap-2 text-lg font-medium">
                        <Link
                            href="/dashboard/account"
                            onClick={() => setIsSheetOpen(false)}
                            className={cn(
                                "flex items-center gap-3 rounded-lg px-3 py-2 text-muted-foreground transition-all hover:text-primary",
                                pathname.startsWith('/dashboard/account') && "bg-muted text-primary"
                            )}
                        >
                            <Settings className="h-4 w-4" />
                            Account
                        </Link>
                    </nav>
                </SheetContent>
            </Sheet>
            
            <Link
                href="/dashboard"
                className="text-xl font-semibold font-headline"
            >
                Schmoopie
            </Link>

            {/* This empty div is for spacing to center the title */}
            <div className="w-8"></div>
        </header>
    )
}
