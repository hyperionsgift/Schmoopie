'use client';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { ListTodo, User, Calendar } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Timestamp } from 'firebase/firestore';

export interface Todo {
  id: string;
  task: string;
  completed: boolean;
  addedBy: string;
  createdAt: Timestamp;
}

interface TodoListProps {
  todos: Todo[];
  onToggle: (id: string, completed: boolean) => void;
}

export function TodoList({ todos, onToggle }: TodoListProps) {
  if (todos.length === 0) {
    return (
      <Card className="flex flex-col items-center justify-center py-20 text-center">
        <ListTodo className="w-16 h-16 text-muted-foreground/50 mb-4" />
        <h3 className="text-xl font-semibold font-headline">Your to-do list is empty.</h3>
        <p className="text-muted-foreground mt-2">Add a task to get started!</p>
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

  return (
    <Card>
      <CardHeader>
        <CardTitle>To-Do List</CardTitle>
        <CardDescription>A shared checklist for you and your partner.</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="space-y-4">
          {sortedTodos.map((todo) => (
            <div key={todo.id} className="flex items-start gap-4 p-4 border rounded-lg">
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
                    "font-semibold text-lg cursor-pointer",
                    todo.completed && "line-through text-muted-foreground"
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
                        <span>{todo.createdAt ? todo.createdAt.toDate().toLocaleDateString() : '...'}</span>
                    </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
