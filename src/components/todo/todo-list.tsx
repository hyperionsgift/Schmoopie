
'use client';

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { ListTodo, User, Calendar, Pencil, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { Timestamp } from 'firebase/firestore';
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
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';

export interface Todo {
  id: string;
  task: string;
  completed: boolean;
  addedBy: string;
  createdAt: Timestamp;
  visibleTo: string[];
}

interface TodoListProps {
  todos: Todo[];
  onToggle: (id: string, completed: boolean) => void;
  onEdit: (todo: Todo) => void;
  onDelete: (id: string) => void;
}

export function TodoList({ todos, onToggle, onEdit, onDelete }: TodoListProps) {
  if (todos.length === 0) {
    return (
      <Card className="flex flex-col items-center justify-center py-20 text-center">
        <ListTodo className="w-16 h-16 text-muted-foreground/50 mb-4" />
        <h3 className="text-xl font-semibold font-headline">
          Your to-do list is empty.
        </h3>
        <p className="text-muted-foreground mt-2">
          Add a task to get started!
        </p>
      </Card>
    );
  }

  const sortedTodos = [...todos].sort((a, b) => {
    if (a.completed !== b.completed) {
      return a.completed ? 1 : -1;
    }
    const timeA = a.createdAt?.toMillis() ?? 0;
    const timeB = b.createdAt?.toMillis() ?? 0;
    return timeB - timeA;
  });

  const openCount = todos.filter((t) => !t.completed).length;
  const doneCount = todos.length - openCount;

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-4">
        <div>
          <CardTitle>To-Do List</CardTitle>
          <CardDescription>
            A shared checklist for you and your partner.
          </CardDescription>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline">{openCount} open</Badge>
          {doneCount > 0 && <Badge variant="secondary">{doneCount} done</Badge>}
        </div>
      </CardHeader>
      <CardContent>
        <div className="space-y-4">
          {sortedTodos.map((todo) => (
            <div
              key={todo.id}
              className="group flex items-center gap-4 p-4 border rounded-lg"
            >
              <Checkbox
                id={`todo-${todo.id}`}
                checked={todo.completed}
                onCheckedChange={() => onToggle(todo.id, todo.completed)}
                className="mt-1"
              />
              <div className="flex-1">
                <label
                  htmlFor={`todo-${todo.id}`}
                  className={cn(
                    'font-semibold text-lg cursor-pointer',
                    todo.completed && 'line-through text-muted-foreground'
                  )}
                >
                  {todo.task}
                </label>
                <div className="text-sm text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-1 mt-1">
                  <div className="flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5" />
                    <span>Added by {todo.addedBy}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5" />
                    <span>
                      {todo.createdAt
                        ? todo.createdAt.toDate().toLocaleDateString()
                        : '...'}
                    </span>
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1 ml-auto opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100 transition-opacity">
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8"
                  onClick={() => onEdit(todo)}
                >
                  <Pencil className="h-4 w-4" />
                  <span className="sr-only">Edit Task</span>
                </Button>
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-destructive/70 hover:text-destructive hover:bg-destructive/10"
                    >
                      <Trash2 className="h-4 w-4" />
                      <span className="sr-only">Delete Task</span>
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Are you sure?</AlertDialogTitle>
                      <AlertDialogDescription>
                        This will permanently delete the task "{todo.task}".
                        This cannot be undone.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancel</AlertDialogCancel>
                      <AlertDialogAction onClick={() => onDelete(todo.id)}>
                        Delete
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
