
'use client';

import { useState, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';
import { PlusCircle, Loader2 } from 'lucide-react';
import { useUser } from '@/context/user-context';
import { db } from '@/lib/firebase';
import { collection, query, where, onSnapshot, addDoc, serverTimestamp, doc, updateDoc } from 'firebase/firestore';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { TodoList, type Todo } from '@/components/todo/todo-list';
import { TodoSchema } from '@/lib/schemas';
import { useToast } from '@/hooks/use-toast';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';

export default function TodosPage() {
  const [todos, setTodos] = useState<Todo[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isDataLoading, setIsDataLoading] = useState(true);
  const { toast } = useToast();
  const { user, isLoading: isUserLoading } = useUser();

  const form = useForm<z.infer<typeof TodoSchema>>({
    resolver: zodResolver(TodoSchema),
    defaultValues: {
      task: '',
    },
  });

  useEffect(() => {
    if (isUserLoading) return;
    if (!user) {
      setIsDataLoading(false);
      return;
    }

    let uidsToQuery = [user.uid];
    if (user.partnerUid) {
      uidsToQuery.push(user.partnerUid);
    }
    
    const todosQuery = query(
      collection(db, 'todos'),
      where('userId', 'in', uidsToQuery)
    );

    const unsubscribe = onSnapshot(todosQuery, (snapshot) => {
      const todosData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Todo));
      setTodos(todosData);
      setIsDataLoading(false);
    }, (error) => {
      console.error("Error fetching todos: ", error);
      toast({ variant: 'destructive', title: 'Error fetching tasks' });
      setIsDataLoading(false);
    });

    return () => unsubscribe();
  }, [user, isUserLoading, toast]);

  async function onSubmit(values: z.infer<typeof TodoSchema>) {
    if (!user) {
      toast({ variant: "destructive", title: "You must be logged in to add a task." });
      return;
    }
    setIsLoading(true);
    
    try {
      await addDoc(collection(db, "todos"), {
        task: values.task,
        completed: false,
        addedBy: user.name || "Anonymous",
        userId: user.uid,
        coupleId: user.coupleId, // Keep coupleId for potential future rule optimizations
        createdAt: serverTimestamp(),
      });

      toast({
        title: "Task Added!",
        description: `"${values.task}" has been added to your to-do list.`,
      });

      form.reset();
    } catch (error) {
      console.error("Error adding task: ", error);
      toast({ variant: 'destructive', title: 'Failed to add task' });
    } finally {
      setIsLoading(false);
    }
  }

  const handleToggleTodo = async (id: string, currentStatus: boolean) => {
    const todoRef = doc(db, 'todos', id);
    try {
      await updateDoc(todoRef, {
        completed: !currentStatus
      });
    } catch (error) {
      console.error("Error updating task: ", error);
      toast({ variant: 'destructive', title: 'Failed to update task' });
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
                    <Button type="submit" disabled={isLoading}>
                        {isLoading ? (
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
      
      {isDataLoading || isUserLoading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="h-16 w-16 animate-spin text-primary" />
        </div>
      ) : (
        <TodoList todos={todos} onToggle={handleToggleTodo} />
      )}
    </main>
  );
}
