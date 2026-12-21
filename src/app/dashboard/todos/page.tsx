
'use client';

import { useState, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';
import { PlusCircle, Loader2 } from 'lucide-react';
import { useUser } from '@/context/user-context';
import { db } from '@/lib/firebase';
import { collection, query, where, onSnapshot, addDoc, serverTimestamp, doc, updateDoc, deleteDoc } from 'firebase/firestore';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { TodoList, type Todo } from '@/components/todo/todo-list';
import { TodoSchema } from '@/lib/schemas';
import { useToast } from '@/hooks/use-toast';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { useErrorLogger } from '@/hooks/use-error-logger';
import { sendPartnerPushNotification } from '@/lib/notifications';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { EditTodoForm } from '@/components/todo/edit-todo-form';

export default function TodosPage() {
  const [todos, setTodos] = useState<Todo[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [editingTodo, setEditingTodo] = useState<Todo | null>(null);
  const { toast } = useToast();
  const { user, isLoading: isUserLoading } = useUser();
  const logAndToastError = useErrorLogger();

  const form = useForm<z.infer<typeof TodoSchema>>({
    resolver: zodResolver(TodoSchema),
    defaultValues: {
      task: '',
    },
  });

  useEffect(() => {
    if (isUserLoading || !user) {
        if (!isUserLoading) setTodos([]);
        return;
    }
    
    const todosQuery = query(collection(db, 'todos'), where('visibleTo', 'array-contains', user.uid));

    const unsubscribe = onSnapshot(todosQuery, (snapshot) => {
      const todosData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Todo));
      setTodos(todosData);
    }, (error) => {
      logAndToastError(error, "fetchTodos", { title: 'Error fetching tasks' });
      setTodos([]);
    });

    return () => unsubscribe();
  }, [user, isUserLoading, logAndToastError]);

  async function onSubmit(values: z.infer<typeof TodoSchema>) {
    if (!user) {
      toast({ variant: "destructive", title: "You must be logged in to add a task." });
      return;
    }
    setIsSubmitting(true);
    
    try {
      const visibleTo = user.partnerUid ? [user.uid, user.partnerUid] : [user.uid];

      await addDoc(collection(db, "todos"), {
        task: values.task,
        completed: false,
        addedBy: user.name || user.email,
        userId: user.uid,
        coupleId: user.coupleId, 
        visibleTo,
        createdAt: serverTimestamp(),
      });

      if (user.partnerUid) {
          await addDoc(collection(db, "notifications"), {
              recipientUid: user.partnerUid,
              senderUid: user.uid,
              senderName: user.name || user.email,
              type: "todo",
              message: `added a new to-do: "${values.task}"`,
              link: `/dashboard/todos`,
              isRead: false,
              createdAt: serverTimestamp(),
          });
          sendPartnerPushNotification({
              title: `${user.name || 'Your Schmoopie'} added a to-do ✅`,
              body: values.task,
              href: '/dashboard/todos',
          });
      }

      toast({
        title: "Task Added!",
        description: `"${values.task}" has been added to your to-do list.`,
      });

      form.reset();
    } catch (error) {
      logAndToastError(error, "onSubmit:addTodo", { title: 'Failed to add task' });
    } finally {
      setIsSubmitting(false);
    }
  }

  const handleToggleTodo = async (id: string, currentStatus: boolean) => {
    const todoRef = doc(db, 'todos', id);
    try {
      await updateDoc(todoRef, {
        completed: !currentStatus
      });
    } catch (error) {
      logAndToastError(error, "handleToggleTodo", { title: 'Failed to update task' });
    }
  };

  const handleDeleteTodo = async (id: string) => {
    const todoRef = doc(db, 'todos', id);
    try {
      await deleteDoc(todoRef);
      toast({ title: 'Task deleted' });
    } catch (error) {
      logAndToastError(error, "handleDeleteTodo", { title: 'Failed to delete task' });
    }
  };

  return (
    <main className="flex-1 p-4 md:p-8 space-y-8">
      <div className="flex items-center">
        <h1 className="font-headline text-3xl font-bold">Shared To-Do List</h1>
      </div>

      <Card>
        <CardHeader>
            <CardTitle>Add a New Task</CardTitle>
            <CardDescription>Quickly add something that needs to get done.</CardDescription>
        </CardHeader>
        <CardContent>
            <Form {...form}>
                <form onSubmit={form.handleSubmit(onSubmit)} className="flex items-start gap-4">
                    <FormField
                        control={form.control}
                        name="task"
                        render={({ field }) => (
                            <FormItem className="flex-1">
                            <FormLabel className="sr-only">New Task</FormLabel>
                            <FormControl>
                                <Input placeholder="e.g., Water the plants" {...field} />
                            </FormControl>
                            <FormMessage />
                            </FormItem>
                        )}
                    />
                    <Button type="submit" disabled={isSubmitting}>
                        {isSubmitting ? (
                            <Loader2 className="animate-spin" />
                        ) : (
                            <>
                                <PlusCircle className="h-4 w-4 mr-2" />
                                Add Task
                            </>
                        )}
                    </Button>
                </form>
            </Form>
        </CardContent>
      </Card>
      
      {isUserLoading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="h-16 w-16 animate-spin text-primary" />
        </div>
      ) : (
        <TodoList
          todos={todos}
          onToggle={handleToggleTodo}
          onEdit={setEditingTodo}
          onDelete={handleDeleteTodo}
        />
      )}
      <Dialog open={!!editingTodo} onOpenChange={(isOpen) => !isOpen && setEditingTodo(null)}>
          <DialogContent>
              <DialogHeader>
                  <DialogTitle>Edit Task</DialogTitle>
                  <DialogDescription>
                      Update your task details below.
                  </DialogDescription>
              </DialogHeader>
              {editingTodo && (
                  <EditTodoForm 
                      todo={editingTodo}
                      onFinished={() => setEditingTodo(null)}
                  />
              )}
          </DialogContent>
      </Dialog>
    </main>
  );
}
