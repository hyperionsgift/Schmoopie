'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';

/**
 * Error Logs now live inside the unified Admin Panel (/admin?tab=errors).
 */
export default function ErrorLogsRedirectPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace('/admin?tab=errors');
  }, [router]);

  return (
    <div className="flex flex-1 items-center justify-center py-24">
      <Loader2 className="h-8 w-8 animate-spin text-primary" />
    </div>
  );
}
