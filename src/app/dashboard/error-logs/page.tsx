
'use client';

import { useState, useEffect } from 'react';
import { db } from '@/lib/firebase';
import { collection, query, onSnapshot, orderBy, type Timestamp } from 'firebase/firestore';
import { AlertTriangle, Loader2 } from 'lucide-react';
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
} from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { useUser } from '@/context/user-context';
import { useErrorLogger } from '@/hooks/use-error-logger';
import { format } from 'date-fns';

interface ErrorLog {
  id: string;
  timestamp: Timestamp;
  context: string;
  errorMessage: string;
  pageUrl: string;
  userName: string;
  userEmail: string;
}

export default function ErrorLogsPage() {
  const [logs, setLogs] = useState<ErrorLog[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const { user } = useUser();
  const logAndToastError = useErrorLogger();

  useEffect(() => {
    // In a real production app, you would add a security rule to ensure
    // only admin users can read from the 'error_logs' collection.
    if (!user) {
      setIsLoading(false);
      return;
    }

    const logsQuery = query(collection(db, 'error_logs'), orderBy('timestamp', 'desc'));

    const unsubscribe = onSnapshot(logsQuery, (snapshot) => {
      const logsData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as ErrorLog));
      setLogs(logsData);
      setIsLoading(false);
    }, (error) => {
      logAndToastError(error, "fetchErrorLogs", { title: 'Failed to fetch error logs' });
      setIsLoading(false);
    });

    return () => unsubscribe();
  }, [user, logAndToastError]);

  return (
    <main className="flex-1 p-4 md:p-8 space-y-8">
      <div className="flex items-center">
        <h1 className="font-headline text-3xl font-bold">Application Error Logs</h1>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Recent Errors</CardTitle>
          <CardDescription>
            This page displays errors logged from the application for debugging purposes.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="flex justify-center items-center h-64">
              <Loader2 className="h-16 w-16 animate-spin text-primary" />
            </div>
          ) : logs.length === 0 ? (
            <div className="text-center py-20">
              <AlertTriangle className="mx-auto h-12 w-12 text-muted-foreground" />
              <p className="mt-4 text-muted-foreground">No errors logged. Everything looks good!</p>
            </div>
          ) : (
            <div className="border rounded-lg">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Timestamp</TableHead>
                    <TableHead>User</TableHead>
                    <TableHead>Context</TableHead>
                    <TableHead>Error Message</TableHead>
                    <TableHead>Page</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {logs.map((log) => (
                    <TableRow key={log.id}>
                      <TableCell className="whitespace-nowrap">
                        {log.timestamp ? format(log.timestamp.toDate(), 'PPpp') : 'N/A'}
                      </TableCell>
                      <TableCell>
                        <div className="font-medium">{log.userName}</div>
                        <div className="text-xs text-muted-foreground">{log.userEmail}</div>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">{log.context}</Badge>
                      </TableCell>
                      <TableCell className="max-w-sm truncate">{log.errorMessage}</TableCell>
                      <TableCell className="max-w-xs truncate">{log.pageUrl}</TableCell>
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
