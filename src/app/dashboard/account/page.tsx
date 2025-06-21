import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
    CardFooter
  } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { User, Mail, LogOut } from "lucide-react";
  
export default function AccountPage() {
    return (
      <main className="flex-1 p-4 md:p-8 space-y-4">
        <div className="flex items-center">
            <h1 className="font-headline text-3xl font-bold">Account Settings</h1>
        </div>
        <div className="grid gap-6 md:grid-cols-2 max-w-4xl">
            <Card>
                <CardHeader>
                    <CardTitle>Partner Invitation</CardTitle>
                    <CardDescription>
                        Invite your partner to start sharing your catalog.
                    </CardDescription>
                </CardHeader>
                <CardContent>
                    <form className="space-y-4">
                        <div className="space-y-2">
                            <Label htmlFor="partner-email">Partner&apos;s Email</Label>
                            <Input id="partner-email" type="email" placeholder="partner@example.com" />
                        </div>
                        <Button>Send Invitation</Button>
                    </form>
                </CardContent>
                <CardFooter>
                    <p className="text-xs text-muted-foreground">
                        Once they accept, your accounts will be linked.
                    </p>
                </CardFooter>
            </Card>
            <Card>
                <CardHeader>
                    <CardTitle>Your Profile</CardTitle>
                    <CardDescription>Manage your account details.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                    <div className="flex items-center gap-4">
                        <User className="w-8 h-8 text-muted-foreground" />
                        <p className="font-semibold">Alex (Placeholder)</p>
                    </div>
                    <div className="flex items-center gap-4">
                        <Mail className="w-8 h-8 text-muted-foreground" />
                        <p className="text-muted-foreground">user@example.com (Placeholder)</p>
                    </div>
                </CardContent>
                <CardFooter className="border-t pt-4">
                    <Button variant="destructive" className="ml-auto">
                        <LogOut className="w-4 h-4 mr-2" />
                        Log Out
                    </Button>
                </CardFooter>
            </Card>
        </div>
      </main>
    );
}
