import { ListTodo } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";

export default function TodosPage() {
  return (
    <main className="flex-1 p-4 md:p-8 flex flex-col items-center justify-center text-center">
        <Card className="w-full max-w-md p-12">
            <CardContent className="flex flex-col items-center justify-center">
                <ListTodo className="w-20 h-20 text-muted-foreground/30 mb-6" />
                <h1 className="font-headline text-3xl font-bold">Shared To-Do List</h1>
                <p className="text-muted-foreground mt-2 max-w-sm">This feature is coming soon! Get ready to tackle your goals together, one checklist at a time.</p>
            </CardContent>
        </Card>
    </main>
  );
}
