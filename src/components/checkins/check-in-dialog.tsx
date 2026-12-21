'use client';

import { useEffect, useRef, useState } from 'react';
import {
  addDoc,
  collection,
  getDocs,
  query,
  serverTimestamp,
  where,
} from 'firebase/firestore';
import { getDownloadURL, ref as storageRef, uploadBytes } from 'firebase/storage';
import { db, storage } from '@/lib/firebase';
import { useUser } from '@/context/user-context';
import { useToast } from '@/hooks/use-toast';
import { trackEvent } from '@/lib/analytics';
import { sendPartnerPushNotification } from '@/lib/notifications';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Camera,
  ImagePlus,
  Loader2,
  LocateFixed,
  MapPin,
  MapPinCheckInside,
  Search,
  Sparkles,
  Star,
  Store,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { CameraCaptureModal } from '@/components/shared/camera-capture-modal';

export const CHECKIN_VIBES = [
  'Foodie',
  'Drinks',
  'Coffee',
  'Date Spot',
  'Live Music',
  'Outdoors',
  'Chill',
  'Nightlife',
  'Travel',
] as const;

interface VisitedVenueOption {
  key: string;
  name: string;
  city?: string;
  state?: string;
  address?: string;
}

interface PlaceSearchResult {
  placeId: string;
  name: string;
  address: string;
  rating?: number | null;
  primaryType?: string | null;
}

interface CheckInDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCheckedIn?: () => void;
}

function parseCityState(address?: string): { city: string; state: string } {
  if (!address) return { city: '', state: '' };
  const parts = address.split(',').map((p) => p.trim());
  if (parts.length >= 3) {
    const city = parts[parts.length - 3] || '';
    const stateZip = parts[parts.length - 2] || '';
    const state = stateZip.split(/\s+/)[0] || '';
    return { city, state };
  }
  if (parts.length === 2) {
    return { city: parts[0], state: parts[1].split(/\s+/)[0] || '' };
  }
  return { city: '', state: '' };
}

