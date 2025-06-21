'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';
import { PlusCircle, Loader2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { TodoList, type Todo } from '@/components/todo/todo-list';
import { TodoSchema } from '@/lib/schemas';
import { useToast } from '@/hooks/use-toast';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';

// Mock data, to be replaced with Firestore data
const initialTodos: Todo[] = [
  {
    id: "1",
    task: "Plan weekend trip",
    completed: false,
    addedBy: "Partner A",
    addedAt: "May 14, 2024",
  },
  {
    id: "2",
    task: "Buy groceries for dinner",
    completed: true,
    addedBy: "Partner B",
    addedAt: "May 13, 2024",
  },
   {
    id: "3",
    task: "Book restaurant for anniversary",
    completed: false,
    addedBy: "Partner A",
    addedAt: "May 12, 2024",
  },
];


export default function TodosPage() {
  const [todos, setTodos] = useState<Todo[]>(initialTodos);
  const [isLoading, setIsLoading] = useState(false);
  const { toast } = useToast();

  const form = useForm<z.infer<typeof TodoSchema>>({
    resolver: zodResolver(TodoSchema),
    defaultValues: {
      task: '',
    },
  });

  async function onSubmit(values: z.infer<typeof TodoSchema>) {
    setIsLoading(true);
    // Simulate API call to add todo
    await new Promise(resolve => setTimeout(resolve, 500));
    
    const newTodo: Todo = {
        id: crypto.randomUUID(),
        task: values.task,
        completed: false,
        addedBy: "You", // Placeholder for current user
        addedAt: new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }),
    };

    setTodos(prevTodos => [newTodo, ...prevTodos]);
    
    toast({
        title: "Task Added!",
        description: `"${values.task}" has been added to your to-do list.`,
    });
    
    form.reset();
    setIsLoading(false);
  }

  const handleToggleTodo = (id: string) => {
    setTodos(prevTodos =>
      prevTodos.map(todo =>
        todo.id === id ? { ...todo, completed: !todo.completed } : todo
      )
    );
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
      
      <TodoList todos={todos} onToggle={handleToggleTodo} />
    </main>
  );
}
