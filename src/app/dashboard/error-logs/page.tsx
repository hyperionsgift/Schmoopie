
'use client';

import { useState, useEffect } from 'react';
import { db } from '@/lib/firebase';
import { collection, query, onSnapshot, orderBy, type Timestamp } from 'firebase/firestore';
import { useUser } from '@/context/user-context';
import { Loader2, AlertTriangle } from 'lucide-react';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { format } from 'date-fns';
import { Badge } from '@/components/ui/badge';

interface ErrorLog {
    id: string;
    userId: string;
    userName: string | null;
    userEmail: string | null;
    timestamp: Timestamp;
    errorMessage: string;
    errorStack?: string;
    pageUrl: string;
    context?: string;
}

export default function ErrorLogsPage() {
    const [logs, setLogs] = useState<ErrorLog[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const { user, isLoading: isUserLoading } = useUser();

    useEffect(() => {
        if (isUserLoading) return;

        // In a production app, this should be restricted to admin users.
        const logsQuery = query(collection(db, 'error_logs'), orderBy('timestamp', 'desc'));

        const unsubscribe = onSnapshot(logsQuery, (snapshot) => {
            const logsData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as ErrorLog));
            setLogs(logsData);
            setIsLoading(false);
        }, (error) => {
            console.error("Error fetching error logs: ", error);
            setIsLoading(false);
        });

        return () => unsubscribe();
    }, [user, isUserLoading]);

    if (isLoading || isUserLoading) {
        return (
            <main className="flex-1 p-4 md:p-8 flex items-center justify-center">
                <Loader2 className="h-16 w-16 animate-spin text-primary" />
            </main>
        );
    }
    
    return (
        <main className="flex-1 p-4 md:p-8 space-y-8">
            <div className="flex items-center">
                <h1 className="font-headline text-3xl font-bold">Error Logs</h1>
            </div>
            <Card>
                <CardHeader>
                    <CardTitle>Recent Application Errors</CardTitle>
                    <CardDescription>
                        A log of errors encountered by users to help with troubleshooting.
                    </CardDescription>
                </CardHeader>
                <CardContent>
                    {logs.length === 0 ? (
                        <div className="text-center py-10">
                            <AlertTriangle className="mx-auto h-12 w-12 text-muted-foreground" />
                            <p className="mt-4 text-muted-foreground">No errors have been logged yet.</p>
                        </div>
                    ) : (
                        <div className="overflow-x-auto">
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead className="w-[180px]">Timestamp</TableHead>
                                        <TableHead className="w-[200px]">User</TableHead>
                                        <TableHead>Context</TableHead>
                                        <TableHead>Error</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {logs.map(log => (
                                        <TableRow key={log.id}>
                                            <TableCell className="text-xs text-muted-foreground">
                                                {format(log.timestamp.toDate(), "Pp")}
                                            </TableCell>
                                            <TableCell className="text-xs">
                                                <div className="font-medium">{log.userName}</div>
                                                <div className="text-muted-foreground">{log.userEmail}</div>
                                            </TableCell>
                                            <TableCell>
                                                <Badge variant="outline">{log.context}</Badge>
                                            </TableCell>
                                            <TableCell>
                                                <p className="font-mono text-xs text-destructive">{log.errorMessage}</p>
                                                {log.errorStack && (
                                                    <details className="mt-2 text-xs cursor-pointer">
                                                        <summary className="text-muted-foreground hover:text-foreground">Show Stack</summary>
                                                        <pre className="mt-1 p-2 bg-muted/50 rounded-md overflow-x-auto whitespace-pre-wrap break-all">
                                                            <code>{log.errorStack}</code>
                                                        </pre>
                                                    </details>
                                                )}
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </div>
                    )}
                </CardContent>
            </Card>
        </main>
    );
}