export function CheckInDialog({ open, onOpenChange, onCheckedIn }: CheckInDialogProps) {
  const { user } = useUser();
  const { toast } = useToast();
  const photoInputRef = useRef<HTMLInputElement>(null);

  const isPaired = Boolean(user?.partnerUid);

  const [venueName, setVenueName] = useState('');
  const [venueAddress, setVenueAddress] = useState('');
  const [city, setCity] = useState('');
  const [stateCode, setStateCode] = useState('');
  const [placeId, setPlaceId] = useState<string | null>(null);
  const [vibe, setVibe] = useState<string>('Foodie');
  const [note, setNote] = useState('');
  const [includeInDatingProfile, setIncludeInDatingProfile] = useState(false);

  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const [visitedVenues, setVisitedVenues] = useState<VisitedVenueOption[]>([]);
  const [placeQuery, setPlaceQuery] = useState('');
  const [placeResults, setPlaceResults] = useState<PlaceSearchResult[]>([]);
  const [isSearchingPlaces, setIsSearchingPlaces] = useState(false);
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [isLocating, setIsLocating] = useState(false);

  useEffect(() => {
    if (!open || !user?.uid) return;
    let cancelled = false;

    const loadVenues = async () => {
      try {
        const [restSnap, checkinSnap] = await Promise.all([
          getDocs(query(collection(db, 'restaurants'), where('visibleTo', 'array-contains', user.uid))),
          getDocs(query(collection(db, 'checkins'), where('visibleTo', 'array-contains', user.uid))),
        ]);
        if (cancelled) return;

        const map = new Map<string, VisitedVenueOption>();
        for (const d of restSnap.docs) {
          const data = d.data();
          const name = String(data.venueName || '').trim();
          if (!name) continue;
          const key = name.toLowerCase();
          if (!map.has(key)) {
            map.set(key, {
              key,
              name,
              city: data.locationCity || '',
              state: data.locationState || '',
              address: [data.locationCity, data.locationState].filter(Boolean).join(', '),
            });
          }
        }
        for (const d of checkinSnap.docs) {
          const data = d.data();
          const name = String(data.venueName || '').trim();
          if (!name) continue;
          const key = name.toLowerCase();
          if (!map.has(key)) {
            map.set(key, {
              key,
              name,
              city: data.city || '',
              state: data.state || '',
              address: data.venueAddress || [data.city, data.state].filter(Boolean).join(', '),
            });
          }
        }
        setVisitedVenues(Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name)));
      } catch {
        // ignore
      }
    };

    loadVenues();
    return () => {
      cancelled = true;
    };
  }, [open, user?.uid]);

  const resetForm = () => {
    setVenueName('');
    setVenueAddress('');
    setCity('');
    setStateCode('');
    setPlaceId(null);
    setVibe('Foodie');
    setNote('');
    setIncludeInDatingProfile(false);
    setPhotoFile(null);
    setPhotoPreview(null);
    setPlaceQuery('');
    setPlaceResults([]);
  };

  const handleRequestLocation = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      toast({ variant: 'destructive', title: 'Location unavailable on this device.' });
      return;
    }
    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setIsLocating(false);
        toast({ title: 'Nearby search enabled', description: 'Place search is biased to your area.' });
      },
      () => {
        setIsLocating(false);
        toast({
          variant: 'destructive',
          title: 'Location permission declined',
          description: 'You can still search any venue by name and city.',
        });
      },
      { enableHighAccuracy: false, timeout: 8000 }
    );
  };

  const handleSearchPlaces = async () => {
    const q = placeQuery.trim();
    if (!q) return;
    setIsSearchingPlaces(true);
    try {
      const params = new URLSearchParams({ q });
      if (userCoords) {
        params.set('lat', String(userCoords.lat));
        params.set('lng', String(userCoords.lng));
      }
      const res = await fetch(`/api/places/search?${params.toString()}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Place search failed');
      setPlaceResults(Array.isArray(data.places) ? data.places : []);
      if (!data.places?.length) {
        toast({ title: 'No places matched', description: 'Try adding a city name or typing the venue directly.' });
      }
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Search failed', description: err?.message });
    } finally {
      setIsSearchingPlaces(false);
    }
  };

  const applySelectedPhotoFile = (file: File) => {
    setPhotoFile(file);
    const reader = new FileReader();
    reader.onload = () => setPhotoPreview(reader.result as string);
    reader.readAsDataURL(file);
  };

  const handleSelectPhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    applySelectedPhotoFile(file);
    if (photoInputRef.current) photoInputRef.current.value = '';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.uid) return;
    const trimmedVenue = venueName.trim();
    if (!trimmedVenue) {
      toast({ variant: 'destructive', title: 'Enter or pick a venue first.' });
      return;
    }

    setIsSaving(true);
    try {
      let photoUrl: string | null = null;
      if (photoFile) {
        const safeName = photoFile.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        const ref = storageRef(storage, `checkins/${user.uid}/${Date.now()}-${safeName}`);
        await uploadBytes(ref, photoFile);
        photoUrl = await getDownloadURL(ref);
      }

      const visibleTo = user.partnerUid ? [user.uid, user.partnerUid] : [user.uid];
      await addDoc(collection(db, 'checkins'), {
        authorUid: user.uid,
        authorName: user.name || 'Schmoopie',
        authorPhotoUrl: user.profilePictureUrl || null,
        venueName: trimmedVenue,
        venueAddress: venueAddress.trim() || null,
        city: city.trim() || null,
        state: stateCode.trim() || null,
        placeId: placeId || null,
        vibe: vibe || 'Foodie',
        note: note.trim() || null,
        photoUrl,
        includeInDatingProfile: !isPaired && includeInDatingProfile,
        visibleTo,
        coupleId: user.coupleId || null,
        createdAt: serverTimestamp(),
      });

      if (user.partnerUid) {
        const senderLabel = user.name || 'Your Schmoopie';
        await addDoc(collection(db, 'notifications'), {
          recipientUid: user.partnerUid,
          senderUid: user.uid,
          senderName: senderLabel,
          type: 'checkin',
          message: `checked in at ${trimmedVenue}`,
          link: '/dashboard',
          isRead: false,
          createdAt: serverTimestamp(),
        }).catch(() => {});
        sendPartnerPushNotification({
          title: `${senderLabel} checked in`,
          body: `${trimmedVenue}${note.trim() ? ` — ${note.trim().slice(0, 100)}` : ''}`,
          href: '/dashboard',
        });
      }

      trackEvent('venue_checkin', { vibe });
      toast({
        title: `Checked in at ${trimmedVenue}!`,
        description: isPaired
          ? 'Added to your shared timeline.'
          : 'Saved to your personal timeline & Taste DNA.',
      });
      resetForm();
      onOpenChange(false);
      onCheckedIn?.();
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Could not save check-in',
        description: err?.message || 'Please try again.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        onOpenAutoFocus={(e) => e.preventDefault()}
        className="sm:max-w-lg bg-card border-primary/25 shadow-2xl"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-headline text-2xl">
            <MapPinCheckInside className="h-5 w-5 text-primary" />
            Venue Check-In
          </DialogTitle>
          <DialogDescription>
            {isPaired
              ? 'Log a spot you are visiting together right now.'
              : 'Log where you are hanging out to build your personal Taste DNA.'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 pt-1">
          {/* Quick Pick from Visited Venues */}
          {visitedVenues.length > 0 && (
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                <Store className="h-3.5 w-3.5 text-primary" />
                Pick from Your Visited Spots
              </Label>
              <Select
                onValueChange={(val) => {
                  const found = visitedVenues.find((v) => v.key === val);
                  if (found) {
                    setVenueName(found.name);
                    setVenueAddress(found.address || '');
                    setCity(found.city || '');
                    setStateCode(found.state || '');
                    setPlaceId(null);
                  }
                }}
              >
                <SelectTrigger className="rounded-xl bg-background/60">
                  <SelectValue placeholder="Choose a spot you've logged before..." />
                </SelectTrigger>
                <SelectContent>
                  {visitedVenues.map((v) => (
                    <SelectItem key={v.key} value={v.key}>
                      {v.name} {v.address ? `(${v.address})` : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {/* Live Google Places Search */}
          <div className="space-y-2 rounded-2xl border border-border/70 bg-muted/25 p-3">
            <div className="flex items-center justify-between gap-2">
              <Label className="text-xs font-semibold">Search Nearby or Any Venue</Label>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 rounded-full text-[11px] text-primary px-2.5"
                onClick={handleRequestLocation}
                disabled={isLocating}
              >
                {isLocating ? (
                  <Loader2 className="h-3 w-3 animate-spin mr-1" />
                ) : (
                  <LocateFixed className="h-3 w-3 mr-1" />
                )}
                {userCoords ? 'Location Active' : 'Use Near Me'}
              </Button>
            </div>
            <div className="flex gap-2">
              <Input
                value={placeQuery}
                onChange={(e) => setPlaceQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleSearchPlaces();
                  }
                }}
                placeholder="e.g., Blue Bottle Coffee, Milwaukee..."
                className="h-9 rounded-xl bg-background/70 text-sm"
              />
              <Button
                type="button"
                size="sm"
                variant="secondary"
                className="h-9 rounded-xl px-3 shrink-0"
                onClick={handleSearchPlaces}
                disabled={isSearchingPlaces || !placeQuery.trim()}
              >
                {isSearchingPlaces ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Search className="h-4 w-4" />
                )}
              </Button>
            </div>

            {placeResults.length > 0 && (
              <div className="max-h-40 overflow-y-auto space-y-1.5 pt-1">
                {placeResults.map((p) => (
                  <button
                    key={p.placeId}
                    type="button"
                    onClick={() => {
                      setVenueName(p.name);
                      setVenueAddress(p.address);
                      const parsed = parseCityState(p.address);
                      setCity(parsed.city);
                      setStateCode(parsed.state);
                      setPlaceId(p.placeId);
                      setPlaceResults([]);
                    }}
                    className="w-full text-left rounded-xl border border-border/60 bg-background/80 px-3 py-2 hover:border-primary/50 transition"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold truncate">{p.name}</p>
                      {typeof p.rating === 'number' && (
                        <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-amber-400 shrink-0">
                          <Star className="h-3 w-3 fill-current" />
                          {p.rating.toFixed(1)}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-muted-foreground truncate">{p.address}</p>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Venue Details */}
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="checkin-venue">Venue Name *</Label>
              <div className="relative">
                <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-primary" />
                <Input
                  id="checkin-venue"
                  value={venueName}
                  onChange={(e) => setVenueName(e.target.value)}
                  placeholder="Where are you checking in?"
                  className="pl-9 rounded-xl"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <Label htmlFor="checkin-city" className="text-xs">
                  City (optional)
                </Label>
                <Input
                  id="checkin-city"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="Milwaukee"
                  className="h-9 rounded-xl text-sm"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="checkin-state" className="text-xs">
                  State / Region
                </Label>
                <Input
                  id="checkin-state"
                  value={stateCode}
                  onChange={(e) => setStateCode(e.target.value)}
                  placeholder="WI"
                  className="h-9 rounded-xl text-sm"
                />
              </div>
            </div>
          </div>

          {/* Vibe Selector */}
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">Vibe</Label>
            <div className="flex flex-wrap gap-1.5">
              {CHECKIN_VIBES.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setVibe(tag)}
                  className={cn(
                    'rounded-full border px-2.5 py-1 text-xs font-medium transition',
                    vibe === tag
                      ? 'border-primary bg-primary/15 text-primary'
                      : 'border-border/70 text-muted-foreground hover:border-primary/40'
                  )}
                >
                  {tag}
                </button>
              ))}
            </div>
          </div>

          {/* Note & Optional Photo */}
          <div className="space-y-2">
            <Label htmlFor="checkin-note" className="text-xs font-semibold">
              Quick Note (optional)
            </Label>
            <Textarea
              id="checkin-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Great patio, awesome espresso martini, live jazz tonight..."
              className="min-h-[64px] rounded-xl text-sm resize-none"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <input
              ref={photoInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleSelectPhoto}
            />
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="rounded-full text-xs"
                onClick={() => setIsCameraOpen(true)}
                disabled={isSaving}
              >
                <Camera className="h-3.5 w-3.5 mr-1.5 text-primary" />
                Take Photo
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="rounded-full text-xs"
                onClick={() => photoInputRef.current?.click()}
                disabled={isSaving}
              >
                <ImagePlus className="h-3.5 w-3.5 mr-1.5 text-primary" />
                {photoFile ? 'Change Photo' : 'Library'}
              </Button>
            </div>

            {photoPreview && (
              <div className="relative h-12 w-12 rounded-xl overflow-hidden border border-border">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photoPreview} alt="Check-in preview" className="h-full w-full object-cover" />
                <button
                  type="button"
                  onClick={() => {
                    setPhotoFile(null);
                    setPhotoPreview(null);
                  }}
                  className="absolute top-0.5 right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-black/75 text-white"
                >
                  <X className="h-2.5 w-2.5" />
                </button>
              </div>
            )}
          </div>

          {/* Solo-Only Opt-In for Dating Profile */}
          {!isPaired && (
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-primary/20 bg-primary/5 p-3">
              <div className="space-y-0.5">
                <p className="text-xs font-semibold flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-primary" />
                  Share on Find My Schmoopie
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Off by default. Turn on only if you want this spot visible in Date Mode.
                </p>
              </div>
              <Switch
                checked={includeInDatingProfile}
                onCheckedChange={setIncludeInDatingProfile}
              />
            </div>
          )}

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => onOpenChange(false)}
              disabled={isSaving}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              className="schmoopie-cta rounded-full px-5"
              disabled={isSaving || !venueName.trim()}
            >
              {isSaving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                  Checking in...
                </>
              ) : (
                <>
                  <MapPinCheckInside className="h-4 w-4 mr-1.5" />
                  Check In
                </>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
      <CameraCaptureModal
        open={isCameraOpen}
        onOpenChange={setIsCameraOpen}
        onCapture={applySelectedPhotoFile}
        title="Check-In Photo"
        description="Snap a quick shot of the spot."
      />
    </Dialog>
  );
}
