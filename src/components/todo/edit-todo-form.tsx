
'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { db } from '@/lib/firebase';
import { doc, updateDoc } from 'firebase/firestore';

import { Button } from '@/components/ui/button';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Loader2 } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { useErrorLogger } from '@/hooks/use-error-logger';
import { TodoSchema } from '@/lib/schemas';
import type { Todo } from './todo-list';

interface EditTodoFormProps {
  todo: Todo;
  onFinished: () => void;
}

type FormValues = z.infer<typeof TodoSchema>;

export function EditTodoForm({ todo, onFinished }: EditTodoFormProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { toast } = useToast();
  const logAndToastError = useErrorLogger();

  const form = useForm<FormValues>({
    resolver: zodResolver(TodoSchema),
    defaultValues: {
      task: todo.task,
    },
  });

  async function onSubmit(values: FormValues) {
    setIsSubmitting(true);
    const todoRef = doc(db, 'todos', todo.id);

    try {
      await updateDoc(todoRef, {
        task: values.task,
      });
      toast({ title: 'Task updated!' });
      onFinished();
    } catch (error) {
      logAndToastError(error, 'updateTodo', {
        title: 'Failed to update task',
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6 pt-4">
        <FormField
          control={form.control}
          name="task"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Task</FormLabel>
              <FormControl>
                <Input {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onFinished}>
            Cancel
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? (
              <Loader2 className="animate-spin" />
            ) : (
              'Save Changes'
            )}
          </Button>
        </div>
      </form>
    </Form>
  );
}
