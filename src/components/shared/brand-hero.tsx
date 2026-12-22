import { CalendarDays, Camera, Gamepad2, Heart, Lock, Sparkles, Utensils, Wine } from 'lucide-react';

interface BrandHeroProps {
  compact?: boolean;
}

export function BrandHero({ compact = false }: BrandHeroProps) {
  if (compact) {
    return (
      <div className="relative flex aspect-[16/9] w-full flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-[#4b3880] via-[#6750A4] to-[#876cc8] text-white px-6">
        <div
          className="pointer-events-none absolute -top-12 -right-12 h-40 w-40 rounded-full bg-white/10 blur-2xl"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-14 -left-10 h-44 w-44 rounded-full bg-amber-300/15 blur-2xl"
          aria-hidden="true"
        />
        <div className="relative z-10 flex items-center gap-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/15 backdrop-blur-sm ring-1 ring-white/25 shadow-lg">
            <Wine className="h-6 w-6 text-amber-200" />
          </div>
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white/20 backdrop-blur-sm ring-1 ring-white/30 shadow-xl">
            <Heart className="h-7 w-7 fill-rose-300 text-rose-200" />
          </div>
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/15 backdrop-blur-sm ring-1 ring-white/25 shadow-lg">
            <Utensils className="h-6 w-6 text-amber-200" />
          </div>
        </div>
        <p className="relative z-10 mt-3 text-xs font-medium uppercase tracking-[0.2em] text-white/80">
          Every Sip &middot; Every Bite &middot; Every Moment
        </p>
      </div>
    );
  }

  return (
    <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#4b3880] via-[#6750A4] to-[#7d62be] p-8 text-white shadow-2xl ring-1 ring-white/15">
      <div
        className="pointer-events-none absolute -top-16 -right-16 h-56 w-56 rounded-full bg-white/10 blur-3xl"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -bottom-20 -left-16 h-64 w-64 rounded-full bg-amber-300/15 blur-3xl"
        aria-hidden="true"
      />

      <div className="relative z-10 space-y-6">
        <div className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-medium tracking-wide text-white/90 backdrop-blur-sm">
          <Heart className="h-3.5 w-3.5 fill-rose-300 text-rose-200" />
          A Place for Couples (and Couples to Be)
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-xl bg-white/12 p-4 backdrop-blur-sm ring-1 ring-white/15">
            <Camera className="h-6 w-6 text-rose-200 mb-2" />
            <p className="font-headline text-base font-bold">Moments &amp; Albums</p>
            <p className="text-xs text-white/75 mt-0.5">Private feed, photo albums &amp; milestones</p>
          </div>
          <div className="rounded-xl bg-white/12 p-4 backdrop-blur-sm ring-1 ring-white/15">
            <div className="flex items-center gap-2 mb-2">
              <Wine className="h-5 w-5 text-amber-200" />
              <Utensils className="h-5 w-5 text-sky-200" />
            </div>
            <p className="font-headline text-base font-bold">Sips &amp; Bites</p>
            <p className="text-xs text-white/75 mt-0.5">Scan wine labels, bar menus &amp; spots</p>
          </div>
          <div className="rounded-xl bg-white/12 p-4 backdrop-blur-sm ring-1 ring-white/15">
            <div className="flex items-center gap-2 mb-2">
              <CalendarDays className="h-5 w-5 text-emerald-200" />
              <Gamepad2 className="h-5 w-5 text-amber-200" />
            </div>
            <p className="font-headline text-base font-bold">Dates &amp; Games</p>
            <p className="text-xs text-white/75 mt-0.5">Shared calendar, movies &amp; scoreboards</p>
          </div>
          <div className="rounded-xl bg-white/16 p-4 backdrop-blur-sm ring-1 ring-amber-200/35">
            <Sparkles className="h-6 w-6 text-amber-200 mb-2" />
            <p className="font-headline text-base font-bold">Find My Schmoopie</p>
            <p className="text-xs text-white/80 mt-0.5">Solo? Opt in to match by real taste</p>
          </div>
        </div>

        <div className="flex items-center gap-2 rounded-xl bg-black/15 px-3.5 py-2 text-[11px] text-white/80 ring-1 ring-white/10">
          <Lock className="h-3.5 w-3.5 shrink-0 text-amber-200" />
          <span>Private by default · Pairing hides all discovery features</span>
        </div>
      </div>
    </div>
  );
}
