
'use client';

import { useState, useEffect } from 'react';
import { db } from '@/lib/firebase';
import { collection, query, onSnapshot, orderBy, type Timestamp, deleteDoc, doc, writeBatch, getDocs } from 'firebase/firestore';
import { AlertTriangle, Loader2, Trash2 } from 'lucide-react';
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
import { Button } from '@/components/ui/button';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { useToast } from '@/hooks/use-toast';
import { useRouter } from 'next/navigation';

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
  const [isClearing, setIsClearing] = useState(false);
  const { user } = useUser();
  const logAndToastError = useErrorLogger();
  const { toast } = useToast();
  const router = useRouter();

  const ADMIN_EMAIL = "admin@example.com";

  // Redirect if not admin
  useEffect(() => {
    if (user && user.email !== ADMIN_EMAIL) {
      router.push('/dashboard');
    }
  }, [user, router, ADMIN_EMAIL]);
  

  useEffect(() => {
    if (!user || user.email !== ADMIN_EMAIL) {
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
  }, [user, logAndToastError, ADMIN_EMAIL]);

  const handleDeleteLog = async (logId: string) => {
    try {
      await deleteDoc(doc(db, 'error_logs', logId));
      toast({ title: 'Log deleted successfully' });
    } catch (error) {
      logAndToastError(error, "deleteErrorLog", { title: 'Failed to delete log' });
    }
  };

  const handleClearAllLogs = async () => {
    setIsClearing(true);
    try {
      const logsCollection = collection(db, 'error_logs');
      const logSnapshot = await getDocs(logsCollection);
      
      if (logSnapshot.empty) {
        toast({ title: 'No logs to clear.' });
        setIsClearing(false);
        return;
      }
      
      const batch = writeBatch(db);
      logSnapshot.docs.forEach((doc) => {
        batch.delete(doc.ref);
      });
      await batch.commit();

      toast({ title: 'All logs cleared successfully' });
    } catch (error) {
      logAndToastError(error, "clearAllLogs", { title: 'Failed to clear logs' });
    } finally {
      setIsClearing(false);
    }
  };
  
  // Render a loading state or nothing while checking for admin status
  if (isLoading || !user || user.email !== ADMIN_EMAIL) {
    return (
        <main className="flex-1 p-4 md:p-8 flex items-center justify-center">
            <Loader2 className="h-16 w-16 animate-spin text-primary" />
        </main>
    )
  }

  return (
    <main className="flex-1 p-4 md:p-8 space-y-8">
      <div className="flex items-center">
        <h1 className="font-headline text-3xl font-bold">Application Error Logs</h1>
      </div>
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Recent Errors</CardTitle>
            <CardDescription>
              This page displays errors logged from the application for debugging purposes.
            </CardDescription>
          </div>
          {logs.length > 0 && (
             <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="destructive" disabled={isClearing}>
                  {isClearing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Trash2 className="mr-2 h-4 w-4" />}
                  Clear All Logs
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Are you sure?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This action cannot be undone. This will permanently delete all error logs.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction onClick={handleClearAllLogs}>
                    Yes, Clear All
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </CardHeader>
        <CardContent>
          {logs.length === 0 ? (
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
                    <TableHead className="text-right">Actions</TableHead>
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
                      <TableCell className="text-right">
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button variant="ghost" size="icon">
                              <Trash2 className="h-4 w-4 text-destructive/70" />
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>Delete this log?</AlertDialogTitle>
                              <AlertDialogDescription>
                                Are you sure you want to delete this log entry? This action cannot be undone.
                              </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>Cancel</AlertDialogCancel>
                              <AlertDialogAction onClick={() => handleDeleteLog(log.id)}>
                                Delete
                              </AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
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
