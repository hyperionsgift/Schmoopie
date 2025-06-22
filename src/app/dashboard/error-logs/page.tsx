
'use client';

import { AlertTriangle } from 'lucide-react';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';

export default function ErrorLogsPage() {
    // This page is intended for admin use. 
    // In a production app, you would implement role-based access control.
    // For now, we will simply display a message.
    
    return (
        <main className="flex-1 p-4 md:p-8 space-y-8">
            <div className="flex items-center">
                <h1 className="font-headline text-3xl font-bold">Error Logs</h1>
            </div>
            <Card>
                <CardHeader>
                    <CardTitle>Restricted Access</CardTitle>
                    <CardDescription>
                        This page is for administrative purposes only.
                    </CardDescription>
                </CardHeader>
                <CardContent>
                    <div className="text-center py-10">
                        <AlertTriangle className="mx-auto h-12 w-12 text-muted-foreground" />
                        <p className="mt-4 text-muted-foreground">You do not have permission to view this page.</p>
                    </div>
                </CardContent>
            </Card>
        </main>
    );
}
